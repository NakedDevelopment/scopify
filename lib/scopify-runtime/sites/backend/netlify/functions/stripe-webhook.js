const { handleStripeWebhook } = require('../../../../stripe-webhook.cjs');

exports.handler = async (event) => handleStripeWebhook(event);
