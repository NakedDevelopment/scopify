/* homeowner-session.js — one sign-in for every homeowner page.
 *
 * Extracted verbatim from myscopify.html (Sep 2026) so that qpo.html,
 * contract.html, revisions.html and myscopify.html read ONE credential
 * instead of carrying four copies of the same block. Behaviour is
 * unchanged; only the home of the code moved.
 *
 * Exposes window.ScopifySession:
 *   KEY                      localStorage key
 *   save(email, last4)       stamp a fresh session (post-Generate, post-login)
 *   read()                   { email, last4, at, act } or null; clears if lapsed
 *   clear()                  sign out
 *   touch()                  refresh the idle stamp
 *   startIdleWatch(opts)     opts.held: () => bool — page says "don't time me out"
 *   dealAccessSuffix()       &email=…&phoneLast4=… plus any dealSig/dealExp in the URL
 *   dealQuery(dealId)        dealId=… with dealAccessSuffix()
 *
 * One sign-in covers myScopify, the QPO and every contract — across TABS.
 * localStorage, not sessionStorage: sessionStorage is per-tab, so signing
 * in on one page left an already-open contract tab still asking.
 *
 * With an EXPIRY rather than permanently. The "credential" is an email and
 * four digits a family member could guess, so it should not sit on a
 * shared machine indefinitely — seven days, then it lapses on its own.
 * Sign out clears it immediately.
 *
 * Only the credential is stored. No project data is cached here; HubSpot
 * stays the single source of truth.
 *
 * TWO clocks, and they answer different questions. SESSION_TTL caps how
 * long a credential may live at all (the shared-machine problem). The
 * idle clock caps how long it may sit UNATTENDED (the work-computer
 * problem). Different risks, different instruments.
 *
 * The idle stamp lives on the SESSION OBJECT in localStorage, not in a
 * page variable, so activity in any tab refreshes every tab.
 */
