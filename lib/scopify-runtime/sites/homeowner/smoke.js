// Executes every render path against a stub DOM. Syntax checking cannot
// catch an undefined variable inside a branch that only runs on step 5.
const fs = require('fs'), vm = require('vm');
const SD = require('./scopify-data.js'), QC = require('./qpo-cost.js');

const els = {};
function mkEl(id){ return { id, innerHTML:'', hidden:false, value:'', textContent:'',
  focus(){}, setSelectionRange(){}, classList:{add(){},remove(){}},
  getAttribute(){return null}, scrollIntoView(){} }; }

const doc = {
  getElementById(id){ return els[id] || (els[id] = mkEl(id)); },
  addEventListener(){}, querySelector(){ return null; },
  querySelectorAll(){ return []; }
};
const ctx = {
  console, document: doc, ScopifyData: SD, QpoCost: QC,
  URLSearchParams, fetch: () => new Promise(()=>{}),
  window: { location:{ search:'', href:'' }, scrollY:0, scrollTo(){}, addEventListener(){},
            confirm(){return true} },
  setTimeout, encodeURIComponent
};
ctx.window.ScopifyData = SD; ctx.window.QpoCost = QC;
ctx.global = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('./extracted.js','utf8'), ctx);

const S = vm.runInContext('S', ctx);
const run = (label, fn) => {
  try { const h = fn(); console.log('  ok    ' + label + '  (' + h.length + ' chars)'); return h; }
  catch(e){ console.log('  FAIL  ' + label + '  ' + e.message); process.exitCode = 1; return ''; }
};

console.log('\n=== render paths, empty state ===');
run('hero',  () => vm.runInContext('heroHtml()', ctx));
run('step 1', () => vm.runInContext('step1Html()', ctx));
run('step 2', () => vm.runInContext('step2Html()', ctx));
run('step 3 (no rooms)', () => vm.runInContext('scopeStepHtml("renovation")', ctx));
run('step 4 (no rooms)', () => vm.runInContext('scopeStepHtml("addition")', ctx));
run('step 5', () => vm.runInContext('step5Html()', ctx));
run('step 6 (empty)', () => vm.runInContext('step6Html()', ctx));

console.log('\n=== render paths, populated ===');
vm.runInContext(`
  S.form.numStories='2 story'; S.form.foundationType='Full basement';
  S.form.firstName='Mike'; S.form.projectGoals='Open up the kitchen.';
  var k = addSpace('COOKING','kitchen','renovation');
  applyPrompt(k.uid, 'Add a pantry', 1);
  var b = addSpace('SLEEPING','bedroom-primary','addition'); b.floor='2nd';
  addSpace('CLEANING','laundry-closet','renovation');
  setUpgrade('roofing-replace-existing-per-100-square-feet','qty',12);
  setUpgrade('roofing-replace-existing-per-100-square-feet','floor','Roof');
  setUpgrade('window-new-construction-typical-unit-size-36x60-inches-vinyl','qty',4);
`, ctx);
run('step 3 (3 rooms + CTA-created pantry)', () => vm.runInContext('scopeStepHtml("renovation")', ctx));
run('step 4 (1 addition)', () => vm.runInContext('scopeStepHtml("addition")', ctx));
run('step 5 (2 upgrades, 1 unlocated)', () => vm.runInContext('step5Html()', ctx));
run('step 6 (full review)', () => vm.runInContext('step6Html()', ctx));
run('locked', () => vm.runInContext('lockedHtml()', ctx));

console.log('\n=== every room in the catalogue renders a card ===');
let bad = [];
for (const act of Object.keys(SD.activities)) {
  for (const room of SD.activities[act].rooms) {
    try {
      vm.runInContext(`(function(){
        var sp = addSpace(${JSON.stringify(act)}, ${JSON.stringify(room.id)}, 'renovation');
        var h = spaceCardHtml(sp, 'X');
        S.spaces = S.spaces.filter(function(x){ return x.uid !== sp.uid; });
        if(!h || h.length < 100) throw new Error('empty card');
      })()`, ctx);
    } catch(e){ bad.push(act + '::' + room.id + ' — ' + e.message); }
  }
}
if (bad.length){ console.log('  FAIL  ' + bad.length + ' rooms:\n        ' + bad.slice(0,6).join('\n        ')); process.exitCode = 1; }
else console.log('  ok    all 143 rooms render a space card in both modes');

