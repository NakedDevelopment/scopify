const { AsyncLocalStorage } = require('node:async_hooks');

const requestContext = new AsyncLocalStorage();
const origins = {
  'https://pre-alpha-scopify-backend.netlify.app': '/backend',
  'https://img.scopifyapp.com': '/backend',
  'https://os.scopifyapp.com': '/architect',
  'https://app.scopifyapp.com': '',
  'https://stately-lollipop-4badb0.netlify.app': '',
  'https://beta.scopifyapp.com': '',
};

function rewriteText(text, context = requestContext.getStore()) {
  if (!context) return text;
  for (const [host, prefix] of Object.entries(origins)) {
    text = text.split(host).join(`${context.origin}${prefix}`);
  }
  // OS used to own the domain root. Its functions and document links now
  // belong under its own preview prefix, not the homeowner preview.
  if (context.kind === 'architect') {
    text = text.replace(/(["'`])\/(?!\/|architect(?:\/|["'`?#])|backend(?:\/|["'`?#]))(?=[A-Za-z.])/g, '$1/architect/');
    text = text.replace(/(<head[^>]*>)/i, '$1<base href="/architect/">');
  } else if (context.kind === 'backend') {
    text = text.replace(/(["'`])\/(?!\/|backend(?:\/|["'`?#]))(?=(?:api|\.netlify|img)\/)/g, '$1/backend/');
    text = text.replace(/(<head[^>]*>)/i, '$1<base href="/backend/">');
  }
  return text;
}

function requestScope(kind) {
  return (req, res, next) => {
    const host = req.get('x-forwarded-host') || req.get('host');
    if (!host || !/^[a-zA-Z0-9.:[\]-]+$/.test(host)) return res.status(400).send('Invalid host');
    const proto = req.get('x-forwarded-proto')?.split(',')[0] === 'https' || req.secure ? 'https' : 'http';
    requestContext.run({ kind, origin: `${proto}://${host}` }, next);
  };
}

module.exports = { requestContext, requestScope, rewriteText, origins };
