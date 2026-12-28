/* Funnel Test 1 client. Idle unless the sandbox white-label bootstrap // pragma: allowlist secret
   or a sticky arm cookie is present. Booking pages use the cookie. */
(function () {
  'use strict';

  function cookie(name) {
    var parts = String(document.cookie || '').split(';');
    for (var i = 0; i < parts.length; i++) {
      var row = parts[i].trim();
      if (row.indexOf(name + '=') === 0) {
        try { return decodeURIComponent(row.slice(name.length + 1)); } catch (e) { return row.slice(name.length + 1); }
      }
    }
    return '';
  }

  var F = window.SCOPIFY_FUNNEL;
  var arm = (F && F.arm) || cookie('sft1_arm');
  if (arm !== 'control' && arm !== 'challenger') return;

  function post(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body || {}),
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); });
  }

  window.ScopifyFunnel = {
    arm: arm,
    qa: !!(F && F.qa) || cookie('sft1_qa') === '1',
    config: (F && F.armConfig) || {},
    track: function (event) {
      return post('/funnel/event', { event: event }).catch(function () {});
    },
    submitLead: function (lead) {
      return post('/funnel/lead', lead);
    },
  };

  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest && ev.target.closest('[data-funnel-book], #book-slot, button, a');
    if (!t) return;
    var label = String(t.textContent || t.getAttribute('aria-label') || '').toLowerCase();
    if (t.getAttribute('data-funnel-book') || /book (the )?consultation|confirm booking|hold your consultation|place \$199 hold/.test(label)) { // pragma: allowlist secret
      window.ScopifyFunnel.track('call_booked');
    }
  }, true);
})();
