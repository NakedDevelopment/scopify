const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { clerkMiddleware, getAuth, clerkClient } = require('@clerk/express');
const { webhookSignatureRouteNames } = require('./webhook-routes.cjs');
const { publishableKeyFromHost } = require('@clerk/shared/keys');
const pino = require('pino');

const logger = pino({ name: 'scopify-auth' });

// Architect HubSpot password routes — stay retired on the unified runtime.
const retiredPasswordAuthNames = new Set(['login', 'signup', 'change-password']);

// Homeowner phone + email gate (homeowner-login.js and matching handlers).
// Bypass the Replit migration Clerk wrapper until homeowner Clerk ships.
// Architect CRM routes (get-qpos, book-slot with Clerk, etc.) remain gated.
const homeownerPhoneAuthBypassNames = new Set([
  'homeowner-login',
  'generate-report',
  'get-qpo',
  'get-consultation-status',
  'match-architects',
  'designer-directory',
  'set-address',
  'set-goals',
  'send-qpo',
  'send-revised-qpo',
  'get-contract',
  'get-hero',
  'get-host',
  'section-band',
  'save-draft',
  'autosave-draft',
  'get-draft',
  'scope-check',
  'save-scope',
  'claim-scope',
  'not-right-now',
  'next-week',
  'update-qpo',
  'get-room',
  'set-onsite',
  'scheduling-event',
  'sandbox-accept-qpo',
]);

/** @deprecated Use {@link retiredPasswordAuthNames} */
const retiredNames = retiredPasswordAuthNames;

function retiredAuth() {
  return {
    statusCode: 410,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify({
      error: 'Password authentication through HubSpot has been retired. Use secure sign-in.',
      code: 'LEGACY_AUTH_RETIRED',
      signInUrl: '/architect/sign-in',
    }),
  };
}

// Only server-controlled metadata can associate an identity with a CRM account.
// No email-based CRM lookup, automatic role grant, or browser-supplied identity.
function accessFor(user, email) {
  const link = user.publicMetadata?.scopify;
  const valid = link && link.status === 'approved'
    && ['architect', 'homeowner', 'admin'].includes(link.role)
    && typeof link.contactId === 'string' && /^\d+$/.test(link.contactId)
    && typeof link.email === 'string' && link.email.toLowerCase() === email.toLowerCase();
  return valid
    ? { status: 'linked', role: link.role }
    : { status: 'pending', role: 'pending' };
}

async function installAuth(app, { sessionRoute = false } = {}) {
  const { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } =
    await import('./clerkProxyMiddleware.mts');
  app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
  app.use(clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? '',
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })));
  app.use((error, req, res, next) => {
    const name = String(req.path || '').split('/').filter(Boolean).pop();
    const sandboxBooking = /\/api\/sandbox-booking(?:\/|$)/.test(req.path || '');
    const architectShell = req.path === '/architects'
      || req.path === '/architect' || req.path === '/architect/'
      || req.path.startsWith('/architect/leads')
      || req.path.startsWith('/architect/sign-in')
      || req.path.startsWith('/architect/sign-up')
      || req.path.startsWith('/architect/assets')
      || req.path === '/architect/logo.svg'
      || req.path === '/architect/scopify-mark.png';
    // Homeowner phone routes are already outside the Clerk gate. When the
    // publishable key is absent, clerkMiddleware errors before that gate
    // runs; those routes, and the backend status page, still have to answer.
    // Opaque architect links are their own credential: the page and the two
    // read functions continue so previewGuard can accept or refuse the token.
    // Other architect and session routes stay unavailable.
    const publicFile = req.path.startsWith('/backend/outbox')
      || req.path.startsWith('/backend/jobs')
      || req.path.startsWith('/outbox')
      || req.path.startsWith('/jobs/');
    if (publicFile || sandboxBooking || webhookSignatureRouteNames.has(name) || homeownerPhoneAuthBypassNames.has(name) || name === 'get-qpos' || name === 'get-qpo-detail' || name === 'healthz' || name === 'status' || req.path === '/' || req.path === '/backend' || req.path === '/backend/' || architectShell) {
      logger.warn({ code: 'AUTH_MIDDLEWARE_UNAVAILABLE', path: req.path }, 'Authentication middleware could not complete; homeowner route continues');
      return next();
    }
    logger.warn({ code: 'AUTH_MIDDLEWARE_UNAVAILABLE' }, 'Authentication middleware could not complete');
    res.status(503).set('Cache-Control', 'no-store').json({
      error: 'Secure authentication is temporarily unavailable. Please try again.',
      code: 'AUTH_UNAVAILABLE',
    });
  });

  if (!sessionRoute) return;
  const schemaModule = path.join(path.dirname(require.resolve('@workspace/api-zod')), 'generated/api.ts');
  const { GetAuthSessionResponse } = await import(pathToFileURL(schemaModule).href);
  app.get('/api/auth/session', async (req, res) => {
    res.set('Cache-Control', 'no-store, private').vary('Cookie');
    // Browser sessions only. Do not accept caller-supplied identity or API tokens.
    const identity = getAuth(req);
    if (!identity.userId || !identity.sessionId || req.get('authorization')) {
      return res.status(401).json({ error: 'Sign in to continue.', code: 'SIGN_IN_REQUIRED' });
    }
    try {
      const user = await clerkClient.users.getUser(identity.userId);
      const primaryEmail = user.emailAddresses.find(address => address.id === user.primaryEmailAddressId);
      if (!primaryEmail || primaryEmail.verification?.status !== 'verified') {
        return res.status(403).json({ error: 'Verify your email to continue.', code: 'EMAIL_VERIFICATION_REQUIRED' });
      }
      const email = primaryEmail.emailAddress;
      const body = GetAuthSessionResponse.parse({
        user: {
          id: user.id,
          email,
          name: [user.firstName, user.lastName].filter(Boolean).join(' ') || email,
        },
        access: accessFor(user, email),
        migration: { customerActions: 'disabled', hubspot: 'live-not-accessed' },
      });
      return res.json(body);
    } catch {
      logger.warn({ code: 'IDENTITY_LOOKUP_FAILED' }, 'Verified identity could not be loaded');
      return res.status(503).json({ error: 'Your account could not be loaded. Please try again.', code: 'IDENTITY_UNAVAILABLE' });
    }
  });
}

