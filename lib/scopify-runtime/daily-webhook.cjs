// Daily webhook for the sandbox consultation room.
// HMAC with DAILY_WEBHOOK_SECRET. Invalid signatures are rejected.
// Duplicate event ids are ignored. meeting.ended updates sandbox deal
// state only. Live HubSpot attendance is not called from here.

const crypto = require('node:crypto');
const { createMemoryEventStore } = require('./event-store.cjs');
const { findByRoom, getDeal, publicDeal, writeDeal, isSandboxDeal, SANDBOX_DEAL_ID } = require('./payment-state.cjs');

const eventStore = createMemoryEventStore();

function resetDailyWebhookState() {
  eventStore.reset();
}

function webhookSecret() {
  return (process.env.DAILY_WEBHOOK_SECRET || '').trim();
}

function headerOf(headers, name) {
  if (!headers) return '';
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return '';
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body),
  };
}

function signDaily(raw, secret, timestamp) {
  const ts = timestamp || String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(secret, 'base64');
  const signature = crypto.createHmac('sha256', key).update(`${ts}.${raw}`).digest('base64');
  return { timestamp: ts, signature };
}

function verifySignature(rawBody, timestamp, signature, secret) {
  if (!secret || !timestamp || !signature) return false;
  const signed = signDaily(rawBody, secret, String(timestamp));
  const a = Buffer.from(signed.signature);
  const b = Buffer.from(String(signature));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function rawBody(event) {
  if (!event) return '';
  if (Buffer.isBuffer(event.body)) return event.body.toString('utf8');
  return event.body || '';
}

async function handleDailyWebhook(event) {
  const raw = rawBody(event);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'unparseable', code: 'BAD_SIGNATURE' });
  }

  if (body && body.test === 'test') return json(200, { verified: true });

  const secret = webhookSecret();
  const signature = headerOf(event && event.headers, 'X-Webhook-Signature');
  const timestamp = headerOf(event && event.headers, 'X-Webhook-Timestamp');
  if (!verifySignature(raw, timestamp, signature, secret)) {
    console.error('daily-webhook bad signature');
    return json(400, { error: 'bad signature', code: 'BAD_SIGNATURE' });
  }

  const eventId = body.id ? String(body.id) : '';
  if (!eventId) return json(400, { error: 'missing event id', code: 'MISSING_EVENT_ID' });
  if (eventStore.seen(eventId)) return json(200, { received: true, duplicate: true });

  const type = body.type || '';
  const payload = body.payload || {};
  let dealView = null;

  if (type === 'meeting.ended') {
    const roomName = payload.room || payload.room_name || '';
    if (roomName) {
      try {
        const Daily = require('./sites/backend/netlify/functions/daily-api');
        await Daily.finishRoom(roomName);
      } catch (error) {
        console.error(`daily-webhook room finish failed: ${error && error.message ? error.message : 'error'}`);
      }
    }
    const hinted = payload.dealId ? String(payload.dealId) : '';
    const located = roomName ? findByRoom(roomName) : null;
    const dealId = (hinted && isSandboxDeal(hinted) && hinted)
      || (located && located.dealId)
      || '';
    if (dealId) {
      const current = getDeal(dealId);
      dealView = writeDeal(dealId, {
        consultationStatus: 'ended',
        meetingEndedCount: current.meetingEndedCount + 1,
        roomName: roomName || current.roomName,
      });
    }
  }

  eventStore.record(eventId, { type });
  return json(200, {
    received: true,
    duplicate: false,
    type,
    deal: dealView || (isSandboxDeal(SANDBOX_DEAL_ID) ? publicDeal(getDeal(SANDBOX_DEAL_ID)) : null),
  });
}

function webhookConfigured() {
  return Boolean(webhookSecret());
}

module.exports = {
  handleDailyWebhook,
  resetDailyWebhookState,
  signDaily,
  verifySignature,
  webhookConfigured,
  eventStore,
};
