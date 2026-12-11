// Dry-run by default. Prints the Clerk publicMetadata for a ZZQA architect.
// Does not call Clerk unless --apply is passed and CLERK_SECRET_KEY is a
// dev key (sk_test_). A key starting with sk_live_ is refused before any
// call, including a dry run. Production Clerk is out of scope.

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { architectSandboxMetadata, clerkApplyAllowed } = require(path.join(root, 'lib/scopify-runtime/auth.cjs'));
const { testArchitects } = require(path.join(root, 'lib/scopify-runtime/sandbox-catalog.cjs'));

function arg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return '';
  return process.argv[index + 1] || '';
}

const apply = process.argv.includes('--apply');
const only = arg('--email').toLowerCase().trim();

let callClerk = false;
try {
  callClerk = clerkApplyAllowed({ apply, secret: process.env.CLERK_SECRET_KEY || '' });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const architects = testArchitects
  .map((row) => ({
    email: String(row.properties.email || '').toLowerCase(),
    contactId: String(row.id),
    name: `${row.properties.firstname || ''} ${row.properties.lastname || ''}`.trim(),
  }))
  .filter((row) => !only || row.email === only);

if (only && architects.length === 0) {
  console.error('Unknown architect email. This script only plans ZZQA North, East, and South.');
  process.exit(1);
}

const plans = architects.map((row) => {
  const scopify = architectSandboxMetadata(row);
  return {
    email: row.email,
    name: row.name,
    contactId: row.contactId,
    publicMetadata: { scopify },
  };
});

console.log(JSON.stringify({
  mode: callClerk ? 'apply' : 'dry-run',
  clerk: callClerk ? 'dev-key-present' : 'not-called',
  plans,
}, null, 2));

if (!callClerk) {
  console.log('dry-run: Clerk was not called. Pass --apply with a dev CLERK_SECRET_KEY (sk_test_) to write metadata.');
  process.exit(0);
}

const secret = process.env.CLERK_SECRET_KEY;
for (const plan of plans) {
  const listed = await fetch(`https://api.clerk.com/v1/users?email_address=${encodeURIComponent(plan.email)}&limit=10`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  if (!listed.ok) {
    console.error(`Clerk lookup failed for ${plan.email} (${listed.status}). No metadata was written for this address.`);
    process.exit(1);
  }
  const users = await listed.json();
  const user = Array.isArray(users) ? users[0] : (users.data || [])[0];
  if (!user?.id) {
    console.error(`No Clerk user for ${plan.email}. No user was created.`);
    process.exit(1);
  }
  const updated = await fetch(`https://api.clerk.com/v1/users/${user.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ public_metadata: plan.publicMetadata }),
  });
  if (!updated.ok) {
    console.error(`Clerk update failed for ${plan.email} (${updated.status}).`);
    process.exit(1);
  }
  console.log(`applied ${plan.email} contactId=${plan.contactId}`);
}
