const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, 'sites/homeowner/index.html'), 'utf8');
const ownHostExpression = html.match(/var scopifyOwn = ([\s\S]*?);/)[1];

function isMarketplace(wlh, extra = []) {
  return vm.runInNewContext(`Boolean(${ownHostExpression})`, {
    wlh,
    window: { SCOPIFY_EXTRA_PREVIEW_HOSTS: extra },
  });
}

test('published and preview marketplace hosts never enter white-label CRM lookup', () => {
  for (const host of [
    'scopify-starter.replit.app',
    'scopify-scopify.replit.app',
    'workspace-preview.example.replit.dev',
    'app.scopifyapp.com',
    'beta.scopifyapp.com',
    'localhost',
    '127.0.0.1',
  ]) {
    assert.equal(isMarketplace(host), true, host);
  }
});

test('architect custom domains retain white-label behavior', () => {
  for (const host of [
    'renovations.example.com',
    'another-project.replit.app',
    'scopify-starter.replit.app.example.com',
    'workspace.replit.dev.example.com',
  ]) {
    assert.equal(isMarketplace(host), false, host);
  }
});
