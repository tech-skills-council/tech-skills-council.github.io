// ============================================================
// Tech & Skills Council — single submission endpoint
//
// Handles BOTH forms:
//   { form: "launch",  ... }  -> launch_registrations
//   { form: "council", ... }  -> council_applications
//
// What it does, in order:
//   1. CORS allow-list                      (only our own origins)
//   2. Body size cap                        (reject anything absurd)
//   3. Cloudflare Turnstile verification    (if TURNSTILE_SECRET is set)
//   4. Per-IP rate limit                    (hashed IP, sliding window)
//   5. Strict re-validation                 (never trust the browser)
//   6. Insert with the service-role key     (RLS denies everyone else)
//   7. Email the full submission to the council inbox
//   8. Email the person a confirmation ("thanks for registering")
//      (only for a NEW row; a duplicate gets no second email)
//
// Deploy:
//   supabase functions deploy enrol --no-verify-jwt
//
// Secrets (Project Settings -> Edge Functions -> Secrets):
//   SERVICE_ROLE_KEY   required  — Supabase service-role key
//   TURNSTILE_SECRET   optional  — enables captcha verification
//   GMAIL_APP_PASSWORD optional  — 16-character Google app password for the
//                                  council Gmail. Enables BOTH emails
//                                  (confirmation to the person, copy to
//                                  the council). Sent over SMTPS port 465.
//   GMAIL_USER         optional  — sending account, defaults to the council Gmail
//   RESEND_API_KEY     optional  — legacy fallback for the council copy only
//   NOTIFY_EMAIL       optional  — defaults to the council Gmail
//   IP_SALT            optional  — salt for hashing IPs
//   REQUIRE_LOGIN      optional  — "true" to require a verified Google
//                                  sign-in; anything else keeps the form open
//   ALLOWED_EMAIL_DOMAINS optional — only used if REQUIRE_LOGIN is on;
//                                  comma-separated, e.g.
//                                  "rajalakshmi.edu.in,snu.edu.in,anurag.edu.in,chitkara.edu.in".
//                                  Empty = any verified Google account.
//
// Separately, and always on regardless of REQUIRE_LOGIN: every submitted
// email — typed or Google-verified — is checked against isUniversityEmail()
// below. That hardcoded logic, not this secret, is what actually restricts
// registration to the four partner universities today.
// ============================================================

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY") ?? "";
const TURNSTILE_SECRET = Deno.env.get("TURNSTILE_SECRET") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const GMAIL_USER = (Deno.env.get("GMAIL_USER") ?? "techskillscouncil@gmail.com").trim();
/* Google shows app passwords as four groups of four; spaces are not part of it. */
const GMAIL_APP_PASSWORD = (Deno.env.get("GMAIL_APP_PASSWORD") ?? "").replace(/\s+/g, "");
const SITE_URL = "https://tech-skills-council.github.io";
const NOTIFY_EMAIL = Deno.env.get("NOTIFY_EMAIL") ?? "techskillscouncil@gmail.com";
const IP_SALT = Deno.env.get("IP_SALT") ?? "tsc-default-salt-change-me";
if (IP_SALT === "tsc-default-salt-change-me") console.warn("IP_SALT secret is not set; using the default salt");
const REQUIRE_LOGIN = (Deno.env.get("REQUIRE_LOGIN") ?? "").toLowerCase() === "true";
const ANON_KEY = Deno.env.get("ANON_KEY") ?? "";
const ALLOWED_EMAIL_DOMAINS = (Deno.env.get("ALLOWED_EMAIL_DOMAINS") ?? "")
  .split(",").map((d) => d.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);

/* Production only. Local testing goes through Turnstile's test keys and a
   separately deployed function, never this one, so a page served from
   someone's own machine has no business posting here. */
const ALLOWED_ORIGINS = ["https://tech-skills-council.github.io"];

/* Hostnames a Turnstile token may legitimately have been issued for. */
const ALLOWED_HOSTNAMES = ["tech-skills-council.github.io"];

