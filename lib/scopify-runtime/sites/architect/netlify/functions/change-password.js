// Password changes are handled by the managed account screen.
exports.handler = async () => require('../../../../auth.cjs').retiredAuth();