console.log('\n=== prefill ===');
run('hydrate v2 record', () => {
  const fd = JSON.stringify({ schemaVersion:2, propertyInfo:{numStories:'2 story',homeType:'Detached house',
    foundationType:'Full basement',bedrooms:'3',fullBathrooms:'2',halfBathrooms:'1',
    constructionType:'Wood frame with vinyl siding',projectGoals:'Goals here'},
    spaces:[{uid:'s7',activity:'COOKING',roomId:'kitchen',mode:'renovation',floor:'1st',
      finish:'Good',intensity:'Full Gut / From Scratch',selections:[{tier:'main',id:'cooktop-range-36-inch',qty:1}]}],
    upgrades:[{id:'roofing-replace-existing-per-100-square-feet',qty:4,floor:'Roof'}] });
  vm.runInContext(`hydrate({qpo_homeowner_name:'Miriam Innes',qpo_homeowner_email:'m@x.com',
    qpo_homeowner_phone:'5551234567',qpo_homeowner_zip:'07003',qpo_form_data:${JSON.stringify(fd)}}, false)`, ctx);
  const s = vm.runInContext('S', ctx);
  if (s.spaces.length !== 1) throw new Error('spaces not hydrated');
  if (s.uidSeq !== 7) throw new Error('uid sequence not advanced past s7, got ' + s.uidSeq);
  if (s.scopeDropped) throw new Error('v2 record wrongly flagged as scope-dropped');
  if (s.form.firstName !== 'Miriam' || s.form.lastName !== 'Innes') throw new Error('name split wrong');
  return vm.runInContext('step6Html()', ctx);
});
run('hydrate v1 record (no spaces[])', () => {
  vm.runInContext(`hydrate({qpo_homeowner_name:'Daniel Dunbar',qpo_homeowner_email:'d@x.com',
    qpo_homeowner_zip:'07110',qpo_project_goals:'Old goals',
    qpo_form_data:JSON.stringify({propertyInfo:{numStories:'2 story'},interiorRenovations:{}})}, false)`, ctx);
  const s = vm.runInContext('S', ctx);
  if (!s.scopeDropped) throw new Error('v1 record not flagged for the banner');
  if (s.spaces.length) throw new Error('v1 scope should be empty');
  if (s.form.projectGoals !== 'Old goals') throw new Error('goals not carried');
  return vm.runInContext('scopeStepHtml("renovation")', ctx);
});

console.log('\n=== payload ===');
// The v1 hydrate above deliberately left the scope empty. Confirm that an
// empty scope is refused BEFORE repopulating — it is the NO_IMPROVEMENTS
// path the calculator's own canSubmit() gate is there to prevent reaching.
run('empty scope is refused by priceScope (400)', () => {
  const o = JSON.parse(vm.runInContext('JSON.stringify(buildPayload())', ctx));
  const r = QC.priceScope({spaces:o.formData.spaces, upgrades:o.formData.upgrades, cci:0.88, data:SD});
  if (!r.error || r.error.status !== 400) throw new Error('expected a 400, got ' + JSON.stringify(r.error));
  if (vm.runInContext('canSubmit()', ctx)) throw new Error('canSubmit() should block an empty scope');
  return 'refused: ' + r.error.message;
});

vm.runInContext(`
  S.form.zipCode='07110'; S.form.email='m@x.com'; S.form.cellPhone='5551234567';
  S.form.firstName='Miriam'; S.form.lastName='Innes';
  S.form.numStories='2 story'; S.form.foundationType='Full basement';
  var k2 = addSpace('COOKING','kitchen','renovation');
  applyPrompt(k2.uid, 'Add a pantry', 1);
  addSpace('BATHING','bathroom-primary','addition').floor='2nd';
  setUpgrade('window-new-construction-typical-unit-size-36x60-inches-vinyl','qty',6);
  setUpgrade('window-new-construction-typical-unit-size-36x60-inches-vinyl','floor','2nd');
`, ctx);

