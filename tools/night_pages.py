#!/usr/bin/env python3
"""One-off migration of the inner pages to the night theme (run from the repo root).
Keeps every form field, id and script; swaps the chrome (head fonts, nav, footer)
and updates post-orientation copy."""
import re, sys

LOGO = '''<svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M18 8 H8 V56 H18" fill="none" stroke="#FFC627" stroke-width="5" stroke-linecap="square"/>
      <path d="M46 8 H56 V56 H46" fill="none" stroke="#FFC627" stroke-width="5" stroke-linecap="square"/>
      <rect x="22" y="41" width="22" height="7" fill="#F4EEF0"/>
      <rect x="22" y="30" width="16" height="7" fill="#F4EEF0"/>
      <rect x="22" y="19" width="10" height="7" fill="#F4EEF0"/>
    </svg>'''

def nav(current):
    links = [('./#run', 'Programme'), ('./#tiers', 'Membership'), ('council.html', 'Council'), ('./#faq', 'FAQ')]
    cur = ' aria-current="page"'
    a = '\n    '.join('<a href="%s"%s>%s</a>' % (h, cur if h == current else '', t) for h, t in links)
    cta = ('<a class="btn btn-sm" href="council.html">Council<span aria-hidden="true">→</span></a>' if current == 'launch.html'
           else '<a class="btn btn-sm" href="launch.html">Join<span aria-hidden="true">↗</span></a>')
    return f'''<header class="tnav">
  <a class="brand" href="./" aria-label="Tech and Skills Council, home">
    {LOGO}
    <span>Tech &amp; Skills Council</span>
  </a>
  <nav class="links" aria-label="Site">
    {a}
  </nav>
  {cta}
</header>'''

FOOT = '''<footer class="tfoot">
  <div class="foot-grid">
    <div>
      <p class="foot-brand">Tech &amp; Skills Council</p>
      <p class="foot-sub">Learn by building.</p>
    </div>
    <nav aria-label="Footer">
      <a href="launch.html">Register</a>
      <a href="council.html">Council</a>
      <a href="programme.html">Full programme</a>
      <a href="programme.html#conduct">Code of conduct</a>
    </nav>
    <nav aria-label="Contact and legal">
      <a href="mailto:techskillscouncil@gmail.com">techskillscouncil@gmail.com</a>
      <a href="https://github.com/tech-skills-council">GitHub</a>
      <a href="privacy.html">Privacy</a>
      <a href="terms.html">Terms</a>
    </nav>
  </div>
  <p class="legal-line">An independent, cross-university club with equal governance across Anurag University, Chitkara University, Rajalakshmi Engineering College and Shiv Nadar University. © <span id="year">2026</span> Tech &amp; Skills Council.</p>
</footer>'''

FONTS_RE = re.compile(r'<link rel="preconnect" href="https://fonts\.googleapis\.com">\s*<link rel="preconnect" href="https://fonts\.gstatic\.com" crossorigin>\s*<link rel="stylesheet" href="https://fonts\.googleapis\.com/css2[^"]*">')

def chrome(s, page):
    s, n = FONTS_RE.subn('<link rel="stylesheet" href="assets/css/fonts.css">', s)
    assert n == 1, (page, 'fonts')
    s = s.replace('<link rel="stylesheet" href="assets/css/main.css">',
                  '<link rel="stylesheet" href="assets/css/main.css">\n<link rel="stylesheet" href="assets/css/night.css">')
    s = s.replace(" https://fonts.googleapis.com;", ";").replace(" https://fonts.gstatic.com;", ";")
    s = s.replace('<meta name="theme-color" content="#8C1D40">', '<meta name="theme-color" content="#07050a">')
    s, n = re.subn(r'<nav class="nav">.*?</nav>', nav(page), s, count=1, flags=re.S)
    assert n == 1, (page, 'nav')
    s, n = re.subn(r'<footer>.*?</footer>', FOOT, s, count=1, flags=re.S)
    assert n == 1, (page, 'footer')
    s = re.sub(r'<div id="loader".*?</div>\s*</div>', '', s, count=1, flags=re.S) if 'id="loader"' in s else s
    return s

def dashes(s):
    # Titles and social cards use a middle dot; running text uses a comma.
    s = re.sub(r'(<title>[^<]*?) — ', r'\1 · ', s)
    s = re.sub(r'(content="[^"]*?) — ([^"]*")', r'\1 · \2', s)
    s = s.replace('&mdash;', '—')
    # inside HTML text only (skip <script> blocks, handled by hand)
    parts = re.split(r'(<script.*?</script>)', s, flags=re.S)
    for i in range(0, len(parts), 2):
        p = parts[i]
        p = re.sub(r'\s+—\s+', ', ', p)
        p = p.replace('—', ', ')
        parts[i] = p
    return ''.join(parts)

def sub1(s, a, b, page):
    assert a in s, (page, a[:60])
    return s.replace(a, b, 1)

