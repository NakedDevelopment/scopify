const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');

const architectRoot = path.join(__dirname, '../../artifacts/scopify-architect');
const optionsUrl = pathToFileURL(path.join(architectRoot, 'src/architect-auth-options.mjs')).href;
const requireArchitect = createRequire(path.join(architectRoot, 'package.json'));

test('architect sign-in and sign-up render Google and email', async () => {
  const { renderToStaticMarkup } = requireArchitect('react-dom/server');
  const { ArchitectAuthOptions, ARCHITECT_AUTH_OPTIONS } = await import(optionsUrl);
  assert.deepEqual(ARCHITECT_AUTH_OPTIONS.map((option) => option.id), ['oauth_google', 'email']);

  for (const mode of ['sign-in', 'sign-up']) {
    const html = renderToStaticMarkup(ArchitectAuthOptions({ mode }));
    assert.match(html, new RegExp(`data-auth-mode="${mode}"`));
    assert.match(html, /data-auth-option="oauth_google"/);
    assert.match(html, />Continue with Google</);
    assert.match(html, /data-auth-option="email"/);
    assert.match(html, /type="email"/);
    assert.match(html, /Email address/);
    assert.equal((html.match(/data-auth-option="/g) || []).length, 2);
    assert.doesNotMatch(html, /Development mode/);
  }
});

test('architect pages still mount Clerk sign-in and sign-up with both options', () => {
  const src = fs.readFileSync(path.join(architectRoot, 'src/App.tsx'), 'utf8');
  assert.match(src, /<SignIn\b/);
  assert.match(src, /<SignUp\b/);
  assert.match(src, /architectAuthOptionsReady/);
  assert.match(src, /Continue with Google and the email option/);
  assert.doesNotMatch(src, /authenticateWithRedirect/);
  assert.doesNotMatch(src, /GoogleOneTap/);
});
