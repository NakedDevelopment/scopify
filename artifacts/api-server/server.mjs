import { createBackendApp } from '@workspace/scopify-runtime';
import pino from 'pino';

const logger = pino({ name: 'scopify-backend' });
const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('A valid PORT is required.');
const app = await createBackendApp();
const server = app.listen(port, '0.0.0.0', () => logger.info({ port }, 'Scopify backend ready'));
server.on('error', error => { logger.error({ error: error.message }, 'Backend failed'); process.exit(1); });
