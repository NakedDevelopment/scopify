// HubSpot passwords are no longer an authentication mechanism.
exports.handler = async () => require('../../../../auth.cjs').retiredAuth();
