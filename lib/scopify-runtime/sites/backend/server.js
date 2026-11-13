// ══════════════════════════════════════════════════════════════
// Scopify backend on Replit (was: pre-alpha-scopify-backend on Netlify,
// also served as img.scopifyapp.com).
//   • every netlify/functions/* file at /api/<name> and /.netlify/functions/<name>
//   • v2 custom paths (e.g. /img/:contactId/:file, /api/upload-image)
//   • the four scheduled sweeps (see cron.js)
//   • static: upload.html, image-normalize.js
// Deploy as a Reserved VM: the 5-minute reminder sweep must never sleep.
// ══════════════════════════════════════════════════════════════
const express = require('express');
const path = require('path');
const { mountFunctions, staticWithHostRewrite } = require('./lib/netlify-shim');
const startCron = require('./cron');

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

app.get('/healthz', (req, res) => res.json({ ok: true, service: 'scopify-backend' }));

mountFunctions(app, path.join(__dirname, 'netlify/functions')).then((fns) => {
  app.use(staticWithHostRewrite(__dirname));
  app.use((req, res) => res.status(404).send('Not found'));
  const port = process.env.PORT || 3000;
  app.listen(port, '0.0.0.0', () => console.log(`[backend] listening on ${port}`));
  startCron(fns);
});
