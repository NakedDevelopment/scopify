// ══════════════════════════════════════════════════════════════
// Scopify OS (architect portal) on Replit (was: os.scopifyapp.com on Netlify).
//   • netlify/functions/* at /.netlify/functions/<name> and /api/<name>
//   • static React app (index.html + app.jsx, compiled in the browser)
//   • SPA fallback: any other path → index.html (was the `redirects` file)
// ══════════════════════════════════════════════════════════════
const express = require('express');
const path = require('path');
const { mountFunctions, staticWithHostRewrite, sendFileRewritten } = require('./lib/netlify-shim');

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

app.get('/healthz', (req, res) => res.json({ ok: true, service: 'scopify-os' }));

mountFunctions(app, path.join(__dirname, 'netlify/functions')).then(() => {
  app.use(staticWithHostRewrite(__dirname));
  app.get('*', (req, res) => sendFileRewritten(res, path.join(__dirname, 'index.html')));
  const port = process.env.PORT || 3000;
  app.listen(port, '0.0.0.0', () => console.log(`[os] listening on ${port}`));
});
