// Every outbound message goes through sendMail.
//
// SCOPIFY_MAILER
//   outbox (default)       store the message in memory and .data/outbox
//   allowlist-send         Gmail connector, only for MAIL_ALLOWED_PATTERN,
//                          and only when SCOPIFY_EXTERNAL_ACTIONS=enabled
//   live                   throws "not enabled in this build"
//
// The Gmail connector call lives in this file alone.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { requireClass } = require('./internal-auth.cjs');

const FORBIDDEN = [
  /google-mail/,
  /\.sendMail\s*\(/,
  /messages\/send/,
  /nodemailer\.createTransport/,
  /require\(['"]nodemailer['"]\)/,
  /from ['"]nodemailer['"]/,
  /mail-composer/,
];

const memory = [];
const reasons = [];
let connectorImpl = null;

function mode() {
  const value = String(process.env.SCOPIFY_MAILER || 'outbox').trim().toLowerCase();
  if (value === 'allowlist-send' || value === 'live' || value === 'outbox') return value;
  return 'outbox';
}

function allowedPattern() {
  return process.env.MAIL_ALLOWED_PATTERN || '@example.com';
}

function outboxDir() {
  return path.resolve(process.env.SCOPIFY_OUTBOX_DIR || path.join(process.cwd(), '.data', 'outbox'));
}

function addressList(value) {
  return String(value || '').split(',').map(part => part.trim()).filter(Boolean);
}

function matchesAllowlist(address) {
  const pattern = allowedPattern();
  const lower = String(address || '').toLowerCase();
  if (pattern.startsWith('@')) return lower.endsWith(pattern.toLowerCase());
  return new RegExp(pattern, 'i').test(lower);
}

function logReason(reason, detail) {
  const entry = { at: new Date().toISOString(), reason, detail: detail || {} };
  reasons.push(entry);
  console.log(`[mailer] ${reason}`);
  return entry;
}

function remember(message) {
  memory.push(message);
  const dir = outboxDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${message.id}.json`), JSON.stringify(message, null, 2));
  return message;
}

function loadFromDisk() {
  const dir = outboxDir();
  if (!fs.existsSync(dir)) return;
  const seen = new Set(memory.map(row => row.id));
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const row = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
      if (row && row.id && !seen.has(row.id)) {
        memory.push(row);
        seen.add(row.id);
      }
    } catch { /* a partial write is skipped */ }
  }
}

function listMessages() {
  loadFromDisk();
  return memory.slice();
}

function getMessage(id) {
  return listMessages().find(row => row.id === id) || null;
}

function clearOutbox() {
  memory.length = 0;
  reasons.length = 0;
  const dir = outboxDir();
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (name.endsWith('.json')) fs.unlinkSync(path.join(dir, name));
  }
}

function getReasons() {
  return reasons.slice();
}

function setConnector(fn) {
  connectorImpl = fn || null;
}

async function defaultConnector(raw) {
  const { ReplitConnectors } = require('@replit/connectors-sdk');
  const MailComposer = require('nodemailer/lib/mail-composer');
  const connectors = new ReplitConnectors();
  const profile = await connectors.proxy('google-mail', '/gmail/v1/users/me/profile', { method: 'GET' });
  if (!profile.ok) throw new Error(`Gmail sender unavailable (${profile.status})`);
  const sender = (await profile.json()).emailAddress;
  const compiled = new MailComposer({ ...raw, from: raw.from || `Scopify <${sender}>` }).compile();
  compiled.keepBcc = true;
  const bytes = await compiled.build();
  const response = await connectors.proxy('google-mail', '/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: bytes.toString('base64url') }),
  });
  if (!response.ok) throw new Error(`Gmail delivery failed (${response.status})`);
  const sent = await response.json();
  return { messageId: sent.id, accepted: addressList(raw.to) };
}

async function sendMail(options) {
  const selected = mode();
  const to = addressList(options.to);
  if (selected === 'live') {
    const error = new Error('not enabled in this build');
    error.code = 'MAILER_LIVE_DISABLED';
    throw error;
  }

  if (selected === 'allowlist-send') {
    if (process.env.SCOPIFY_EXTERNAL_ACTIONS !== 'enabled') {
      const reason = logReason('allowlist-send blocked: SCOPIFY_EXTERNAL_ACTIONS is not enabled', { to });
      return { ok: false, blocked: true, reason: reason.reason, delivered: false };
    }
    const blocked = to.filter(address => !matchesAllowlist(address));
    if (!to.length || blocked.length) {
      const reason = logReason(
        `recipient outside MAIL_ALLOWED_PATTERN (${allowedPattern()})`,
        { to, blocked },
      );
      return { ok: false, blocked: true, reason: reason.reason, delivered: false };
    }
    const send = connectorImpl || defaultConnector;
    const delivered = await send({ ...options, to: to.join(', ') });
    return { ok: true, blocked: false, delivered: true, ...delivered };
  }

  const message = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    mode: 'outbox',
    from: options.from || process.env.EMAIL_USER || 'Scopify <noreply@example.com>',
    replyTo: options.replyTo || '',
    to,
    cc: addressList(options.cc),
    bcc: addressList(options.bcc),
    subject: String(options.subject || ''),
    html: options.html || '',
    text: options.text || '',
    template: options.template || '',
    idempotencyKey: options.idempotencyKey || '',
    dryRun: !!options.dryRun,
  };
  remember(message);
  return { ok: true, blocked: false, delivered: false, stored: true, id: message.id };
}

function scanSource(filename, source) {
  const hits = [];
  const lines = String(source).split(/\n/);
  lines.forEach((line, index) => {
    if (FORBIDDEN.some(pattern => pattern.test(line))) {
      hits.push({ file: filename, line: index + 1, text: line.trim().slice(0, 180) });
    }
  });
  return hits;
}

function findDirectSends(roots) {
  const skipDir = new Set(['node_modules', 'dist', '.data', 'mail-snapshots', 'qa']);
  const hits = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skipDir.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(cjs|mjs|js|ts|tsx)$/.test(entry.name)) continue;
      if (entry.name === 'mailer.cjs') continue;
      hits.push(...scanSource(full, fs.readFileSync(full, 'utf8')));
    }
  };
  for (const root of roots) walk(root);
  return hits;
}

function repoRoots() {
  const repo = path.resolve(__dirname, '../..');
  return [
    path.join(repo, 'lib'),
    path.join(repo, 'scripts'),
    path.join(repo, 'artifacts'),
  ];
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function displayHtml(html) {
  return String(html || '')
    .replace(/https:\/\/img\.scopifyapp\.com/g, '')
    .replace(/https:\/\/os\.scopifyapp\.com/g, '')
    .replace(/https:\/\/(?:app|beta)\.scopifyapp\.com/g, '');
}

function mountOutbox(app) {
  const guard = (req, res, next) => {
    if (!requireClass(req, res, 'admin', 'console')) return;
    next();
  };
  app.get('/outbox', guard, (req, res) => {
    const rows = listMessages();
    const prefix = req.baseUrl || '';
    const items = rows.map(row => `
      <li>
        <a href="${prefix}/outbox/${encodeURIComponent(row.id)}">${escapeHtml(row.subject || '(no subject)')}</a>
        <div>${escapeHtml(row.to.join(', '))} · ${escapeHtml(row.template || 'message')} · ${escapeHtml(row.at)}</div>
      </li>`).join('');
    res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Scopify outbox</title>
<style>body{font:16px system-ui,sans-serif;background:#f0ede6;color:#1a3d28;margin:0}main{max-width:760px;margin:6vh auto;padding:24px}a{color:#2b5b3c}li{margin:16px 0}div{color:#5e4821;font-size:14px}</style>
</head><body><main>
<h1>Outbox</h1>
<p>Mailer mode <strong id="mailer-mode">${escapeHtml(mode())}</strong>. These messages were stored locally. Nothing was handed to the Gmail connector.</p>
<p>${rows.length} message${rows.length === 1 ? '' : 's'}.</p>
<ul id="outbox-list">${items || '<li>No messages.</li>'}</ul>
<p><a href="${prefix || '/backend'}/">Backend status</a></p>
</main></body></html>`);
  });
  app.get('/outbox/:id', guard, (req, res) => {
    const row = getMessage(req.params.id);
    if (!row) return res.status(404).json({ error: 'Not found' });
    const prefix = req.baseUrl || '';
    const shown = displayHtml(row.html);
    const originalHrefs = [...String(row.html).matchAll(/href="([^"]+)"/g)].map(match => match[1]);
    const links = originalHrefs.map(href => {
      const local = displayHtml(href);
      const label = local.replace(/([?&]t=)[^&#\s"]+/g, '$1');
      const open = local.startsWith('/')
        ? `<a class="signed-link" href="${escapeHtml(local)}">${escapeHtml(label)}</a>`
        : '';
      return `<li>${open}<code>${escapeHtml(label)}</code></li>`;
    }).join('');
    res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(row.subject)}</title>
<style>body{font:16px system-ui,sans-serif;background:#f0ede6;color:#1a3d28;margin:0}main{max-width:800px;margin:4vh auto;padding:24px}code{word-break:break-all}iframe{width:100%;min-height:480px;border:1px solid #d4a76a;background:#fff}</style>
</head><body><main>
<p><a href="${prefix}/outbox">Back to outbox</a></p>
<h1>${escapeHtml(row.subject)}</h1>
<p>To ${escapeHtml(row.to.join(', '))}</p>
<h2>Links</h2>
<ul id="original-links">${links}</ul>
<iframe sandbox="" srcdoc="${escapeHtml(shown)}" title="Message preview"></iframe>
</main></body></html>`);
  });
}

module.exports = {
  mode,
  allowedPattern,
  sendMail,
  listMessages,
  getMessage,
  clearOutbox,
  getReasons,
  setConnector,
  scanSource,
  findDirectSends,
  repoRoots,
  displayHtml,
  mountOutbox,
};
