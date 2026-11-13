const sdk = require('@hubspot/api-client');
const { Observable } = require('@hubspot/api-client/lib/codegen/crm/contacts/rxjsStub');
const { ResponseContext, SelfDecodingBody } = require('@hubspot/api-client/lib/codegen/crm/contacts/http/http');
const { hubspotFetch } = require('./connectors.cjs');

// HubSpot's generated API accepts a transport on its configuration. Preserve
// its serializers and response parsing while delegating OAuth to Replit.
const transport = {
  send(request) {
    const pending = (async () => {
      const response = await hubspotFetch(request.getUrl(), {
        method: request.getHttpMethod(),
        headers: request.getHeaders(),
        body: request.getBody(),
      });
      const headers = Object.fromEntries(response.headers.entries());
      return new ResponseContext(response.status, headers, new SelfDecodingBody(Promise.resolve(Buffer.from(await response.arrayBuffer()))));
    })();
    return new Observable(pending);
  },
};

function bridgeTree(root, cache = new WeakMap()) {
  if (!root || typeof root !== 'object') return root;
  if (cache.has(root)) return cache.get(root);
  if (root.api?.configuration) root.api.configuration.httpApi = transport;
  const proxy = new Proxy(root, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : bridgeTree(value, cache);
    },
  });
  cache.set(root, proxy);
  return proxy;
}

class Client extends sdk.Client {
  constructor(config = {}) {
    const { accessToken, apiKey, developerApiKey, ...rest } = config;
    super(rest);
  }
  get crm() { return bridgeTree(super.crm); }
  apiRequest(options = {}) {
    const url = new URL(options.path || '/', 'https://api.hubapi.com');
    for (const [key, value] of Object.entries(options.qs || {})) url.searchParams.set(key, String(value));
    return hubspotFetch(url, {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  }
}

module.exports = { ...sdk, Client };
