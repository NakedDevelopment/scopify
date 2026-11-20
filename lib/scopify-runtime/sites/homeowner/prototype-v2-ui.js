/* Scopify Prototype v2 — presentation layer (markup/CSS parity; no demo toolbar). */
(function (global) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function I(p, sz) {
    return '<svg width="' + (sz || 18) + '" height="' + (sz || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
  }
  var IC = {
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  };
  function ic(n, sz) { return I(IC[n], sz); }

  function logo(h) {
    return '<svg viewBox="0 0 230 48" height="' + (h || 34) + '" fill="none" aria-label="Scopify"><rect width="48" height="48" rx="11" fill="#4b5842"/><path d="M12.75 37.5 V21.75 L24 11.25 L35.25 21.75 V24.75 H27.75 A2.25 2.25 0 0 0 27.75 29.25 H35.25 V37.5 H19.5 V33 H29.25 V29.25" stroke="#d6a668" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><text x="62" y="34" font-family="Inter, sans-serif" font-weight="700" font-size="30" fill="#233a2d" letter-spacing="-0.8">Scopify<tspan font-size="13" dy="-14" font-weight="600">®</tspan></text></svg>';
  }

  var HERO = [
    ['home-08.jpg', 'Walker Warner · CA'],
    ['home-02.jpg', 'Feldman Architecture · CA'],
    ['home-06.jpg', 'Swatt + Partners · CA'],
    ['home-12.jpg', 'EYRC Architects · CA'],
    ['home-11.jpg', 'FreelandBuck · CA'],
    ['home-05.jpg', 'Ogrydziak Prillinger Architects · CA'],
    ['home-01.jpg', ''],
    ['home-04.jpg', ''],
    ['home-09.jpg', ''],
    ['home-10.jpg', ''],
  ];

  var PROTO_STEPS = ['Home', 'Goals', 'Renovations', 'Additions', 'Whole house', 'Your number'];

  var HOME_TILES = [
    ['1story', '1story', '1 story'],
    ['1.5story', '1.5story', '1½ story'],
    ['2story', '2story', '2 story'],
    ['2.5story', '2.5story', '2½ story'],
    ['2split', 'split', 'Split level'],
    ['1raised', 'ranch', 'Ranch, no basement'],
  ];
  var FOUND_TILES = [
    ['slab', 'slab', 'Slab'],
    ['crawlspace', 'full-crawl', 'Crawlspace'],
    ['fullBasement', 'full-basement', 'Full basement'],
    ['partialCombo', 'crawl-basement', 'Part crawl, part basement'],
  ];

  function homeDia(t) {
    var R = '<polyline points="6,30 50,8 94,30" stroke="#233a2d" stroke-width="2" fill="none" stroke-linejoin="round"/>';
    function b(x, y, w, h, l, bl) {
      return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="2" fill="' + (bl ? '#f3f1ea' : '#fff') + '" stroke="' + (bl ? '#c8b07f' : '#233a2d') + '" stroke-width="1.5" ' + (bl ? 'stroke-dasharray="2,2"' : '') + '/><text x="' + (x + w / 2) + '" y="' + (y + h / 2 + 3) + '" text-anchor="middle" font-family="Inter" font-size="8" font-weight="600" fill="' + (bl ? '#7a857e' : '#233a2d') + '">' + l + '</text>';
    }
    var e = '';
    if (t === '1story') e = R + b(20, 30, 60, 20, '1') + b(20, 50, 60, 12, 'B', 1);
    else if (t === '1.5story') e = R + b(20, 14, 60, 16, '½') + b(20, 30, 60, 20, '1') + b(20, 50, 60, 12, 'B', 1);
    else if (t === '2story') e = R + b(20, 12, 60, 18, '2') + b(20, 30, 60, 20, '1') + b(20, 50, 60, 12, 'B', 1);
    else if (t === '2.5story') e = R + b(20, 4, 60, 12, '½') + b(20, 16, 60, 14, '2') + b(20, 30, 60, 20, '1') + b(20, 50, 60, 12, 'B', 1);
    else if (t === 'split') {
      e = '<polyline points="6,32 50,12 94,32" stroke="#233a2d" stroke-width="2" fill="none"/>' + b(14, 32, 36, 18, '1') + b(50, 20, 36, 16, '2') + b(50, 36, 36, 14, '1') + b(14, 50, 36, 12, 'B', 1);
    } else e = R + b(20, 30, 60, 24, '1');
    return '<svg class="dia" viewBox="0 0 100 66">' + e + '<line x1="2" y1="62" x2="98" y2="62" stroke="#c8b07f" stroke-width="1"/></svg>';
  }

  function foundDia(t) {
    function b(x, y, w, h, l, bl) {
      return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="1.5" fill="' + (bl ? '#f3f1ea' : '#fff') + '" stroke="' + (bl ? '#c8b07f' : '#233a2d') + '" stroke-width="1.5" ' + (bl ? 'stroke-dasharray="2,2"' : '') + '/><text x="' + (x + w / 2) + '" y="' + (y + h / 2 + 3) + '" text-anchor="middle" font-family="Inter" font-size="8" font-weight="600" fill="#7a857e">' + l + '</text>';
    }
    var e = '<line x1="2" y1="22" x2="98" y2="22" stroke="#c8b07f" stroke-width="1"/>' + b(14, 10, 72, 12, 'House');
    if (t === 'slab') e += b(14, 22, 72, 10, 'S');
    else if (t === 'full-crawl') e += b(14, 26, 72, 16, 'Crawl', 1);
    else if (t === 'full-basement') e += b(14, 26, 72, 28, 'Basement', 1);
    else e += b(14, 26, 34, 14, 'C', 1) + b(50, 26, 36, 26, 'B', 1);
    return '<svg class="dia" viewBox="0 0 100 60">' + e + '</svg>';
  }

  function hdrHome(mid, right, prog) {
    return '<header class="hdr"><div class="hdr-in"><a class="logo" href="/" aria-label="Scopify home">' + logo(34) + '</a>' + (mid || '') + '<div class="right">' + (right || '') + '</div></div>' +
      (prog != null ? '<div class="prog"><span style="width:' + prog + '%"></span></div>' : '') + '</header>';
  }

  function tracker(flowIdx) {
    return '<nav class="tracker">' + PROTO_STEPS.map(function (name, i) {
      var cls = 'tk' + (i === flowIdx ? ' on' : i < flowIdx ? ' done' : '');
      if (i < flowIdx) {
        return '<button type="button" class="' + cls + ' go" data-step="' + (i + 2) + '"><i></i>' + esc(name) + '</button>';
      }
      return '<span class="' + cls + '"><i></i>' + esc(name) + '</span>';
    }).join('') + '</nav>';
  }

  function rail(opts) {
    opts = opts || {};
    var zip = opts.zip || '—';
    var total = opts.total || '$—';
    var blank = !opts.hasLines;
    var lines = (opts.lines || []).map(function (ln) {
      return '<li><span>' + esc(ln.label) + '</span><span>' + esc(ln.amt) + '</span></li>';
    }).join('');
    return '<aside class="rail"><div class="card"><div><div class="k">Running total · ZIP ' + esc(zip) + '</div><div class="v' + (blank ? ' blank' : '') + ' num">' + esc(total) + '</div></div>' +
      (lines ? '<ul>' + lines + '</ul>' : '') +
      '<p class="hint">' + esc(blank ? 'Add rooms and watch your number build, line by line.' : 'Low end, before contractor premium. Your full range comes at the end.') + '</p></div></aside>';
  }

  function bbar(backHtml, msg, ctaHtml) {
    return '<div class="bbar"><div class="bbar-in">' + backHtml + '<span class="msg">' + esc(msg) + '</span>' + ctaHtml + '</div></div>';
  }

  function heroCarousel(hi) {
    var i = hi || 0;
    var imgs = HERO.map(function (h, k) {
      return '<img class="slide' + (k === i ? ' on' : '') + '" src="/proto-img/' + h[0] + '" alt="Home by ' + esc(h[1] ? h[1].split(' · ')[0] : 'a Scopify architect') + '" ' + (k ? 'loading="lazy"' : '') + '>';
    }).join('');
    var dots = HERO.map(function (h, k) {
      return '<button type="button" class="' + (k === i ? 'on' : '') + '" data-proto-hero="' + k + '" aria-label="Photo ' + (k + 1) + '"></button>';
    }).join('');
    return '<figure class="hero-fig rv"><div class="hero-img" id="protoHeroBand">' + imgs + '</div><div class="band-foot"><span class="credit" id="protoHeroCredit">' + esc(HERO[i][1]) + '</span><span class="dots">' + dots + '</span></div></figure>';
  }

  function landingHtml(marketEyebrow, marketAdj) {
    var goals = ['A quiet place to work', 'Rooms that open up', 'A bathroom of your own', 'A place for all the gear', 'A way to bring the outdoors in', 'More room without moving', 'A kitchen for cooks and company', 'Space for parents to move in'];
    var g2 = goals.concat(goals).map(function (g) { return '<span>' + esc(g) + '</span>'; }).join('');
    var eyebrow = marketEyebrow || 'Northern California';
    var city = marketAdj ? '<span class="it">' + esc(marketAdj) + '</span> ' : '<span class="it">San Francisco</span> ';
    return hdrHome('', '<a href="/myscopify"><span class="hide-m">Already have an outline?&nbsp;</span><b>Sign in</b></a><a href="https://os.scopifyapp.com/" class="hide-m">Architects</a>') +
      '<div class="strip">RENOVATION COST ESTIMATOR · FREE · ABOUT 10 MINUTES · NO DRAWINGS REQUIRED</div>' +
      '<main><div class="wrap"><section class="hero">' + heroCarousel(0) +
      '<div><p class="eb rv" style="animation-delay:.1s;color:var(--ink)">' + esc(eyebrow) + '</p>' +
      '<h1 class="rv" style="animation-delay:.18s">Tell us how you want to <span class="it">live.</span></h1>' +
      '<p class="sub rv" style="animation-delay:.3s">We’ll tell you what it costs to build and connect you with ' + city + 'architects who can deliver it.</p>' +
      '<div class="rv" style="animation-delay:.42s"><button type="button" class="btn btn-d go" data-go="2">Tell us how you live ' + ic('arrow') + '</button></div>' +
      '<div class="meta rv" style="animation-delay:.5s"><span>Free</span><span>·</span><span>About 10 minutes</span><span>·</span><span>No drawings required</span></div></div></section></div>' +
      '<div class="ticker"><div class="ticker-t">' + g2 + '</div></div>' +
      '<div class="wrap"><section class="lsec"><p class="eb">Why the number comes first</p><h2>Most families find out<br>what it costs <span class="it">last.</span></h2>' +
      '<div class="big-num"><div class="card"><h3>You’re asked for a budget before anyone can give you one.</h3><p>Architects and builders ask what you want to spend. Nobody has priced your project yet.</p></div><div class="card"><h3>The drawings come before the price.</h3><p>Design fees are paid before a builder prices the plans. If the bids come back too high, that money is gone.</p></div><div class="card"><h3>Online averages aren’t your house.</h3><p>Square-foot numbers don’t know your town, or what your family needs each room to do.</p></div></div></section>' +
      '<section class="lsec" style="padding-top:0"><p class="eb">How it works</p><h2>From your family’s needs<br>to <span class="it">a real construction cost.</span></h2>' +
      '<div class="hiw"><figure class="hiw-img"><img src="/proto-img/home-03.jpg" alt="A family kitchen and dining room" loading="lazy"><figcaption>Rooms your family already lives in. Priced before anyone draws a line.</figcaption></figure><div class="big-num">' +
      [['State your goals', 'Room to gather, more light, a home office that’s actually quiet.'], ['Select your rooms', 'Rooms you have and need to change, or rooms you need to add.'], ['Tell us each room’s features', 'Scopify sizes each room from what you put in it. No tape measure.'], ['See your number', 'A cost calibrated to your ZIP code, room by room. Then meet up to three architects.']].map(function (s, i) {
        return '<div class="card"><div class="stepn">' + (i + 1) + '</div><h3>' + s[0] + '</h3><p>' + s[1] + '</p></div>';
      }).join('') + '</div></div></section>' +
      '<section class="lsec" style="padding-top:0"><p class="eb">From the founder</p><p class="quote">“For thirty years I watched families pay for drawings of homes they couldn’t afford to build. Scopify gives the budget the first word, not the last.”</p><p style="margin-top:22px;font-size:16px"><b>Michael S. Sweebe, RA, AIA</b><br><span style="color:var(--muted)">Founder &amp; CEO, Scopify</span></p></section></div>' +
      '<section class="band band-photo"><h2>You know what your family needs.<br><span class="it">Find out if you’re ready to build it.</span></h2><div style="margin-top:34px"><button type="button" class="btn btn-l go" data-go="2">Tell us how you live ' + ic('arrow') + '</button></div><div class="trust">FREE · ABOUT 10 MINUTES · NO DRAWINGS REQUIRED</div><p style="margin-top:34px;color:rgba(255,255,255,.75)">Are you an architect? <a class="link" style="color:#fff" href="https://os.scopifyapp.com/">Go to Scopify OS →</a></p></section>' +
      '<div class="foot"><span>Privacy Notice · Terms &amp; Conditions · hi@scopifyapp.com</span><span>© 2026 Scopify, LLC</span></div></main>';
  }

  function zipHelp(zip, cciOk) {
    if (!/^\d{5}$/.test(zip)) return 'Five digits.';
    if (cciOk) return '<span class="ok">Cost index found for ' + esc(zip) + '.</span> Every line is priced to it.';
    return 'Five digits.';
  }

  function homeBody(f, zipHelpHtml) {
    var beds = parseInt(f.bedrooms, 10) || 0;
    var baths = parseInt(f.fullBathrooms, 10) || 0;
    return '<h1 class="h1">Tell us about <span class="it">your home.</span></h1><p class="lede">The basics that drive cost: ZIP code, size and structure. Most homeowners don’t know the technical details. Pick what looks closest.</p>' +
      '<div class="blk"><div class="field-l">Your name <small>As property owner · required</small></div><div class="row2"><input class="inp" id="firstName" placeholder="First" autocomplete="given-name" value="' + esc(f.firstName) + '"><input class="inp" id="lastName" placeholder="Last" autocomplete="family-name" value="' + esc(f.lastName) + '"></div><p class="help">We use your full name on the outline your architect receives.</p></div>' +
      '<div class="blk" style="max-width:280px"><div class="field-l">ZIP code</div><input class="inp num" id="zipCode" inputmode="numeric" maxlength="5" placeholder="06880" value="' + esc(f.zipCode) + '"><p class="help" id="zipok">' + zipHelpHtml + '</p></div>' +
      '<div class="blk"><div class="field-l">Rooms today</div><div class="row2" style="max-width:560px"><div class="ctr"><span>Bedrooms</span><button type="button" data-count="bedrooms" data-delta="-1" aria-label="Fewer">−</button><b class="num">' + beds + '</b><button type="button" data-count="bedrooms" data-delta="1" aria-label="More">+</button></div><div class="ctr"><span>Bathrooms</span><button type="button" data-count="fullBathrooms" data-delta="-1" aria-label="Fewer">−</button><b class="num">' + baths + '</b><button type="button" data-count="fullBathrooms" data-delta="1" aria-label="More">+</button></div></div></div>' +
      '<div class="blk"><div class="field-l">Which looks most like your house?</div><div class="tiles t5">' + HOME_TILES.map(function (row) {
        var sel = f.homeType === row[0];
        var stories = { '1story': '1', '1.5story': '1.5', '2story': '2', '2.5story': '2.5', '2split': '2', '1raised': '1' };
        return '<button type="button" class="tile' + (sel ? ' on' : '') + '" data-floorcard="' + row[0] + '" data-stories="' + (stories[row[0]] || '1') + '">' + homeDia(row[1]) + row[2] + '<span class="chk"></span></button>';
      }).join('') + '</div></div>' +
      '<div class="blk"><div class="field-l">What’s underneath it?</div><div class="tiles t5">' + FOUND_TILES.map(function (row) {
        var sel = f.foundationType === row[0];
        return '<button type="button" class="tile' + (sel ? ' on' : '') + '" data-foundcard="' + row[0] + '">' + foundDia(row[1]) + row[2] + '<span class="chk"></span></button>';
      }).join('') + '</div></div>';
  }

  function goalsBody(goalTags, goalMax) {
    var full = goalTags.length >= goalMax;
    return '<h1 class="h1">What should this project <span class="it">do</span> for you?</h1><p class="lede">Pick up to six. We use them to match you with architects who care about the same things.</p>' +
      '<div class="field-l">Your goals <small class="num">' + goalTags.length + ' of ' + goalMax + '</small></div><div class="tiles t3">' + goalTags.map(function (t) {
        var on = t.on;
        return '<button type="button" class="tile goal' + (on ? ' on' : '') + (full && !on ? ' dim' : '') + '" data-tag="' + esc(t.v) + '" aria-pressed="' + on + '"' + (full && !on ? ' disabled' : '') + '>' + esc(t.l) + '<span class="chk"></span></button>';
      }).join('') + '</div>';
  }

  function calcPage(flowIdx, bodyHtml, railHtml, bbarHtml) {
    var prog = ((flowIdx + 1) / 6) * 100;
    var eb = 'Step ' + (flowIdx + 1) + ' of 6 · ' + PROTO_STEPS[flowIdx];
    return hdrHome(tracker(flowIdx), '<button type="button" class="go" data-exit="1">Save &amp; exit</button>', prog) +
      '<main class="wrap"><div class="step"><div><p class="eb">' + eb + '</p>' + bodyHtml + '</div>' + railHtml + '</div></main>' + bbarHtml;
  }

  function setHero(k) {
    var i = ((k % HERO.length) + HERO.length) % HERO.length;
    var band = document.getElementById('protoHeroBand');
    if (!band) return;
    band.querySelectorAll('.slide').forEach(function (el, j) { el.classList.toggle('on', j === i); });
    document.querySelectorAll('.band-foot .dots button').forEach(function (el, j) { el.classList.toggle('on', j === i); });
    var c = document.getElementById('protoHeroCredit');
    if (c) c.textContent = HERO[i][1];
    return i;
  }

  global.ScopifyProtoV2 = {
    esc: esc,
    ic: ic,
    logo: logo,
    landingHtml: landingHtml,
    heroCarousel: heroCarousel,
    setHero: setHero,
    HERO: HERO,
    rail: rail,
    bbar: bbar,
    homeBody: homeBody,
    goalsBody: goalsBody,
    calcPage: calcPage,
    zipHelp: zipHelp,
    PROTO_STEPS: PROTO_STEPS,
  };
})(typeof window !== 'undefined' ? window : globalThis);