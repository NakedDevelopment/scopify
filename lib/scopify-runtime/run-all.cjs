// One front door for a plain Replit Repl. The three artifact servers keep
// the ports and paths in artifacts/*/.replit-artifact/artifact.toml.
// The proxy on port 5000 routes by path so a fresh import does not need
// the artifact router. It only dials 127.0.0.1. It does not open a
// connection to a production host.
//
// Child processes are forced to the sandbox defaults:
// SCOPIFY_EXTERNAL_ACTIONS=disabled, DISABLE_CRON=1, STRIPE_MODE=test.

const http = require('node:http');

const SERVICES = Object.freeze([
  {
    id: 'homeowner',
    port: 20847,
    basePath: '/',
    paths: ['/'],
    pnpmArgs: ['--filter', '@workspace/scopify-homeowner', 'run', 'dev'],
  },
  {
    id: 'architect',
    port: 24874,
    basePath: '/architect/',
    paths: ['/architect'],
    pnpmArgs: ['--filter', '@workspace/scopify-architect', 'run', 'dev'],
  },
  {
    id: 'backend',
    port: 8080,
    paths: ['/api', '/backend', '/.netlify/functions', '/img'],
    pnpmArgs: ['--filter', '@workspace/api-server', 'run', 'dev'],
  },
]);

const SERVICE_PORTS = Object.freeze({
  homeowner: 20847,
  architect: 24874,
  backend: 8080,
});

const FRONT_DOOR_PORT = 5000;

const SAFETY_ENV = Object.freeze({
  SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
  DISABLE_CRON: '1',
  STRIPE_MODE: 'test',
});

function frontDoorPort() {
  const raw = String(process.env.SCOPIFY_RUN_ALL_PORT || '').trim();
  if (!raw) return FRONT_DOOR_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return FRONT_DOOR_PORT;
  if (port === 20847 || port === 24874 || port === 8080) return FRONT_DOOR_PORT;
  return port;
}

function serviceForPath(url) {
  const pathOnly = String(url || '/').split('?')[0];
  if (pathOnly === '/architect' || pathOnly.startsWith('/architect/')) return 'architect';
  if (
    pathOnly === '/backend' || pathOnly.startsWith('/backend/')
    || pathOnly === '/api' || pathOnly.startsWith('/api/')
    || pathOnly === '/.netlify/functions' || pathOnly.startsWith('/.netlify/functions/')
    || pathOnly === '/img' || pathOnly.startsWith('/img/')
  ) return 'backend';
  return 'homeowner';
}

function describePlan() {
  return {
    frontDoor: { port: frontDoorPort(), bind: '0.0.0.0' },
    services: SERVICES.map((service) => ({
      id: service.id,
      port: service.port,
      paths: service.paths,
      command: `pnpm ${service.pnpmArgs.join(' ')}`,
      env: {
        PORT: String(service.port),
        ...(service.basePath ? { BASE_PATH: service.basePath } : {}),
        ...SAFETY_ENV,
      },
    })),
  };
}

function childEnv(service) {
  const env = {
    ...process.env,
    PORT: String(service.port),
    ...SAFETY_ENV,
  };
  if (service.basePath) env.BASE_PATH = service.basePath;
  return env;
}

function proxyTo(req, res, port) {
  const headers = { ...req.headers, host: `127.0.0.1:${port}` };
  if (req.headers.host) headers['x-forwarded-host'] = req.headers.host;
  if (!headers['x-forwarded-proto']) headers['x-forwarded-proto'] = 'http';
  const upstream = http.request({
    hostname: '127.0.0.1',
    port,
    path: req.url,
    method: req.method,
    headers,
  }, (up) => {
    res.writeHead(up.statusCode || 502, up.headers);
    up.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('upstream unavailable');
  });
  req.pipe(upstream);
}

function createPathProxy(ports = SERVICE_PORTS) {
  return http.createServer((req, res) => {
    const id = serviceForPath(req.url);
    const port = ports[id];
    if (!port) {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('upstream unavailable');
      return;
    }
    proxyTo(req, res, port);
  });
}

module.exports = {
  SERVICES,
  SERVICE_PORTS,
  FRONT_DOOR_PORT,
  SAFETY_ENV,
  frontDoorPort,
  serviceForPath,
  describePlan,
  childEnv,
  createPathProxy,
};
