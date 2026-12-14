/* programme.html */
  /* Council applications open and close from config.js (same flag as council.html). */
  (function () {
    var cfg = window.TSC_CONFIG || {};
    if (cfg.COUNCIL_APPLICATIONS_OPEN) return;
    var copy = document.getElementById('join-council-copy');
    if (copy) copy.textContent = 'Opening very soon. Stay tuned. Three working teams (Tech, Marketing and Operations) plus board seats ' +
      'for the partner campuses. Join the club first: registered members hear the date first.';
    var note = document.getElementById('join-note');
    if (note) note.textContent = 'Registration is open now. Council applications open very soon. Stay tuned.';
    var cta = document.getElementById('join-council-cta');
    if (cta) cta.textContent = 'Learn more →';
  })();
