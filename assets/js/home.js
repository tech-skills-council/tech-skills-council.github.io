/* Tech & Skills Council — homepage behaviour
   1. Config-driven copy (council open/closed)
   2. 3D world (WebGL) driven by scroll
   3. GSAP text animation: hero split, scrambled eyebrows, scrubbed statement,
      line reveals, staggered rows, velocity-reactive marquee
   4. Nav hide-on-scroll, magnetic buttons, cursor
   Everything degrades: no JS = static page, reduced motion = no animation,
   no WebGL = gradient background. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia('(pointer: coarse)').matches;
  var mobile = coarse || window.innerWidth < 760;
  var cfg = window.TSC_CONFIG || {};

  var yr = document.getElementById('year');
  if (yr) yr.textContent = String(new Date().getFullYear());

  /* ---------- 1. council state from config.js ---------- */
  var status = document.getElementById('council-status');
  var btn = document.getElementById('council-btn');
  if (cfg.COUNCIL_APPLICATIONS_OPEN && status && btn) {
    status.innerHTML = '<span class="dot"></span>Applications are open now.';
    btn.firstChild.nodeValue = 'Apply to the council';
  }

  /* ---------- 2. world ---------- */
  var world = null;
  function startWorld() {
    var canvas = document.getElementById('world');
    if (!canvas || !window.TSCWorld) { root.classList.add('no-webgl'); return; }
    try {
      var probe = document.createElement('canvas');
      if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('no webgl');
      world = window.TSCWorld.init(canvas, { mobile: mobile, reducedMotion: reduced });
    } catch (e) {
      root.classList.add('no-webgl');
      world = null;
    }
  }
  startWorld();

  var g = window.gsap;
  if (!g) { reveal(); return; }
  var ST = window.ScrollTrigger, Split = window.SplitText;
  g.registerPlugin(ST);
  if (Split) g.registerPlugin(Split);
  if (window.ScrambleTextPlugin) g.registerPlugin(window.ScrambleTextPlugin);

  // scroll -> camera, even with reduced motion (it just doesn't animate)
  if (world) {
    ST.create({
      trigger: document.body, start: 'top top', end: 'bottom bottom',
      onUpdate: function (self) { world.setProgress(self.progress); }
    });
  }

  if (reduced || !root.classList.contains('anim')) { reveal(); navBehaviour(); return; }

  function reveal() {
    root.classList.add('ready');
    document.querySelectorAll('[data-fade],[data-row],[data-campus],[data-split-hero],[data-split-lines]')
      .forEach(function (el) { el.style.opacity = 1; el.style.transform = 'none'; el.style.visibility = 'visible'; });
  }

  /* ---------- 3. text ---------- */
  function split(el, type) {
    if (!Split) return null;
    return new Split(el, { type: type, linesClass: 'split-line', mask: type.indexOf('lines') > -1 ? 'lines' : undefined });
  }

  document.fonts && document.fonts.ready ? document.fonts.ready.then(run) : run();

  function run() {
    root.classList.add('ready');

    // hero: characters rise out of their line masks
    var hero = document.querySelector('[data-split-hero]');
    var tl = g.timeline({ defaults: { ease: 'expo.out' }, delay: 0.15 });
    if (hero) {
      var hs = split(hero, 'lines,words,chars');
      if (hs) tl.from(hs.chars, { yPercent: 120, rotate: 6, duration: 1.5, stagger: 0.035 });
    }
    var heroEyebrow = document.querySelector('.hero .eyebrow');
    if (heroEyebrow && window.ScrambleTextPlugin) {
      var eyebrowText = heroEyebrow.textContent;
      heroEyebrow.textContent = ' ';
      tl.to(heroEyebrow, { duration: 1.6, scrambleText: { text: eyebrowText, chars: '01<>/{}#_', speed: 0.5 }, ease: 'none' }, 0.1);
    }
    tl.to('.hero [data-fade]', { opacity: 1, y: 0, duration: 1.2, stagger: 0.12 }, 0.7);

    // eyebrows outside the hero scramble in when they enter
    g.utils.toArray('.chapter .eyebrow').forEach(function (el) {
      var text = el.textContent;
      if (!window.ScrambleTextPlugin) return;
      g.to(el, {
        duration: 1.1, ease: 'none',
        scrambleText: { text: text, chars: 'upperCase', revealDelay: 0.2, speed: 0.6 },
        scrollTrigger: { trigger: el, start: 'top 85%', once: true }
      });
    });

    // statement: every word brightens as you scroll past it
    g.utils.toArray('[data-scrub-words]').forEach(function (el) {
      var s = split(el, 'words');
      if (!s) return;
      g.fromTo(s.words, { opacity: 0.14 }, {
        opacity: 1, ease: 'none', stagger: 0.12,
        scrollTrigger: { trigger: el, start: 'top 78%', end: 'bottom 42%', scrub: 0.6 }
      });
    });

    // headings: lines slide up out of masks
    g.utils.toArray('[data-split-lines]').forEach(function (el) {
      var s = split(el, 'lines');
      el.style.visibility = 'visible';
      if (!s) return;
      g.from(s.lines, {
        yPercent: 105, duration: 1.3, ease: 'expo.out', stagger: 0.12,
        scrollTrigger: { trigger: el, start: 'top 82%', once: true }
      });
    });

    // rows and fades
    g.utils.toArray('.chapter, .finale').forEach(function (sec) {
      var rows = sec.querySelectorAll('[data-row]');
      if (rows.length) g.to(rows, {
        opacity: 1, y: 0, duration: 1, ease: 'power3.out', stagger: 0.09,
        scrollTrigger: { trigger: rows[0], start: 'top 88%', once: true }
      });
      sec.querySelectorAll('[data-fade]').forEach(function (el) {
        g.to(el, { opacity: 1, y: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } });
      });
    });

    // universities: letters wave in, one name after another
    g.utils.toArray('[data-campus]').forEach(function (el, i) {
      var s = split(el, 'words,chars');
      g.set(el, { opacity: 1 });
      if (!s) return;
      g.from(s.chars, {
        opacity: 0, yPercent: 60, filter: 'blur(8px)', duration: 0.9, ease: 'power3.out', stagger: 0.018,
        scrollTrigger: { trigger: el, start: 'top 88%', once: true }
      });
    });

    // marquee: constant drift, sped up (and reversed) by scroll velocity
    var track = document.querySelector('.marquee .track');
    if (track) {
      var x = 0, dir = -1, base = mobile ? 0.6 : 0.9, boost = 0;
      ST.create({ onUpdate: function (self) { var v = self.getVelocity(); dir = v < 0 ? 1 : -1; boost = Math.min(Math.abs(v) / 120, 14); } });
      g.ticker.add(function () {
        var w = track.scrollWidth / 2;
        x += dir * (base + boost); boost *= 0.92;
        if (x <= -w) x += w; if (x > 0) x -= w;
        g.set(track, { x: x });
      });
    }

    ST.refresh();
  }

  /* ---------- 4. chrome ---------- */
  function navBehaviour() {
    var nav = document.getElementById('nav'), last = 0;
    if (!nav) return;
    window.addEventListener('scroll', function () {
      var y = window.scrollY;
      nav.classList.toggle('scrolled', y > 40);
      nav.classList.toggle('hide', y > last && y > 300);
      last = y;
    }, { passive: true });
  }
  navBehaviour();

  if (!coarse) {
    // magnetic buttons
    g.utils.toArray('.magnetic').forEach(function (el) {
      var qx = g.quickTo(el, 'x', { duration: 0.6, ease: 'elastic.out(1, .4)' });
      var qy = g.quickTo(el, 'y', { duration: 0.6, ease: 'elastic.out(1, .4)' });
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        qx((e.clientX - r.left - r.width / 2) * 0.25); qy((e.clientY - r.top - r.height / 2) * 0.35);
      });
      el.addEventListener('pointerleave', function () { qx(0); qy(0); });
    });

    // cursor
    var cur = document.querySelector('.cursor');
    if (cur) {
      var cx = g.quickTo(cur, 'x', { duration: 0.35, ease: 'power3' });
      var cy = g.quickTo(cur, 'y', { duration: 0.35, ease: 'power3' });
      window.addEventListener('pointermove', function (e) { cur.classList.add('on'); cx(e.clientX); cy(e.clientY); }, { passive: true });
      document.addEventListener('pointerleave', function () { cur.classList.remove('on'); });
      document.querySelectorAll('a, button, summary').forEach(function (el) {
        el.addEventListener('pointerenter', function () { cur.classList.add('big'); });
        el.addEventListener('pointerleave', function () { cur.classList.remove('big'); });
      });
    }
  }
})();
