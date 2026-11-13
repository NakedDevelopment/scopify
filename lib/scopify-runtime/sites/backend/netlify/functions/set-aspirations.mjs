// ══════════════════════════════════════════════════════════════
// set-aspirations.mjs — admin write of an architect's aspirations
// Site: pre-alpha-scopify-backend (beside upload-image.mjs)
// ══════════════════════════════════════════════════════════════
//
// Scopify pre-fills every slate architect's profile before the
// recruiting email goes out; the email tells them the defaults are
// theirs to change in My Practice. This is how the aspirations default
// gets placed, from the upload tool, alongside the photos.
//
// Writes contact.scopify_specializations — the multi-checkbox whose
// internal values match deal.qpo_goal_tags byte for byte. HubSpot
// itself rejects a value that isn't one of the property's options, and
// that rejection is passed back verbatim rather than swallowed.
//
// 3 to 6, the architect-side rule from My Practice (SPEC_MIN / SPEC_MAX
// in app.jsx). The matching pool only checks HAS_PROPERTY, so the floor
// has to be held wherever the value is written — here included.
//
// AUTH: x-scopify-admin-key must match ADMIN_UPLOAD_KEY.
// ══════════════════════════════════════════════════════════════

const MIN = 3;
const MAX = 6;
const HS = 'https://api.hubapi.com/crm/v3/objects/contacts';

const json = (status, obj) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  const adminKey = Netlify.env.get('ADMIN_UPLOAD_KEY');
  if (!adminKey) return json(500, { error: 'ADMIN_UPLOAD_KEY not configured' });
  if (req.headers.get('x-scopify-admin-key') !== adminKey) {
    return json(401, { error: 'unauthorized' });
  }

  const token = Netlify.env.get('HUBSPOT_TOKEN') || Netlify.env.get('HUBSPOT_ACCESS_TOKEN');
  if (!token) return json(500, { error: 'No HubSpot token configured' });
  const auth = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  let body;
  try { body = await req.json(); } catch { return json(400, { error: 'JSON body required' }); }

  const contactId = String(body.contactId || '').trim();
  if (!/^\d+$/.test(contactId)) return json(400, { error: 'contactId must be numeric' });

  const list = [...new Set((Array.isArray(body.aspirations) ? body.aspirations : [])
    .map(v => String(v || '').trim()).filter(Boolean))];
  if (list.some(v => !/^[a-z0-9-]+$/.test(v))) return json(400, { error: 'Aspiration values must be internal ids' });
  if (list.length < MIN || list.length > MAX) {
    return json(400, { error: `Choose ${MIN} to ${MAX} aspirations (got ${list.length})` });
  }

  const res = await fetch(`${HS}/${contactId}`, {
    method: 'PATCH', headers: auth,
    body: JSON.stringify({ properties: { scopify_specializations: list.join(';') } }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    return json(502, { error: `HubSpot ${res.status}: ${text.slice(0, 300)}` });
  }

  // Read back — the record, not the request, is what matching sees.
  const back = await fetch(`${HS}/${contactId}?properties=scopify_specializations`, { headers: auth });
  const data = back.ok ? await back.json() : null;
  const saved = ((data && data.properties && data.properties.scopify_specializations) || '')
    .split(';').map(s => s.trim()).filter(Boolean);

  return json(200, { ok: true, aspirationIds: saved });
};

export const config = {
  path: '/api/set-aspirations',
};
