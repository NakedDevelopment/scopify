// In-process stand-in for the Stripe SDK used only when booking is in
// sandbox-fake mode (STRIPE_MODE=test and both keys unset). Nothing here
// opens a socket. Object ids are prefixed so a fake hold cannot be
// mistaken for a Stripe test object.

const crypto = require('node:crypto');

const customers = new Map();
const setups = new Map();
const intents = new Map();
const methods = new Map();

function nid(prefix) {
  return `${prefix}_fake_${crypto.randomBytes(8).toString('hex')}`;
}

function resetFakeStripe() {
  customers.clear();
  setups.clear();
  intents.clear();
  methods.clear();
}

function missing(message) {
  const error = new Error(message);
  error.code = 'resource_missing';
  return error;
}

const fakeStripe = {
  customers: {
    async list({ email, limit }) {
      const data = [...customers.values()].filter(customer => customer.email === email).slice(0, limit || 10);
      return { data };
    },
    async create({ email, name }) {
      const customer = { id: nid('cus'), email, name: name || null, sandbox: true };
      customers.set(customer.id, customer);
      return customer;
    },
  },
  paymentMethods: {
    async create() {
      const method = {
        id: nid('pm'),
        type: 'card',
        card: { brand: 'visa', last4: '4242' },
        sandbox: true,
      };
      methods.set(method.id, method);
      return method;
    },
    async attach(id) {
      const method = methods.get(id);
      if (!method) throw missing(`No such payment method: ${id}`);
      return method;
    },
  },
  setupIntents: {
    async create({ customer, usage, metadata }) {
      const intent = {
        id: nid('seti'),
        client_secret: nid('seti_secret'),
        customer,
        usage: usage || null,
        metadata: metadata || {},
        status: 'requires_payment_method',
        payment_method: null,
        sandbox: true,
      };
      setups.set(intent.id, intent);
      return intent;
    },
    async retrieve(id) {
      const intent = setups.get(id);
      if (!intent) throw missing(`No such setupintent: ${id}`);
      return intent;
    },
    async confirm(id, { payment_method }) {
      const intent = setups.get(id);
      if (!intent) throw missing(`No such setupintent: ${id}`);
      intent.status = 'succeeded';
      intent.payment_method = payment_method;
      return intent;
    },
  },
  paymentIntents: {
    async create(params) {
      const manual = params.capture_method === 'manual';
      const intent = {
        id: nid('pi'),
        amount: params.amount,
        currency: params.currency,
        customer: params.customer,
        payment_method: params.payment_method,
        capture_method: params.capture_method || 'automatic',
        status: manual ? 'requires_capture' : 'succeeded',
        amount_received: manual ? 0 : params.amount,
        metadata: params.metadata || {},
        description: params.description || '',
        sandbox: true,
        latest_charge: {
          id: nid('ch'),
          payment_method_details: {
            card: {
              brand: 'visa',
              last4: '4242',
              capture_before: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
            },
          },
        },
      };
      intents.set(intent.id, intent);
      return intent;
    },
    async retrieve(id) {
      const intent = intents.get(id);
      if (!intent) throw missing(`No such payment_intent: ${id}`);
      return intent;
    },
    async capture(id) {
      const intent = intents.get(id);
      if (!intent) throw missing(`No such payment_intent: ${id}`);
      if (intent.status === 'canceled') {
        throw new Error('You cannot capture this PaymentIntent because it has a status of canceled.');
      }
      intent.status = 'succeeded';
      intent.amount_received = intent.amount;
      return intent;
    },
    async cancel(id) {
      const intent = intents.get(id);
      if (!intent) throw missing(`No such payment_intent: ${id}`);
      intent.status = 'canceled';
      intent.cancellation_reason = 'requested_by_customer';
      return intent;
    },
  },
  refunds: {
    async create({ payment_intent }) {
      const intent = intents.get(payment_intent);
      if (!intent) throw missing(`No such payment_intent: ${payment_intent}`);
      if (intent.status !== 'succeeded') {
        throw new Error('You cannot refund a PaymentIntent that has not succeeded.');
      }
      intent.refunded = true;
      intent.amount_refunded = intent.amount;
      return {
        id: nid('re'),
        payment_intent,
        amount: intent.amount,
        status: 'succeeded',
        sandbox: true,
      };
    },
  },
};

module.exports = { fakeStripe, resetFakeStripe };
