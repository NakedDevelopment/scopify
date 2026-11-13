// ══════════════════════════════════════════════════════════════
// serve-image.mjs — hands an architect photo back to the browser
// Site: pre-alpha-scopify-backend   Store: architect-images
// ══════════════════════════════════════════════════════════════
//
// Public, unauthenticated, GET only. Serves at:
//
//   /img/{contactId}/{slot}.{ext}
//
// This function is NOT in the hot path. The immutable cache header
// means Netlify's edge serves every request after the first, so the
// function runs roughly once per image per region per year.
//
// Because the bytes are same-origin once this is deployed, the
// Netlify Image CDN can transform them with NO netlify.toml
// allowlist entry:
//
//   /.netlify/images?url=/img/485556204273/hero.jpg&w=2048&h=1365&fit=cover
//
// That is the whole point of moving off remote hosts.
// ══════════════════════════════════════════════════════════════

import { getStore } from '@netlify/blobs';

const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export default async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405 });
  }

  const path = new URL(req.url).pathname;
  const m = path.match(/^\/img\/(\d+)\/(hero|p1|p2|p3)\.(jpg|jpeg|png|webp)$/);
  if (!m) return new Response('Not found', { status: 404 });

  const [, contactId, slot, ext] = m;
  const key = `${contactId}/${slot}.${ext}`;

  let blob;
  try {
    blob = await getStore('architect-images').getWithMetadata(key, { type: 'arrayBuffer' });
  } catch (err) {
    return new Response('Storage error', { status: 500 });
  }

  if (!blob || !blob.data) return new Response('Not found', { status: 404 });

  const etag = blob.etag ? `"${blob.etag.replace(/"/g, '')}"` : undefined;
  if (etag && req.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: { etag } });
  }

  const headers = {
    'content-type': blob.metadata?.contentType || TYPES[ext] || 'application/octet-stream',
    // Safe to be immutable: replacing a photo reuses the key, and the
    // stored HubSpot URL carries a ?v= stamp that changes on re-upload.
    'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff'
  };
  if (etag) headers.etag = etag;

  return new Response(req.method === 'HEAD' ? null : blob.data, { status: 200, headers });
};

export const config = {
  path: '/img/:contactId/:file'
};
