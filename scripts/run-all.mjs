#!/usr/bin/env node
// Starts the homeowner site, the architect portal, and the api-server,
// plus a path proxy on port 5000 (override with SCOPIFY_RUN_ALL_PORT).
// --print writes the plan as JSON and does not start anything.
//
// Paths: / -> homeowner :20847, /architect -> architect :24874,
// /api /backend /.netlify/functions /img -> api-server :8080.
// The three safety defaults are forced on the child processes.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runAll = require(path.join(root, 'lib/scopify-runtime/run-all.cjs'));

const plan = runAll.describePlan();
if (process.argv.includes('--print')) {
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  process.exit(0);
}

const byId = new Map(runAll.SERVICES.map((service) => [service.id, service]));
const children = [];
let proxy;
let shuttingDown = false;

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (proxy) proxy.close();
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 50).unref?.();
  process.exitCode = code;
}

function start(described) {
  const service = byId.get(described.id);
  const child = spawn('pnpm', service.pnpmArgs, {
    cwd: root,
    env: runAll.childEnv(service),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const write = (chunk, stream) => {
    for (const line of chunk.toString().split(/\n/)) {
      if (line) stream.write(`[${service.id}] ${line}\n`);
    }
  };
  child.stdout.on('data', (chunk) => write(chunk, process.stdout));
  child.stderr.on('data', (chunk) => write(chunk, process.stderr));
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    console.error(`[${service.id}] exited ${signal || code}`);
    shutdown(code == null ? 1 : code);
  });
  children.push(child);
}

for (const service of plan.services) start(service);

proxy = runAll.createPathProxy(runAll.SERVICE_PORTS);
proxy.listen(plan.frontDoor.port, plan.frontDoor.bind, () => {
  console.log(`scopify run-all front door http://127.0.0.1:${plan.frontDoor.port}`);
  for (const service of plan.services) {
    console.log(`  ${service.id} :${service.port} ${service.paths.join(' ')}`);
  }
});
proxy.on('error', (error) => {
  console.error(error.message);
  shutdown(1);
});

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
