// Public architect photos. Bytes come from the blob shim: Replit Object
// Storage when REPL_ID or REPLIT_DEPLOYMENT is set (and BLOBS_BACKEND is
// not disk), otherwise .data/blobs. This path is the only migration-gate
// bypass added for files. Customer routes stay gated.

const { getStore } = require('@netlify/blobs');

const TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function json(status, body, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}

function rawPathname(req) {
  const raw = req instanceof Request ? req.url : (req.originalUrl || req.url || '/');
  const noQuery = String(raw).split('#')[0].split('?')[0];
  if (/^https?:\/\//i.test(noQuery)) return noQuery.replace(/^https?:\/\/[^/]+/i, '') || '/';
  return noQuery.startsWith('/') ? noQuery : `/${noQuery}`;
}

function header(req, name) {
  if (req.headers && typeof req.headers.get === 'function') return req.headers.get(name);
  if (!req.headers) return undefined;
  const value = req.headers[name.toLowerCase()];
  return Array.isArray(value) ? value.join(', ') : value;
}

async function handleImageRequest(req) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return json(405, { error: 'Method not allowed' });
  }
  const pathname = rawPathname(req);
  let decoded = pathname;
  try { decoded = decodeURIComponent(pathname); } catch {
    return json(400, { error: 'Invalid path' });
  }
  if (decoded.includes('..') || decoded.includes('\\') || decoded.includes('\0')) {
    return json(400, { error: 'Invalid path' });
  }
  const match = decoded.match(/^\/img\/([A-Za-z0-9][A-Za-z0-9_-]{0,80})\/(hero|p1|p2|p3)\.([A-Za-z0-9]+)$/);
  if (!match) {
    const loose = decoded.match(/^\/img\/([^/]+)\/([^/]+)$/);
    const ext = loose ? String(loose[2].split('.').pop() || '').toLowerCase() : '';
    if (loose && ext && !TYPES[ext]) return json(400, { error: 'Extension not allowed' });
    return json(404, { error: 'Not found' });
  }
  const [, contactId, slot, extRaw] = match;
  const ext = extRaw.toLowerCase();
  if (!TYPES[ext]) return json(400, { error: 'Extension not allowed' });
  const key = `${contactId}/${slot}.${ext}`;
  let blob;
  try {
    blob = await getStore('architect-images').getWithMetadata(key, { type: 'arrayBuffer' });
  } catch (error) {
    return json(500, { error: 'Storage error' });
  }
  if (!blob || !blob.data) return json(404, { error: 'Not found' });
  const headers = {
    'content-type': TYPES[ext],
    'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
  };
  const etag = blob.etag ? `"${String(blob.etag).replace(/"/g, '')}"` : '';
  if (etag) headers.etag = etag;
  if (etag && header(req, 'if-none-match') === etag) {
    return new Response(null, { status: 304, headers });
  }
  const body = method === 'HEAD' ? null : blob.data;
  return new Response(body, { status: 200, headers });
}

function mountImages(app) {
  const handler = (req, res) => {
    handleImageRequest(req).then(async (response) => {
      res.status(response.status);
      response.headers.forEach((value, key) => {
        if (key !== 'content-length') res.set(key, value);
      });
      if (req.method === 'HEAD' || response.status === 304) return res.end();
      const bytes = Buffer.from(await response.arrayBuffer());
      res.send(bytes);
    }).catch(() => {
      if (!res.headersSent) res.status(500).json({ error: 'Storage error' });
    });
  };
  app.get('/img/*', handler);
  app.head('/img/*', handler);
}

module.exports = { TYPES, handleImageRequest, mountImages };