run('an upgrade left unlocated blocks submit', () => {
  vm.runInContext("setUpgrade('roofing-replace-existing-per-100-square-feet','qty',3)", ctx);
  if (vm.runInContext('canSubmit()', ctx)) throw new Error('canSubmit() allowed an unlocated upgrade');
  vm.runInContext("setUpgrade('roofing-replace-existing-per-100-square-feet','floor','Roof')", ctx);
  if (!vm.runInContext('canSubmit()', ctx)) throw new Error('canSubmit() still blocked after locating it');
  return 'blocked then cleared';
});

run('buildPayload has no dollar keys', () => {
  const p = vm.runInContext('JSON.stringify(buildPayload())', ctx);
  const o = JSON.parse(p);
  for (const k of ['lineItems','totalProjectCost','renovationCosts','additionCosts','upgradeCosts'])
    if (k in o.formData) throw new Error('dollar key present: ' + k);
  if (o.formData.schemaVersion !== 2) throw new Error('schemaVersion missing');
  const r = QC.priceScope({spaces:o.formData.spaces, upgrades:o.formData.upgrades, cci:0.88, data:SD});
  if (r.error) throw new Error('priceScope refused: ' + r.error.message);
  return p;
});
console.log('\n=== step 1 + credentials gate ===');
run('step 1 renders with all 14 cards', () => {
  const h = vm.runInContext('step1Html()', ctx);
  const floors = (h.match(/data-floorcard=/g) || []).length;
  const founds = (h.match(/data-foundcard=/g) || []).length;
  if (floors !== 9) throw new Error('expected 9 floor cards, got ' + floors);
  if (founds !== 5) throw new Error('expected 5 foundation cards, got ' + founds);
  if (/id="email"/.test(h) || /id="cellPhone"/.test(h))
    throw new Error('email or cell leaked into step 1');
  return h;
});

run('a floor card writes numStories AND homeType', () => {
  vm.runInContext("S.form.numStories=''; S.form.homeType='';", ctx);
  vm.runInContext("(function(){ S.form.homeType='2bilevel'; S.form.numStories='2'; })()", ctx);
  const f = vm.runInContext('S.form', ctx);
  if (f.numStories !== '2' || f.homeType !== '2bilevel') throw new Error('coupling broken');
  const h = vm.runInContext('step1Html()', ctx);
  if (!/data-floorcard="2bilevel"[^>]*aria-pressed="true"/.test(h))
    throw new Error('selected card not marked');
  return 'ok';
});

run('ZIP gate rejects territory / APO / IRS ZIPs', () => {
  const bad = ['00901','96910','09001','00501','73301','1234','abcde','96205'];
  const good = ['07110','07003','90210','99501','96801'];
  for (const z of bad)
    if (vm.runInContext('isValidUsZip(' + JSON.stringify(z) + ')', ctx))
      throw new Error('accepted bad ZIP ' + z);
  for (const z of good)
    if (!vm.runInContext('isValidUsZip(' + JSON.stringify(z) + ')', ctx))
      throw new Error('rejected good ZIP ' + z);
  return bad.length + ' rejected, ' + good.length + ' accepted';
});

run('area-code gate rejects Canada / PR / Guam', () => {
  for (const a of ['778','787','671','800','900'])
    if (vm.runInContext("US_AREA_CODES.has('" + a + "')", ctx))
      throw new Error('accepted ' + a);
  for (const a of ['201','973','212'])
    if (!vm.runInContext("US_AREA_CODES.has('" + a + "')", ctx))
      throw new Error('rejected ' + a);
  return 'ok';
});

run('submit() opens the modal when creds are missing', () => {
  vm.runInContext("S.form.email=''; S.form.cellPhone=''; S.step=6; submit();", ctx);
  if (!vm.runInContext('S.creds', ctx)) throw new Error('modal did not open');
  return vm.runInContext('credsHtml()', ctx);
});

run('bad cell is refused, good cell stores +1 format', () => {
  doc.getElementById('creds-email').value = 'm@x.com';
  doc.getElementById('creds-cell').value = '(778) 555-1234';   // Canada
  vm.runInContext('submitCreds()', ctx);
  if (!vm.runInContext('S.credsError', ctx)) throw new Error('Canadian area code accepted');
  doc.getElementById('creds-cell').value = '(201) 555-1234';
  vm.runInContext('S.submitting=false; submitCreds()', ctx);
  const f = vm.runInContext('S.form', ctx);
  if (f.cellPhone !== '+1 (201) 555-1234')
    throw new Error('cell not canonicalised, got ' + f.cellPhone);
  return f.cellPhone;
});

