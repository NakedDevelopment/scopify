// Sandbox Scope Builder name check. No the live CRM lookup.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

function respond(statusCode, body) {
  return {
    statusCode,
    headers: Object.assign({ 'Content-Type': 'application/json' }, CORS),
    body: JSON.stringify(body),
  };
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod && event.httpMethod !== 'POST') {
    return respond(405, { ok: false, error: 'POST required' });
  }
  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch { return respond(400, { ok: false, error: 'Invalid JSON' }); }

  const ticket = String(body.ticket || '').trim();
  const fullName = String(body.fullName || '').trim();
  const zip = String(body.zip || '').trim();
  if (!ticket) return respond(400, { ok: false, error: 'This Scope Builder link is missing its ticket.' });
  if (fullName.split(/\s+/).length < 2) return respond(400, { ok: false, error: 'Enter the homeowner’s first and last name.' });
  if (!/^\d{5}$/.test(zip)) return respond(400, { ok: false, error: 'Enter a valid U.S. ZIP Code for the house.' }); // pragma: allowlist secret
  return respond(200, { ok: true, warn: false });
};
