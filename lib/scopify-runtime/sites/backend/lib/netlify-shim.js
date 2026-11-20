// ══════════════════════════════════════════════════════════════
// netlify-shim.js — runs Netlify Functions (v1 and v2) on Express
// Copied identically into each Repl as lib/netlify-shim.js.
// ══════════════════════════════════════════════════════════════
const express = require('express');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

// v2 functions call Netlify.env.get('X')
globalThis.Netlify = globalThis.Netlify || { env: { get: (k) => process.env[k], has: (k) => k in process.env } };

const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'te', 'trailer']);
const TEXTY = /json|text|x-www-form-urlencoded|xml|javascript|graphql/i;

function trustedClientIp(req) {
  if (req.ip) return String(req.ip).trim();
  const xff = String(req.headers['x-forwarded-for'] || '');
  const hops = xff.split(',').map((s) => s.trim()).filter(Boolean);
  if (hops.length) return hops[hops.length - 1];
  return String(req.socket?.remoteAddress || '').trim() || 'unknown';
}

function toEvent(req) {
  const ct = req.headers['content-type'] || '';
  const raw = Buffer.isBuffer(req.body) && req.body.length ? req.body : null;
  const isText = !raw || TEXTY.test(ct);
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
  const trustedIp = trustedClientIp(req);
  headers['x-nf-client-connection-ip'] = trustedIp;
  headers['client-ip'] = trustedIp;
  const qs = {}; const mqs = {};
  for (const [k, v] of Object.entries(req.query)) { const arr = [].concat(v).map(String); qs[k] = arr[arr.length - 1]; mqs[k] = arr; }
  return {
    httpMethod: req.method,
    path: req.path,
    rawUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
    rawQuery: req.originalUrl.split('?')[1] || '',
    headers,
    multiValueHeaders: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, [v]])),
    queryStringParameters: qs,
    multiValueQueryStringParameters: mqs,
    body: raw ? (isText ? raw.toString('utf8') : raw.toString('base64')) : null,
    isBase64Encoded: !!raw && !isText,
  };
}

function toRequest(req) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k.toLowerCase()) && k !== 'content-length') headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
  const hasBody = !['GET', 'HEAD'].includes(req.method) && Buffer.isBuffer(req.body) && req.body.length;
  return new Request(`${req.protocol}://${req.get('host')}${req.originalUrl}`, {
    method: req.method, headers, body: hasBody ? req.body : undefined,
  });
}

