/* Tech & Skills Council · homepage behaviour (v2)
   Every animation here has a job:
   - intro: brand mark draws in while fonts and the world load, then lifts away
   - hero: letters rise once, then lean toward the pointer (the page answers you)
   - chapter HUD + ghost words: tell you where you are in the walk
   - word reveals and scrubbed statement: pace reading, one idea at a time
   - pinned pan (programme) and card stack (membership): show sets as sets
   - handoff blur: the previous chapter recedes as the next arrives
   - ripples: the world reacts to the pointer, clicks, and code symbols landing on the water
   No JS: static page. Reduced motion: no animation, no pinning, still world. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia('(pointer: coarse)').matches;
  var mobile = coarse || window.innerWidth < 760;
  var cfg = window.TSC_CONFIG || {};

  var yr = document.getElementById('year');
  if (yr) yr.textContent = String(new Date().getFullYear());

  /* council state from config.js */
  var status = document.getElementById('council-status'), cbtn = document.getElementById('council-btn');
  if (cfg.COUNCIL_APPLICATIONS_OPEN && status && cbtn) {
    status.innerHTML = '<span class="dot"></span>Applications are open now. Every member can apply.';
    cbtn.firstChild.nodeValue = 'Apply to the council';
  }

  /* world */
  var world = null;
  (function () {
    var canvas = document.getElementById('world');
    if (!canvas || !window.TSCWorld) { root.classList.add('no-webgl'); return; }
    try {
      var probe = document.createElement('canvas');
      if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('no webgl');
      world = window.TSCWorld.init(canvas, { mobile: mobile, reducedMotion: reduced });
    } catch (e) { root.classList.add('no-webgl'); world = null; }
  })();

  var g = window.gsap;
  function revealAll() {
    root.classList.add('ready'); root.classList.remove('intro-on');
    document.querySelectorAll('[data-fade],[data-row],[data-campus]').forEach(function (el) { el.style.opacity = 1; el.style.transform = 'none'; });
  }
  if (!g) { revealAll(); return; }

  var ST = window.ScrollTrigger, Split = window.SplitText, Scramble = window.ScrambleTextPlugin;
  g.registerPlugin(ST); if (Split) g.registerPlugin(Split); if (Scramble) g.registerPlugin(Scramble);

  if (world) ST.create({ trigger: document.body, start: 'top top', end: 'bottom bottom', onUpdate: function (s) { world.setProgress(s.progress); } });

  navBehaviour();
  if (reduced || !root.classList.contains('anim')) { revealAll(); return; }

  function split(el, type) {
    if (!Split) return null;
    return new Split(el, { type: type, linesClass: 'split-line', wordsClass: 'word', charsClass: 'char', mask: type.indexOf('lines') > -1 ? 'lines' : undefined });
  }

  var fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  var timeout = new Promise(function (res) { setTimeout(res, 2600); });
  Promise.race([fontsReady, timeout]).then(function () { build(); intro(); });

  /* ---------------- intro ---------------- */
  function intro() {
    var el = document.getElementById('intro');
    if (!root.classList.contains('intro-on') || !el) { heroIn(0.1); return; }
    try { sessionStorage.setItem('tsc.intro', '1'); } catch (e) {}
    var n = document.getElementById('intro-n'), counter = { v: 0 };
    var tl = g.timeline({ defaults: { ease: 'expo.out' } });
    tl.to(el.querySelectorAll('path'), { strokeDashoffset: 0, duration: 1.1, ease: 'power3.inOut', stagger: 0.12 })
      .fromTo(el.querySelectorAll('rect'), { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, transformOrigin: '0% 50%', duration: 0.7, stagger: 0.09 }, 0.55)
      .from('.intro-name', { opacity: 0, duration: 0.6 }, 0.3)
      .to('.intro-name', { duration: 1, scrambleText: { text: 'Tech & Skills Council', chars: '01/{}#_=+', speed: 0.6 }, ease: 'none' }, 0.3)
      .to(counter, { v: 100, duration: 1.6, ease: 'power2.inOut', onUpdate: function () { n.textContent = String(Math.round(counter.v)).padStart(2, '0'); } }, 0)
      .to(el, { clipPath: 'inset(0 0 100% 0)', duration: 1.1, ease: 'expo.inOut' }, '+=0.15')
      .add(function () {
        root.classList.remove('intro-on'); el.remove(); ST.refresh();
        if (world) world.pulse(0.5, 0.45, 2.4);
      }, '-=0.35')
      .add(function () { heroIn(0); }, '-=0.6');
    // never let a slow device hold the page behind the intro
    setTimeout(function () { if (tl.progress() < 1) tl.progress(1); }, 6000);
  }

  /* ---------------- build all scroll animation ---------------- */
  var heroChars = [], learnChars = [], buildChars = [], buildText = [];
  var CODE = '{}/=;01#$|[]*+';
  function build() {
    root.classList.add('ready');

    // pins first, so every trigger below them is measured after their scroll length exists
    // programme: pinned horizontal pan
    var pan = document.querySelector('.pan'), track = document.querySelector('.pan-track');
    if (pan && track) {
      var dist = function () { return Math.max(0, track.scrollWidth - window.innerWidth); };
      var panTween = g.to(track, { x: function () { return -dist(); }, ease: 'none',
        scrollTrigger: { trigger: pan, start: 'top top', end: function () { return '+=' + dist(); }, pin: true, scrub: 1, invalidateOnRefresh: true, anticipatePin: 1 } });
      g.utils.toArray('.panel').forEach(function (p) {
        var num = p.querySelector('.num');
        if (num) g.fromTo(num, { xPercent: 45 }, { xPercent: -15, ease: 'none',
          scrollTrigger: { trigger: p, containerAnimation: panTween, start: 'left right', end: 'right left', scrub: true } });
        g.from(p, { opacity: 0.25, scale: 0.94, ease: 'none',
          scrollTrigger: { trigger: p, containerAnimation: panTween, start: 'left 105%', end: 'left 60%', scrub: true } });
      });
    }

    // membership: cards stack with CSS sticky. Each one lights up as it arrives;
    // the ones underneath recede gently (no filters, so nothing turns black or clips).
    var cards = g.utils.toArray('.tier'), stickTop = function (i) { return 100 + i * 28; };
    cards.forEach(function (card, i) {
      card.style.setProperty('--i', i);
      g.fromTo(card, { '--lit': 0 }, { '--lit': 1, ease: 'none',
        scrollTrigger: { trigger: card, start: 'top 88%', end: function () { return 'top ' + (stickTop(i) + 60) + 'px'; }, scrub: true } });
      if (i < cards.length - 1) g.to(card, { scale: 0.955, '--dim': 1, ease: 'none',
        scrollTrigger: { trigger: cards[i + 1], start: 'top 75%', end: function () { return 'top ' + stickTop(i + 1) + 'px'; }, scrub: true } });
    });

    // hero split (animated in heroIn)
    var hero = document.querySelector('[data-split-hero]');
    // no line masks here: the italic g and y must never be clipped
    if (hero) {
      var hs = split(hero, 'words,chars');
      if (hs) {
        heroChars = hs.chars;
        learnChars = heroChars.filter(function (c) { return !c.closest('em'); });
        buildChars = heroChars.filter(function (c) { return !!c.closest('em'); });
        g.set(learnChars, { opacity: 0, yPercent: 45, rotationX: -100, filter: 'blur(14px)', transformOrigin: '50% 100%', transformPerspective: 700 });
        buildText = buildChars.map(function (c) { return c.textContent; });
        buildChars.forEach(function (c) { c.style.width = c.offsetWidth + 'px'; c.style.textAlign = 'center'; });
        g.set(buildChars, { opacity: 0, filter: 'blur(6px)' });
      }
    }
    g.set('.hero [data-fade], .hero .eyebrow', { opacity: 0, y: 24 });

    // ghost words drift against the scroll
    g.utils.toArray('.ghost').forEach(function (el) {
      g.fromTo(el, { y: 140 }, { y: -140, ease: 'none', scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
    });

    // headings: word by word out of their line masks, de-blurring
    g.utils.toArray('[data-split-words]').forEach(function (el) {
      var s = split(el, 'lines,words');
      if (!s) return;
      g.from(s.words, {
        yPercent: 100, opacity: 0, filter: 'blur(10px)', duration: 1.25, ease: 'expo.out', stagger: 0.07,
        scrollTrigger: { trigger: el, start: 'top 82%', once: true },
        onComplete: function () { g.set(s.words, { clearProps: 'filter' }); }
      });
    });

    // statement: each word brightens and sharpens as you read past it
    g.utils.toArray('[data-scrub-words]').forEach(function (el) {
      var s = split(el, 'words'); if (!s) return;
      g.fromTo(s.words, { opacity: 0.1 }, {
        opacity: 1, ease: 'none', stagger: 0.12,
        scrollTrigger: { trigger: el, start: 'top 80%', end: 'bottom 40%', scrub: 0.6 }
      });
    });

    // generic rows + fades
    ST.batch('[data-row]', { start: 'top 90%', once: true, onEnter: function (b) { g.to(b, { opacity: 1, y: 0, duration: 1, ease: 'power3.out', stagger: 0.09 }); } });
    g.utils.toArray('[data-fade]').forEach(function (el) {
      if (el.closest('.hero')) return;
      g.to(el, { opacity: 1, y: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%', once: true } });
    });

    // chapter handoff: what you've read recedes and blurs as the next chapter takes over
    g.utils.toArray('.why .inner, .campuses-sec .inner, .council-sec .inner, .proof-sec .inner, .join-sec .inner').forEach(function (el) {
      g.to(el, { opacity: 0.3, filter: 'blur(4px)', y: -30, ease: 'none',
        scrollTrigger: { trigger: el.parentElement, start: 'bottom 22%', end: 'bottom -10%', scrub: true,
          onLeaveBack: function () { g.set(el, { clearProps: 'filter,opacity,transform' }); } } });
    });

    // universities: names ripple in letter by letter; lines skew with scroll speed
    g.utils.toArray('[data-campus]').forEach(function (el) {
      var s = split(el, 'words,chars'); g.set(el, { opacity: 1 }); if (!s) return;
      g.from(s.chars, { opacity: 0, yPercent: 70, filter: 'blur(8px)', duration: 0.9, ease: 'power3.out', stagger: 0.016,
        scrollTrigger: { trigger: el, start: 'top 90%', once: true },
        onComplete: function () { g.set(s.chars, { clearProps: 'filter' }); } });
    });
    var skewTo = g.quickTo('.campuses', 'skewY', { duration: 0.6, ease: 'power3' });
    ST.create({ trigger: '.campuses', start: 'top bottom', end: 'bottom top',
      onUpdate: function (s) { skewTo(g.utils.clamp(-5, 5, s.getVelocity() / -380)); }, onLeave: function () { skewTo(0); }, onLeaveBack: function () { skewTo(0); } });

    // counts: numbers count up (zeros count down to nothing)
    g.utils.toArray('[data-count]').forEach(function (el) {
      var to = +el.getAttribute('data-count'), o = { v: to === 0 ? 9 : 0 };
      el.textContent = String(o.v);
      g.to(o, { v: to, duration: 1.6, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        onUpdate: function () { el.textContent = String(Math.round(o.v)); } });
    });

    // council rows slide in from the left
    g.from('.teams li', { x: -80, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.12,
      scrollTrigger: { trigger: '.teams', start: 'top 85%', once: true } });

    // how to join: the line draws as you read the steps
    var path = document.querySelector('.steps-line path');
    if (path) g.fromTo(path, { strokeDasharray: 600, strokeDashoffset: 600 }, { strokeDashoffset: 0, ease: 'none',
      scrollTrigger: { trigger: '.steps', start: 'top 75%', end: 'bottom 55%', scrub: true } });

    // foreground depth: marks travel faster than the page, like layers nearer the camera
    g.utils.toArray('.fg').forEach(function (el, i) {
      g.fromTo(el, { yPercent: 40 }, { yPercent: -80 - (i % 3) * 20, rotate: (i % 2 ? -1 : 1) * 12, ease: 'none',
        scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
    });

    // manifesto: each line steps forward out of the dark as you reach it
    g.utils.toArray('[data-mline]').forEach(function (el, i) {
      g.fromTo(el, { opacity: 0.1, x: i % 2 ? 40 : -40 }, { opacity: 1, x: 0, ease: 'none',
        scrollTrigger: { trigger: el, start: 'top 88%', end: 'top 55%', scrub: true } });
    });

    // HUD: chapter number + label (scrambles on change) and overall progress
    var hn = document.getElementById('hud-n'), hl = document.getElementById('hud-l'), hb = document.getElementById('hud-bar');
    g.utils.toArray('[data-chapter]').forEach(function (sec) {
      ST.create({ trigger: sec, start: 'top 55%', end: 'bottom 55%', onToggle: function (s) {
        if (!s.isActive || !hn) return;
        hn.textContent = sec.getAttribute('data-chapter');
        document.querySelectorAll('.rail a').forEach(function (r) { r.classList.toggle('on', r.getAttribute('data-rail') === sec.getAttribute('data-chapter')); });
        if (Scramble) g.to(hl, { duration: 0.7, scrambleText: { text: sec.getAttribute('data-label'), chars: 'upperCase', speed: 0.7 } });
        else hl.textContent = sec.getAttribute('data-label');
      } });
    });
    if (hb) ST.create({ start: 0, end: 'max', onUpdate: function (s) { g.set(hb, { scaleX: s.progress }); } });

    // marquee: drifts, and scroll speed throws it (and reverses it)
    var mt = document.querySelector('.marquee .track');
    if (mt) {
      var x = 0, dir = -1, boost = 0, base = mobile ? 0.6 : 0.9;
      ST.create({ onUpdate: function (s) { var v = s.getVelocity(); dir = v < 0 ? 1 : -1; boost = Math.min(Math.abs(v) / 110, 16); } });
      g.ticker.add(function () {
        var w = mt.scrollWidth / 2; x += dir * (base + boost); boost *= 0.92;
        if (x <= -w) x += w; if (x > 0) x -= w; g.set(mt, { x: x });
      });
    }

    // hover scramble on nav links and team names
    if (Scramble && !coarse) g.utils.toArray('[data-hover-scramble]').forEach(function (el) {
      var t = el.textContent;
      el.addEventListener('pointerenter', function () { g.to(el, { duration: 0.55, scrambleText: { text: t, chars: 'upperAndLowerCase', speed: 0.8 }, overwrite: true }); });
    });

    ST.sort(); ST.refresh();
  }

  /* ---------------- hero entrance + pointer lean ---------------- */
  function heroIn(delay) {
    var tl = g.timeline({ delay: delay, defaults: { ease: 'expo.out' } });
    var eb = document.querySelector('.hero .eyebrow');
    if (eb) {
      var t = eb.textContent;
      tl.to(eb, { opacity: 1, y: 0, duration: 0.8 }, 0);
      if (Scramble) tl.to(eb, { duration: 1.3, scrambleText: { text: t, chars: '01/{}#_=+', speed: 0.5 }, ease: 'none' }, 0);
    }
    // 1. "Learn by" flips up out of the water, letter by letter, coming into focus
    if (learnChars.length) tl.to(learnChars, { opacity: 1, yPercent: 0, rotationX: 0, filter: 'blur(0px)', duration: 1.5, stagger: 0.055,
      onComplete: function () { g.set(learnChars, { clearProps: 'filter,transformPerspective' }); } }, 0.05);
    // 2. "building." arrives as code and compiles into letters, one character at a time
    var start = 0.55;
    buildChars.forEach(function (c, i) {
      c.textContent = CODE.charAt(Math.floor(Math.random() * CODE.length));
      tl.to(c, { opacity: 1, filter: 'blur(0px)', duration: 0.35, ease: 'power2.out' }, start + i * 0.07);
      if (Scramble) tl.to(c, { duration: 0.75, ease: 'none', scrambleText: { text: buildText[i], chars: CODE, speed: 1 } }, start + i * 0.07);
      else tl.add(function () { c.textContent = buildText[i]; }, start + i * 0.07 + 0.5);
    });
    var landed = start + buildChars.length * 0.07 + 0.75;
    // 3. once it compiles, light runs through it and the water answers
    tl.add(function () {
      buildChars.forEach(function (c, i) { c.textContent = buildText[i]; c.style.width = ''; c.style.textAlign = ''; });
      // a leftover filter makes Chrome clip glyphs to their box, cutting the tails of g and y
      g.set(heroChars, { clearProps: 'filter' });
      var em = document.querySelector('.hero h1 em');
      if (world && em) { var r = em.getBoundingClientRect(); world.pulse((r.left + r.width / 2) / window.innerWidth, 1 - (r.top + r.height * 0.7) / window.innerHeight, 2.2); }
    }, landed);
    tl.add(shimmer, landed);
    tl.to('.hero [data-fade]', { opacity: 1, y: 0, duration: 1.2, stagger: 0.12 }, 0.6);
    tl.add(lean, landed + 0.2);
  }

  // a band of light that runs through "building." now and then
  function shimmer() {
    if (!buildChars.length) return;
    var sweep = g.timeline({ repeat: -1, repeatDelay: 6.5 });
    sweep.to(buildChars, { color: '#fff3c4', textShadow: '0 0 26px rgba(255,198,39,.95), 0 0 2px rgba(255,255,255,.8)', duration: 0.28, ease: 'power2.in', stagger: 0.055 })
         .to(buildChars, { color: '#ffc627', textShadow: '0 0 0 rgba(255,198,39,0)', duration: 0.6, ease: 'power2.out', stagger: 0.055 }, 0.28);
  }

  function lean() {
    if (coarse || !heroChars.length) return;
    var hero = document.querySelector('.hero'), rects = [];
    var ys = heroChars.map(function (c) { return g.quickTo(c, 'y', { duration: 0.7, ease: 'power3' }); });
    var measure = function () { rects = heroChars.map(function (c) { var r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2 + window.scrollY]; }); };
    measure(); window.addEventListener('resize', measure);
    hero.addEventListener('pointermove', function (e) {
      var px = e.clientX, py = e.clientY + window.scrollY;
      rects.forEach(function (r, i) {
        var d = Math.hypot(px - r[0], py - r[1]), k = Math.max(0, 1 - d / 220);
        ys[i](-k * k * 26);
        if (!heroChars[i].closest('em')) heroChars[i].style.color = k > 0.55 ? 'var(--gold)' : '';
      });
    });
    hero.addEventListener('pointerleave', function () { ys.forEach(function (q) { q(0); }); heroChars.forEach(function (c) { c.style.color = ''; }); });
  }

  /* ---------------- chrome ---------------- */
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

  if (!coarse) {
    g.utils.toArray('.magnetic').forEach(function (el) {
      var qx = g.quickTo(el, 'x', { duration: 0.7, ease: 'elastic.out(1, .4)' }), qy = g.quickTo(el, 'y', { duration: 0.7, ease: 'elastic.out(1, .4)' });
      el.addEventListener('pointermove', function (e) { var r = el.getBoundingClientRect(); qx((e.clientX - r.left - r.width / 2) * 0.28); qy((e.clientY - r.top - r.height / 2) * 0.4); });
      el.addEventListener('pointerleave', function () { qx(0); qy(0); });
    });
    var cur = document.querySelector('.cursor');
    if (cur) {
      var cx = g.quickTo(cur, 'x', { duration: 0.3, ease: 'power3' }), cy = g.quickTo(cur, 'y', { duration: 0.3, ease: 'power3' });
      window.addEventListener('pointermove', function (e) { cur.classList.add('on'); cx(e.clientX); cy(e.clientY); }, { passive: true });
      document.addEventListener('pointerleave', function () { cur.classList.remove('on'); });
      document.querySelectorAll('a, button, summary, .teams li').forEach(function (el) {
        el.addEventListener('pointerenter', function () { cur.classList.add('big'); });
        el.addEventListener('pointerleave', function () { cur.classList.remove('big'); });
      });
    }
  }
})();
