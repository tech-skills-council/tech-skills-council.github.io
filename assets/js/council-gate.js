/* council.html: shows the "opening soon" panel instead of the form while closed. */
  /* Council applications are opened and closed from config.js. Doing it here
     rather than by deleting the form means reopening is a one-line change and
     the form cannot drift out of date while it is hidden. */
  (function () {
    var cfg = window.TSC_CONFIG || {};
    if (cfg.COUNCIL_APPLICATIONS_OPEN) return;

    var form = document.getElementById('council-form');
    var closed = document.getElementById('council-closed');
    if (closed) closed.hidden = false;
    if (form) {
      form.hidden = true;
      /* A hidden required field can block submission and confuses screen
         readers, so clear the attribute while the form is out of use. */
      form.querySelectorAll('[required]').forEach(function (el) { el.required = false; });
    }
    var intro = document.querySelector('.form-intro');
    if (intro) intro.hidden = true;
    var note = document.getElementById('council-note');
    if (note) note.textContent = 'Applications open soon · the date is announced in the group';
  })();