/* Whether council applications are open. The site hides the form when this is
   off, but that is cosmetic: the markup is still in the page and anyone can
   un-hide it from a console. This is the copy that actually decides, so a
   submission posted straight at the endpoint while applications are closed is
   refused rather than stored. Defaults to closed. */
const COUNCIL_OPEN =
  (Deno.env.get("COUNCIL_APPLICATIONS_OPEN") ?? "false").trim().toLowerCase() === "true";

const RATE_WINDOW_MINUTES = 10;
/* Campus networks put hundreds of students behind a single public IP, and a
   poster or a live announcement can send a whole lecture hall to the form at
   once — Launch Day itself is exactly that scenario across four campuses.
   A limit tuned for one person per address (5) would reject most of a
   computer lab or hostel block within minutes. Turnstile is the real bot
   gate; this only has to stop a scripted flood, so it is set well above any
   plausible burst of genuine sign-ups sharing one campus IP. */
const RATE_MAX_PER_WINDOW = 150;
const MAX_BODY_BYTES = 16000;

const UNIVERSITIES = ["REC", "SNU", "AU", "CU"];
const YEARS = ["1", "2", "3", "4", "other"];
const TEAMS = ["tech", "marketing", "operations"];
const ROLE_TYPES = ["lead", "associate", "either", "board"];
const HOURS = ["1-3", "4-6", "7-10", "10+"];
const YES_NO = ["yes", "no"];

const TEAM_LABELS: Record<string, string> = {
  tech: "Tech",
  marketing: "Marketing",
  operations: "Operations",
  none: "—",
};

/* ---------------- helpers ---------------- */

function corsHeaders(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "content-type, authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}

function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers });
}

/* Control characters never belong in a submission. Removing them stops junk
   (NULs, escape codes) reaching the table, and, because subjects and headers
   are built from these values, stops a CR/LF in a name from injecting extra
   mail headers. Long answers keep their line breaks; every other field is a
   single line. */
const CTRL_ALL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/g;
const str = (v: unknown, max: number) =>
  String(v ?? "").replace(CTRL_ALL, "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
const text = (v: unknown, max: number) =>
  String(v ?? "").replace(CTRL_ALL, "").replace(/\r\n?/g, "\n").trim().slice(0, max);
const oneOf = (v: string, list: string[]) => (list.includes(v) ? v : "");
const nullIfEmpty = (v: string) => (v.length ? v : null);

/* rajalakshmi.edu.in, snu.edu.in and chitkara.edu.in accept any local part.
   anurag.edu.in is restricted further, to only the Dual Degree cohort
   aliases — the address must end in "_auic25" or "_auic26" *before* the @,
   since a plain @anurag.edu.in address belongs to a student who isn't on
   the pathway. This is the copy that actually counts — the client-side
   check in forms.js only saves a round trip and must be kept in sync with
   this by hand. */
const OPEN_UNIVERSITY_DOMAINS = ["rajalakshmi.edu.in", "snu.edu.in", "chitkara.edu.in"];
const ANURAG_DOMAIN = "anurag.edu.in";
const ANURAG_DUAL_DEGREE_SUFFIXES = ["_auic25", "_auic26"];

const isUniversityEmail = (email: string): boolean => {
  const at = email.lastIndexOf("@");
  if (at === -1) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (OPEN_UNIVERSITY_DOMAINS.includes(domain)) return true;
  if (domain === ANURAG_DOMAIN) {
    return ANURAG_DUAL_DEGREE_SUFFIXES.some((suffix) => local.endsWith(suffix));
  }
  return false;
};

/* The client's own X-Forwarded-For entry is whatever it chooses to send —
   trusting the FIRST entry lets anyone defeat the rate limit by sending a
   fresh fake address on every request. Each trusted hop APPENDS its view of
   the previous hop, so the entry that actually matters — the one our own
   platform proxy observed — is the LAST one, not the first. cf-connecting-ip,
   when present, is set by Cloudflare's own edge and cannot be spoofed by the
   client at all, so it is preferred when available. */
function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf && cf.trim()) return cf.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return "unknown";
}

async function hashIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(IP_SALT + "|" + ip);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function db(path: string, init: RequestInit) {
  return await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      ...(init.headers ?? {}),
    },
  });
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) return null;
  return await res.json();
}

