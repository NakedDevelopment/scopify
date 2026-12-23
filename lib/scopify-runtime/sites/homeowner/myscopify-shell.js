/* myscopify-shell.js — one header for every homeowner page.
 *
 * Mounts onto the existing <div class="bar"> that qpo.html, contract.html
 * and myscopify.html already open with. Replaces its contents with:
 *
 *   [mark] Scopify®        myProjects   myProperties   myProfile      Sign out
 *
 * The page declares which tab is active:
 *   <body data-tab="projects">      qpo.html, myscopify.html (#projects)
 *   <body data-tab="properties">    myscopify.html (#properties)
 *   <body data-tab="profile">       myscopify.html (#profile)
 *   (no data-tab)                   contract.html, room.html — no tab lit
 *
 * Tabs are LINKS to /myscopify#<tab>. On myscopify.html itself the page
 * intercepts the hashchange and switches panes without a reload; on every
 * other page the link simply navigates. So one script serves both cases.
 *
 * Signed-out state renders the mark alone — no tabs, no sign-out — so a
 * bounced visitor on /myscopify?next=… sees a gate, not a menu.
 *
 * Depends on /homeowner-session.js being loaded first.
 */
(function () {
  'use strict';

  var cachedMark = null;

  var TABS = [
    { key: 'projects',   label: 'myProjects'   },
    { key: 'properties', label: 'myProperties' },
    { key: 'profile',    label: 'myProfile'    }
  ];

  function injectStyles() {
    if (document.getElementById('scopify-shell-css')) return;
    var st = document.createElement('style');
    st.id = 'scopify-shell-css';
    st.textContent =
      '.bar.shell{display:flex;align-items:center;justify-content:space-between;' +
        'gap:24px;padding:14px 28px;background:#F7F6F1;border-bottom:1px solid #DFE7E1;' +
        'font-family:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}' +
      '.bar.shell .shell-logo{display:flex;align-items:center;gap:10px;text-decoration:none;' +
        'color:#1a3d28;font-weight:700;font-size:22px;letter-spacing:-.01em;}' +
      '.bar.shell .shell-logo img{width:32px;height:32px;display:block;}' +
      '.bar.shell .shell-tabs{display:flex;gap:6px;flex:1;justify-content:center;}' +
      '.bar.shell .shell-tab{padding:8px 14px;border-radius:8px;text-decoration:none;' +
        'font-size:14.5px;font-weight:600;color:#3d5a49;border:1px solid transparent;}' +
      '.bar.shell .shell-tab:hover{background:rgba(27,59,44,.06);}' +
      '.bar.shell .shell-tab.active{color:#1a3d28;background:#fff;border-color:#DFE7E1;}' +
      '.bar.shell .shell-right{display:flex;align-items:center;gap:14px;font-size:13px;color:#5b6b61;}' +
      '.bar.shell .shell-signout{color:#1a3d28;text-decoration:underline;cursor:pointer;' +
        'background:none;border:0;font:inherit;padding:0;}' +
      '@media (max-width:640px){' +
        '.bar.shell{flex-wrap:wrap;padding:12px 16px;}' +
        '.bar.shell .shell-tabs{order:3;width:100%;justify-content:flex-start;margin-top:8px;}' +
        '.bar.shell .shell-tab{padding:7px 10px;font-size:13.5px;}' +
        '.bar.shell .shell-right .shell-who{display:none;}' +
      '}';
    document.head.appendChild(st);
  }

  // ── Privacy Notice banner (22 Dec 2026) ───────────────────────
  // The "prominent notice" Privacy Notice section 14 promises. Shown on the
  // sign-in page, so a returning homeowner sees it before anything after
  // sign-in is counted, and on every signed-in page, until she closes it or
  // NOTICE_ENDS passes. Closing it is remembered in this browser: a display
  // choice, no project data.
  var NOTICE_KEY = 'scopifyNotice-2026-12-22';
  var NOTICE_ENDS = Date.UTC(2027, 2, 22);
  function notice(bar) {
    if (document.getElementById('shellNotice') || Date.now() > NOTICE_ENDS) return;
    try { if (localStorage.getItem(NOTICE_KEY)) return; } catch (e) {}
    var el = document.createElement('div');
    el.id = 'shellNotice';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Privacy Notice change');
    el.innerHTML =
      '<p><b>We\u2019ve updated our Privacy Notice.</b> We now count a few moments after you sign in, ' +
      'such as sending your outline, to see whether our advertising works. Google doesn\u2019t get your name, contact details or project. ' +
      '<a href="/privacy-policy#changes">What changed</a></p>' +
      '<button type="button">Got it</button>';
    var st = document.createElement('style');
    st.textContent =
      '#shellNotice{display:flex;align-items:center;justify-content:center;gap:12px 24px;flex-wrap:wrap;padding:12px 28px;' +
        'background:#EAF3ED;border-bottom:1px solid #CFE0D5;color:#17241D;font:14px/1.5 Inter,system-ui,sans-serif;text-align:left}' +
      '#shellNotice p{margin:0;flex:0 1 820px}' +
      '#shellNotice a{color:#1B3B2C;font-weight:600;text-decoration:underline}' +
      '#shellNotice button{width:auto;margin:0;padding:8px 18px;border:1px solid #1B3B2C;border-radius:999px;background:#fff;color:#1B3B2C;' +
        'font:600 14px/1.2 Inter,system-ui,sans-serif;cursor:pointer}' +
      '#shellNotice button:hover{background:#1B3B2C;color:#fff}' +
      '@media (max-width:640px){#shellNotice{padding:12px 16px;justify-content:flex-start}}' +
      '@media print{#shellNotice{display:none}}';
    document.head.appendChild(st);
    bar.insertAdjacentElement('afterend', el);
    el.querySelector('button').addEventListener('click', function () {
      try { localStorage.setItem(NOTICE_KEY, '1'); } catch (e) {}
      el.remove();
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function render() {
    var bar = document.querySelector('.bar');
    if (!bar) return;
    injectStyles();
    bar.classList.add('shell');

    var session = (window.ScopifySession && window.ScopifySession.read()) || null;
    var active = (document.body.getAttribute('data-tab') || '').toLowerCase();

    // Reuse the mark the page already carries inline (every homeowner page
    // ships it as base64 in its own .bar) rather than depend on an asset
    // path. Falls back to the file if a page ever arrives without one.
    // Cached after the first render: later renders (post-sign-in) find the
    // shell's own <img> in the bar, not the page's original, and would fall
    // back to the file path.
    var existing = bar.querySelector('img.mk') || bar.querySelector('.shell-logo img');
    var found = existing && existing.getAttribute('src');
    if (found && found.indexOf('data:') === 0) cachedMark = found;
    var markSrc = cachedMark || found || '/scopifymark.png';

    var html =
      '<a class="shell-logo" href="/myscopify">' +
        '<img src="' + markSrc + '" alt="" onerror="this.style.display=\'none\'">' +
        '<span>Scopify&#174;</span>' +
      '</a>';

    if (session) {
      html += '<nav class="shell-tabs" aria-label="myScopify">';
      for (var i = 0; i < TABS.length; i++) {
        var t = TABS[i];
        html +=
          '<a class="shell-tab' + (active === t.key ? ' active' : '') + '" ' +
             'href="/myscopify#' + t.key + '" data-shell-tab="' + t.key + '">' +
            t.label +
          '</a>';
      }
      html += '</nav>';
      html +=
        '<div class="shell-right">' +
          '<span class="shell-who">' + esc(session.email) + '</span>' +
          '<button type="button" class="shell-signout" id="shellSignOut">Sign out</button>' +
        '</div>';
    }

    bar.innerHTML = html;
    notice(bar);

    var so = document.getElementById('shellSignOut');
    if (so) {
      so.addEventListener('click', function () {
        window.ScopifySession.clear();
        // Every page reads the session on load; landing on the front door
        // signed-out is the honest state, whatever page they were on.
        location.href = '/myscopify';
      });
    }
  }

  // Let a host page (myscopify.html) re-light the active tab after a
  // hash-driven pane switch without re-rendering the whole bar.
  function setActive(key) {
    var tabs = document.querySelectorAll('.bar.shell .shell-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].getAttribute('data-shell-tab') === key);
    }
    document.body.setAttribute('data-tab', key);
  }

  window.ScopifyShell = { render: render, setActive: setActive };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
