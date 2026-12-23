// Sandbox autosave. Updates a draft already stored in this process.
// Never writes to the live CRM.

const { autosaveDraft } = require('../../../../sandbox-drafts.cjs');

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
    return respond(405, { success: false, error: 'POST required' });
  }
  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch { return respond(400, { success: false, error: 'Invalid JSON' }); }

  const result = autosaveDraft({
    draftDealId: body.draftDealId,
    draftToken: body.draftToken,
    email: String(body.email || '').trim().toLowerCase(),
    cellPhone: body.cellPhone,
    step: String(body.step || ''),
    formData: body.formData || {},
  });
  if (!result.ok) {
    return respond(result.status, { success: false, error: 'That saved project could not be updated.' });
  }
  return respond(200, { success: true });
};