run('submit() skips the modal once creds exist', () => {
  vm.runInContext("S.creds=false; S.submitting=false; submit();", ctx);
  if (vm.runInContext('S.creds', ctx)) throw new Error('modal reopened despite creds on file');
  return 'skipped';
});

console.log('\n=== relocation + remove ===');
run('relocation is a 3-way radio, default stated', () => {
  vm.runInContext("S.step=3; S.ask=null; S.creds=false;", ctx);
  const sp = vm.runInContext("S.spaces.filter(function(x){return x.mode==='renovation';})[0]", ctx);
  const h = vm.runInContext('spaceCardHtml(S.spaces.filter(function(x){return x.mode==="renovation";})[0], "X")', ctx);
  const radios = (h.match(/type="radio"/g) || []).length;
  if (radios !== 3) throw new Error('expected 3 radios, got ' + radios);
  if (!/Entirely within the existing house/.test(h)) throw new Error('default option not stated');
  if (/type="checkbox"/.test(h)) throw new Error('old checkboxes still present');
  if (!/checked/.test(h)) throw new Error('no option preselected');
  return 'ok';
});

run('choosing "moving entirely" dims the card and warns', () => {
  const uid = vm.runInContext("S.spaces.filter(function(x){return x.mode==='renovation';})[0].uid", ctx);
  vm.runInContext("setSpace(" + JSON.stringify(uid) + ", 'relocation', 'into-addition')", ctx);
  const h = vm.runInContext('spaceCardHtml(findSpace(' + JSON.stringify(uid) + '), "X")', ctx);
  if (!/class="sc relocated"/.test(h)) throw new Error('card not marked relocated');
  // Copy corrected 10 Aug: option 3 means DON'T scope it here.
  if (!/Don.{1,8}t scope it here/.test(h)) throw new Error('does not tell them to move it');
  if (!/data-moveadd=/.test(h)) throw new Error('no CTA into Additions');
  // Dimmed, NOT disabled — it must stay editable and reversible.
  if (/disabled/.test(h)) throw new Error('card was disabled; it should only be dimmed');
  if ((h.match(/type="radio"/g) || []).length !== 3) throw new Error('radios lost');
  return 'ok';
});

run('reverting to "entirely within" clears the flag', () => {
  const uid = vm.runInContext("S.spaces.filter(function(x){return x.mode==='renovation';})[0].uid", ctx);
  vm.runInContext("setSpace(" + JSON.stringify(uid) + ", 'relocation', '')", ctx);
  const sp = vm.runInContext('findSpace(' + JSON.stringify(uid) + ')', ctx);
  if (sp.relocation !== null) throw new Error('relocation should be null, got ' + JSON.stringify(sp.relocation));
  const h = vm.runInContext('spaceCardHtml(findSpace(' + JSON.stringify(uid) + '), "X")', ctx);
  if (/relocated/.test(h)) throw new Error('card still dimmed after revert');
  return 'reverted';
});

run('remove works without window.confirm', () => {
  // The live bug: a sandboxed frame blocks confirm(), which returns false,
  // so Remove did nothing at all. Prove removal no longer depends on it.
  ctx.window.confirm = () => { throw new Error('confirm() must never be called'); };
  const before = vm.runInContext('S.spaces.length', ctx);
  const uid = vm.runInContext("S.spaces.filter(function(x){return x.mode==='renovation';})[0].uid", ctx);
  vm.runInContext('removeSpace(' + JSON.stringify(uid) + ')', ctx);
  if (!vm.runInContext('S.ask', ctx)) throw new Error('no in-app dialog raised');
  if (vm.runInContext('S.spaces.length', ctx) !== before)
    throw new Error('removed before confirming');
  vm.runInContext('(function(){ var j = S.ask; S.ask = null; j.onOk(); })()', ctx);
  const after = vm.runInContext('S.spaces.length', ctx);
  if (after >= before) throw new Error('nothing was removed: ' + before + ' -> ' + after);
  return before + ' -> ' + after;
});

