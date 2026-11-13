// Managed signup never creates a CRM contact or stores a password in HubSpot.
exports.handler = async () => require('../../../../auth.cjs').retiredAuth();
