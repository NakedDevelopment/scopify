const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { mountFunctions, staticWithHostRewrite, sendFileRewritten, logger } = require('./shim.cjs');
const { requestScope } = require('./urls.cjs');
const { installAuth } = require('./auth.cjs');
const { customerRoutesMode } = require('./route-policy.cjs');
const { bookingServices, webhookConfiguredFlags } = require('./service-modes.cjs');
const { describeDatabase } = require('./db-mirror.cjs');
const { mountSandboxBooking } = require('./sandbox-booking.cjs');
const { mountImages } = require('./images.cjs');
const { mode: mailerMode, mountOutbox } = require('./mailer.cjs');
const { startScheduler, describeScheduler, mountJobRoutes } = require('./scheduler.cjs');
const {
  requestLogger, maintenanceGate, metricsCounter, mountBackendOps,
} = require('./observability.cjs');
require('./connectors.cjs').installLegacyFetchBridge();

const site = name => path.join(__dirname, 'sites', name);

function baseApp(kind) {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(requestScope(kind));
  app.use(requestLogger);
  app.use(metricsCounter);
  app.use(maintenanceGate);
  return app;
}

async function createHomeownerApp() {
  customerRoutesMode();
  const app = baseApp('homeowner');
  const root = site('homeowner');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'market-copy.js'), 'utf8') + '\nthis.slugs = allSlugs();', sandbox);
  const markets = new Set(sandbox.slugs);
  mountSandboxBooking(app);
  app.get('/healthz', (req, res) => res.json({ ok: true, service: 'scopify-homeowner', markets: markets.size }));
  // The archive references hero.jpg but does not include it. Reuse its own
  // supplied default photograph rather than leaving an empty hero panel.
  app.get('/hero.jpg', (req, res) => res.sendFile(path.join(root, 'situations/default.jpg')));
  app.get('/architects', (req, res) => sendFileRewritten(res, path.join(site('architect'), 'architects.html')));
  // The landing asks the Netlify Image CDN for same-origin photographs
  // (/.netlify/images?url=/product-view.jpg&w=640). That path is not a
  // file, and the static middleware rejects dot-segments, so without this
  // route every srcset entry 404s. The page already crops with object-fit,
  // so the original file is the right bytes.
  app.get('/.netlify/images', (req, res) => {
    let raw = '';
    try { raw = decodeURIComponent(String(req.query.url || '')); } catch { return res.status(400).end(); }
    const clean = raw.split('?')[0];
    if (!clean.startsWith('/') || clean.includes('..') || clean.includes('\\') || clean.includes('\0')) {
      return res.status(404).end();
    }
    const file = path.resolve(root, `.${clean}`);
    if (!file.startsWith(root + path.sep) || !/\.(jpe?g|png|webp|gif|avif)$/i.test(file) || !fs.existsSync(file)) {
      return res.status(404).end();
    }
    res.set('Cache-Control', 'public, max-age=86400');
    return res.sendFile(file);
  });
  app.get(/^\/(?:favicon\.ico|favicon-?32\.png|apple-?touch-?icon\.png|icon-?512\.png)$/i, (req, res, next) => {
    const host = req.hostname;
    const canonical = req.path.slice(1).toLowerCase().replace(/^favicon32/, 'favicon-32').replace(/^appletouchicon/, 'apple-touch-icon').replace(/^icon512/, 'icon-512');
    const file = path.join(root, 'brand', host, canonical);
    if (fs.existsSync(file)) return res.sendFile(file);
    next();
  });
  app.get('/:market', (req, res, next) => markets.has(req.params.market) ? sendFileRewritten(res, path.join(root, 'index.html')) : next());
  // V3 QA harness: architect HTML pages fetch `/fixtures/*.json` from the site root.
  app.use('/fixtures', express.static(path.join(site('architect'), 'fixtures'), { dotfiles: 'deny', index: false }));
  app.use(staticWithHostRewrite(root));
  app.use((req, res) => res.status(404).send('Not found'));
  return app;
}

