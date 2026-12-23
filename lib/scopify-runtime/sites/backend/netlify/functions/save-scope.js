// Sandbox Scope Builder save. Stores the built scope in this process.
// Never writes to the live CRM.

const { saveScope } = require('../../../../sandbox-drafts.cjs');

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
  if (!ticket) return respond(400, { ok: false, error: 'This Scope Builder link is missing its ticket.' });
  const row = saveScope({ ticket, formData: body.formData || {} });
  return respond(200, { ok: true, code: row.code, firm: 'ZZQA Sandbox Architect' });
};
