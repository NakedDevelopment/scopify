// ══════════════════════════════════════════════════════════════
// image-normalize.js — client-side photo normalization
// Used by: upload.html (admin panel) and, later, the architect
// profile modal in Scopify OS. MIRROR FILE — if it lands in both
// repos, both copies must stay in sync.
// ══════════════════════════════════════════════════════════════
//
// WHY THE BROWSER AND NOT THE FUNCTION:
// Drawing to a canvas and re-exporting produces brand-new pixels.
// That means EVERY piece of embedded metadata is gone by
// construction — no EXIF, no camera make/model, and critically no
// GPS coordinates. These are photographs of clients' houses; the
// latitude and longitude of a private home must never reach a
// public marketing page. Stripping at the source is stronger than
// stripping server-side, because the raw bytes never leave the
// uploader's machine at all.
//
// It also gets rotation right for free: browsers apply the EXIF
// orientation tag when decoding, so a sideways phone photo is
// drawn upright and exported upright.
//
// FORMAT NOTE: the browser can only normalize what it can decode.
// JPEG, PNG, WebP and AVIF are universally fine. HEIC (the iPhone
// default) decodes on Safari but NOT on Chrome or Edge, so a HEIC
// dropped on Windows will be rejected with a clear message rather
// than silently failing.
// ══════════════════════════════════════════════════════════════

export const MAX_EDGE = 2560;   // long-edge cap for the stored original
export const QUALITY  = 0.88;   // JPEG quality on export
export const HERO_MIN_WIDTH = 1600;  // below this, warn on hero slot

/**
 * Decode a File into an ImageBitmap with EXIF orientation applied.
 */
async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    // Safari older path, and the failure mode for undecodable formats.
    return await new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(
          `This browser can't read ${file.type || 'that format'}. ` +
          `If it's a HEIC photo from an iPhone, open it on a Mac and ` +
          `export as JPEG, or re-save it as JPEG first.`
        ));
      };
      img.src = url;
    });
  }
}

/**
 * Normalize a File to a capped, metadata-free JPEG Blob.
 * Returns { blob, width, height, originalWidth, originalHeight, warnings[] }
 */
export async function normalize(file, { slot = 'p1' } = {}) {
  if (!file || !file.size) throw new Error('Empty file.');

  const bmp = await decode(file);
  const ow = bmp.width, oh = bmp.height;
  if (!ow || !oh) throw new Error('Could not read image dimensions.');

  let w = ow, h = oh;
  if (Math.max(w, h) > MAX_EDGE) {
    const r = MAX_EDGE / Math.max(w, h);
    w = Math.round(w * r);
    h = Math.round(h * r);
  }

  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();

  const blob = await new Promise((res, rej) =>
    canvas.toBlob(b => b ? res(b) : rej(new Error('Export failed.')), 'image/jpeg', QUALITY)
  );

  // Advisory only — never blocks the upload. The person picking the
  // photo is better placed to judge than a rule is.
  const warnings = [];
  const ratio = w / h;
  if (slot === 'hero') {
    if (h > w) {
      warnings.push(
        `Portrait image in the hero slot. A 3:2 hero crop will cut about ` +
        `${Math.round((1 - (w / 1.5) / h) * 100)}% off the height.`
      );
    } else if (ratio < 1.35) {
      warnings.push('Nearly square — the hero crop will trim top and bottom noticeably.');
    }
    if (w < HERO_MIN_WIDTH) {
      warnings.push(`Only ${w}px wide. Hero bands want ~${HERO_MIN_WIDTH}px+; this will look soft.`);
    }
  }

  return { blob, width: w, height: h, originalWidth: ow, originalHeight: oh, warnings };
}

/**
 * Build a 3:2 centre-crop preview so the hero can be judged as it
 * will actually appear, rather than as the full frame.
 */
export async function heroPreview(blob, targetW = 600) {
  const bmp = await createImageBitmap(blob);
  const targetH = Math.round(targetW / 1.5);
  const canvas = document.createElement('canvas');
  canvas.width = targetW; canvas.height = targetH;
  const ctx = canvas.getContext('2d');

  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (sw / sh > 1.5) { sw = Math.round(sh * 1.5); sx = Math.round((bmp.width - sw) / 2); }
  else { sh = Math.round(sw / 1.5); sy = Math.round((bmp.height - sh) / 2); }

  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, targetW, targetH);
  if (bmp.close) bmp.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}
