// ══════════════════════════════════════════════════════════════
// upload-image.mjs — writes an architect photo into Netlify Blobs
// Site: pre-alpha-scopify-backend   Store: architect-images
// ══════════════════════════════════════════════════════════════
//
// TWO MODES, one endpoint:
//
//   1. FILE  — multipart/form-data with a `file` part. Used by the
//      future admin panel and by curl from your machine.
//      Capped by Netlify's request body limit (~6MB), which is why
//      normalization to 2560px happens BEFORE upload, not here.
//
//   2. SOURCE URL — JSON body with `sourceUrl`. The function fetches
//      the bytes server-side. This is the migration path for the 15
//      Cloudinary images and the 7 hotlinked ones: no browser, no
//      right-click block, no request size limit.
//
// AUTH: x-scopify-admin-key header must match ADMIN_UPLOAD_KEY.
// Sole-operator gate. Replace with real session auth when the
// architect-facing panel is built.
//
// KEYS are slot-based, not name-based: {contactId}/hero.jpg,
// {contactId}/p1.jpg .. p3.jpg. Replacing a photo reuses the key, so
// the stored HubSpot URL never changes. Cache busting is handled by
// the ?v= timestamp returned in publicUrl.
// ══════════════════════════════════════════════════════════════

import { getStore } from '@netlify/blobs';

const SLOTS = ['hero', 'p1', 'p2', 'p3'];

// ── HubSpot link ─────────────────────────────────────────────
// The blob store is the source of the bytes; the contact record is
// the source of truth for WHICH images exist (login.js,
// match-architects.js, the inbox gate all read the properties).
// A stored file the contact doesn't point at is invisible to the app.
async function linkToHubSpot(contactId, slot, url) {
  // This site names it HUBSPOT_ACCESS_TOKEN; the OS site uses HUBSPOT_TOKEN.
  const token = Netlify.env.get('HUBSPOT_TOKEN') || Netlify.env.get('HUBSPOT_ACCESS_TOKEN');
  if (!token) return { ok: false, error: 'No HubSpot token: set HUBSPOT_TOKEN or HUBSPOT_ACCESS_TOKEN' };

  const base = `https://api.hubapi.com/crm/v3/objects/contacts/${contactId}`;
  const auth = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  let properties;
  if (slot === 'hero') {
    properties = { scopify_hero_image: url };
  } else {
    // Positional replace-or-append. A re-upload of p2 swaps the p2
    // entry in place; legacy Cloudinary entries are left alone.
    const cur = await fetch(`${base}?properties=scopify_portfolio_images`, { headers: auth });
    if (!cur.ok) return { ok: false, error: `read failed: ${cur.status}` };
    const data = await cur.json();
    const list = (data.properties?.scopify_portfolio_images || '')
      .split(',').map(s => s.trim()).filter(Boolean);
    const marker = `/${contactId}/${slot}.`;
    const idx = list.findIndex(u => u.includes(marker));
    if (idx >= 0) list[idx] = url; else list.push(url);
    properties = { scopify_portfolio_images: list.join(',') };
  }

  const res = await fetch(base, {
    method: 'PATCH', headers: auth, body: JSON.stringify({ properties })
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    return { ok: false, error: `patch failed: ${res.status} ${text.slice(0, 200)}` };
  }
  return { ok: true, properties };
}
// ── Caption (23 Sep 2026) ────────────────────────────────────
// The alt text becomes the slot's caption on the contact, where the
// architect can edit it in My Practice and everything that shows the
// photo can read it. A re-upload replaces it, so a new photo never
// inherits the old one's description. Its own PATCH, deliberately: if
// this fails, the photo is still linked above.
async function writeCaption(contactId, slot, alt) {
  const token = Netlify.env.get('HUBSPOT_TOKEN') || Netlify.env.get('HUBSPOT_ACCESS_TOKEN');
  if (!token) return { ok: false, error: 'No HubSpot token' };
  const res = await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${contactId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ properties: { [`scopify_caption_${slot}`]: String(alt || '').slice(0, 125) } }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    return { ok: false, error: `caption failed: ${res.status} ${text.slice(0, 200)}` };
  }
  return { ok: true };
}

const ALLOWED = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 8 * 1024 * 1024;

const json = (status, obj) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json' }
  });

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  const adminKey = Netlify.env.get('ADMIN_UPLOAD_KEY');
  if (!adminKey) return json(500, { error: 'ADMIN_UPLOAD_KEY not configured' });
  if (req.headers.get('x-scopify-admin-key') !== adminKey) {
    return json(401, { error: 'unauthorized' });
  }

  let contactId, slot, alt, bytes, contentType, origin;

  try {
    const ct = req.headers.get('content-type') || '';

    if (ct.includes('multipart/form-data')) {
      const form = await req.formData();
      contactId = String(form.get('contactId') || '').trim();
      slot = String(form.get('slot') || '').trim();
      alt = String(form.get('alt') || '').trim();
      const file = form.get('file');
      if (!file || typeof file === 'string') return json(400, { error: 'file part missing' });
      contentType = file.type;
      bytes = new Uint8Array(await file.arrayBuffer());
      origin = file.name || 'upload';
    } else {
      const body = await req.json();
      contactId = String(body.contactId || '').trim();
      slot = String(body.slot || '').trim();
      alt = String(body.alt || '').trim();
      if (!body.sourceUrl) return json(400, { error: 'sourceUrl required for JSON mode' });

      const res = await fetch(body.sourceUrl, {
        headers: { 'user-agent': 'Scopify/1.0 (+https://scopifyapp.com)' }
      });
      if (!res.ok) return json(502, { error: `source fetch failed: ${res.status}` });
      contentType = (res.headers.get('content-type') || '').split(';')[0].trim();
      bytes = new Uint8Array(await res.arrayBuffer());
      origin = body.sourceUrl;
    }
  } catch (err) {
    return json(400, { error: `could not read body: ${err.message}` });
  }

  if (!/^\d+$/.test(contactId)) return json(400, { error: 'contactId must be numeric' });
  if (!SLOTS.includes(slot)) return json(400, { error: `slot must be one of ${SLOTS.join(', ')}` });
  if (!ALLOWED[contentType]) return json(415, { error: `unsupported type: ${contentType || 'unknown'}` });
  if (!bytes.length) return json(400, { error: 'empty file' });
  if (bytes.length > MAX_BYTES) return json(413, { error: `too large: ${bytes.length} bytes` });

  const key = `${contactId}/${slot}.${ALLOWED[contentType]}`;
  const store = getStore('architect-images');

  try {
    await store.set(key, bytes.buffer, {
      metadata: {
        contentType,
        alt,
        contactId,
        slot,
        origin,
        bytes: bytes.length,
        uploadedAt: new Date().toISOString()
      }
    });
  } catch (err) {
    return json(500, { error: `blob write failed: ${err.message}` });
  }

  // Read back — a silent write failure here would be as bad as one in HubSpot.
  const check = await store.getMetadata(key);
  if (!check) return json(500, { error: 'write verification failed — blob not readable after set' });

  const base = Netlify.env.get('IMAGE_BASE_URL') || 'https://img.scopifyapp.com';
  const v = Date.now();
  const publicUrl = `${base}/img/${key}?v=${v}`;

  const hubspot = await linkToHubSpot(contactId, slot, publicUrl);
  const caption = await writeCaption(contactId, slot, alt);

  return json(200, {
    ok: true,
    key,
    bytes: bytes.length,
    contentType,
    publicUrl,
    hubspotValue: publicUrl,
    hubspot,
    caption
  });
};

export const config = {
  path: '/api/upload-image'
};