def launch(s):
    p = 'launch.html'
    s = re.sub(r'<title>.*?</title>', '<title>Join the club · Tech &amp; Skills Council</title>', s, flags=re.S)
    s = re.sub(r'<meta name="description" content="[^"]*">', '<meta name="description" content="Join the Tech &amp; Skills Council in two minutes with your university email. Open to pathway students at Anurag University, Chitkara University, Rajalakshmi Engineering College and Shiv Nadar University. Every branch, every year, free.">', s)
    s = re.sub(r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="Join the club · Tech &amp; Skills Council">', s)
    s = re.sub(r'<meta property="og:description" content="[^"]*">', '<meta property="og:description" content="Two minutes with your university email. Every branch, every year, free.">', s)
    s, n = re.subn(r'<header class="hero".*?</header>', '''<header class="hero">
  <div class="wrap">
    <div class="hero-tag">
      <span class="tag gold">Membership</span>
      <span class="tag">Free</span>
      <span class="tag">Every branch, every year</span>
    </div>
    <h1 class="hero-title">Join the <em>club.</em></h1>
    <p class="hero-lede">Two minutes with your university email. You're added to the group where every workshop and build night is announced first.</p>
  </div>
</header>''', s, count=1, flags=re.S)
    assert n == 1
    s, n = re.subn(r'\s*<div class="auth-gate" style="margin-bottom:26px">.*?</div>\n', '\n', s, count=1, flags=re.S)
    assert n == 1, 'launch gate'
    s, n = re.subn(r'<p class="form-intro">.*?</p>', '''<p class="form-intro">
      Open to every student on an active pathway at Anurag University, Chitkara University, Rajalakshmi
      Engineering College or Shiv Nadar University. Every branch, every year, <strong style="color:var(--gold);font-weight:500">no coding
      experience assumed</strong>. Registering also puts you on the list for the first Coding Foundations cohort.
    </p>''', s, count=1, flags=re.S)
    assert n == 1
    s = sub1(s, '<legend>The session</legend>', '<legend>Getting started</legend>', p)
    s = sub1(s, 'to run Orientation and manage my membership', 'to run club sessions and manage my membership', p)
    s = sub1(s, 'The joining link goes to this address.', 'Session links go to this address.', p)
    s = sub1(s, '<option value="none">Nowhere — I\'ve never written code</option>', '<option value="none">Nowhere yet: I\'ve never written code</option>', p)
    s = sub1(s, '<option value="some">A little — I\'ve written some code</option>', '<option value="some">A little: I\'ve written some code</option>', p)
    s = sub1(s, '<option value="comfortable">Comfortable — I build things already</option>', '<option value="comfortable">Comfortable: I build things already</option>', p)
    s = sub1(s, 'placeholder="Any branch — this is not a CS-only club"', 'placeholder="Any branch. This is not a CS-only club."', p)
    s = sub1(s, 'placeholder="Optional — AI/ML, cloud, full-stack, data, or something specific you have in mind"', 'placeholder="Optional: AI/ML, cloud, full-stack, data, or something specific"', p)
    s = sub1(s, '<button class="btn big" type="submit">Register</button>', '<button class="btn big" type="submit">Join the club<span aria-hidden="true">↗</span></button>', p)
    # the orientation date script no longer has anything to fill in
    s, n = re.subn(r'<script>\s*\(function \(\) \{\s*var cfg = window\.TSC_CONFIG \|\| \{\};\s*if \(cfg\.LAUNCH_DATE_LABEL\).*?</script>\n', '', s, count=1, flags=re.S)
    assert n == 1, 'launch script'
    return s

def council(s):
    p = 'council.html'
    s = s.replace('Orientation', 'the club') if False else s
    s, n = re.subn(r'<header class="hero".*?</header>', '''<header class="hero">
  <div class="wrap">
    <div class="hero-tag">
      <span class="tag gold">Founding council</span>
      <span class="tag">Tech · Marketing · Operations</span>
    </div>
    <h1 class="hero-title">Build the <em>council.</em></h1>
    <p class="hero-lede">Three working teams (Tech, Marketing and Operations) plus board seats for the partner campuses. This is the group that decides what the club actually does.</p>
    <p class="hero-note" id="council-note">Interviews run online · results announced on LinkedIn</p>
  </div>
</header>''', s, count=1, flags=re.S)
    assert n == 1
    s, n = re.subn(r'<!-- Shown instead of the form while COUNCIL_APPLICATIONS_OPEN is false\. -->.*?<a class="btn big" href="launch.html">Register here</a>\s*</div>', '''<!-- Shown instead of the form while COUNCIL_APPLICATIONS_OPEN is false. -->
    <div class="auth-gate" id="council-closed" hidden>
      <span class="auth-eyebrow">Opening soon</span>
      <h3>Council applications open soon</h3>
      <p>
        We're forming the founding cohort first. Council seats open once we know who is turning up,
        which is the fairest way to pick the people who run it.
      </p>
      <div class="beats" style="width:100%">
        <div class="beat"><div class="t">Step 1</div><div class="c"><h4>Join the club</h4><p>Two minutes with your university email. This is where the founding cohort forms.</p></div></div>
        <div class="beat"><div class="t">Step 2</div><div class="c"><h4>Show up</h4><p>Come to the first workshop and build night. The people who turn up are who we choose from.</p></div></div>
        <div class="beat"><div class="t">Step 3</div><div class="c"><h4>Apply</h4><p>This page unlocks when applications open. The date is announced in the group.</p></div></div>
      </div>
      <a class="btn big" href="launch.html">Join the club<span aria-hidden="true">↗</span></a>
    </div>''', s, count=1, flags=re.S)
    assert n == 1, 'council gate'
    s = sub1(s, '<legend>Links &amp; Orientation</legend>', '<legend>Links</legend>', p)
    s = sub1(s, 'Count me in for Orientation at my campus as well', 'Register me as a member too', p)
    s = sub1(s, "Council or not, you're welcome on the day. Ticking this registers you for it too.", "Council or not, you're welcome at every session. Ticking this adds you to the members group as well.", p)
    s = sub1(s, 'Not sure about a seat yet? <a href="launch.html">Just register for Orientation →</a>', 'Not sure about a seat yet? <a href="launch.html">Just join the club →</a>', p)
    s = sub1(s, "if (note) note.textContent = 'Applications open after Orientation \\u2014 date announced on the night.';", "if (note) note.textContent = 'Applications open soon · the date is announced in the group';", p)
    return s

def thanks(s):
    p = 'thanks.html'
    s, n = re.subn(r'<header class="hero".*?</header>', '''<header class="hero">
  <div class="wrap">
    <div class="hero-tag"><span class="tag gold" id="thanks-tag">Received</span></div>
    <h1 class="hero-title" id="thanks-title">Thanks.</h1>
    <p class="hero-lede" id="thanks-lede">Your submission has been received.</p>
    <p class="hero-note" id="thanks-note"></p>
  </div>
</header>''', s, count=1, flags=re.S)
    assert n == 1
    s = sub1(s, "the joining link comes from there, so check your spam folder if you don't see it.", "messages come from there, so check your spam folder if you don't see one.", p)
    s, n = re.subn(r'<section>\s*<div class="wrap split">.*?</section>', '''<section>
  <div class="wrap split">
    <div>
      <div class="sec-head">
        <span class="eyebrow">In short</span>
        <h2>Why this club <em>exists.</em></h2>
      </div>
      <p class="hero-lede" style="font-size:17px">
        You don't suddenly become bad at tech. You just slowly stop doing it. The club is the room that keeps you
        building: workshops taught by students a year ahead, build nights with people you've just met, skill
        tracks with checkpoints, and hackathons that make you ship.
      </p>
    </div>
    <div class="stat-row" style="grid-template-columns:1fr">
      <div class="stat"><div class="k">4</div><div class="v">Partner universities: Anurag, Chitkara, Rajalakshmi and Shiv Nadar</div></div>
      <div class="stat"><div class="k">₹0</div><div class="v">Membership, tracks and build nights are free</div></div>
    </div>
  </div>
</section>''', s, count=1, flags=re.S)
    assert n == 1, 'thanks split'
    s = sub1(s, '<a class="btn big" href="index.html#programme">Read the full programme</a>', '<a class="btn big" href="programme.html">Read the full programme</a>', p)
    s = sub1(s, '<a class="btn big ghost" href="index.html">Back to the site</a>', '<a class="btn big ghost" href="./">Back to the site</a>', p)
    a = s.index("      var cfg = window.TSC_CONFIG || {};\n      var when")
    b = s.index("    }\n  })();\n</script>", a)
    s = s[:a] + '''      titleEl.textContent = "You're in.";
      ledeEl.textContent = 'Your registration is in' + (email ? ', ' + email : '') +
        ". You'll be added to the members group, where every workshop and build night is announced first.";
      tagEl.textContent = 'Registered';
      nextHead.textContent = 'What happens next';
      if (noteEl) noteEl.textContent = 'Nothing to prepare, nothing to install.';
''' + s[b:]
    s = s.replace("ledeEl.textContent = 'That email address is already registered — nothing more to do.';",
                  "ledeEl.textContent = 'That email address is already registered. Nothing more to do.';")
    return s

def generic(s, page):
    # nav anchors that pointed at removed homepage sections
    s = s.replace('index.html#launch', './').replace('index.html#programme', 'programme.html').replace('index.html#tiers', './#tiers')
    return s

for page, fn in [('launch.html', launch), ('council.html', council), ('thanks.html', thanks),
                 ('privacy.html', None), ('terms.html', None), ('404.html', None), ('programme.html', None)]:
    s = open(page, encoding='utf-8').read()
    s = chrome(s, page)
    if fn: s = fn(s)
    s = generic(s, page)
    s = dashes(s)
    open(page, 'w', encoding='utf-8').write(s)
    print('ok', page)