/* ---------------- identity ---------------- */

/* Exchanges the caller's Supabase access token for the user it belongs to.
 *
 * The browser gate in auth.js is cosmetic — it can be removed from a console
 * in five seconds. This is the part that counts: the token is handed back to
 * Supabase, which verifies its signature and expiry, and the email we store
 * is the one Supabase returns, never the one the form posted. That is the
 * whole point of adding sign-in: an address that is proven rather than typed.
 */
async function verifiedEmail(req: Request): Promise<
  { ok: true; email: string } | { ok: false; status: number; error: string }
> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return { ok: false, status: 401, error: "sign_in_required" };

  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: ANON_KEY || SERVICE_ROLE_KEY },
    });
  } catch (e) {
    console.error("auth lookup failed (network):", String(e).slice(0, 200));
    return { ok: false, status: 503, error: "auth_unavailable" };
  }

  if (!res.ok) {
    /* 401/403 here means expired or tampered — a normal thing to happen to
       someone who left the form open, not an attack worth alarming about. */
    return { ok: false, status: 401, error: "sign_in_required" };
  }

  const user = await res.json().catch(() => null);
  const email = String(user?.email ?? "").trim().toLowerCase();
  if (!email) return { ok: false, status: 401, error: "sign_in_required" };

  if (ALLOWED_EMAIL_DOMAINS.length) {
    const at = email.lastIndexOf("@");
    const domain = at === -1 ? "" : email.slice(at + 1);
    if (!ALLOWED_EMAIL_DOMAINS.includes(domain)) {
      return { ok: false, status: 403, error: "email_not_allowed" };
    }
  }
  return { ok: true, email };
}

/* ---------------- validation ---------------- */

/* Plain mailbox characters only. Anything stranger (quotes, commas, angle
   brackets) has no place in a university address and could confuse the
   mail headers the confirmation email is addressed with. */
const EMAIL_RE = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/;
const PHONE_RE = /^[0-9+()\-. ]{7,24}$/;

type Result =
  | { ok: true; row: Record<string, unknown> }
  | { ok: false; error: string };

function validateLaunch(b: Record<string, unknown>): Result {
  const row = {
    full_name: str(b.full_name, 120),
    email: str(b.email, 160).toLowerCase(),
    phone: str(b.phone, 24),
    university: oneOf(str(b.university, 8), UNIVERSITIES),
    year_of_study: oneOf(str(b.year_of_study, 8), YEARS),
    branch: str(b.branch, 120),
    experience: nullIfEmpty(oneOf(str(b.experience, 20), ["none", "some", "comfortable"])),
    bringing_laptop: Boolean(b.bringing_laptop),
    dietary: nullIfEmpty(str(b.dietary, 120)),
    hear_about: nullIfEmpty(str(b.hear_about, 40)),
    interests: nullIfEmpty(text(b.interests, 500)),
    on_asu_pathway: oneOf(str(b.on_asu_pathway, 4), YES_NO),
    status: "registered",
  };
  if (row.full_name.length < 2) return { ok: false, error: "full_name" };
  if (!EMAIL_RE.test(row.email) || !isUniversityEmail(row.email)) {
    return { ok: false, error: "email" };
  }
  if (!PHONE_RE.test(row.phone) || row.phone.replace(/\D/g, "").length < 7) {
    return { ok: false, error: "phone" };
  }
  if (!row.university) return { ok: false, error: "university" };
  if (!row.year_of_study) return { ok: false, error: "year_of_study" };
  if (row.branch.length < 2) return { ok: false, error: "branch" };
  if (!row.on_asu_pathway) return { ok: false, error: "on_asu_pathway" };
  if (!Boolean(b.consent)) return { ok: false, error: "consent" };
  return { ok: true, row };
}

