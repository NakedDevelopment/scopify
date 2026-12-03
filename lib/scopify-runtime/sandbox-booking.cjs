// Sandbox booking for the $199 consultation hold and the room that follows.
//
// This path never calls HubSpot. The only deal it will book is the local
// ZZQA test deal. Stripe runs only in test mode (sk_test_ / pk_test_ on
// STRIPE_SECRET_KEY / STRIPE_PUBLISHABLE_KEY). With those keys unset, the
// same functions record a sandbox-fake manual-capture hold on 4242.
// Daily runs when DAILY_API_KEY is set; otherwise the room is a local page.

const express = require('express');
const { inspectStripeEnv, bookingServices } = require('./service-modes.cjs');
const { resetFakeStripe } = require('./sandbox-stripe.cjs');

const SANDBOX_EMAIL = 'zzqa+homeowner@example.com';
const SANDBOX_NAME = 'ZZQA TestHomeowner';
const SANDBOX_DEAL = 'zzqa-test-deal';
const SANDBOX_PHONE_LAST4 = '0000';
const TEST_PAN = '4242424242424242';

const bookings = new Map();
let offeredSlot = null;

function resetSandboxBookings() {
  bookings.clear();
  offeredSlot = null;
  resetFakeStripe();
}

function sandboxSlot() {
  if (!offeredSlot) {
    const start = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    start.setUTCMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    offeredSlot = {
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      dateLabel: start.toUTCString().slice(0, 16),
      timeLabel: 'scheduled consultation',
    };
  }
  return offeredSlot;
}

function present(record) {
  const services = bookingServices();
  return {
    success: true,
    sandbox: true,
    hubspot: 'not-used',
    externalActions: 'disabled',
    dealId: SANDBOX_DEAL,
    homeowner: { name: SANDBOX_NAME, email: SANDBOX_EMAIL },
    architect: { name: 'Sandbox Architect', firm: 'Sandbox Studio' },
    slot: record
      ? { startAt: record.startAt, endAt: record.endAt, dateLabel: record.dateLabel, timeLabel: record.timeLabel }
      : sandboxSlot(),
    hold: record
      ? {
        status: record.holdStatus,
        amountCents: record.amountCents,
        amountLabel: '$199.00',
        last4: '4242',
        brand: 'visa',
        captureMethod: 'manual',
        paymentIntentId: record.paymentIntentId,
        mode: record.paymentsMode,
      }
      : { status: 'none', amountCents: 19900, amountLabel: '$199.00', captureMethod: 'manual' },
    room: record
      ? {
        name: record.roomName,
        url: `/consultation-room.html?room=${encodeURIComponent(record.roomName)}`,
        dailyUrl: record.dailyUrl || null,
        mode: record.videoMode,
      }
      : null,
    services,
  };
}

function refusal(decision) {
  return {
    statusCode: 403,
    payload: { success: false, error: decision.error, code: decision.code },
  };
}

function cardProblem(body) {
  const pan = String(body.cardNumber || '').replace(/\D/g, '');
  if (pan !== TEST_PAN) {
    return 'Use the Visa test card 4242 4242 4242 4242. No other card is authorized in this sandbox.';
  }
  const month = Number(body.expMonth);
  const rawYear = Number(body.expYear);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year)) {
    return 'Enter a valid card expiry.';
  }
  const now = new Date();
  const expired = year < now.getUTCFullYear() || (year === now.getUTCFullYear() && month < now.getUTCMonth() + 1);
  if (expired || year > now.getUTCFullYear() + 20) return 'Enter a future card expiry.';
  if (!/^\d{3,4}$/.test(String(body.cvc || ''))) return 'Enter the card CVC.';
  return null;
}

async function confirmTestCard(stripe, setup) {
  const decision = inspectStripeEnv();
  if (decision.mode === 'fake') {
    const method = await stripe.paymentMethods.create({ type: 'card' });
    await stripe.setupIntents.confirm(setup.setupIntentId, { payment_method: method.id });
    return;
  }
  // tok_visa is Stripe's test token for 4242424242424242. The PAN stays
  // in this process and is not sent to Stripe.
  const method = await stripe.paymentMethods.create({ type: 'card', card: { token: 'tok_visa' } });
  await stripe.paymentMethods.attach(method.id, { customer: setup.customerId });
  await stripe.setupIntents.confirm(setup.setupIntentId, { payment_method: method.id });
}

