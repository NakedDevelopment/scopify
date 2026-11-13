// ══════════════════════════════════════════════════════════════
// fetch-image.mjs — fetch an image by URL for the admin upload page
// Site: pre-alpha-scopify-backend (beside upload-image.mjs)
// ══════════════════════════════════════════════════════════════
//
// WHY THIS EXISTS: dragging a photo from an architect's website into
// upload.html usually hands the page the image's ADDRESS, not a file,
// and so does "Copy image address". The page cannot download it itself —
// the browser blocks reading another site's image bytes. This function
// fetches it and hands the bytes straight back.
//
// WHY NOT upload-image.mjs's sourceUrl mode: that stores the bytes
// server-side as-is. These bytes go BACK to the browser, through
// image-normalize.js like any dropped file, so the canvas re-encode still
// strips EXIF and GPS and caps the size. Nothing is stored here.
//
// GUARDS: admin key; http(s) only; the host must resolve to a public
// address (checked on every redirect hop, redirects followed by hand);
// image bytes only, identified by their signature, not the header;
// 15 MB cap enforced while streaming.
// ══════════════════════════════════════════════════════════════

import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_HOPS = 4;
const TIMEOUT_MS = 15000;

const json = (status, obj) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127
      || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivate(v.slice(7));
  return v === '::' || v === '::1'
    || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

async function assertPublic(u) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http and https addresses');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some(a => isPrivate(a.address))) {
    throw new Error('That address is not a public website');
  }
}

// By signature, not by Content-Type — sites serve images as
// application/octet-stream, and text/html error pages as image/jpeg.
function sniff(b) {
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  const ascii = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (ascii(4, 4) === 'ftyp' && /^avi[fs]$/.test(ascii(8, 4))) return 'image/avif';
  return null;
}

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  const adminKey = Netlify.env.get('ADMIN_UPLOAD_KEY');
  if (!adminKey) return json(500, { error: 'ADMIN_UPLOAD_KEY not configured' });
  if (req.headers.get('x-scopify-admin-key') !== adminKey) {
    return json(401, { error: 'unauthorized' });
  }

  let url;
  try {
    const body = await req.json();
    url = new URL(String(body.url || '').trim());
  } catch {
    return json(400, { error: 'A full image address is required (https://…)' });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  try {
    let res;
    for (let hop = 0; ; hop++) {
      await assertPublic(url);
      res = await fetch(url, {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          // A browser-like request. Some sites refuse images without a
          // Referer from their own pages (hotlink protection).
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36',
          'accept': 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
          'referer': url.origin + '/',
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        if (hop >= MAX_HOPS) return json(502, { error: 'Too many redirects' });
        url = new URL(res.headers.get('location'), url);
        continue;
      }
      break;
    }
    if (!res.ok) return json(502, { error: `The site answered ${res.status}` });

    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > MAX_BYTES) return json(413, { error: 'Image is over 15 MB' });

    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) { ctrl.abort(); return json(413, { error: 'Image is over 15 MB' }); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { bytes.set(c, off); off += c.length; }

    const type = sniff(bytes);
    if (!type) {
      return json(415, { error: 'That address is not an image (it may be the page, not the photo). Try Copy image instead.' });
    }

    const name = decodeURIComponent(url.pathname.split('/').pop() || 'image') || 'image';
    return new Response(bytes, {
      status: 200,
      headers: {
        'content-type': type,
        'cache-control': 'no-store',
        'x-image-name': encodeURIComponent(name.slice(0, 120)),
      },
    });
  } catch (err) {
    const msg = err.name === 'AbortError' ? 'The site took too long to answer' : err.message;
    return json(502, { error: msg });
  } finally {
    clearTimeout(timer);
  }
};

export const config = {
  path: '/api/fetch-image',
};
