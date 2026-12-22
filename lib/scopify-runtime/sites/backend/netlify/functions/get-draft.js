// Sandbox draft resume. Reads the in-process store only. Never the live CRM.

const { getDraft } = require('../../../../sandbox-drafts.cjs');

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
    return respond(405, { success: false, error: 'GET required' });
  }
  const query = event.queryStringParameters || {};
  const row = getDraft(query.id, query.t);
  if (!row) return respond(404, { success: false, error: 'We couldn’t open that saved project.' });
  return respond(200, {
    success: true,
    step: row.step,
    formData: row.formData,
  });
};
