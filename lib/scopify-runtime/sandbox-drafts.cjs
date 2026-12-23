// In-memory drafts and built scopes for the homeowner calculator.
// Nothing here opens a socket, and nothing here writes to the live CRM.

const crypto = require('node:crypto');

const drafts = new Map();
const scopes = new Map();

function id(prefix) {
  return prefix + crypto.randomBytes(8).toString('hex');
}

function token() {
  return crypto.randomBytes(16).toString('hex');
}

function code() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function saveDraft({ email, cellPhone, step, formData, draftDealId, draftToken }) {
  const now = new Date().toISOString();
  if (draftDealId && draftToken) {
    const existing = drafts.get(String(draftDealId));
    if (!existing || existing.token !== String(draftToken)) return null;
    existing.email = email;
    existing.cellPhone = cellPhone;
    existing.step = step;
    existing.formData = formData;
    existing.updatedAt = now;
    return existing;
  }
  const row = {
    id: id('sandbox-draft-'),
    token: token(),
    email,
    cellPhone,
    step,
    formData,
    createdAt: now,
    updatedAt: now,
  };
  drafts.set(row.id, row);
  return row;
}

function autosaveDraft({ draftDealId, draftToken, email, cellPhone, step, formData }) {
  const existing = drafts.get(String(draftDealId || ''));
  if (!existing || existing.token !== String(draftToken || '')) return { ok: false, status: 404 };
  if (existing.email && email && existing.email !== email) return { ok: false, status: 409 };
  existing.step = step;
  existing.formData = formData;
  if (cellPhone) existing.cellPhone = cellPhone;
  existing.updatedAt = new Date().toISOString();
  return { ok: true, status: 200, draft: existing };
}

function getDraft(draftId, draftToken) {
  const existing = drafts.get(String(draftId || ''));
  if (!existing || existing.token !== String(draftToken || '')) return null;
  return existing;
}

function saveScope({ ticket, formData }) {
  const row = {
    code: code(),
    ticket: String(ticket || ''),
    formData,
    token: token(),
    draftId: id('sandbox-scope-'),
    createdAt: new Date().toISOString(),
  };
  scopes.set(row.code, row);
  drafts.set(row.draftId, {
    id: row.draftId,
    token: row.token,
    email: '',
    cellPhone: '',
    step: 'goals',
    formData,
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
  });
  return row;
}

function getScope(raw) {
  const key = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return scopes.get(key) || null;
}

function reset() {
  drafts.clear();
  scopes.clear();
}

function snapshot() {
  return {
    drafts: [...drafts.values()].map((row) => ({ id: row.id, email: row.email, step: row.step })),
    scopes: [...scopes.values()].map((row) => ({ code: row.code })),
  };
}

module.exports = {
  saveDraft,
  autosaveDraft,
  getDraft,
  saveScope,
  getScope,
  reset,
  snapshot,
};
