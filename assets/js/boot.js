/* Runs in <head> before first paint: marks JS, motion and first-visit intro on <html>. */
  (function (d) {
    d.classList.remove('no-js'); d.classList.add('js');
    var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!still) d.classList.add('anim');
    var seen = false; try { seen = sessionStorage.getItem('tsc.intro') === '1'; } catch (e) {}
    if (!still && !seen) d.classList.add('intro-on');
  })(document.documentElement);
