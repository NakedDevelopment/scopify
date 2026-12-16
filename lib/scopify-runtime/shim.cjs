const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const pino = require('pino');
const { rewriteText } = require('./urls.cjs');
const { previewHostBootstrap } = require('./preview-hosts.cjs');
const { architectLinkOpensGate } = require('./access-links.cjs');
const { retiredAuth, retiredPasswordAuthNames, homeownerPhoneAuthBypassNames } = require('./auth.cjs');
const {
  customerRoutesMode,
  sandboxCustomerRoutesAllowed,
  policyForFunction,
  TOKEN_AUDIENCE,
  recordRefusal,
  enforceRecordToken,
} = require('./route-policy.cjs');
const { webhookSignatureRouteNames } = require('./webhook-routes.cjs');
const { getAuth } = require('@clerk/express');
const logger = pino({ name: 'scopify' });

globalThis.Netlify ||= { env: { get: key => process.env[key], has: key => key in process.env } };

// HTTP sweeps must be blocked as well as scheduled invocations.
const sweeps = new Set(['idle-qpo-sweep', 'architect-billing-run', 'consultation-reminder-sweep', 'stage-expiry-sweep']);
const publicFunctions = new Set(['get-multiplier']);

function migrationSafeMode(res) {
  return res.status(503).json({
    error: 'Customer workflows remain disabled until record-level authorization and a safe CRM cutover are reviewed. Managed sign-in is available separately.',
    code: 'MIGRATION_SAFE_MODE',
  });
}

// Byte-for-byte the gate main used before SCOPIFY_CUSTOMER_ROUTES existed.
function legacyPreviewGuard(name, req, res, next) {
  if (retiredPasswordAuthNames.has(name)) {
    const result = retiredAuth();
    return res.status(result.statusCode).set(result.headers).send(result.body);
  }
  // Public photo bytes. The path is checked again inside the image handler
  // (extension allowlist, no traversal). No other function uses this name.
  if (name === 'serve-image') return next();
  if (sweeps.has(name)) {
    const { verifyHeader, headerFrom } = require('./internal-auth.cjs');
    if (!verifyHeader(headerFrom(req), 'sweep', name)) {
      return res.status(401).json({
        error: 'Sweep routes require an internal signature.',
        code: 'SWEEP_SIGNATURE_REQUIRED',
      });
    }
    if (process.env.DISABLE_CRON !== '0') {
      return res.status(503).json({ error: 'Scheduled jobs are disabled during migration.', code: 'CRON_DISABLED' });
    }
    return next();
  }
  if (publicFunctions.has(name) || homeownerPhoneAuthBypassNames.has(name) || webhookSignatureRouteNames.has(name)) {
    // stripe-webhook and daily-webhook are class `webhook` in route-policy.cjs.
    // Closed mode still reaches them with a signature and no Clerk session.
    // architect-billing-webhook is not in this set.
    return next();
  }
  if (architectLinkOpensGate(name, req)) {
    return next();
  }
  let identity;
  try { identity = getAuth(req); } catch { identity = null; }
  if (!identity?.userId || !identity?.sessionId || req.get('authorization')) {
    return res.status(401).set('Cache-Control', 'no-store').json({
      error: 'Secure sign-in is required.',
      code: 'SIGN_IN_REQUIRED',
    });
  }
  return migrationSafeMode(res);
}

function previewGuard(name, req, res, next) {
  if (retiredPasswordAuthNames.has(name)) {
    const result = retiredAuth();
    return res.status(result.statusCode).set(result.headers).send(result.body);
  }
  const mode = customerRoutesMode();
  if (mode === 'closed') return legacyPreviewGuard(name, req, res, next);

  const policy = policyForFunction(name);
  const cls = policy ? policy.class : 'blocked';
  const audience = TOKEN_AUDIENCE[cls];
  if (audience) {
    const allowed = sandboxCustomerRoutesAllowed();
    if (!allowed.ok) {
      const row = recordRefusal({ name, class: cls, reason: allowed.reason, portal: allowed.portal || '' });
      logger.warn({ code: 'CUSTOMER_ROUTES_SANDBOX_REFUSED', name, reason: allowed.reason }, row.message);
      return migrationSafeMode(res);
    }
    return enforceRecordToken(audience, req, res, next);
  }
  if (cls === 'public' && ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  return legacyPreviewGuard(name, req, res, next);
}

async function loadFunctions(fnDir) {
  const functions = {};
  const failures = [];
  for (const filename of fs.readdirSync(fnDir).sort()) {
    const match = filename.match(/^(.+)\.(m?js)$/);
    if (!match) continue;
    try {
      const fullPath = path.join(fnDir, filename);
      const mod = match[2] === 'mjs' ? await import(pathToFileURL(fullPath).href) : require(fullPath);
      if (typeof mod.handler !== 'function' && typeof mod.default !== 'function') continue;
      functions[match[1]] = { name: match[1], v1: mod.handler, v2: mod.default, config: mod.config || {} };
    } catch (error) {
      failures.push({ file: filename, message: error.message });
      logger.error({ file: filename, error: error.message }, 'Function failed to load');
    }
  }
  if (process.env.SCOPIFY_SIMULATE_LOAD_FAILURE === '1') {
    failures.push({ file: 'simulated-load-failure.js', message: 'Simulated function load failure' });
  }
  return { functions, failures };
}

function eventFrom(req) {
  const raw = Buffer.isBuffer(req.body) ? req.body : null;
  const binary = raw && !/json|text|urlencoded|xml|javascript/i.test(req.get('content-type') || '');
  const headers = Object.fromEntries(Object.entries(req.headers).map(([key, value]) => [key, Array.isArray(value) ? value.join(', ') : String(value)]));
  headers['x-nf-client-connection-ip'] ||= req.ip;
  return {
    httpMethod: req.method, path: req.path,
    rawUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
    rawQuery: req.originalUrl.split('?')[1] || '', headers,
    multiValueHeaders: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, [v]])),
    queryStringParameters: Object.fromEntries(Object.entries(req.query).map(([k, v]) => [k, String(Array.isArray(v) ? v.at(-1) : v)])),
    multiValueQueryStringParameters: Object.fromEntries(Object.entries(req.query).map(([k, v]) => [k, [].concat(v).map(String)])),
    body: raw?.length ? raw.toString(binary ? 'base64' : 'utf8') : null,
    isBase64Encoded: !!binary,
  };
}