function sendV1(res, r) {
  if (!r) return res.status(204).end();
  res.status(r.statusCode || 200);
  for (const [k, v] of Object.entries(r.headers || {})) res.set(k, String(v));
  for (const [k, v] of Object.entries(r.multiValueHeaders || {})) res.set(k, [].concat(v).map(String));
  const b = r.body == null ? '' : r.body;
  // No content-type from the function: never let Express default to text/html
  // (that would turn an echoed error string into a reflected-HTML page).
  if (!res.get('content-type')) res.type(typeof b === 'string' && /^\s*[[{]/.test(b) ? 'application/json' : 'text/plain');
  res.send(r.isBase64Encoded ? Buffer.from(b, 'base64') : (typeof b === 'string' ? b : JSON.stringify(b)));
}

async function sendV2(res, r) {
  if (!r) return res.status(204).end();
  res.status(r.status);
  const cookies = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  r.headers.forEach((v, k) => { if (k.toLowerCase() !== 'set-cookie' && k.toLowerCase() !== 'content-encoding') res.set(k, v); });
  if (cookies.length) res.set('set-cookie', cookies);
  res.send(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
}

// Netlify's "function context" (v1). Only the bits these functions could touch.
const v1Context = () => ({ callbackWaitsForEmptyEventLoop: false, clientContext: {}, functionName: '' });

async function loadFunctions(fnDir) {
  const fns = {};
  for (const f of fs.readdirSync(fnDir).sort()) {
    const m = f.match(/^(.+)\.(m?js)$/); if (!m) continue;
    const full = path.join(fnDir, f);
    let mod;
    try {
      mod = m[2] === 'mjs' ? await import(pathToFileURL(full).href) : require(full);
    } catch (e) { console.error(`[load] ${f} failed:`, e.message); continue; }
    const v1 = typeof mod.handler === 'function' ? mod.handler : null;
    const v2 = typeof mod.default === 'function' ? mod.default : null;
    if (!v1 && !v2) continue; // a helper library (scopify-data.js, qpo-cost.js, ...), not an endpoint
    fns[m[1]] = { name: m[1], v1, v2, config: mod.config || {} };
  }
  return fns;
}

function makeRoute(fn) {
  return async (req, res) => {
    const t0 = Date.now();
    try {
      if (fn.v1) sendV1(res, await fn.v1(toEvent(req), v1Context()));
      else await sendV2(res, await fn.v2(toRequest(req), {
        params: req.params || {}, geo: {}, ip: trustedClientIp(req), site: {}, deploy: {}, requestId: String(t0),
        cookies: { get: () => undefined, set: () => {}, delete: () => {} },
        json: (o, init) => Response.json(o, init),
        ip: trustedClientIp(req),
      }));
    } catch (e) {
      console.error(`[fn ${fn.name}]`, e);
      if (!res.headersSent) res.status(500).json({ error: e.message });
    } finally {
      console.log(`${req.method} ${req.originalUrl} → ${fn.name} ${res.statusCode} ${Date.now() - t0}ms`);
    }
  };
}

// Mounts every function at /.netlify/functions/<name> and /api/<name>, plus any v2 config.path.
async function mountFunctions(app, fnDir) {
  const fns = await loadFunctions(fnDir);
  const raw = express.raw({ type: () => true, limit: '30mb' }); // raw bytes: Stripe/Daily signatures need them untouched
  for (const fn of Object.values(fns)) {
    const route = makeRoute(fn);
    app.all(`/.netlify/functions/${fn.name}`, raw, route);
    app.all(`/api/${fn.name}`, raw, route);
    for (const p of [].concat(fn.config.path || [])) app.all(p, raw, route);
  }
  console.log(`[shim] mounted ${Object.keys(fns).length} functions: ${Object.keys(fns).join(', ')}`);
  return fns;
}

// Invoke a function with no HTTP request (for cron jobs).
async function invoke(fn) {
  if (fn.v1) return fn.v1({ httpMethod: 'POST', path: `/.netlify/functions/${fn.name}`, headers: {}, queryStringParameters: {}, multiValueQueryStringParameters: {}, body: JSON.stringify({ next_run: new Date().toISOString() }), isBase64Encoded: false }, v1Context());
  return fn.v2(new Request(`http://localhost/.netlify/functions/${fn.name}`, { method: 'POST', body: JSON.stringify({ next_run: new Date().toISOString() }) }), { params: {}, geo: {} });
}

// ── Host rewriting for static files ──────────────────────────────
// The front end hard-codes production hosts. Set any of these env vars and
// text files are served with that host swapped, so the same files work on
// a *.replit.app URL for testing and on the real domains in production.
function hostMap() {
  const pairs = [];
  const add = (env, ...froms) => { const to = (process.env[env] || '').replace(/\/+$/, ''); if (to) froms.forEach((f) => pairs.push([f, to])); };
  add('BACKEND_URL', 'https://pre-alpha-scopify-backend.netlify.app');
  add('OS_URL', 'https://os.scopifyapp.com');
  add('APP_URL', 'https://app.scopifyapp.com', 'https://stately-lollipop-4badb0.netlify.app', 'https://beta.scopifyapp.com');
  add('IMG_URL', 'https://img.scopifyapp.com');
  return pairs;
}

function staticWithHostRewrite(rootDir, { noCacheHtml = true } = {}) {
  const pairs = hostMap();
  const serveStatic = express.static(rootDir, { extensions: ['html'], dotfiles: 'ignore', index: 'index.html' });
  const REWRITABLE = /\.(html|js|jsx|css|json|txt|xml)$/i;
  // Server code, secrets-adjacent files and dependencies are never served.
  const PRIVATE = /^\/(netlify|lib|node_modules|\.data|\.git|\.config)(\/|$)|^\/(server|cron|start)\.js$|^\/(package(-lock)?\.json|netlify\.toml|\.replit|replit\.nix|\.env.*|README-REPLIT\.md)$/i;
  return (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) return next();
    if (PRIVATE.test(req.path)) return res.status(404).send('Not found');
    let rel = decodeURIComponent(req.path);
    if (rel.endsWith('/')) rel += 'index.html';
    let file = path.join(rootDir, rel);
    if (!file.startsWith(rootDir)) return res.status(403).end();
    if (!fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html';
    const isHtml = /\.html$/i.test(file);
    if (noCacheHtml && (isHtml || !path.extname(req.path))) res.set('Cache-Control', 'public, max-age=0, must-revalidate');
    if (!pairs.length || !REWRITABLE.test(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return serveStatic(req, res, next);
    let text = fs.readFileSync(file, 'utf8');
    for (const [from, to] of pairs) text = text.split(from).join(to);
    res.type(path.extname(file)).send(text);
  };
}

function sendFileRewritten(res, file) {
  const pairs = hostMap();
  let text = fs.readFileSync(file, 'utf8');
  for (const [from, to] of pairs) text = text.split(from).join(to);
  res.set('Cache-Control', 'public, max-age=0, must-revalidate').type('html').send(text);
}

module.exports = { mountFunctions, invoke, staticWithHostRewrite, sendFileRewritten };
