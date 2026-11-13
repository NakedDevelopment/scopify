// ══════════════════════════════════════════════════════════════
// @netlify/blobs shim — same getStore() API the functions call,
// stored in Replit Object Storage. Off Replit (local dev) it falls
// back to files under ./.data/blobs so everything still runs.
//
// Used methods: get, set, setJSON, getMetadata, getWithMetadata,
// list({prefix}), delete. connectLambda is a no-op.
// Each blob is two objects: <store>/<key> (bytes) and
// <store>/<key>.__meta.json ({ metadata, etag }).
// ══════════════════════════════════════════════════════════════
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const META = '.__meta.json';
const onReplit = !!(process.env.REPL_ID || process.env.REPLIT_DEPLOYMENT) && process.env.BLOBS_BACKEND !== 'disk';

// ── Backends: put/get/del/list on flat object names ──────────────
function replitBackend() {
  const { Client } = require('@replit/object-storage');
  const bucketId = process.env.BLOBS_BUCKET_ID || process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID;
  if (!bucketId) throw new Error('App Storage is not configured. File storage is unavailable.');
  const client = new Client({ bucketId });
  const must = (r, what) => { if (!r.ok) throw new Error(`${what}: ${r.error && (r.error.message || r.error)}`); return r.value; };
  return {
    async put(name, buf) { must(await client.uploadFromBytes(name, buf), `upload ${name}`); },
    async get(name) {
      const ex = await client.exists(name);
      if (!ex.ok || !ex.value) return null;
      const v = must(await client.downloadAsBytes(name), `download ${name}`);
      return Array.isArray(v) ? v[0] : v;
    },
    async del(name) { await client.delete(name, { ignoreNotFound: true }); },
    async list(prefix) { return must(await client.list({ prefix }), `list ${prefix}`).map((o) => o.name || o.key); },
  };
}

function diskBackend() {
  const root = path.resolve(process.env.BLOBS_DIR || path.join(process.cwd(), '.data', 'blobs'));
  const p = (name) => {
    const f = path.resolve(root, name);
    if (!f.startsWith(root + path.sep)) throw new Error('bad blob key');
    return f;
  };
  const walk = (dir, out = []) => {
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      e.isDirectory() ? walk(f, out) : out.push(path.relative(root, f).split(path.sep).join('/'));
    }
    return out;
  };
  return {
    async put(name, buf) { fs.mkdirSync(path.dirname(p(name)), { recursive: true }); fs.writeFileSync(p(name), buf); },
    async get(name) { try { return fs.readFileSync(p(name)); } catch { return null; } },
    async del(name) { try { fs.unlinkSync(p(name)); } catch {} },
    async list(prefix) { return walk(root).filter((n) => n.startsWith(prefix)); },
  };
}

let backend;
const be = () => (backend = backend || (onReplit ? replitBackend() : diskBackend()));

// ── Conversions ──────────────────────────────────────────────────
function toBuffer(v) {
  if (Buffer.isBuffer(v)) return v;
  if (typeof v === 'string') return Buffer.from(v, 'utf8');
  if (v instanceof ArrayBuffer) return Buffer.from(new Uint8Array(v));
  if (ArrayBuffer.isView(v)) return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
  if (v && typeof v.arrayBuffer === 'function') throw new Error('Pass Blob values as ArrayBuffer');
  throw new Error(`Unsupported blob value type: ${typeof v}`);
}
function fromBuffer(buf, type) {
  switch (type) {
    case 'json': return JSON.parse(buf.toString('utf8'));
    case 'arrayBuffer': return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    case 'blob': return new Blob([buf]);
    case 'stream': return new Blob([buf]).stream();
    default: return buf.toString('utf8');
  }
}

function getStore(opts) {
  const name = typeof opts === 'string' ? opts : opts && opts.name;
  if (!name) throw new Error('getStore needs a store name');
  const obj = (key) => `${name}/${key}`;

  async function readMeta(key) {
    const m = await be().get(obj(key) + META);
    return m ? JSON.parse(m.toString('utf8')) : null;
  }

  return {
    async set(key, value, o = {}) {
      const buf = toBuffer(value);
      const etag = crypto.createHash('md5').update(buf).digest('hex');
      await be().put(obj(key), buf);
      await be().put(obj(key) + META, Buffer.from(JSON.stringify({ metadata: o.metadata || {}, etag })));
      return { modified: true, etag };
    },
    async setJSON(key, v, o) { return this.set(key, JSON.stringify(v), o); },
    async get(key, o = {}) {
      const buf = await be().get(obj(key));
      return buf == null ? null : fromBuffer(buf, o.type);
    },
    async getMetadata(key) {
      const m = await readMeta(key);
      if (!m) return (await be().get(obj(key))) ? { metadata: {}, etag: undefined } : null;
      return { metadata: m.metadata || {}, etag: m.etag };
    },
    async getWithMetadata(key, o = {}) {
      const buf = await be().get(obj(key));
      if (buf == null) return null;
      const m = (await readMeta(key)) || {};
      return { data: fromBuffer(buf, o.type), metadata: m.metadata || {}, etag: m.etag };
    },
    async delete(key) { await be().del(obj(key)); await be().del(obj(key) + META); },
    async list(o = {}) {
      const names = await be().list(obj(o.prefix || ''));
      const blobs = names.filter((n) => !n.endsWith(META)).map((n) => ({ key: n.slice(name.length + 1), etag: '' }));
      return { blobs, directories: [] };
    },
  };
}

const connectLambda = () => {};
const getDeployStore = getStore;
module.exports = { getStore, getDeployStore, connectLambda };