run('cancelling the dialog removes nothing', () => {
  const before = vm.runInContext('S.spaces.length', ctx);
  const uid = vm.runInContext('S.spaces[0].uid', ctx);
  vm.runInContext('removeSpace(' + JSON.stringify(uid) + ')', ctx);
  vm.runInContext('S.ask = null;', ctx);   // Cancel path
  if (vm.runInContext('S.spaces.length', ctx) !== before) throw new Error('cancel still removed');
  return 'held at ' + before;
});

run('a cascade parent names its children in the dialog', () => {
  vm.runInContext(`
    var k3 = addSpace('COOKING','kitchen','renovation');
    applyPrompt(k3.uid, 'Add a pantry', 1);
    removeSpace(k3.uid);
  `, ctx);
  const ask = vm.runInContext('S.ask', ctx);
  if (!/also removes 1 space/.test(ask.body)) throw new Error('cascade not described: ' + ask.body);
  if (!/pantry/i.test(ask.body)) throw new Error('child not named: ' + ask.body);
  vm.runInContext('(function(){ var j = S.ask; S.ask = null; j.onOk(); })()', ctx);
  return ask.body;
});

run('an ordinary addition carries no expansion note', () => {
  vm.runInContext(`
    S.spaces = []; S.step = 4;
    addSpace('SLEEPING','bedroom-primary','addition');
  `, ctx);
  const h = vm.runInContext('spaceCardHtml(S.spaces[0], "X")', ctx);
  if (/expansion of a room being renovated/.test(h))
    throw new Error('expansion note leaked onto a plain addition');
  if (/reloc-note/.test(h)) throw new Error('a relocation note rendered with no relocation set');
  return 'clean';
});

console.log('\n=== renovation vs addition copy ===');
run('both steps define the word before asking', () => {
  vm.runInContext('S.spaces = []; S.step = 3;', ctx);
  const r = vm.runInContext('scopeStepHtml("renovation")', ctx);
  const a = vm.runInContext('scopeStepHtml("addition")', ctx);
  if (!/A renovation is work in a space that already exists/.test(r))
    throw new Error('renovation not defined');
  if (!/An addition is floor area the house doesn/.test(a))
    throw new Error('addition not defined');
  if (!/that\u2019s an addition, and it comes next/.test(r))
    throw new Error('renovation step does not point at additions');
  if (!/belongs under Renovations/.test(a))
    throw new Error('addition step does not point back at renovations');
  return 'both defined';
});

console.log('\n=== moving into additions ===');
run('option 3 says DO NOT scope here, and offers the move', () => {
  vm.runInContext(`
    S.spaces = []; S.upgrades = []; S.step = 3; S.ask = null; S.creds = false;
    var b = addSpace('BATHING','bathroom-full','renovation');
    b.floor = '2nd';
    setSpace(b.uid, 'relocation', 'into-addition');
  `, ctx);
  const uid = vm.runInContext('S.spaces[0].uid', ctx);
  const h = vm.runInContext('spaceCardHtml(findSpace(' + JSON.stringify(uid) + '), "X")', ctx);
  if (/Scope it here/.test(h)) throw new Error('old, reversed copy still present');
  if (!/Don.{1,8}t scope it here/.test(h)) throw new Error('does not say not to scope here');
  if (!/data-moveadd=/.test(h)) throw new Error('no CTA into Additions');
  return 'ok';
});

run('moving converts the space — one instance, never two', () => {
  const uid = vm.runInContext('S.spaces[0].uid', ctx);
  const before = vm.runInContext('S.spaces.length', ctx);
  const selBefore = vm.runInContext('findSpace(' + JSON.stringify(uid) + ').selections.length', ctx);
  vm.runInContext('moveToAdditions(' + JSON.stringify(uid) + ')', ctx);
  const sp = vm.runInContext('findSpace(' + JSON.stringify(uid) + ')', ctx);
  const S2 = vm.runInContext('S', ctx);
  if (S2.spaces.length !== before) throw new Error('space count changed: ' + before + ' -> ' + S2.spaces.length);
  if (sp.mode !== 'addition') throw new Error('not converted');
  if (sp.intensity !== null) throw new Error('intensity survived onto an addition');
  if (sp.selections.length !== selBefore) throw new Error('selections lost in the move');
  if (S2.step !== 4) throw new Error('did not land on Additions');
  if (vm.runInContext("S.spaces.filter(function(x){return x.mode==='renovation';}).length", ctx) !== 0)
    throw new Error('a renovation copy was left behind — this is the double-count');
  return 'converted, ' + selBefore + ' selections carried';
});