function makeRoute(fn) {
  return async (req, res) => {
    try {
      if (fn.v1) {
        const result = await fn.v1(eventFrom(req), { callbackWaitsForEmptyEventLoop: false, clientContext: {}, functionName: fn.name });
        if (!result) return res.status(204).end();
        res.status(result.statusCode || 200);
        for (const [key, value] of Object.entries(result.headers || {})) res.set(key, String(value));
        for (const [key, value] of Object.entries(result.multiValueHeaders || {})) res.set(key, [].concat(value).map(String));
        if (!res.get('Content-Type')) res.type('application/json');
        if (result.isBase64Encoded) return res.send(Buffer.from(result.body || '', 'base64'));
        return res.send(rewriteText(typeof result.body === 'string' ? result.body : JSON.stringify(result.body ?? '')));
      }
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (!['connection', 'host', 'content-length', 'transfer-encoding'].includes(key)) headers.set(key, [].concat(value).join(', '));
      }
      const request = new Request(`${req.protocol}://${req.get('host')}${req.originalUrl}`, {
        method: req.method, headers,
        body: !['GET', 'HEAD'].includes(req.method) && req.body?.length ? req.body : undefined,
      });
      const result = await fn.v2(request, {
        params: req.params, geo: {}, ip: req.ip, site: {}, deploy: {},
        requestId: require('node:crypto').randomUUID(),
        cookies: { get: () => undefined, set: () => {}, delete: () => {} },
        json: (value, init) => Response.json(value, init),
      });
      res.status(result.status);
      result.headers.forEach((value, key) => {
        if (!['content-encoding', 'content-length', 'set-cookie'].includes(key)) res.set(key, value);
      });
      const cookies = result.headers.getSetCookie?.() || [];
      if (cookies.length) res.set('set-cookie', cookies);
      res.send(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      logger.error({ name: fn.name, error: error.message }, 'Function request failed');
      if (!res.headersSent) res.status(500).json({ error: 'The request could not be completed. Check the service logs.' });
    }
  };
}

async function mountFunctions(app, fnDir) {
  const loaded = await loadFunctions(fnDir);
  const raw = express.raw({ type: () => true, limit: '30mb' });
  for (const fn of Object.values(loaded.functions)) {
    const route = makeRoute(fn);
    const guard = (req, res, next) => previewGuard(fn.name, req, res, next);
    const routes = new Set([`/.netlify/functions/${fn.name}`, `/api/${fn.name}`, ...[].concat(fn.config.path || [])]);
    for (const routePath of routes) app.all(routePath, guard, raw, route);
  }
  return loaded;
}

function sendFileRewritten(res, file) {
  let text = rewriteText(fs.readFileSync(file, 'utf8'));
  const previewBootstrap = previewHostBootstrap();
  if (previewBootstrap && file.endsWith('.html')) {
    text = text.replace(/<head(\s[^>]*)?>/i, (match) => match + previewBootstrap);
  }
  if (file.endsWith('.html') && process.env.SCOPIFY_EXTERNAL_ACTIONS !== 'enabled') {
    text = text.replace('</body>', '<a href="/backend/" style="position:fixed;bottom:12px;left:12px;z-index:2147483646;padding:8px 12px;background:#fff8e8;color:#5e4821;border:1px solid #d4a76a;border-radius:8px;font:12px system-ui,sans-serif;text-decoration:none;box-shadow:0 2px 8px #0001" aria-label="Preview mode: customer actions disabled. Open migration status.">Preview · Customer actions disabled</a></body>');
  }
  return res.set('Cache-Control', 'no-store').type(path.extname(file)).send(text);
}

function staticWithHostRewrite(rootDir) {
  const root = path.resolve(rootDir);
  const privatePath = /^\/(?:netlify|lib|node_modules|\.data|\.git)(?:\/|$)|(?:^|\/)app\.jsx$|(?:^|\/)(?:server|cron|smoke|verify-index|get-qpos)\.js$|(?:^|\/)(?:package(?:-lock)?\.json|netlify\.toml|\.replit|\.env.*)$/i;
  const staticFiles = express.static(root, { dotfiles: 'ignore', extensions: ['html'], index: 'index.html' });
  return (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) return next();
    let rel;
    try { rel = decodeURIComponent(req.path); } catch { return res.status(400).send('Invalid path'); }
    if (privatePath.test(rel) || rel.split('/').some(part => part.startsWith('.'))) return res.status(404).send('Not found');
    let file = path.resolve(root, `.${rel.endsWith('/') ? rel + 'index.html' : rel}`);
    if (!file.startsWith(root + path.sep)) return res.status(403).end();
    if (!fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html';
    if (/\.(html|js|jsx|css|json|txt|xml)$/i.test(file) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return sendFileRewritten(res, file);
    }
    return staticFiles(req, res, next);
  };
}

module.exports = { logger, loadFunctions, mountFunctions, staticWithHostRewrite, sendFileRewritten, previewGuard, legacyPreviewGuard };
