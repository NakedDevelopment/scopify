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
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="M5 12l5 5L20 7"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M1 21a8 8 0 0 1 16 0M17 4a4 4 0 0 1 0 8M23 21a8 8 0 0 0-5-7.4"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    home: '<path d="M3 11l9-8 9 8v10H3z"/><path d="M9 21v-6h6v6"/>',
  };
  function ic(n, sz) { return I(IC[n], sz); }

  function journeyCompact(mode) {
    var st = [['Outline ready', true], ['Sent to architects', true], ['Accepted', false], ['Consultation booked', false]];
    if (mode === 'status:acc') st[2][1] = true;
    if (mode === 'status:booked') { st[2][1] = true; st[3][1] = true; }
    var nowI = st.findIndex(function (x) { return !x[1]; });
    return '<ol class="tl">' + st.map(function (x, i) {
      var cls = x[1] ? 'done' : (i === nowI ? 'now' : '');
      return '<li class="' + cls + '"><b>' + x[0] + '</b></li>';
    }).join('') + '</ol>';
  }

  function archRow(name, id, meta, right) {
    return '<div class="arch"><div class="av">' + esc(id) + '</div><div style="flex:1"><h4>' + esc(name) + '</h4><div class="c">' + esc(meta) + '</div></div>' + right + '</div>';
  }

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
    var picked = goalTags.filter(function (t) { return t.on; }).length;
    var full = picked >= goalMax;
    return '<h1 class="h1">What should this project <span class="it">do</span> for you?</h1><p class="lede">Pick up to six. We use them to match you with architects who care about the same things.</p>' +
      '<div class="field-l">Your goals <small class="num">' + picked + ' of ' + goalMax + '</small></div><div class="tiles t3">' + goalTags.map(function (t) {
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

  function mark(sz) {
    return '<svg viewBox="0 0 64 64" width="' + (sz || 84) + '" height="' + (sz || 84) + '" fill="none" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#4b5842"/><path d="M17 50 V29 L32 15 L47 29 V33 H37 A3 3 0 0 0 37 39 H47 V50 H26 V44 H39 V39" stroke="#d6a668" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function scopeHeadHtml(mode) {
    if (mode === 'renovation') {
      return '<h1 class="h1">What’s changing in the home <span class="it">you have?</span></h1><p class="lede">Rooms that already exist and are being reworked. Tap the ones you recognize. Add the same room more than once if you need to.</p>';
    }
    return '<h1 class="h1">What are you <span class="it">adding?</span></h1><p class="lede">Brand-new rooms built onto, or above, your house. Tap the rooms you have in mind.</p>';
  }

  function wholeHeadHtml() {
    return '<h1 class="h1">Anything that touches the <span class="it">whole house?</span></h1><p class="lede">Roof, siding, systems, structural work. Room-level upgrades like windows and skylights live on each room card instead.</p>';
  }

  function contactBody(f, opts) {
    opts = opts || {};
    var err = opts.submitError;
    var canScope = opts.canScope !== false;
    var h = '<h1 class="h1">Where should we send your <span class="it">outline?</span></h1><p class="lede">We’ll email your Qualified Project Outline. You sign back in with this email and the last 4 digits of your phone. No password.</p>' +
      '<div class="card" style="max-width:640px"><div class="blk" style="margin-bottom:24px"><div class="field-l">Email</div><input class="inp" id="email" type="email" autocomplete="email" placeholder="maria@example.com" value="' + esc(f.email || '') + '"></div><div><div class="field-l">Mobile phone <small>Last 4 digits become your sign-in</small></div><input class="inp num" id="cellPhone" inputmode="tel" autocomplete="tel-national" placeholder="(203) 555-0148" value="' + esc(f.cellPhone || '') + '"></div></div>';
    if (err) {
      h += '<div class="callout err" style="margin-top:18px;max-width:640px"><span class="ic">' + ic('arrow', 14) + '</span><div>' + esc(err) + '</div></div>';
    } else if (!canScope) {
      h += '<div class="callout err" style="margin-top:18px;max-width:640px"><span class="ic">' + ic('arrow', 14) + '</span><div>Add at least one room or whole-house item to price. <button type="button" class="link go" data-go="4">Add rooms</button></div></div>';
    }
    h += '<p class="help" style="max-width:640px;margin-top:18px">By continuing you agree to the Terms. We never sell your details. Architects only see your outline when you choose to send it.</p>';
    return h;
  }

  function calcGeneratingHtml(zip, lineCount) {
    var z = esc(String(zip || '').trim() || '—');
    var n = Math.max(0, lineCount | 0);
    var ticks = [
      'Reading your home',
      'Applying the cost index for ZIP ' + z,
      'Pricing ' + n + ' line item' + (n === 1 ? '' : 's'),
      'Adding contractor premium',
      'Matching your goals to local architects',
      'Building your outline'
    ];
    return hdrHome('', '') + '<main class="calc"><div><div class="mark" style="display:inline-block">' + mark(84) + '</div>' +
      '<h1>Working out <span class="it">your number.</span></h1><div class="run" id="run">$0</div><div class="bar"><span id="bar"></span></div>' +
      '<ul class="ticks" id="ticks">' + ticks.map(function (t) { return '<li><i></i>' + esc(t) + '</li>'; }).join('') + '</ul></div></main>';
  }

  function statusFixtureHtml(mode) {
    var booked = mode === 'status:booked';
    var accepted = mode === 'status:acc' || booked;
    var h1 = booked ? 'You\u2019re <span class="it">booked.</span>' : (accepted ? 'Good news. <span class="it">They said yes.</span>' : 'Sent. <span class="it">Now we wait.</span>');
    var lede = booked
      ? 'Your consultation is a 45-minute video call in a private Scopify room. We\u2019ll email you the link and remind you the day before.'
      : (accepted
        ? 'Hollow Architecture accepted your outline. Pick a time from their calendar within 36 business hours.'
        : 'We emailed you a copy. Each architect has 36 business hours to accept. The clock pauses on weekends. You\u2019ll hear either way.');
    var rows = '';
    if (accepted) {
      rows += archRow('Hollow Architecture', 'HA', booked ? 'Consultation booked' : 'Accepted \u00B7 pick a time',
        booked ? '<span class="tag">' + ic('check', 14) + ' Booked</span>' : '<button type="button" class="btn btn-d btn-s" disabled>' + ic('cal') + ' Book a time</button>');
      rows += archRow('Maren Reece Studio', 'MR', 'Requested \u00B7 reviewing your outline',
        '<span class="clock">' + ic('clock', 13) + ' 27h left</span>');
    } else {
      rows += archRow('Hollow Architecture', 'HA', 'Requested \u00B7 reviewing your outline',
        '<span class="clock">' + ic('clock', 13) + ' 31h left</span>');
      rows += archRow('Maren Reece Studio', 'MR', 'Requested \u00B7 reviewing your outline',
        '<span class="clock">' + ic('clock', 13) + ' 27h left</span>');
    }
    var bookedCard = booked
      ? '<div class="card" style="margin-bottom:20px"><div class="row" style="gap:18px;display:flex;align-items:flex-start">' +
        '<span class="av">' + ic('video', 22) + '</span><div style="flex:1;min-width:220px"><b style="font-size:18px">Discovery consultation with Hollow Architecture</b>' +
        '<div class="help" style="margin-top:4px">Thursday, Nov 19 \u00B7 10:00 am \u00B7 45 minutes \u00B7 $199 hold placed, released when you both attend</div></div></div>' +
        '<div class="row" style="margin-top:20px;display:flex;flex-wrap:wrap;gap:10px">' +
        '<button type="button" class="btn btn-d btn-s" disabled>' + ic('video') + ' Open consultation room</button>' +
        '<button type="button" class="btn btn-o btn-s" disabled>' + ic('cal') + ' Reschedule</button>' +
        '<button type="button" class="btn btn-g btn-s" disabled>Not right now</button></div></div>'
      : '';
    return hdrHome('', '<a href="/myscopify">myScopify</a>') +
      '<main class="wrap narrow" style="padding:56px 32px 140px"><button type="button" class="back" disabled style="opacity:.65">' + ic('back') + ' Your outline</button>' +
      '<p class="eb">Your consultations</p><h1 class="h1">' + h1 + '</h1><p class="lede">' + lede + '</p>' + bookedCard +
      '<div class="card" style="margin-bottom:20px"><div class="card-t">' + ic('users') + ' Where each request stands</div>' + rows + '</div>' +
      '<div class="card soft"><div class="card-t">' + ic('list') + ' Where you are</div>' + journeyCompact(mode) + '</div></main>';
  }

  function bookFixtureHtml() {
    var times = ['9:00 am', '10:00 am', '11:30 am', '1:00 pm', '2:30 pm', '4:00 pm'];
    var days = '<button type="button" class="day on" disabled><small>Thu</small><b>19</b><small>Nov</small></button>' +
      '<button type="button" class="day" disabled><small>Fri</small><b>20</b><small>overflow</small></button>' +
      '<button type="button" class="day" disabled><small>Tue</small><b>24</b><small>Nov</small></button>';
    return hdrHome('', '<a href="/myscopify">myScopify</a>') +
      '<main class="wrap narrow" style="padding:56px 32px 160px"><button type="button" class="back" disabled style="opacity:.65">' + ic('back') + ' Back</button>' +
      '<p class="eb">Book your discovery consultation</p><h1 class="h1">Pick a time with <span class="it">Hollow Architecture.</span></h1>' +
      '<p class="lede">45 minutes on video. Times are shown in your time zone. Hollow Architecture keeps standing hours on Tuesdays and Thursdays, with Friday as an overflow day.</p>' +
      '<div class="blk"><div class="field-l">Day</div><div class="days">' + days + '</div></div>' +
      '<div class="blk"><div class="field-l">Time</div><div class="times">' + times.map(function (t, i) {
        return '<button type="button" class="' + (i === 1 ? 'on' : '') + '" disabled>' + t + '</button>';
      }).join('') + '</div></div>' +
      '<div class="card"><div class="card-t">' + ic('card') + ' $199 hold <span class="r help" style="margin:0">Charged only on a no-show</span></div>' +
      '<div class="stripe"><input disabled placeholder="Card number" value="4242 4242 4242 4242"><input disabled placeholder="MM / YY" value="12 / 29"><input disabled placeholder="CVC" value="123"></div>' +
      '<p class="help">' + ic('lock', 13) + ' Payments by Stripe. Scopify never sees your full card number.</p></div>' +
      '<p class="help" style="margin-top:16px">You can reschedule once, up to 24 hours before. \u201CNot right now\u201D closes the request and releases the hold.</p></main>' +
      '<div class="bbar"><div class="bbar-in"><button type="button" class="btn btn-g" disabled>' + ic('back') + ' Back</button><span class="msg">Hold of $199 on confirm</span>' +
      '<button type="button" class="btn btn-d" disabled>' + ic('lock') + ' Confirm &amp; place hold</button></div></div>';
  }

  function notNowFixtureHtml(closed) {
    if (closed) {
      return hdrHome('', '<a href="/myscopify">myScopify</a>') +
        '<main class="wrap narrow" style="padding:80px 32px 140px"><p class="eb">Closed</p><h1 class="h1">No problem. It\u2019s here <span class="it">when you are.</span></h1>' +
        '<p class="lede">We closed the request and released the $199 hold. Your outline stays in myScopify, and you can start a fresh one with current prices anytime.</p>' +
        '<div class="card soft"><div class="lbl">Reason you gave</div><p>We want to save up first</p></div></main>';
    }
    var opts = ['Timing changed', 'The number is higher than we planned', 'We want to save up first', 'We chose another architect', 'Something else'];
    return hdrHome('', '<a href="/myscopify">myScopify</a>') +
      '<main class="wrap narrow" style="padding:80px 32px 140px"><button type="button" class="back" disabled style="opacity:.65">' + ic('back') + ' Back</button>' +
      '<p class="eb">Not right now</p><h1 class="h1">Before you <span class="it">step back.</span></h1>' +
      '<p class="lede">This closes your request with Hollow Architecture and releases your $199 hold. Tell us why, so we can do better.</p>' +
      '<div class="tiles t3" style="margin-bottom:22px">' + opts.map(function (o) {
        return '<button type="button" class="tile' + (o === 'We want to save up first' ? ' on' : '') + '" disabled>' + esc(o) + '<span class="chk"></span></button>';
      }).join('') + '</div>' +
      '<button type="button" class="btn btn-x" disabled>Close the request</button></main>';
  }

  function postFlowFixture(screen) {
    if (screen === 'status:sent' || screen === 'status') return statusFixtureHtml('status:sent');
    if (screen === 'status:acc') return statusFixtureHtml('status:acc');
    if (screen === 'status:booked') return statusFixtureHtml('status:booked');
    if (screen === 'book') return bookFixtureHtml();
    if (screen === 'notnow' || screen === 'notnow:open') return notNowFixtureHtml(false);
    if (screen === 'notnow:closed') return notNowFixtureHtml(true);
    return '<div class="wrap" style="padding:40px"><p>Unknown screen: ' + esc(screen) + '</p></div>';
  }

  function sendFixtureHtml() {
    return hdrHome('', '<button type="button" disabled>Back to outline</button>') +
      '<main class="wrap narrow" style="padding:56px 32px 160px"><button type="button" class="back" disabled style="opacity:.6">' + ic('back') + ' Your outline</button>' +
      '<p class="eb">Your top 3 architects</p><h1 class="h1">Who should see <span class="it">your project?</span></h1>' +
      '<p class="lede">Ranked by how closely their work matches your goals. Send to one, or all three. Each has 36 business hours to accept.</p>' +
      '<div class="card soft" style="display:flex;gap:18px;align-items:center;margin-bottom:24px"><div><b>5 of 7 days left on this outline</b><p class="help" style="margin:4px 0 0">After that the prices age out and you start a fresh outline with current numbers.</p></div></div>' +
      '<button type="button" class="selcard on" disabled style="width:100%;text-align:left;margin-top:12px"><span class="rank">1</span><div class="av">HA</div><div style="flex:1"><h4>Hollow Architecture</h4><div class="help">Westport, CT · Best fit for your goals</div></div><span class="chk"></span></button></main>' +
      '<div class="bbar"><div class="bbar-in"><button type="button" class="btn btn-g" disabled>' + ic('back') + ' Back</button><span class="msg">1 selected</span><button type="button" class="btn btn-d" disabled>Send to Hollow Architecture ' + ic('arrow') + '</button></div></div>';
  }

  function resultsFixtureHtml() {
    var low = 213390;
    var high = 243265;
    var n = 6;
    var zip = '06880';
    var delay = Math.round(low * 0.005);
    function $(x) { return '$' + Number(x).toLocaleString('en-US'); }
    var ren = '<div class="line"><div>Kitchen<small>Good finishes · Full gut · 1st</small></div><span class="price">$168,400</span></div>';
    var add = '<div class="line"><div>Family room<small>Good finishes · 1st</small></div><span class="price">$128,600</span></div>';
    var outline = '<div class="card qpo"><div class="qpo-h"><h3>Qualified Project Outline</h3><small>Prepared for Jordan Example · ZIP ' + zip + ' · Powered by Scopify</small></div>' +
      '<div class="grp r"><div class="gh"><span>Renovations</span><span>1</span></div>' + ren + '</div>' +
      '<div class="grp a"><div class="gh"><span>Additions</span><span>1</span></div>' + add + '</div>' +
      '<div class="total"><span>TOTAL CONSTRUCTION COST — LOW END</span><b>' + $(low) + '</b></div></div>';
  var journey = '<ol class="tl"><li class="done"><b>Outline ready</b></li><li class="now"><b>Sent to architects</b></li><li><b>Accepted</b></li><li><b>Consultation booked</b></li></ol>';
    return hdrHome(
      '<span class="hide-m" style="margin:0 auto;font-size:14px;color:var(--muted)">Project outline · Jordan Example</span>',
      '<span class="tag hide-m">' + ic('arrow', 14) + ' Saved · open 5 more days</span>'
    ) +
      '<main class="wrap"><section class="res-hero"><p class="eb rv" style="justify-content:center">Your number · ZIP ' + zip + '</p>' +
      '<div class="figure rv" style="animation-delay:.1s">' + $(low) + '<span class="dash">–</span>' + $(high) + '</div>' +
      '<p class="rv" style="animation-delay:.25s">Construction cost for ' + n + ' line items. The low end is direct construction cost. The high end adds the premium services larger contractors itemize. Your architect’s design fee is separate.</p>' +
      '<div class="stats rv" style="animation-delay:.32s;max-width:620px;margin-left:auto;margin-right:auto"><div><b>21</b><span>Design days</span></div><div><b>5</b><span>Build months</span></div><div><b>' + n + '</b><span>Line items</span></div></div>' +
      '<div class="callout rv" style="animation-delay:.4s;max-width:760px;margin:28px auto 0"><span class="ic">' + ic('arrow', 14) + '</span><div><b>Waiting has a cost.</b> Construction prices rise about 0.5% a month. On this project that’s roughly <b class="num">' + $(delay) + '</b> for every month you wait.</div></div></section>' +
      '<div class="res-grid"><div>' + outline +
      '<div class="card soft" style="margin-top:20px"><div class="card-t">Your goals</div><div class="tags"><span>Open concept living</span><span>Working kitchen</span></div></div></div>' +
      '<div><div class="card soft" style="margin-top:20px"><div class="card-t">Where you are</div>' + journey + '</div></div></div></main>' +
      '<div class="bbar"><div class="bbar-in"><button type="button" class="btn btn-g" disabled style="opacity:.6">' + ic('back') + ' Change scope</button><span class="msg">Auto-saved · fixture preview</span><button type="button" class="btn btn-d" disabled>See available architects ' + ic('arrow') + '</button></div></div>';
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
    mark: mark,
    scopeHeadHtml: scopeHeadHtml,
    wholeHeadHtml: wholeHeadHtml,
    contactBody: contactBody,
    calcGeneratingHtml: calcGeneratingHtml,
    resultsFixtureHtml: resultsFixtureHtml,
    sendFixtureHtml: sendFixtureHtml,
    postFlowFixture: postFlowFixture,
    statusFixtureHtml: statusFixtureHtml,
    bookFixtureHtml: bookFixtureHtml,
    notNowFixtureHtml: notNowFixtureHtml,
  };
})(typeof window !== 'undefined' ? window : globalThis);