async function bookSandbox(input) {
  const body = input || {};
  const decision = inspectStripeEnv();
  if (!decision.ok) return refusal(decision);

  const email = String(body.email || '').trim().toLowerCase();
  if (email !== SANDBOX_EMAIL || String(body.phoneLast4 || '') !== SANDBOX_PHONE_LAST4) {
    return {
      statusCode: 403,
      payload: {
        success: false,
        code: 'SANDBOX_SIGN_IN_REQUIRED',
        error: 'Sandbox sign-in only accepts ZZQA TestHomeowner (zzqa+homeowner@example.com) with phone last four 0000. HubSpot is not queried.',
      },
    };
  }
  if (body.dealId && String(body.dealId) !== SANDBOX_DEAL) {
    return {
      statusCode: 404,
      payload: { success: false, code: 'UNKNOWN_DEAL', error: 'Sandbox booking only includes the ZZQA test deal.' },
    };
  }

  const cardError = cardProblem(body);
  if (cardError) {
    return { statusCode: 402, payload: { success: false, code: 'CARD_REJECTED', error: cardError } };
  }

  const existing = bookings.get(SANDBOX_DEAL);
  if (existing && existing.holdStatus === 'authorized') {
    return { statusCode: 200, payload: present(existing) };
  }

  try {
    const StripeHold = require('./sites/backend/netlify/functions/stripe-hold');
    const Daily = require('./sites/backend/netlify/functions/daily-api');
    const stripe = require('./stripe.cjs');
    const slot = sandboxSlot();

    const setup = await StripeHold.openCardForm({
      email: SANDBOX_EMAIL,
      name: SANDBOX_NAME,
      dealId: SANDBOX_DEAL,
    });
    await confirmTestCard(stripe, setup);
    const card = await StripeHold.paymentMethodFromSetup(setup.setupIntentId);
    if (!card || !card.paymentMethodId) {
      return {
        statusCode: 402,
        payload: { success: false, code: 'CARD_SETUP_INCOMPLETE', error: 'The test card was not saved, so no hold was placed.' },
      };
    }

    const hold = await StripeHold.placeHold({
      customerId: card.customerId || setup.customerId,
      paymentMethodId: card.paymentMethodId,
      dealId: SANDBOX_DEAL,
      homeownerEmail: SANDBOX_EMAIL,
    });
    if (!hold.ok) {
      return {
        statusCode: 402,
        payload: {
          success: false,
          code: 'HOLD_DECLINED',
          error: hold.error || 'The $199 hold was declined. No consultation was booked.',
        },
      };
    }

    const room = await Daily.createRoom(slot.startAt, slot.endAt);
    const services = bookingServices();
    const record = {
      startAt: slot.startAt,
      endAt: slot.endAt,
      dateLabel: slot.dateLabel,
      timeLabel: slot.timeLabel,
      holdStatus: hold.status,
      amountCents: hold.amount,
      paymentIntentId: hold.paymentIntentId,
      paymentsMode: services.payments,
      roomName: room.name,
      roomUrl: room.url,
      dailyUrl: room.mode === 'test' ? room.url : null,
      videoMode: room.mode || services.video,
    };
    bookings.set(SANDBOX_DEAL, record);
    return { statusCode: 200, payload: present(record) };
  } catch (err) {
    if (err && (err.code === 'STRIPE_MODE_REFUSED' || err.code === 'STRIPE_KEY_REFUSED')) {
      return { statusCode: 403, payload: { success: false, error: err.message, code: err.code } };
    }
    console.error('sandbox booking failed:', err && err.message);
    return {
      statusCode: 500,
      payload: { success: false, code: 'BOOKING_FAILED', error: 'Booking could not be completed.' },
    };
  }
}

function getSandboxBooking(dealId) {
  if (String(dealId) !== SANDBOX_DEAL) {
    return {
      statusCode: 404,
      payload: { success: false, code: 'UNKNOWN_DEAL', error: 'Sandbox booking only includes the ZZQA test deal.' },
    };
  }
  return { statusCode: 200, payload: present(bookings.get(SANDBOX_DEAL) || null) };
}

function mountSandboxBooking(app) {
  const json = express.json({ limit: '16kb' });
  app.get('/api/sandbox-booking/:dealId', (req, res) => {
    const result = getSandboxBooking(req.params.dealId);
    res.set('Cache-Control', 'no-store').status(result.statusCode).json(result.payload);
  });
  app.post('/api/sandbox-booking/book', json, async (req, res) => {
    const result = await bookSandbox(req.body || {});
    res.set('Cache-Control', 'no-store').status(result.statusCode).json(result.payload);
  });
}

module.exports = {
  SANDBOX_DEAL,
  SANDBOX_EMAIL,
  SANDBOX_NAME,
  SANDBOX_PHONE_LAST4,
  bookSandbox,
  getSandboxBooking,
  mountSandboxBooking,
  resetSandboxBookings,
};