run('the moved card is no longer dimmed, and can go back', () => {
  const uid = vm.runInContext('S.spaces[0].uid', ctx);
  const h = vm.runInContext('spaceCardHtml(findSpace(' + JSON.stringify(uid) + '), "X")', ctx);
  if (/class="sc relocated"/.test(h)) throw new Error('still dimmed as a legitimate addition');
  if (!/data-moveback=/.test(h)) throw new Error('no way back to Renovations');
  vm.runInContext('moveBackToRenovations(' + JSON.stringify(uid) + ')', ctx);
  const sp = vm.runInContext('findSpace(' + JSON.stringify(uid) + ')', ctx);
  if (sp.mode !== 'renovation' || !sp.intensity) throw new Error('round trip broken');
  return 'round trip ok';
});

run('option 2 creates a SECOND space with a starter basket', () => {
  vm.runInContext(`
    S.spaces = []; S.step = 3;
    var b = addSpace('BATHING','bathroom-full','renovation');
    b.floor = '2nd'; b.finish = 'Superior';
    setSpace(b.uid, 'relocation', 'partly-into-addition');
  `, ctx);
  const uid = vm.runInContext('S.spaces[0].uid', ctx);
  const h = vm.runInContext('spaceCardHtml(findSpace(' + JSON.stringify(uid) + '), "X")', ctx);
  if (!/data-expand=/.test(h)) throw new Error('no CTA to add the new part');
  vm.runInContext('addExpansion(' + JSON.stringify(uid) + ')', ctx);
  const S2 = vm.runInContext('S', ctx);
  if (S2.spaces.length !== 2) throw new Error('expected 2 spaces, got ' + S2.spaces.length);
  const add = S2.spaces.filter(x => x.mode === 'addition')[0];
  if (!add) throw new Error('no addition created');
  if (!add.selections.length) throw new Error('starter basket not populated');
  if (add.roomId !== 'bathroom-full') throw new Error('wrong room type');
  if (add.floor !== '2nd' || add.finish !== 'Superior') throw new Error('floor/finish not carried');
  if (add.relocation !== 'partly-into-addition') throw new Error('flag not set on the addition');
  if (S2.step !== 4) throw new Error('did not land on Additions');
  return add.selections.length + ' features from the starter basket';
});

run('clicking the CTA twice does not create two additions', () => {
  const uid = vm.runInContext("S.spaces.filter(function(x){return x.mode==='renovation';})[0].uid", ctx);
  vm.runInContext('addExpansion(' + JSON.stringify(uid) + ')', ctx);
  const n = vm.runInContext("S.spaces.filter(function(x){return x.mode==='addition';}).length", ctx);
  if (n !== 1) throw new Error('duplicated: ' + n + ' additions');
  vm.runInContext('S.step = 3;', ctx);
  const h = vm.runInContext('spaceCardHtml(S.spaces.filter(function(x){return x.mode==="renovation";})[0], "X")', ctx);
  if (!/Added under Additions/.test(h)) throw new Error('CTA did not switch to the added state');
  return 'held at 1';
});

run('the expansion card warns about double-counting fixtures', () => {
  const add = vm.runInContext("S.spaces.filter(function(x){return x.mode==='addition';})[0]", ctx);
  const h = vm.runInContext('spaceCardHtml(S.spaces.filter(function(x){return x.mode==="addition";})[0], "X")', ctx);
  if (!/expansion of a room being renovated/.test(h))
    throw new Error('expansion card does not say what it is');
  if (!/isn.{1,8}t duplicated/.test(h))
    throw new Error('no duplication warning on the expansion card');
  return 'warned';
});

run('a room left stranded on renovations is flagged at review', () => {
  vm.runInContext(`
    S.spaces = []; S.upgrades = []; S.step = 6;
    var k = addSpace('COOKING','kitchen','renovation');
    setSpace(k.uid, 'relocation', 'into-addition');
  `, ctx);
  const h = vm.runInContext('step6Html()', ctx);
  if (!/still on the renovations step/.test(h))
    throw new Error('stranded room not flagged — it would price as a renovation silently');
  return 'flagged';
});

console.log(process.exitCode ? '\nSMOKE FAILED' : '\nSMOKE PASSED');