async function createArchitectApp() {
  customerRoutesMode();
  const outer = baseApp('architect');
  await installAuth(outer);
  const app = express();
  const root = site('architect');
  const loaded = await mountFunctions(app, path.join(root, 'netlify/functions'));
  app.get('/healthz', (req, res) => res.json({ ok: loaded.failures.length === 0, service: 'scopify-architect', functions: Object.keys(loaded.functions).length }));
  const securePublic = path.join(__dirname, '../../artifacts/scopify-architect/dist/public');
  // Never serve the old browser-storage authentication wrapper.
  app.get(['/app.jsx', '/index', '/index.html'], (req, res) => {
    if (req.path === '/app.jsx') return res.status(410).send('Legacy authentication client retired.');
    res.set('Cache-Control', 'no-store').sendFile(path.join(securePublic, 'index.html'));
  });
  app.use('/assets', express.static(path.join(securePublic, 'assets'), { dotfiles: 'deny', index: false }));
  app.get('/logo.svg', (req, res) => res.sendFile(path.join(securePublic, 'logo.svg')));
  app.get('/scopify-mark.png', (req, res) => res.sendFile(path.join(securePublic, 'scopify-mark.png')));
  app.get('/leads', (req, res) => sendFileRewritten(res, path.join(root, 'leads.html')));
  app.get(['/', '/sign-in', '/sign-in/*', '/sign-up', '/sign-up/*', '/user-portal', '/account', '/account/*'], (req, res) => {
    res.set('Cache-Control', 'no-store').sendFile(path.join(securePublic, 'index.html'));
  });
  app.use(staticWithHostRewrite(root));
  app.get('*', (req, res) => res.status(404).send('Not found'));
  outer.get('/architects', (req, res) => sendFileRewritten(res, path.join(root, 'architects.html')));
  outer.get(/^\/architect$/, (req, res) => res.redirect(308, '/architect/'));
  outer.use('/architect', app);
  return outer;
}

