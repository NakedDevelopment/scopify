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
