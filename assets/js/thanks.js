/* thanks.html: personalises the confirmation. The email comes from sessionStorage,
   never the URL, so it does not sit in history or leak through the referrer. */
  (function () {
    var params = new URLSearchParams(window.location.search);
    var kind = params.get('for') === 'council' ? 'council' : 'launch';
    var email = '';
    try { email = (sessionStorage.getItem('tsc.thanks.email') || '').slice(0, 160); sessionStorage.removeItem('tsc.thanks.email'); } catch (e) {}
    var dup = params.get('dup') === '1';

    var titleEl = document.getElementById('thanks-title');
    var ledeEl = document.getElementById('thanks-lede');
    var noteEl = document.getElementById('thanks-note');
    var tagEl = document.getElementById('thanks-tag');
    var nextHead = document.getElementById('next-head');

    if (dup) {
      titleEl.textContent = 'Already on the list.';
      ledeEl.textContent = 'That email address is already registered. Nothing more to do.';
      tagEl.textContent = 'Already registered';
    } else if (kind === 'council') {
      titleEl.textContent = 'Thanks for applying.';
      ledeEl.textContent = 'Your council application has been received' +
        (email ? ' for ' + email : '') + '. The board reads every written answer before the next round.';
      nextHead.textContent = 'While the board reads your application';
    } else {
      titleEl.textContent = "You're in.";
      ledeEl.textContent = 'Your registration is in' + (email ? ', ' + email : '') +
        ". You'll be added to the members group, where every workshop and build night is announced first.";
      tagEl.textContent = 'Registered';
      nextHead.textContent = 'What happens next';
      if (noteEl) noteEl.textContent = 'Nothing to prepare, nothing to install.';
    }
  })();
