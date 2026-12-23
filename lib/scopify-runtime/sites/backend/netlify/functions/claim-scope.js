// Sandbox claim of a built scope. Reads the in-process store only.

const { getScope } = require('../../../../sandbox-drafts.cjs');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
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
  if (event.httpMethod && event.httpMethod !== 'GET') {
    return respond(405, { ok: false, error: 'GET required' });
  }
  const query = event.queryStringParameters || {};
  const row = getScope(query.code);
  if (!row) return respond(404, { ok: false, error: 'We couldn’t open that scope.' });
  return respond(200, {
    ok: true,
    dealId: row.draftId,
    token: row.token,
    firm: 'ZZQA Sandbox Architect',
    formData: row.formData,
  });
};
