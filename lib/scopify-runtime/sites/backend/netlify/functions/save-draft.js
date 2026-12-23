// Sandbox save-and-finish-later. Stores the calculator answers in this
// process only. Never writes to the live CRM, never calls a production host.

const { saveDraft } = require('../../../../sandbox-drafts.cjs');
const { sendMail } = require('../../../../mailer.cjs');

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

function digits(value) {
  const d = String(value || '').replace(/\D/g, '');
  return d.length === 11 && d.charAt(0) === '1' ? d.slice(1) : d;
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod && event.httpMethod !== 'POST') {
    return respond(405, { success: false, error: 'POST required' });
  }
  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch { return respond(400, { success: false, error: 'Invalid JSON' }); }

  const email = String(body.email || '').trim().toLowerCase();
  const cell = digits(body.cellPhone);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { // pragma: allowlist secret
    return respond(400, { success: false, error: 'Please enter a valid email address.' });
  }
  if (cell.length !== 10) {
    return respond(400, { success: false, error: 'Please enter a 10-digit US cell number.' });
  }

  const row = saveDraft({
    email,
    cellPhone: cell,
    step: String(body.step || 'snapshot'),
    formData: body.formData || {},
    draftDealId: body.draftDealId,
    draftToken: body.draftToken,
  });
  if (!row) return respond(404, { success: false, error: 'That saved project could not be updated.' });

  const host = String((event.headers && (event.headers['x-forwarded-host'] || event.headers.host)) || '127.0.0.1');
  const proto = String((event.headers && event.headers['x-forwarded-proto']) || 'http').split(',')[0];
  const resume = `${proto}://${host}/?draft=${encodeURIComponent(row.id)}&t=${encodeURIComponent(row.token)}`;
  try {
    await sendMail({
      to: email,
      subject: 'Your Scopify project is saved',
      html: `<p>Open this link to pick up where you left off:</p><p><a href="${resume}">${resume}</a></p>`,
      text: `Open this link to pick up where you left off: ${resume}`,
    });
  } catch (error) {
    // The draft is already stored. Mail stays in the sandbox outbox when it can.
  }

  return respond(200, {
    success: true,
    draftDealId: row.id,
    draftToken: row.token,
  });
};