(function () {
  'use strict';

  var SESSION_KEY = 'scopifyHomeowner';
  var LOGIN_TICKET_KEY = 'scopifyLoginTicket';
  var SESSION_TTL = 7 * 24 * 60 * 60 * 1000;
  var IDLE_MAX    = 30 * 60 * 1000;
  var IDLE_WARN   =  2 * 60 * 1000;

  var idleTimer = null;
  var idleShown = false;
  var heldFn    = function () { return false; };

  function save(email, last4) {
    try {
      // `act` is stamped at sign-in so a fresh session is never one tick away
      // from reading as idle.
      localStorage.setItem(SESSION_KEY,
        JSON.stringify({ email: email, last4: last4, at: Date.now(), act: Date.now() }));
    } catch (e) { /* private mode; the page works, they just re-enter */ }
  }

  function read() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.email || !/^\d{4}$/.test(String(s.last4))) return null;
      // Lapsed sessions are cleared on read, so a stale credential cannot sit
      // on the machine waiting to be replayed.
      if (!s.at || (Date.now() - Number(s.at)) > SESSION_TTL) {
        clear();
        return null;
      }
      // And the idle clock, enforced on READ as well as on the timer. The
      // timer only runs in an open tab; this is what catches a browser that
      // was closed for an hour and reopened on the same page.
      var lastAct = Number(s.act || s.at);
      if (isFinite(lastAct) && (Date.now() - lastAct) > IDLE_MAX) {
        clear();
        return null;
      }
      return s;
    } catch (e) { return null; }
  }

  function clear() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    // Back to the gate, back to the front-door address.
    if (window.ScopifyFooter && window.ScopifyFooter.setContact) {
      window.ScopifyFooter.setContact('hi');
    }
  }

  function touch() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (!s) return;
      s.act = Date.now();
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    } catch (e) {}
  }

  // Falls back to `at` so a session written before the idle clock shipped
  // reads as active-at-sign-in rather than idle-since-1970.
  function idleFor() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return 0;
      var s = JSON.parse(raw);
      var last = Number(s && (s.act || s.at));
      return isFinite(last) ? Math.max(0, Date.now() - last) : 0;
    } catch (e) { return 0; }
  }

  // ── Idle prompt ──────────────────────────────────────
  // Self-styled so it renders identically on every page regardless of
  // which modal classes that page happens to define.
  function injectStyles() {
    if (document.getElementById('scopify-session-css')) return;
    var st = document.createElement('style');
    st.id = 'scopify-session-css';
    st.textContent =
      '#idleWrap{position:fixed;inset:0;background:rgba(20,30,24,.55);' +
        'display:flex;align-items:center;justify-content:center;z-index:9999;' +
        'font-family:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}' +
      '#idleWrap.hidden{display:none;}' +
      '#idleWrap .idle-box{background:#fff;border-radius:14px;padding:26px 28px;' +
        'max-width:380px;width:calc(100% - 32px);box-shadow:0 18px 48px rgba(0,0,0,.25);}' +
      '#idleWrap h3{margin:0 0 8px;font-size:18px;color:#1a3d28;}' +
      '#idleWrap p{margin:0 0 18px;font-size:14px;line-height:1.5;color:#333;}' +
      '#idleWrap button{width:100%;padding:12px;border:0;border-radius:8px;' +
        'background:#1a3d28;color:#fff;font-size:15px;font-weight:600;cursor:pointer;}';
    document.head.appendChild(st);
  }

  function idleWarnEl() {
    var el = document.getElementById('idleWrap');
    if (el) return el;
    injectStyles();
    el = document.createElement('div');
    el.id = 'idleWrap';
    el.className = 'hidden';
    el.innerHTML =
      '<div class="idle-box">' +
        '<h3>Still there?</h3>' +
        '<p>You\u2019ll be signed out in <strong id="idleLeft">2:00</strong> for security. ' +
        'Nothing you\u2019ve entered is lost.</p>' +
        '<button type="button" id="idleStay">Stay signed in</button>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('#idleStay').addEventListener('click', function () {
      touch();
      hideIdleWarn();
    });
    return el;
  }

  function showIdleWarn(msLeft) {
    var el = idleWarnEl();
    var secs = Math.max(0, Math.ceil(msLeft / 1000));
    var mm = Math.floor(secs / 60);
    var ss = secs % 60;
    el.querySelector('#idleLeft').textContent = mm + ':' + (ss < 10 ? '0' : '') + ss;
    if (!idleShown) { el.classList.remove('hidden'); idleShown = true; }
  }

  function hideIdleWarn() {
    if (!idleShown) return;
    var el = document.getElementById('idleWrap');
    if (el) el.classList.add('hidden');
    idleShown = false;
  }

  function idleTick() {
    // Presence that a mouse never reports: someone three paragraphs into a
    // comment is the most engaged they'll be all session and the least likely
    // to be moving the cursor. The page tells us via opts.held.
    var held = false;
    try { held = !!heldFn(); } catch (e) { held = false; }
    if (held) { touch(); hideIdleWarn(); return; }
    var idle = idleFor();
    if (idle >= IDLE_MAX) return endIdleSession();
    if (idle >= IDLE_MAX - IDLE_WARN) showIdleWarn(IDLE_MAX - idle);
    else hideIdleWarn();
  }

  function endIdleSession() {
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    clear();
    // Reload rather than hand-unwinding the page. read() now returns null,
    // so the gate comes back on its own and no rendered state survives.
    location.reload();
  }

  // Deliberately NOT dismissed by background activity. If the prompt is up,
  // held() was false and nothing was being typed — the only signal worth
  // trusting is the button.
  function onIdleActivity() { if (!idleShown) touch(); }

  function startIdleWatch(opts) {
    if (opts && typeof opts.held === 'function') heldFn = opts.held;
    if (idleTimer) return;
    var evs = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focus'];
    for (var i = 0; i < evs.length; i++) {
      window.addEventListener(evs[i], onIdleActivity, true);
    }
    touch();
    idleTimer = setInterval(idleTick, 5000);
  }

  function saveLoginTicket(loginSig, loginExp) {
    try {
      if (!loginSig || !loginExp) return;
      localStorage.setItem(LOGIN_TICKET_KEY, JSON.stringify({
        loginSig: loginSig, loginExp: loginExp, at: Date.now(),
      }));
    } catch (e) {}
  }

  function readLoginTicket() {
    try {
      var raw = localStorage.getItem(LOGIN_TICKET_KEY);
      if (!raw) return null;
      var t = JSON.parse(raw);
      if (!t || !t.loginSig || !t.loginExp) return null;
      if (Number(t.loginExp) * 1000 < Date.now()) {
        localStorage.removeItem(LOGIN_TICKET_KEY);
        return null;
      }
      return t;
    } catch (e) { return null; }
  }

  function linkTokenFromPage() {
    try {
      var sp = new URLSearchParams(location.search);
      var dealSig = sp.get('dealSig');
      var dealExp = sp.get('dealExp');
      if (dealSig && dealExp) return { dealSig: dealSig, dealExp: dealExp };
    } catch (e) {}
    return null;
  }

  function dealAccessSuffix() {
    var parts = [];
    var sess = read();
    if (sess) {
      parts.push('email=' + encodeURIComponent(sess.email));
      parts.push('phoneLast4=' + encodeURIComponent(sess.last4));
    }
    var tok = linkTokenFromPage();
    if (tok) {
      parts.push('dealSig=' + encodeURIComponent(tok.dealSig));
      parts.push('dealExp=' + encodeURIComponent(tok.dealExp));
    }
    var login = readLoginTicket();
    if (login) {
      parts.push('loginSig=' + encodeURIComponent(login.loginSig));
      parts.push('loginExp=' + encodeURIComponent(login.loginExp));
    }
    return parts.length ? '&' + parts.join('&') : '';
  }

  function loginAuthBody() {
    var body = {};
    var tok = linkTokenFromPage();
    if (tok) {
      body.dealSig = tok.dealSig;
      body.dealExp = tok.dealExp;
      try {
        var sp = new URLSearchParams(location.search);
        var did = sp.get('dealId');
        if (did) body.dealId = did;
      } catch (e) {}
    }
    var login = readLoginTicket();
    if (login) {
      body.loginSig = login.loginSig;
      body.loginExp = login.loginExp;
    }
    return body;
  }

  function dealQuery(dealId) {
    return 'dealId=' + encodeURIComponent(dealId) + dealAccessSuffix();
  }

  window.ScopifySession = {
    KEY: SESSION_KEY,
    save: save,
    read: read,
    clear: clear,
    touch: touch,
    startIdleWatch: startIdleWatch,
    dealAccessSuffix: dealAccessSuffix,
    dealQuery: dealQuery,
    saveLoginTicket: saveLoginTicket,
    readLoginTicket: readLoginTicket,
    loginAuthBody: loginAuthBody
  };
})();

