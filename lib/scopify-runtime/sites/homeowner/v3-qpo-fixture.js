/* Presentation-only v3 outline/send fixture (?v3fixture=1). No HubSpot. */
(function (global) {
  'use strict';

  var GOALS = [
    'Room for a growing family',
    'A kitchen that fits cooks and company',
    'Ample natural light'
  ];

  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function timeline() {
    var steps = [
      ['Outline created', 'Priced to ZIP 06880'],
      ['Sent to architects', 'Pick from your top 3'],
      ['Discovery booked', 'Book a time once an architect accepts'],
      ['Video consultation', '45 minutes, in a private Scopify room'],
      ['Draft contract', 'Non-binding draft to review'],
      ['Signed', 'Contact details released after signature']
    ];
    return '<ol class="tl">' + steps.map(function (x, i) {
      var cls = i < 1 ? 'done' : i === 1 ? 'now' : '';
      return '<li class="' + cls + '"><span class="dot"></span><div><div class="tt">' + x[0] + '</div><div class="ts">' + x[1] + '</div></div></li>';
    }).join('') + '</ol>';
  }

  function scopeGroup(title, rows) {
    if (!rows.length) return '';
    var sub = rows.reduce(function (t, r) { return t + r.value; }, 0);
    return '<div class="grp-h">' + esc(title) + '<span class="n tabular">' + rows.length + ' · $' + sub.toLocaleString() + '</span></div>' +
      rows.map(function (r) {
        return '<div class="li"><span class="l">' + esc(r.label) + '</span><span class="f">' + esc(r.floor) + '</span><span class="v">$' + r.value.toLocaleString() + '</span></div>';
      }).join('');
  }

  function loadProtoV2Assets() {
    if (document.querySelector('link[data-proto-v2-fixture]')) return;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/brand/v2/homeowner-prototype-v2.css';
    link.setAttribute('data-proto-v2-fixture', '1');
    document.head.appendChild(link);
    var gf = document.createElement('link');
    gf.rel = 'stylesheet';
    gf.href = 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;1,9..144,400&family=Inter:wght@400;500;600;700;800&display=swap';
    document.head.appendChild(gf);
  }

  function renderQpo(root) {
    if (!root) return;
    if (global.ScopifyProtoV2 && global.ScopifyProtoV2.resultsFixtureHtml) {
      loadProtoV2Assets();
      root.innerHTML = global.ScopifyProtoV2.resultsFixtureHtml();
      return;
    }
    var reno = [
      { label: 'Kitchen', floor: '1st', value: 168400 },
      { label: 'Bathroom · full', floor: '2nd', value: 46200 },
      { label: 'Bedroom · primary', floor: '2nd', value: 38900 }
    ];
    var adds = [
      { label: 'Family Room', floor: '1st', value: 128600 },
      { label: 'Mudroom', floor: '1st', value: 21800 }
    ];
    var whole = [{ label: 'Window replacement', floor: 'Multiple', value: 8600 }];

    root.innerHTML =
      '<main class="wrap v3-qpo-fixture" style="max-width:720px;margin:0 auto;padding:8px 20px 100px">' +
      '<span class="eb">Qualified Project Outline</span>' +
      '<h1 class="h1">Maria&rsquo;s project, <span class="em">on paper.</span></h1>' +
      '<p class="lede">A room-by-room scope and construction cost, priced to ZIP 06880. Change the scope as often as you like for the next 5 days.</p>' +
      '<div class="num-card"><div class="k">Construction cost</div><div class="v">$412,500<span class="sep">&ndash;</span>$470,250</div>' +
      '<div class="s">The low end is direct construction cost. The high end adds premium services larger contractors itemize. Your architect&rsquo;s design fee is separate.</div>' +
      '<div class="num-meta"><div><b>21</b><span>Design days</span></div><div><b>5</b><span>Build months</span></div><div><b>6</b><span>Line items</span></div></div></div>' +
      '<div class="note warn"><div><b>Waiting costs about $2,350 a month.</b> Construction costs rise roughly 0.5% a month.</div></div>' +
      '<div class="grid2"><div class="card"><div class="card-h"><span class="t">Where you are</span></div>' + timeline() + '</div>' +
      '<div class="card"><div class="card-h"><span class="t">Your goals</span></div>' +
      '<div class="chips">' + GOALS.map(function (g) { return '<span class="pill">' + esc(g) + '</span>'; }).join('') + '</div></div></div>' +
      '<div class="card"><div class="card-h"><span class="t">Your scope</span></div>' +
      scopeGroup('Renovations', reno) + scopeGroup('Additions', adds) + scopeGroup('Whole house', whole) + '</div>' +
      '<p class="small" style="margin-top:24px;text-align:center;color:var(--muted)">Fixture preview — no account or HubSpot data loaded.</p>' +
      '<div style="margin-top:20px;text-align:center"><a class="btn btn-p" href="/send.html?v3fixture=1" style="display:inline-flex;text-decoration:none">See available architects →</a></div>' +
      '</main>';
  }

  function renderSend(root) {
    if (!root) return;
    if (global.ScopifyProtoV2 && global.ScopifyProtoV2.sendFixtureHtml) {
      loadProtoV2Assets();
      root.innerHTML = global.ScopifyProtoV2.sendFixtureHtml();
      document.body.classList.add('proto-v2-page');
      return;
    }
    var architects = [
      { initials: 'HA', name: 'Hollow Architecture', city: 'Westport, CT', tag: 'Best fit for your goals', goals: GOALS.slice(0, 2) },
      { initials: 'MR', name: 'Maren Reece Studio', city: 'Fairfield, CT', tag: 'Strong fit', goals: [GOALS[1]] },
      { initials: 'BC', name: 'Bell & Court Architects', city: 'New Canaan, CT', tag: 'Serves your area', goals: [] }
    ];

    root.innerHTML =
      '<main class="wrap v3-qpo-fixture" style="max-width:720px;margin:0 auto;padding:8px 20px 100px">' +
      '<a class="linkbtn" href="/qpo.html?v3fixture=1" style="padding-left:0">← Back to your outline</a>' +
      '<span class="eb" style="display:flex;margin-top:12px">Your top 3 architects</span>' +
      '<h1 class="h1">Who should see <span class="em">your project?</span></h1>' +
      '<p class="lede">Ranked by how closely their work matches your goals. Each has 36 business hours to accept.</p>' +
      '<div class="card"><div class="arc-meta"><b>5 of 7 days left</b> on this outline</div></div>' +
      architects.map(function (a, i) {
        var on = i === 0 ? ' on' : '';
        return '<button type="button" class="pick' + on + '" disabled style="cursor:default;width:100%;text-align:left">' +
          '<span class="av">' + esc(a.initials) + '</span><span class="b"><span class="n">' + esc(a.name) + '</span>' +
          '<span class="m">' + esc(a.city) + ' · ' + esc(a.tag) + '</span>' +
          (a.goals.length ? '<span class="goalset">' + a.goals.map(function (g) { return '<span>' + esc(g) + '</span>'; }).join('') + '</span>' : '') +
          '</span></button>';
      }).join('') +
      '<button type="button" class="btn btn-p" style="width:100%;margin-top:16px" disabled>Send to Hollow Architecture →</button>' +
      '<p class="small" style="margin-top:14px;text-align:center;color:var(--muted)">Fixture preview — send flow is visual only.</p>' +
      '</main>';
  }

  function hideSiblings(ids) {
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
  }

  function paintProto(screen) {
    document.querySelectorAll('link[href*="/brand/v3/"], style').forEach(function (l) { l.disabled = true; });
    // qpo.html and send.html also load Inter 400–700. Weight 800 then
    // synthesizes from that face, so the results total rasterizes differently
    // from the prototype's Inter 800 file.
    document.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) {
      if (l.href.indexOf('fonts.googleapis') !== -1 && l.href.indexOf('Fraunces') === -1) l.disabled = true;
    });
    if (!document.querySelector('link[href*="family=Fraunces"]')) {
      var font = document.createElement('link');
      font.rel = 'stylesheet';
      font.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Fraunces:ital,opsz,wght@1,9..144,500;1,9..144,600&display=swap';
      document.head.appendChild(font);
    }
    if (!document.querySelector('link[href*="homeowner-prototype-v2.css"]')) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/brand/v2/homeowner-prototype-v2.css';
      document.head.appendChild(link);
    }
    function draw() {
      document.body.className = 'proto-v2-page';
      document.body.innerHTML = window.ScopifyProtoRender.html(screen);
    }
    // A select measured before Inter loads keeps the fallback height.
    draw();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  }

  global.ScopifyV3Fixture = {
    mountQpoPage: function () {
      if (window.ScopifyProtoRender) { paintProto('results'); return; }
      hideSiblings(['login-screen', 'deal-picker', 'loading', 'error', 'qpo-content']);
      var bar = document.querySelector('.bar');
      if (bar) bar.style.display = 'none';
      var host = document.querySelector('.container') || document.body;
      var mount = document.createElement('div');
      mount.id = 'v3-fixture-root';
      host.appendChild(mount);
      document.body.classList.add('v3-fixture-mode', 'proto-v2-page');
      renderQpo(mount);
    },
    mountSendPage: function () {
      if (window.ScopifyProtoRender) { paintProto('send'); return; }
      hideSiblings(['loading', 'error', 'send-page']);
      var host = document.querySelector('.container') || document.body;
      var mount = document.createElement('div');
      mount.id = 'v3-fixture-root';
      host.appendChild(mount);
      document.body.classList.add('v3-fixture-mode');
      renderSend(mount);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);