function validateCouncil(b: Record<string, unknown>): Result {
  const row = {
    full_name: str(b.full_name, 120),
    email: str(b.email, 160).toLowerCase(),
    phone: nullIfEmpty(str(b.phone, 24)),
    university: oneOf(str(b.university, 8), UNIVERSITIES),
    year_of_study: oneOf(str(b.year_of_study, 8), YEARS),
    branch: str(b.branch, 120),

    role_type: oneOf(str(b.role_type, 20), ROLE_TYPES),
    team_first: oneOf(str(b.team_first, 40), TEAMS),
    team_second: nullIfEmpty(oneOf(str(b.team_second, 40), TEAMS.concat(["none"]))),

    experience_level: nullIfEmpty(
      oneOf(str(b.experience_level, 20), ["none", "some", "comfortable", "advanced"]),
    ),
    hours_per_week: oneOf(str(b.hours_per_week, 20), HOURS),

    why_join: text(b.why_join, 1200),
    relevant_experience: text(b.relevant_experience, 1200),
    what_you_would_build: nullIfEmpty(text(b.what_you_would_build, 1200)),
    leadership_history: nullIfEmpty(text(b.leadership_history, 800)),

    portfolio_url: nullIfEmpty(str(b.portfolio_url, 200)),
    linkedin_url: nullIfEmpty(str(b.linkedin_url, 200)),

    attending_launch: Boolean(b.attending_launch),
    on_asu_pathway: oneOf(str(b.on_asu_pathway, 4), YES_NO),
    status: "new",
  };

  if (row.full_name.length < 2) return { ok: false, error: "full_name" };
  if (!EMAIL_RE.test(row.email) || !isUniversityEmail(row.email)) {
    return { ok: false, error: "email" };
  }
  if (!row.university) return { ok: false, error: "university" };
  if (!row.year_of_study) return { ok: false, error: "year_of_study" };
  if (row.branch.length < 2) return { ok: false, error: "branch" };
  if (!row.role_type) return { ok: false, error: "role_type" };
  if (!row.team_first) return { ok: false, error: "team_first" };
  if (!row.hours_per_week) return { ok: false, error: "hours_per_week" };
  if (row.why_join.length < 80) return { ok: false, error: "why_join" };
  if (row.relevant_experience.length < 60) return { ok: false, error: "relevant_experience" };
  if (!row.on_asu_pathway) return { ok: false, error: "on_asu_pathway" };
  for (const u of [row.portfolio_url, row.linkedin_url]) {
    if (u && !/^https?:\/\/[^\s<>"']+\.[^\s<>"']+$/i.test(u)) return { ok: false, error: "url" };
  }
  if (!Boolean(b.consent)) return { ok: false, error: "consent" };
  return { ok: true, row };
}

/* ---------------- notification email ---------------- */

function esc(v: unknown) {
  return String(v ?? "—")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function emailHtml(form: string, row: Record<string, unknown>) {
  const isCouncil = form === "council";
  const rows: Array<[string, unknown]> = isCouncil
    ? [
      ["Name", row.full_name],
      ["Email", row.email],
      ["Phone", row.phone],
      ["University", row.university],
      ["Year", row.year_of_study],
      ["Branch", row.branch],
      ["Applying for", row.role_type],
      ["First-choice team", TEAM_LABELS[String(row.team_first)] ?? row.team_first],
      ["Second choice", TEAM_LABELS[String(row.team_second)] ?? row.team_second],
      ["Technical level", row.experience_level],
      ["Hours per week", row.hours_per_week],
      ["Portfolio", row.portfolio_url],
      ["LinkedIn", row.linkedin_url],
      ["Coming to Launch Day", row.attending_launch ? "Yes" : "No"],
      ["Dual Degree Student", row.on_asu_pathway],
    ]
    : [
      ["Name", row.full_name],
      ["Email", row.email],
      ["Phone", row.phone],
      ["University", row.university],
      ["Year", row.year_of_study],
      ["Branch", row.branch],
      ["Technical level", row.experience],
      ["Bringing a laptop", row.bringing_laptop ? "Yes" : "No"],
      ["Dietary needs", row.dietary],
      ["Heard about us via", row.hear_about],
      ["Wants to build", row.interests],
      ["Dual Degree Student", row.on_asu_pathway],
    ];

  const table = rows.map(([k, v]) =>
    `<tr><td style="padding:7px 14px 7px 0;color:#747474;font-size:13px;white-space:nowrap;vertical-align:top">${esc(k)}</td>` +
    `<td style="padding:7px 0;font-size:14px;color:#111">${esc(v)}</td></tr>`
  ).join("");

  const longAnswers = isCouncil
    ? ([
      ["Why they want this", row.why_join],
      ["Relevant experience", row.relevant_experience],
      ["What they would build first", row.what_you_would_build],
      ["Leadership history", row.leadership_history],
    ] as Array<[string, unknown]>)
      .filter(([, v]) => Boolean(v))
      .map(([k, v]) =>
        `<h3 style="font-size:13px;letter-spacing:1.5px;text-transform:uppercase;color:#8C1D40;margin:22px 0 6px">${esc(k)}</h3>` +
        `<p style="margin:0;font-size:14px;line-height:1.6;color:#111;white-space:pre-wrap">${esc(v)}</p>`
      ).join("")
    : "";

  return `<!doctype html><html><body style="margin:0;background:#f4f1f2;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:640px;margin:0 auto;background:#fff">
    <div style="background:#8C1D40;padding:22px 28px">
      <div style="color:#FFC627;font-size:11px;letter-spacing:2.5px;text-transform:uppercase">Tech &amp; Skills Council</div>
      <div style="color:#fff;font-size:23px;font-weight:bold;margin-top:5px">
        ${isCouncil ? "New council application" : "New Launch Day registration"}
      </div>
    </div>
    <div style="padding:26px 28px">
      <table style="border-collapse:collapse;width:100%">${table}</table>
      ${longAnswers}
      <p style="margin:26px 0 0;font-size:12px;color:#747474;border-top:1px solid #e5dde0;padding-top:14px">
        Stored in Supabase — the full record is in the dashboard.
        Personal data: do not forward outside the council.
      </p>
    </div>
  </div></body></html>`;
}

/* Keeps background work alive after the response is returned. Without this the
   isolate can be torn down the moment we respond, and a floating promise — the
   notification email — is silently dropped. */
function background(p: Promise<unknown>) {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (rt && typeof rt.waitUntil === "function") rt.waitUntil(p);
  return p;
}

/* ---------------- sending mail ---------------- */

/* One Gmail SMTP connection per isolate, created on first use. Port 465
   (implicit TLS) because Supabase blocks outbound 25 and 587. The import is
   dynamic so a cold start that never sends mail never loads nodemailer, and a
   missing package can never take the form itself down. */
let transport: { sendMail: (m: Record<string, unknown>) => Promise<unknown> } | null = null;
async function gmail() {
  if (!GMAIL_APP_PASSWORD) return null;
  if (transport) return transport;
  const mod = await import("npm:nodemailer@6.9.16");
  const nodemailer = (mod as { default?: unknown }).default ?? mod;
  transport = (nodemailer as { createTransport: (o: unknown) => typeof transport }).createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  return transport;
}

async function sendMail(m: {
  to: string; subject: string; html: string; text: string; replyTo?: string;
}): Promise<boolean> {
  try {
    const t = await gmail();
    if (!t) return false;
    await t.sendMail({
      from: { name: "Tech & Skills Council", address: GMAIL_USER },
      to: m.to,
      replyTo: m.replyTo,
      subject: m.subject,
      html: m.html,
      text: m.text,
    });
    return true;
  } catch (e) {
    // never fail a submission because email is down; log without the address
    console.error("mail failed:", String((e as Error)?.message ?? e).slice(0, 200));
    return false;
  }
}

/* Copy of every new submission to the council inbox. */
async function notify(form: string, row: Record<string, unknown>) {
  const subject = form === "council"
    ? `Council application: ${row.full_name} (${row.university})`
    : `New member: ${row.full_name} (${row.university})`;
  const html = emailHtml(form, row);
  const sent = await sendMail({
    to: NOTIFY_EMAIL,
    replyTo: String(row.email ?? ""),
    subject,
    html,
    text: `${subject}\n\nFull record in the Supabase dashboard.`,
  });
  if (sent || !RESEND_API_KEY) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${RESEND_API_KEY}` },
      body: JSON.stringify({
        from: "TSC Website <onboarding@resend.dev>",
        to: [NOTIFY_EMAIL],
        reply_to: String(row.email ?? ""),
        subject,
        html,
      }),
    });
  } catch (_e) { /* best effort */ }
}

/* ---------------- confirmation to the person ---------------- */

function firstName(full: unknown) {
  const f = String(full ?? "").trim().split(/\s+/)[0] ?? "";
  return f.length >= 2 ? f : "there";
}

function confirmation(form: string, row: Record<string, unknown>) {
  const name = firstName(row.full_name);
  const isCouncil = form === "council";
  const subject = isCouncil
    ? "We've received your council application"
    : "You're registered with the Tech & Skills Council";

  const intro = isCouncil
    ? "Thank you for applying to the Tech & Skills Council. Your application has reached the board, and every written answer is read in full before the next round."
    : "Thank you for registering with the Tech & Skills Council. Your place is confirmed, and you'll be added to the members group, where every workshop, build night and skill track is announced first.";

  const steps: Array<[string, string]> = isCouncil
    ? [
      ["What happens next", "The board reviews applications by hand. If you're shortlisted, we'll write to you from this address with the next step."],
      ["No need to resubmit", "One application per email address is all we need. Sending another won't change your place."],
      ["Questions", "Reply to this email and it comes straight to the council."],
    ]
    : [
      ["What happens next", "Watch this inbox and the members group. Session details and joining links are sent from this address."],
      ["What it costs", "Nothing. Membership, tracks and build nights are free, and no experience is needed."],
      ["Questions", "Reply to this email and it comes straight to the council."],
    ];

  const html = `<!doctype html><html><body style="margin:0;background:#f4f1f2;font-family:Arial,Helvetica,sans-serif;color:#111">
  <div style="max-width:600px;margin:0 auto;background:#ffffff">
    <div style="background:#8C1D40;padding:26px 30px">
      <div style="color:#FFC627;font-size:11px;letter-spacing:2.5px;text-transform:uppercase">Tech &amp; Skills Council</div>
      <div style="color:#ffffff;font-size:24px;font-weight:bold;margin-top:6px">${isCouncil ? "Application received" : "You're in."}</div>
    </div>
    <div style="padding:28px 30px 8px">
      <p style="margin:0 0 14px;font-size:15px;line-height:1.6">Hi ${esc(name)},</p>
      <p style="margin:0 0 22px;font-size:15px;line-height:1.6">${intro}</p>
      ${steps.map(([h, t]) =>
        `<h3 style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#8C1D40;margin:0 0 5px">${esc(h)}</h3>` +
        `<p style="margin:0 0 18px;font-size:14px;line-height:1.6">${esc(t)}</p>`
      ).join("")}
      <p style="margin:6px 0 24px">
        <a href="${SITE_URL}/" style="display:inline-block;background:#FFC627;color:#111;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:999px">Visit the website</a>
      </p>
      <p style="margin:0 0 4px;font-size:14px;line-height:1.6">See you there,</p>
      <p style="margin:0 0 26px;font-size:14px;line-height:1.6"><b>Tech &amp; Skills Council</b><br>
        <span style="color:#747474">Anurag · Chitkara · Rajalakshmi · Shiv Nadar</span></p>
    </div>
    <div style="padding:16px 30px 24px;border-top:1px solid #e5dde0;font-size:12px;line-height:1.6;color:#747474">
      You're receiving this because ${esc(row.email)} was entered on ${SITE_URL.replace("https://", "")}.
      If that wasn't you, reply to this email and we'll remove your details.
    </div>
  </div></body></html>`;

  const text = [
    `Hi ${name},`,
    "",
    intro,
    "",
    ...steps.flatMap(([h, t]) => [h.toUpperCase(), t, ""]),
    `Website: ${SITE_URL}/`,
    "",
    "See you there,",
    "Tech & Skills Council",
    "Anurag · Chitkara · Rajalakshmi · Shiv Nadar",
    "",
    `You're receiving this because ${row.email} was entered on our website. If that wasn't you, reply and we'll remove your details.`,
  ].join("\n");

  return { subject, html, text };
}

async function confirm(form: string, row: Record<string, unknown>) {
  const to = String(row.email ?? "");
  if (!EMAIL_RE.test(to)) return;
  const m = confirmation(form, row);
  await sendMail({ to, replyTo: NOTIFY_EMAIL, ...m });
}

/* ---------------- handler ---------------- */

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, headers);
  /* CORS only stops a browser READING the reply; the request itself would
     still be processed. Refuse outright anything not sent from our own site. */
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    return json({ error: "forbidden_origin" }, 403, headers);
  }
  if (!SERVICE_ROLE_KEY) return json({ error: "not_configured" }, 500, headers);

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "too_large" }, 413, headers);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad_json" }, 400, headers);
  }

  const form = str(body.form, 16);
  if (form !== "launch" && form !== "council") return json({ error: "unknown_form" }, 400, headers);

  if (form === "council" && !COUNCIL_OPEN) {
    return json({ error: "applications_closed" }, 403, headers);
  }

  /* Sign-in gate. Off by default, so the endpoint behaves exactly as it did
     before unless REQUIRE_LOGIN is explicitly turned on. */
  let identity = "";
  if (REQUIRE_LOGIN) {
    const who = await verifiedEmail(req);
    if (!who.ok) return json({ error: who.error }, who.status, headers);
    identity = who.email;
  }

  if (TURNSTILE_SECRET) {
    const fd = new FormData();
    fd.append("secret", TURNSTILE_SECRET);
    fd.append("response", str(body.turnstile_token, 4000));
    const ip = clientIp(req);
    if (ip && ip !== "unknown") fd.append("remoteip", ip);

    let outcome: { success?: boolean; hostname?: string } = { success: false };
    try {
      const verify = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: fd,
        signal: AbortSignal.timeout(8000),
      });
      outcome = await verify.json().catch(() => ({ success: false }));
    } catch (e) {
      console.error("turnstile unreachable:", String(e).slice(0, 200));
      return json({ error: "verification_unavailable" }, 503, headers);
    }
    if (!outcome.success) return json({ error: "verification_failed" }, 403, headers);

    /* A token proves a human solved a challenge — not that they solved it here.
       Cloudflare returns the hostname it was issued for; anything else is a token
       lifted from another site and replayed against this endpoint. */
    const issuedFor = String(outcome.hostname ?? "");
    if (issuedFor && !ALLOWED_HOSTNAMES.includes(issuedFor)) {
      console.warn("turnstile hostname mismatch", issuedFor);
      return json({ error: "verification_failed" }, 403, headers);
    }
  }

  const rawIp = clientIp(req);
  const ipHash = await hashIp(rawIp);
  const recent = await rpc("recent_submits", { p_ip_hash: ipHash, p_minutes: RATE_WINDOW_MINUTES });
  if (typeof recent === "number" && recent >= RATE_MAX_PER_WINDOW) {
    return json({ error: "rate_limited" }, 429, headers);
  }

  /* Record the attempt before validating, so that a rejected submission still
     counts against the window. Logging only successes would leave the validator
     open to unlimited probing from a single source. */
  await db("submit_events", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ ip_hash: ipHash, form }),
  });

  /* The verified address wins over anything in the payload. Without this the
     gate would prove someone owns an address and then happily store a
     different one. */
  if (identity) body.email = identity;

  const result = form === "council" ? validateCouncil(body) : validateLaunch(body);
  if (!result.ok) return json({ error: "invalid", field: result.error }, 422, headers);

  const table = form === "council" ? "council_applications" : "launch_registrations";
  const res = await db(table, {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(result.row),
  });

  if (res.status === 409) return json({ ok: true, duplicate: true }, 200, headers);
  if (!res.ok) {
    console.error("insert failed", res.status, await res.text());
    return json({ error: "store_failed" }, 502, headers);
  }

  /* Both emails run after the response, so a slow mail server never makes the
     form feel slow, and a mail failure can never undo a stored row. */
  background(Promise.allSettled([notify(form, result.row), confirm(form, result.row)]));

  if (Math.random() < 0.02) background(rpc("prune_submit_events", {}));

  return json({ ok: true }, 201, headers);
});
