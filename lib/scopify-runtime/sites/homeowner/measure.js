// MEASURE.JS: named moments on signed-in pages (22 Dec 2026)
// Loaded by qpo.html, send.html and index.html (Change Scope returns only).
//
// THE SWITCH. On since 22 December 2026, with the Privacy Notice of that date
// and the banner in myscopify-shell.js. Set ON to false to stop.
//
// Nothing is tagged on the page itself. Each moment opens /measure.html, a
// blank page holding the Google Analytics tag, in a hidden frame. All that
// page is given is the event name: no deal id, name, address, price or
// architect, and no referrer. Global Privacy Control turns it off.
(function () {
  'use strict';
  var ON = true;

  // The whole list. Contract, revisions, consultation rooms, myScopify and
  // Scopify OS stay unmeasured. Adding a line here means revising the Notice.
  var EVENTS = ['outline_viewed', 'outline_change_opened', 'send_opened', 'qpo_sent', 'consult_booked'];
  var done = {};

  window.ScopifyMeasure = function (name) {
    try {
      if (!ON || navigator.globalPrivacyControl === true) return;
      if (EVENTS.indexOf(name) === -1 || done[name]) return;
      done[name] = true;
      var f = document.createElement('iframe');
      f.src = '/measure.html?e=' + name;
      f.referrerPolicy = 'no-referrer';
      f.title = '';
      f.tabIndex = -1;
      f.setAttribute('aria-hidden', 'true');
      f.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
      document.body.appendChild(f);
      setTimeout(function () { f.remove(); }, 15000);
    } catch (e) { /* measuring never gets in the way of the page */ }
  };
})();