async function createBackendApp() {
  customerRoutesMode();
  const outer = baseApp('backend');
  const app = express();
  const root = site('backend');
  const schedulerState = startScheduler();
  mountImages(app);
  const loaded = await mountFunctions(app, path.join(root, 'netlify/functions'));
  mountOutbox(app);
  mountJobRoutes(app);
  mountSandboxBooking(app);
  // Same handlers on the outer app, registered before Clerk, so the status
  // page and the sandbox booking path still answer when Clerk keys are absent.
  // Neither route reads or writes HubSpot.
  mountSandboxBooking(outer);
  const status = () => {
    const services = bookingServices();
    const webhooks = webhookConfiguredFlags();
    return {
      ok: loaded.failures.length === 0,
      status: loaded.failures.length === 0 ? 'ok' : 'error',
      service: 'scopify-backend',
      mode: process.env.SCOPIFY_EXTERNAL_ACTIONS === 'enabled' ? 'connected' : 'migration-safe',
      authentication: 'managed',
      legacyAuthentication: 'password-retired',
      homeownerPhoneAuth: 'enabled',
      customerActions: 'disabled',
      functions: Object.keys(loaded.functions).length,
      failedFunctions: loaded.failures.map(item => item.file),
      scheduledJobs: schedulerState.started ? 'enabled' : 'disabled',
      scheduler: describeScheduler(schedulerState).scheduler,
      mailer: mailerMode(),
      storageConfigured: !!process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID,
      payments: services.payments,
      paymentsDetail: services.paymentsDetail,
      video: services.video,
      videoDetail: services.videoDetail,
      stripeWebhookConfigured: webhooks.stripeWebhookConfigured,
      dailyWebhookConfigured: webhooks.dailyWebhookConfigured,
      crm: require('./crm-target.cjs').describeTarget(),
      database: describeDatabase().label,
    };
  };
  const sendStatusPage = (req, res) => {
    const data = status();
    const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Scopify — Backend</title><style>body{margin:0;background:#f0ede6;color:#1a3d28;font:16px system-ui,sans-serif}main{max-width:760px;margin:8vh auto;padding:32px}h1{font-size:42px;margin:12px 0}p{line-height:1.6}section{background:#fff;padding:24px;border-radius:16px;margin-top:24px}dl{display:grid;grid-template-columns:1fr 1fr;gap:16px}dd{margin:0}a{color:#2b5b3c}nav{display:flex;gap:24px;flex-wrap:wrap}small{letter-spacing:.15em}pre{white-space:pre-wrap}.detail{grid-column:1 / -1;color:#5e4821;font-size:14px}</style></head><body><main><small>SCOPIFY</small><h1>Backend</h1><p>The original functions are running in migration-safe mode. Customer actions remain disabled until the test services are ready.</p><nav><a href="/">Homeowner</a><a href="/architect/">Architect</a><a href="/sandbox-booking.html">Sandbox booking</a><a href="/backend/upload.html">Uploads</a><a href="/backend/healthz">Health</a></nav><section><dl><dt>Functions loaded</dt><dd>${data.functions}</dd><dt>Load failures</dt><dd>${loaded.failures.length}</dd><dt>Scheduled jobs</dt><dd>${esc(data.scheduledJobs)}</dd><dt>Mailer mode</dt><dd id="mailer-mode">${esc(data.mailer)}</dd><dt>Scheduler</dt><dd id="scheduler-state">${esc(data.scheduler)}</dd><dt>Payments</dt><dd id="payments-mode">${esc(data.payments)}</dd><dt>Video</dt><dd id="video-mode">${esc(data.video)}</dd><dt>Stripe webhook configured</dt><dd id="stripe-webhook-configured">${data.stripeWebhookConfigured ? 'yes' : 'no'}</dd><dt>Daily webhook configured</dt><dd id="daily-webhook-configured">${data.dailyWebhookConfigured ? 'yes' : 'no'}</dd><dt>App Storage</dt><dd>${data.storageConfigured ? 'Configured' : 'Not configured'}</dd><dt>CRM</dt><dd id="crm-mode">${esc(data.crm.label)}</dd><dt>Database</dt><dd id="database-mode">${esc(data.database)}</dd><dd class="detail">${esc(data.paymentsDetail)} ${esc(data.videoDetail)}</dd></dl></section><p>No customer emails or scheduled jobs are triggered by opening these previews. Sandbox booking can place a Stripe test hold, or a labeled fake hold, and does not write to HubSpot.</p></main></body></html>`);
  };
  const sendHealth = (req, res) => res.status(loaded.failures.length ? 503 : 200).json(status());
  const sendSandboxPage = (req, res) => {
    sendFileRewritten(res, path.join(site('homeowner'), path.basename(req.path)));
  };
  app.get(['/healthz', '/api/healthz', '/status'], sendHealth);
  app.get(['/sandbox-booking.html', '/consultation-room.html'], sendSandboxPage);
  app.get('/', sendStatusPage);
  app.use(staticWithHostRewrite(root));
  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  mountBackendOps(outer, loaded);
  outer.get(['/backend', '/backend/'], sendStatusPage);
  outer.get(['/healthz', '/api/healthz', '/status', '/backend/healthz', '/backend/api/healthz', '/backend/status'], sendHealth);
  outer.get(['/sandbox-booking.html', '/consultation-room.html'], sendSandboxPage);
  await installAuth(outer, { sessionRoute: true });
  outer.get(/^\/backend$/, (req, res) => res.redirect(308, '/backend/'));
  outer.use('/backend', app);
  // Preserve the original function aliases and generated image links.
  outer.use(app);
  logger.info({ count: Object.keys(loaded.functions).length, failures: loaded.failures.length, scheduler: schedulerState.started ? 'on' : 'off', mailer: mailerMode() }, 'Scopify backend mounted');
  return outer;
}

module.exports = { createHomeownerApp, createArchitectApp, createBackendApp };
