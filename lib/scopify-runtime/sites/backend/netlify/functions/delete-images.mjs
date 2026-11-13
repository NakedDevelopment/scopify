// ══════════════════════════════════════════════════════════════
// delete-images.mjs — removes an architect's photos from Netlify Blobs
// Site: pre-alpha-scopify-backend   Store: architect-images
// ══════════════════════════════════════════════════════════════
//
// Companion to upload-image.mjs. Same store, same auth, inverse job.
//
// WHY IT LIVES HERE AND NOT IN cancel-account.js:
// getStore('architect-images') resolves against the AMBIENT site context,
// so it only binds inside a function deployed on pre-alpha-scopify-backend.
// cancel-account.js runs on the OS site and cannot reach the store
// directly. It calls this endpoint server-to-server with the admin key.
//
// LISTS BY PREFIX, DOES NOT GUESS FILENAMES.
// upload-image.mjs keys as {contactId}/{slot}.{ext} where ext follows the
// uploaded content type — jpg, png OR webp. Deriving keys from the four
// slot names would therefore need 12 guesses and would still miss anything
// stored under a different extension later. store.list({ prefix }) returns
// whatever is actually there, so this stays correct if the allowed types
// ever change.
//
// AUTH: x-scopify-admin-key, matching ADMIN_UPLOAD_KEY. Identical to
// upload-image.mjs. Callers are servers, never browsers — the key must
// never reach client code.
//
// IDEMPOTENT: deleting an already-empty prefix returns ok with deleted: 0.
// A retried cancellation must not fail on the second pass.
// ══════════════════════════════════════════════════════════════

import { getStore } from '@netlify/blobs';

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

  let contactId;
  try {
    const body = await req.json();
    contactId = String(body.contactId || '').trim();
  } catch (err) {
    return json(400, { error: `could not read body: ${err.message}` });
  }

  // Numeric check is a guard, not a formality. A blank or wildcard value
  // would make the prefix '/' and enumerate every architect in the store.
  if (!/^\d+$/.test(contactId)) return json(400, { error: 'contactId must be numeric' });

  const store = getStore('architect-images');
  const prefix = `${contactId}/`;

  let keys = [];
  try {
    const listed = await store.list({ prefix });
    keys = (listed.blobs || []).map(b => b.key);
  } catch (err) {
    return json(500, { error: `blob list failed: ${err.message}` });
  }

  if (!keys.length) return json(200, { ok: true, deleted: 0, keys: [] });

  const deleted = [];
  const failed = [];
  for (const key of keys) {
    try {
      await store.delete(key);
      deleted.push(key);
    } catch (err) {
      failed.push({ key, error: err.message });
    }
  }

  // Read back. upload-image.mjs verifies its writes for the same reason:
  // a silent no-op here would leave a cancelled architect's photos live
  // while every log line said the purge succeeded.
  const stillThere = [];
  for (const key of deleted) {
    try {
      if (await store.getMetadata(key)) stillThere.push(key);
    } catch { /* absent is the expected outcome */ }
  }

  if (failed.length || stillThere.length) {
    console.error('delete-images incomplete', { contactId, failed, stillThere });
    return json(500, {
      ok: false,
      error: 'some images could not be deleted',
      deleted: deleted.filter(k => !stillThere.includes(k)),
      failed,
      stillThere
    });
  }

  console.log(`delete-images: purged ${deleted.length} for contact ${contactId}`);
  return json(200, { ok: true, deleted: deleted.length, keys: deleted });
};

export const config = {
  path: '/api/delete-images'
};