// Metadata a dev Clerk user would receive for one ZZQA architect.
// Pure. Does not call Clerk.
function architectSandboxMetadata({ email, contactId }) {
  const normalized = String(email || '').toLowerCase().trim();
  if (!/^zzqa\.architect\.(north|east|south)@example\.com$/.test(normalized)) {
    const error = new Error('Only a ZZQA architect email can be linked by this helper.');
    error.code = 'ZZQA_ONLY';
    throw error;
  }
  const id = String(contactId || '');
  if (!/^\d+$/.test(id)) {
    const error = new Error('contactId must be numeric.');
    error.code = 'CONTACT_ID_INVALID';
    throw error;
  }
  return {
    status: 'approved',
    role: 'architect',
    contactId: id,
    email: normalized,
  };
}

// Fake or real session claims. Pending unless scopify metadata is approved,
// has a role, a numeric contactId, and the verified email matches the contact.
// A verified email that does not match the contact is denied, not linked.
function accessFromSessionClaims(claims) {
  const email = String(claims?.email || claims?.emailAddress || '').trim();
  const verified = claims?.emailVerified === true || claims?.email_verified === true;
  if (!email || !verified) {
    return { status: 'denied', role: 'pending', reason: 'EMAIL_NOT_VERIFIED' };
  }
  const user = { publicMetadata: claims.publicMetadata || claims.public_metadata || {} };
  const link = user.publicMetadata?.scopify;
  if (link && typeof link.email === 'string' && link.email.toLowerCase() !== email.toLowerCase()) {
    return { status: 'denied', role: 'pending', reason: 'CONTACT_EMAIL_MISMATCH' };
  }
  const access = accessFor(user, email);
  if (access.status !== 'linked') return { status: 'pending', role: 'pending' };
  return {
    status: 'linked',
    role: access.role,
    email: email.toLowerCase(),
    contactId: link.contactId,
  };
}

function leadsVisibleTo(access, leads) {
  if (!access || access.status !== 'linked' || access.role !== 'architect' || !access.email) return [];
  const email = access.email.toLowerCase();
  return (leads || []).filter((lead) => String(lead.architectEmail || lead.email || '').toLowerCase() === email);
}

// True only when the caller passed --apply and the secret is a dev key.
// A live key is refused before any Clerk call, including a dry run.
function clerkApplyAllowed({ apply, secret }) {
  const key = String(secret || '');
  if (key.startsWith('sk_live_')) {
    const error = new Error('Refusing to run: CLERK_SECRET_KEY starts with sk_live_.');
    error.code = 'LIVE_CLERK_REFUSED';
    throw error;
  }
  if (!apply) return false;
  if (!key.startsWith('sk_test_')) {
    const error = new Error('Refusing to call Clerk: --apply requires a dev secret key (sk_test_).');
    error.code = 'DEV_CLERK_REQUIRED';
    throw error;
  }
  return true;
}

module.exports = {
  installAuth,
  retiredAuth,
  retiredNames,
  retiredPasswordAuthNames,
  homeownerPhoneAuthBypassNames,
  accessFor,
  architectSandboxMetadata,
  accessFromSessionClaims,
  leadsVisibleTo,
  clerkApplyAllowed,
};
