// Finds HubSpot contact and deal property names the runtime and the
// artifacts actually use. The field map is the allow-list. A name that
// shows up here and is missing from the map fails the test.

const fs = require('node:fs');
const path = require('node:path');

const SKIP_DIRS = new Set(['node_modules', 'dist', '.data', 'qa', 'migrations']);
const METHOD_NAMES = new Set([
  'add', 'has', 'get', 'set', 'delete', 'keys', 'values', 'entries', 'map',
  'filter', 'forEach', 'length', 'then', 'catch', 'push', 'pop', 'shift',
  'concat', 'slice', 'join', 'split', 'trim', 'replace', 'includes',
  'indexOf', 'find', 'some', 'every', 'sort', 'reduce', 'constructor',
  'prototype', 'md', 'name', 'options', 'results', 'status', 'message',
]);

// Browser storage keys and measure.js event names match the property
// prefix pattern. They are not HubSpot fields.
const NOT_CRM = new Set([
  'qpo_sent',
  'scopify_ref',
  'scopify_scope_builder',
]);

const STANDARD = new Set([
  'dealname', 'pipeline', 'dealstage', 'email', 'firstname', 'lastname',
  'phone', 'company', 'city', 'state', 'zip', 'website', 'address',
  'createdate', 'hs_object_id', 'hs_lastmodifieddate', 'hs_lead_status',
  'lifecyclestage',
]);

function isPropertyName(name) {
  if (!name || METHOD_NAMES.has(name) || NOT_CRM.has(name)) return false;
  if (!/^[a-z][a-z0-9_]*$/.test(name)) return false;
  if (/^(qpo_|scopify_|architect_|homeowner_|hs_)/.test(name)) return true;
  if (name === 'lifecyclestage') return true;
  return STANDARD.has(name);
}

function sliceBraces(text, openIndex) {
  let depth = 0;
  let quote = '';
  for (let i = openIndex; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === '\\') { i += 1; continue; }
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'" || char === '`') { quote = char; continue; }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(openIndex + 1, i);
    }
  }
  return '';
}

function scanText(text) {
  const names = new Set();
  const add = (name) => { if (isPropertyName(name)) names.add(name); };

  const dot = /\bproperties(?:\?)?\.([A-Za-z_][A-Za-z0-9_]*)/g;
  const bracket = /\bproperties\s*\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g;
  const propName = /\bpropertyName\s*:\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g;
  const custom = /['"]((?:qpo|scopify|architect|homeowner)_[A-Za-z0-9_]+)['"]/g;
  const hsKey = /\b(hs_[a-z0-9_]+|lifecyclestage)\b/g;
  let match;
  for (const re of [dot, bracket, propName, custom, hsKey]) {
    re.lastIndex = 0;
    while ((match = re.exec(text))) add(match[1]);
  }

  const arrayRe = /\bproperties\s*:\s*\[([^\]]*)\]/g;
  while ((match = arrayRe.exec(text))) {
    const quoted = /['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g;
    let item;
    while ((item = quoted.exec(match[1]))) add(item[1]);
  }

  const objectRe = /\b\w*[Pp]roperties\s*[:=]\s*\{/g;
  while ((match = objectRe.exec(text))) {
    const open = match.index + match[0].length - 1;
    const body = sliceBraces(text, open);
    const keyRe = /(?:^|[,{\s])([a-z][a-z0-9_]*)\s*:/g;
    let key;
    while ((key = keyRe.exec(body))) add(key[1]);
  }

  const assigned = /\b(?:dealProperties|contactProperties)\.([a-z][a-z0-9_]*)/g;
  while ((match = assigned.exec(text))) add(match[1]);

  return names;
}

function walk(dir, files) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(js|mjs|cjs|ts|tsx|html|jsx)$/.test(entry.name) && !entry.name.endsWith('.test.cjs')) {
      if (entry.name === 'hubspot-field-map.json' || entry.name === 'hubspot-field-scan.cjs') continue;
      files.push(full);
    }
  }
}

function scanRoots(roots) {
  const files = [];
  for (const root of roots) walk(root, files);
  const found = new Map();
  for (const file of files) {
    const names = scanText(fs.readFileSync(file, 'utf8'));
    for (const name of names) {
      if (!found.has(name)) found.set(name, []);
      found.get(name).push(file);
    }
  }
  return found;
}

function repoRoots(repoRoot) {
  return [
    path.join(repoRoot, 'lib/scopify-runtime'),
    path.join(repoRoot, 'artifacts'),
  ];
}

module.exports = {
  STANDARD,
  isPropertyName,
  scanText,
  scanRoots,
  repoRoots,
};