/* ── White Label tab icon (30 Oct 2026) ─────────────────────────────
 * On an architect's own subdomain every homeowner page shows THEIR icon in
 * the browser tab, not Scopify's. Lives here because this is the one script
 * every homeowner page already loads (index, qpo, send, myscopify,
 * contract, revisions), so no page's <head> had to change.
 *
 * Convention, no lookup: /brand/<hostname>/favicon-32.png and
 * /brand/<hostname>/apple-touch-icon.png in calculator-site. A firm
 * without those files just shows a blank tab icon until they are added.
 * Scopify's own hosts are left alone.
 */
(function () {
  'use strict';
  try {
    var h = String(location.hostname || '').toLowerCase();
    if (!h || h === 'app.scopifyapp.com' || h === 'beta.scopifyapp.com' ||
        h === 'scopifyapp.com' || h === 'www.scopifyapp.com' ||
        h === 'localhost' || h === '127.0.0.1' ||
        /(^|--)stately-lollipop-4badb0\.netlify\.app$/.test(h)) return;
    var base = '/brand/' + h + '/';
    var old = document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
    for (var i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
    var add = function (rel, href, sizes) {
      var l = document.createElement('link');
      l.rel = rel; l.href = href;
      if (sizes) { l.sizes = sizes; l.type = 'image/png'; }
      document.head.appendChild(l);
    };
    add('icon', base + 'favicon-32.png', '32x32');
    add('apple-touch-icon', base + 'apple-touch-icon.png');
  } catch (e) { /* the tab keeps whatever icon it had */ }
})();

/* ── White Label page dress (30 Oct 2026) ───────────────────────────
 * On an architect's subdomain, every homeowner page (calculator, outline,
 * send, myScopify, contract) swaps Scopify's header mark for the
 * architect's logo and Scopify's pastel background for the architect's
 * plain one. The pages themselves are untouched: they all draw the same
 * .bar > .logo > img.mk header and the same body::before washes, so one
 * rule here covers them, including headers drawn later by script.
 *
 * Logo by convention: /brand/<hostname>/logo.png. Background per host in
 * WL_BG below — Sweebe only for now; Year 2 reads it from the architect's
 * brand record instead. Scopify's own hosts are left alone.
 */
(function () {
  'use strict';
  var WL_BG = {
    'scopify.sweebearchitecture.com': '#FAF9F9'
  };
  try {
    var h = String(location.hostname || '').toLowerCase();
    if (!h || h === 'app.scopifyapp.com' || h === 'beta.scopifyapp.com' ||
        h === 'scopifyapp.com' || h === 'www.scopifyapp.com' ||
        h === 'localhost' || h === '127.0.0.1' ||
        /(^|--)stately-lollipop-4badb0\.netlify\.app$/.test(h)) return;

    var bg = WL_BG[h] || '#FFFFFF';
    var logo = '/brand/' + h + '/logo.png';

    var st = document.createElement('style');
    st.id = 'wl-dress';
    st.textContent =
      'html{background:' + bg + ' !important}' +
      'body::before{display:none !important}' +
      '.logo.wl-dressed img{display:block;height:38px;width:auto;max-width:240px;border-radius:0}';
    (document.head || document.documentElement).appendChild(st);

    function dress(root) {
      var marks = (root || document).querySelectorAll('.logo img.mk');
      for (var i = 0; i < marks.length; i++) swap(marks[i].closest('.logo'));
    }

    function swap(box) {
      if (!box || box.classList.contains('wl-dressed')) return;
      box.classList.add('wl-dressed');
      var keep = box.innerHTML;
      var img = document.createElement('img');
      img.alt = '';
      // No logo file: put Scopify's mark back rather than show a hole.
      img.onerror = function () { box.innerHTML = keep; };
      img.src = logo;
      box.innerHTML = '';
      box.appendChild(img);
    }

    function start() {
      dress(document);
      new MutationObserver(function () { dress(document); })
        .observe(document.body, { childList: true, subtree: true });
    }
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
  } catch (e) { /* pages keep Scopify's dress */ }
})();
