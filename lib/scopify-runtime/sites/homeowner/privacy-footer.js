// ══════════════════════════════════════════════════════════════
// PRIVACY-FOOTER.JS — legal footer
// ══════════════════════════════════════════════════════════════
// Calculator repo root, alongside index.html. Loaded by every
// homeowner-facing page. ONE copy — do not inline this per page or
// it becomes another mirror file to keep in step.
//
// One job: render the footer carrying the Privacy Notice and Terms.
//
// HISTORY — the advertising opt-out control was removed in August
// 2026, along with Privacy Notice §11's "Opting out of advertising
// and analytics" subsection. Reasoning, so it is not rebuilt by
// reflex:
//
//   1. Nothing compels it. CCPA, NJDPA and every comparable state
//      law attach at 100,000 consumers (or 25,000 plus revenue from
//      selling data). Scopify is nowhere near any threshold, and
//      does not sell personal information at all. Google Ads policy
//      requires DISCLOSURE of tag use, which §8 provides — it does
//      not require a control.
//
//   2. It was not free. When a visitor opted out, gtag became a
//      no-op: the ad click still reached Google, the conversion
//      never did. Google records that as a click that did not
//      convert — a FALSE NEGATIVE, which teaches the bidder away
//      from a keyword and ZIP that actually converts. A missing
//      signal is neutral; a wrong one is corrosive. Opt-out
//      populations skew by browser, income and geography, so the
//      distortion was not random either.
//
//   3. Only one tag ever ran: AW-18174552550, the Google Ads
//      conversion tag, on public marketing pages only, with
//      allow_google_signals and ad personalisation both false.
//      No GA4. No remarketing. No authenticated page carries a tag.
//      There is no behavioural tracking to opt out OF — the tag
//      exists so Google's bidder learns which clicks became QPOs.
//
// GPC is still honoured, in the inline gate in each page's <head>.
// It stays because the browsers that send it by default (Brave,
// DuckDuckGo) already block googletagmanager.com outright, so
// honouring it costs essentially no signal that was reachable.
//
// If a threshold is ever crossed, restore the control AND make it
// suppress the server-side GCLID post-back as well — honouring an
// opt-out in the browser while sending the same conversion from the
// server is worse than offering no control at all.
// ══════════════════════════════════════════════════════════════
(function () {
  'use strict';

  // ── Styles ──────────────────────────────────────────────────
  // Scoped to .sc-legal so nothing here can leak into a page that
  // already owns .footer or .bar.
  function injectCss() {
    if (document.getElementById('sc-legal-css')) return;
    var s = document.createElement('style');
    s.id = 'sc-legal-css';
    s.textContent =
      // FULL-BLEED BAND, CONTAINED CONTENT. The band and its hairline span
      // the viewport; the links sit on a 1080px measure matching the
      // landing hero, so the rule reads as a page division rather than a
      // boxed element floating in the middle of the page.
      '.sc-legal{margin:56px 0 0;border-top:1px solid var(--line,#DFE7E1);' +
        'font-family:Inter,system-ui,sans-serif;font-size:12.5px;line-height:1.5;' +
        'color:var(--ink-soft,#63756B)}' +
      '.sc-legal-inner{max-width:1080px;margin:0 auto;padding:22px 28px 34px;' +
        'display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px}' +
      '.sc-legal a{color:var(--ink-soft,#63756B);text-decoration:none;' +
        'border-bottom:1px solid rgba(99,117,107,.35)}' +
      '.sc-legal a:hover{color:var(--forest,#1B3B2C);border-bottom-color:currentColor}' +
      '.sc-legal .sc-mark{margin-left:auto}' +
      '.sc-legal :focus-visible{outline:2px solid var(--leaf,#3E8E68);outline-offset:3px}' +
      '@media print{.sc-legal{display:none}}' +
      '@media (max-width:640px){.sc-legal-inner{padding:20px 18px 30px}}' +
      '@media (max-width:560px){.sc-legal .sc-mark{margin-left:0;width:100%}}';
    document.head.appendChild(s);
  }

  // ── Render ──────────────────────────────────────────────────
  // The landing page used to carry its own footer above this one — two
  // copyright lines, one with a comma and "All rights reserved" and one
  // without. That block was removed 26 Aug and its enquiry address folded
  // in here, so the footer exists once, in one file, on every page.
  //
  // WHICH ADDRESS, and why this is the one thing in here that branches.
  //
  // The rule: hi@ before a homeowner has an account, support@ after. hi@ is
  // the front door — a stranger on the calculator with a general question.
  // support@ is the monitored queue — someone who already has a project and
  // a problem with it.
  //
  // This footer renders on both sides of that line, which is why an earlier
  // pass got it wrong twice. It first carried hi@ everywhere, which put two
  // different Scopify addresses six lines apart on myScopify: support@ in
  // the account-closure line, hi@ in the footer beneath it. Then it carried
  // support@ everywhere, which fixed that screen and quietly took the public
  // address off the calculator.
  //
  // DEFAULT IS support@; a page opts into hi@ with data-contact="hi" on the
  // script tag. That direction matters. The cost of support@ on a public
  // page is a sales enquiry landing in a monitored inbox — nothing. The cost
  // of hi@ on an authenticated page is the contradiction above, on a screen
  // where someone is trying to resolve something. A new signed-in page
  // therefore inherits the safe answer by doing nothing at all.
  //
  // Captured at parse time, not inside markup(): boot() may run later on
  // DOMContentLoaded, by which point document.currentScript is null.
  //
  // MUTABLE, because on myScopify the line is crossed WITHOUT a page load.
  // The sign-in gate and the dashboard are the same document — the gate is
  // a pane that hides when credentials resolve — so a footer fixed at boot
  // would show whichever address was right for the state the visitor
  // happened to arrive in. Someone signing in would keep the stranger's
  // address; someone signed out by the idle timeout would keep the
  // account-holder's. setContact() re-renders in place.
  var ADDRESSES = { hi: 'hi@scopifyapp.com', support: 'support@scopifyapp.com' };
  var CONTACT = (function () {
    // currentScript is correct for a classic deferred script, but it is null
    // if this module is ever loaded async, injected, or re-evaluated. The
    // src lookup is the belt to that braces: cheap, runs once, and means a
    // page that sets the attribute gets what it asked for regardless of how
    // the file arrived.
    var s = document.currentScript ||
            document.querySelector('script[src*="privacy-footer.js"]');
    return ADDRESSES[s && s.getAttribute('data-contact')] || ADDRESSES.support;
  })();
  function markup() {
    return '<div class="sc-legal-inner">' +
             '<a href="/privacy-policy">Privacy Notice</a>' +
             '<a href="/terms-and-conditions">Terms &amp; Conditions</a>' +
             '<a href="mailto:' + CONTACT + '">' + CONTACT + '</a>' +
             '<span class="sc-mark">&copy; ' + new Date().getFullYear() +
               ' Scopify, LLC. All rights reserved.</span>' +
           '</div>';
  }

  function render() {
    var el = document.getElementById('sc-legal');
    if (!el) {
      el = document.createElement('footer');
      el.id = 'sc-legal';
      el.className = 'sc-legal';
      document.body.appendChild(el);
    }
    el.innerHTML = markup();
  }

  function boot() {
    // Prototype screens already draw the prototype footer. A second legal
    // bar changes the page height and the pixels at the bottom.
    if (document.body.classList.contains('proto-v2-page')) return;
    injectCss();
    render();
  }

  // The only public surface on this module. Idempotent and safe to call
  // before boot — render() no-ops harmlessly if the node is not up yet, and
  // boot will pick up the new value when it runs.
  window.ScopifyFooter = {
    setContact: function (which) {
      var next = ADDRESSES[which];
      if (!next || next === CONTACT) return;
      CONTACT = next;
      if (document.getElementById('sc-legal')) render();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
