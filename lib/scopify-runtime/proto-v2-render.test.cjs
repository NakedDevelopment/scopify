const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, 'sites/homeowner/proto-v2-render.js');
const sandbox = {
  window: {},
  document: { hidden: false, getElementById() { return null; } },
  matchMedia() { return { matches: false }; },
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox);
const render = sandbox.ScopifyProtoRender;

test('Maria Marchetti sample prices the prototype range', () => {
  const totals = render.sampleTotals();
  assert.equal(totals.low, 384491);
  assert.equal(totals.high, 438320);
  assert.equal(totals.n, 6);
});

test('fixture screens use the prototype sample, not the Jordan outline', () => {
  const flow0 = render.html('flow:0');
  assert.equal(flow0.includes('Maria'), false);
  assert.match(flow0, /placeholder="06880"/);
  assert.equal(flow0.includes('value="06880"'), false);

  const flow1 = render.html('flow:1');
  assert.match(flow1, /3 of 6/);
  assert.match(flow1, /\$384,491/);

  const flow2 = render.html('flow:2');
  assert.match(flow2, /Kitchen/);
  assert.match(flow2, /Bathroom · full/);
  assert.match(flow2, /Bedroom · primary/);

  const flow3 = render.html('flow:3');
  assert.match(flow3, /Mudroom/);
  assert.match(flow3, /Family Room/);

  const flow5 = render.html('flow:5');
  assert.match(flow5, /\(203\) 555-0148/);
  assert.match(flow5, /\$384,491/);

  const results = render.html('results');
  assert.match(results, /Maria Marchetti/);
  assert.match(results, /Hollow Architecture/);
  assert.match(results, /Maren Reece Studio/);
  assert.match(results, /Bell & Court Architects/);

  const send = render.html('send');
  assert.match(send, /About the \$199 hold/);
  assert.match(send, /Hollow Architecture/);
  assert.match(send, /Maren Reece Studio/);
  assert.match(send, /Bell & Court Architects/);

  const sent = render.html('status:sent');
  assert.match(sent, />Sign in</);
  assert.match(sent, /Signed/);
  assert.match(sent, /Play the architect/);

  const book = render.html('book');
  assert.match(book, /Card number/);
  assert.equal(book.includes('4242'), false);

  const notnow = render.html('notnow');
  assert.equal(notnow.includes('class="tile on"'), false);

  for (const kind of ['ready', 'accepted', 'reminder', 'draft', 'final', 'newlead']) {
    const mail = render.html('mail:' + kind);
    assert.match(mail, /class="mail"/);
  }
  assert.match(render.html('mail:ready'), /\$384,491/);
});
