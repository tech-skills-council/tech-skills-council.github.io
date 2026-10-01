/* programme.html */
  /* Council applications open and close from config.js (same flag as council.html). */
  (function () {
    var cfg = window.TSC_CONFIG || {};
    if (cfg.COUNCIL_APPLICATIONS_OPEN) return;
    var copy = document.getElementById('join-council-copy');
    if (copy) copy.textContent = 'Opening soon. Three working teams (Tech, Marketing and Operations) plus board seats ' +
      'for the partner campuses. Seats open once the founding cohort has formed; join the club first.';
    var cta = document.getElementById('join-council-cta');
    if (cta) cta.textContent = 'Learn more →';
  })();
