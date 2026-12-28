'use strict';

const { describe, it } = require('node:test'); // pragma: allowlist secret
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const homeownerRoot = path.join(__dirname, 'sites/homeowner');
const GA4_LEAK = 'GA4 (28 Oct 2026)';

function htmlFiles(dir) {
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.html'))
    .map((name) => path.join(dir, name));
}

function commentProblems(html, label) {
  const problems = [];
  let i = 0;
  while (i < html.length) {
    const start = html.indexOf('<!--', i);
    if (start < 0) break;
    const end = html.indexOf('-->', start + 4);
    if (end < 0) {
      problems.push(`${label}: unclosed HTML comment at ${start}`);
      break;
    }
    const inner = html.slice(start + 4, end);
    if (inner.includes('<!--')) {
      problems.push(`${label}: nested <!-- inside an open HTML comment`);
    }
    i = end + 3;
  }
  return problems;
}

function stripComments(html) {
  let out = '';
  let i = 0;
  while (i < html.length) {
    const start = html.indexOf('<!--', i);
    if (start < 0) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, start);
    const end = html.indexOf('-->', start + 4);
    if (end < 0) break;
    i = end + 3;
  }
  return out;
}

function visibleText(html) {
  return stripComments(html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
}

describe('served homeowner HTML comments', () => {
  it('source HTML has no nested comment opens and no visible GA4 comment text', () => {
    const problems = [];
    for (const file of htmlFiles(homeownerRoot)) {
      const html = fs.readFileSync(file, 'utf8');
      const label = path.basename(file);
      problems.push(...commentProblems(html, label));
      if (visibleText(html).includes(GA4_LEAK)) {
        problems.push(`${label}: visible text contains ${GA4_LEAK}`);
      }
    }
    assert.deepEqual(problems, []);
  });

  it('served homeowner pages keep the Google tag comment closed', async () => {
    const { createHomeownerApp } = require('./index.cjs');
    const app = await createHomeownerApp();
    const server = await new Promise((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    const { port } = server.address();
    const routes = [
      '/',
      '/?lp=a',
      '/boston',
      '/wl/sweebe?variant=control',
      '/wl/sweebe?variant=challenger',
      '/scoreboard',
      '/sandbox-booking.html',
      '/privacy-policy.html',
      '/terms-and-conditions.html',
    ];
    try {
      const problems = [];
      for (const route of routes) {
        const response = await fetch(`http://127.0.0.1:${port}${route}`);
        const html = await response.text();
        assert.equal(response.status, 200, route);
        problems.push(...commentProblems(html, route));
        if (visibleText(html).includes(GA4_LEAK)) {
          problems.push(`${route}: visible text contains ${GA4_LEAK}`);
        }
      }
      assert.deepEqual(problems, []);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
