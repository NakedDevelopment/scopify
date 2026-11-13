/* ══════════════════════════════════════════════════════════════
   LIGHT-MODAL.JS — "How did your consultation go?" (3 Nov 2026)
   ══════════════════════════════════════════════════════════════
   Homeowner site (calculator-site). One modal, opened from two places:
     room.html   on the way out of the call
     qpo.html    for any held consultation still waiting on an answer
                 (a homeowner who closed the tab, or came from the
                 reminder email)

   It authenticates with the room key (k, p) — see set-light.js — so it
   works whether or not the homeowner has a myScopify session.

   ScopifyLight.open({ apiBase, k, p, onDone })
     Asks set-light.js first. Nothing is shown when the consultation is
     not eligible or already answered: onDone(null) fires straight away.
     onDone(light) fires after an answer. There is no "answer later".

   Self-contained: its own styles under .sl-, no dependency on either
   page's CSS.
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var REASONS = {
    yellow: [
      ['scope-cost',  'A clearer picture of our full scope and cost before the consultation'],
      ['site-zoning', "Knowing our site’s limits and zoning rules before the consultation"],
      ['timeline',    'Knowing how long it takes and how it fits our life before the consultation'],
      ['other',       'Something else'],
    ],
    red: [
      ['out-of-reach',     'The project is out of reach for us right now'],
      ['not-fit',          'The architect wasn’t the right fit'],
      ['other',            'Something else'],
    ],
  };
  var FOLLOW_UP = {
    yellow: 'Thanks for being straight with us. What would bring your answer to 8 or more?',
    red: 'Oof, not quite what you hoped. What happened?',
  };

  var CSS = '' +
    '.sl-back{position:fixed;inset:0;background:rgba(15,30,22,.62);z-index:9999;display:flex;align-items:center;justify-content:center;padding:18px;}' +
    '.sl-card{background:#fff;border-radius:14px;max-width:520px;width:100%;padding:28px 26px 22px;box-shadow:0 18px 60px rgba(0,0,0,.28);color:#17241D;font-family:inherit;max-height:calc(100vh - 36px);overflow:auto;}' +
    '.sl-card h2{font-size:21px;line-height:1.25;margin:0 0 10px;color:#1B3B2C;text-wrap:balance;}' +
    '.sl-card p{font-size:15px;line-height:1.55;margin:0 0 14px;}' +
    '.sl-scale{display:grid;grid-template-columns:repeat(10,1fr);gap:6px;margin:16px 0 6px;}' +
    '.sl-n{border:1px solid #C8D8CD;background:#fff;border-radius:8px;padding:11px 0;font:inherit;font-size:15px;font-weight:700;color:#1B3B2C;cursor:pointer;}' +
    '.sl-n:hover{border-color:#3E8E68;}' +
    '.sl-n.on{background:#1B3B2C;border-color:#1B3B2C;color:#fff;}' +
    '.sl-ends{display:flex;justify-content:space-between;font-size:12px;color:#63756B;margin-bottom:18px;}' +
    '.sl-opt{display:flex;gap:10px;align-items:flex-start;border:1px solid #DFE7E1;border-radius:8px;padding:11px 12px;margin-bottom:8px;cursor:pointer;font-size:14px;line-height:1.45;}' +
    '.sl-opt input{margin-top:3px;accent-color:#1B3B2C;}' +
    '.sl-opt.on{border-color:#1B3B2C;background:#EAF3ED;}' +
    '.sl-note{width:100%;box-sizing:border-box;border:1px solid #C8D8CD;border-radius:8px;padding:10px 12px;font:inherit;font-size:14px;min-height:76px;margin:4px 0 12px;resize:vertical;}' +
    '.sl-row{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-top:6px;flex-wrap:wrap;}' +
    '.sl-go{background:#1B3B2C;color:#fff;border:0;border-radius:8px;padding:12px 22px;font:inherit;font-size:15px;font-weight:700;cursor:pointer;}' +
    '.sl-go:disabled{opacity:.4;cursor:default;}' +
    '.sl-link{background:none;border:0;padding:0;font:inherit;font-size:13px;color:#63756B;text-decoration:underline;cursor:pointer;}' +
    '.sl-err{color:#8A6B1E;font-size:13px;margin:8px 0 0;}' +
    '@media (max-width:420px){.sl-scale{grid-template-columns:repeat(5,1fr);}}';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function lightOf(n) { return n >= 8 ? 'green' : n >= 4 ? 'yellow' : 'red'; }

  function open(opts) {
    var api = opts.apiBase;
    var k = opts.k, p = opts.p;
    var done = typeof opts.onDone === 'function' ? opts.onDone : function () {};
    if (!api || !k || !p) { done(null); return; }

    fetch(api + '/set-light?k=' + encodeURIComponent(k) + '&p=' + encodeURIComponent(p))
      .then(function (r) { return r.json(); })
      .then(function (s) {
        if (!s || !s.success || !s.eligible || s.answered) { done(null); return; }
        show(s);
      })
      .catch(function () { done(null); });

    function show(s) {
      if (!document.getElementById('sl-css')) {
        var st = document.createElement('style');
        st.id = 'sl-css';
        st.textContent = CSS;
        document.head.appendChild(st);
      }
      var who = s.architectName || s.architectFirm || 'this architect';
      var back = document.createElement('div');
      back.className = 'sl-back';
      back.setAttribute('role', 'dialog');
      back.setAttribute('aria-modal', 'true');
      var card = document.createElement('div');
      card.className = 'sl-card';
      back.appendChild(card);
      document.body.appendChild(back);

      var score = null;
      var reason = '';
      var note = '';

      function close(light) {
        if (back.parentNode) back.parentNode.removeChild(back);
        done(light);
      }

      function stepScore() {
        var nums = '';
        for (var i = 1; i <= 10; i++) {
          nums += '<button type="button" class="sl-n' + (score === i ? ' on' : '') + '" data-n="' + i + '">' + i + '</button>';
        }
        card.innerHTML =
          '<h2 id="sl-t">How did your consultation go?</h2>' +
          // Not "hire" (Mike, 4 Nov 2026): the homeowner hasn't seen a fee yet.
          '<p>Considering your options and your situation, how ready are you to take the next step with <strong>' + esc(who) + '</strong>?</p>' +
          '<div class="sl-scale">' + nums + '</div>' +
          '<div class="sl-ends"><span>Not ready</span><span>Very ready</span></div>' +
          // No "answer later" (Mike, 4 Nov 2026): the chief decision-maker is
          // on the call, so the answer is asked for while it's fresh. Closing
          // the tab is still possible; the reminder and the 24-hour yellow
          // catch that.
          '<div class="sl-row" style="justify-content:flex-end">' +
            '<button type="button" class="sl-go" data-next' + (score ? '' : ' disabled') + '>Continue</button>' +
          '</div><div class="sl-err" id="sl-err"></div>';
        back.setAttribute('aria-labelledby', 'sl-t');
        Array.prototype.forEach.call(card.querySelectorAll('.sl-n'), function (b) {
          b.onclick = function () { score = Number(b.getAttribute('data-n')); stepScore(); };
        });
        card.querySelector('[data-next]').onclick = function () {
          if (!score) return;
          if (lightOf(score) === 'green') submit(); else { reason = ''; note = ''; stepReason(); }
        };
      }

      function stepReason() {
        var light = lightOf(score);
        var opts = REASONS[light].map(function (r) {
          var on = reason === r[0];
          return '<label class="sl-opt' + (on ? ' on' : '') + '"><input type="radio" name="sl-r" value="' + r[0] + '"' + (on ? ' checked' : '') + '><span>' + esc(r[1]) + '</span></label>';
        }).join('');
        var needNote = reason === 'other';
        card.innerHTML =
          '<h2 id="sl-t">' + esc(FOLLOW_UP[light]) + '</h2>' +
          opts +
          (reason
            ? '<textarea class="sl-note" maxlength="600" placeholder="' + (needNote ? 'Tell us a little more' : 'Anything to add? (optional)') + '">' + esc(note) + '</textarea>'
            : '') +
          '<div class="sl-row">' +
            '<button type="button" class="sl-link" data-back>← Back</button>' +
            '<button type="button" class="sl-go" data-send' + (reason && (!needNote || note.trim()) ? '' : ' disabled') + '>Send</button>' +
          '</div><div class="sl-err" id="sl-err"></div>';
        Array.prototype.forEach.call(card.querySelectorAll('input[name="sl-r"]'), function (r) {
          r.onchange = function () { reason = r.value; stepReason(); var t = card.querySelector('.sl-note'); if (t) t.focus(); };
        });
        var ta = card.querySelector('.sl-note');
        if (ta) ta.oninput = function () {
          note = ta.value;
          var go = card.querySelector('[data-send]');
          if (go) go.disabled = !(reason && (reason !== 'other' || note.trim()));
        };
        card.querySelector('[data-back]').onclick = stepScore;
        card.querySelector('[data-send]').onclick = submit;
      }

      function submit() {
        var btn = card.querySelector('.sl-go');
        if (btn) btn.disabled = true;
        fetch(api + '/set-light', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ k: k, p: p, score: score, reason: reason, note: note }),
        })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (!d || !d.success) throw new Error((d && d.error) || '');
            thanks(d.light);
          })
          .catch(function (e) {
            var err = card.querySelector('#sl-err');
            if (err) err.textContent = (e && e.message) || 'We couldn’t save your answer. Please try again.';
            if (btn) btn.disabled = false;
          });
      }

      function thanks(light) {
        var body = light === 'green'
          ? who + ' will now prepare your draft agreement. You’ll find it on your QPO page when it’s ready.'
          : light === 'yellow'
            ? 'We’ve shared what you told us with ' + who + '. If they go ahead, your draft agreement will arrive on your QPO page.'
            : 'We’ve let ' + who + ' know. Nothing is owed, and your project outline is still yours to take wherever you like.';
        card.innerHTML =
          '<h2 id="sl-t">Thank you</h2>' +
          '<p>' + esc(body) + '</p>' +
          '<div class="sl-row" style="justify-content:flex-end"><button type="button" class="sl-go" data-ok>Continue</button></div>';
        card.querySelector('[data-ok]').onclick = function () { close(light); };
      }

      stepScore();
    }
  }

  // The room key lives inside the roomUrl get-consultation-status returns
  // (room.html?k=…&p=…). qpo.html passes that URL straight in.
  function keysFromRoomUrl(url) {
    try {
      var u = new URL(url, location.origin);
      return { k: u.searchParams.get('k') || '', p: u.searchParams.get('p') || '' };
    } catch (e) { return { k: '', p: '' }; }
  }

  window.ScopifyLight = { open: open, keysFromRoomUrl: keysFromRoomUrl };
})();
