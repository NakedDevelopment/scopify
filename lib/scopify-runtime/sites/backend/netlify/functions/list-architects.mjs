// ══════════════════════════════════════════════════════════════
// list-architects.mjs — roster + image status for the upload tool
// Site: pre-alpha-scopify-backend (beside upload-image.mjs)
// ══════════════════════════════════════════════════════════════
//
// Replaces the hardcoded ARCHITECTS array in upload.html, and doubles
// as the image progress chart: every row says which of hero / p1 / p2 /
// p3 are filled, and whether aspirations are (they gate matching too).
//
// THREE READS, one endpoint (GET, admin key):
//   ?id=485556204273   one contact, by ID — the escape hatch
//   ?q=conroy          name / firm / email search across architects
//   (neither)          EVERY architect in HubSpot (23 Sep 2026) — the tool
//                      groups them by state, so the spreadsheet and the
//                      HubSpot contact list are no longer needed to find
//                      who to image next. Carries the website for sourcing.
//
// Slot status is read from the URL itself: upload-image.mjs keys every
// photo {contactId}/{slot}.{ext}. Legacy Cloudinary entries carry no
// slot, so they count toward portfolioCount but light no slot chip.
//
// AUTH: x-scopify-admin-key must match ADMIN_UPLOAD_KEY, as upload-image.
// ══════════════════════════════════════════════════════════════

const SLOTS_P = ['p1', 'p2', 'p3'];
const PROPS = [
  'firstname', 'lastname', 'company', 'city', 'state',
  'scopify_hero_image', 'scopify_portfolio_images', 'scopify_specializations',
  'website', 'zip',
  'scopify_caption_hero', 'scopify_caption_p1', 'scopify_caption_p2', 'scopify_caption_p3',
];

// ── ZIP prefix → state ────────────────────────────────────────
// MIRROR of PREFIX_RANGES in get-hero.mjs — keep the two identical.
// Used only when the contact's own `state` is empty: signup.js writes
// the ZIP but not the state, so a self-signup would otherwise land under
// "No state on record". Display only — nothing is written back.
const PREFIX_RANGES = [
  [  5,  5,'NY'],[  6,  9,'PR'],[ 10, 27,'MA'],[ 28, 29,'RI'],[ 30, 38,'NH'],
  [ 39, 49,'ME'],[ 50, 59,'VT'],[ 60, 69,'CT'],[ 70, 89,'NJ'],[ 90, 99,'AE'],
  [100,149,'NY'],[150,196,'PA'],[197,199,'DE'],[200,200,'DC'],[201,201,'VA'],
  [202,205,'DC'],[206,219,'MD'],[220,246,'VA'],[247,268,'WV'],[270,289,'NC'],
  [290,299,'SC'],[300,319,'GA'],[320,339,'FL'],[340,340,'AA'],[341,342,'FL'],
  [344,344,'FL'],[346,347,'FL'],[349,349,'FL'],[350,369,'AL'],[370,385,'TN'],
  [386,397,'MS'],[398,399,'GA'],[400,427,'KY'],[430,459,'OH'],[460,479,'IN'],
  [480,499,'MI'],[500,528,'IA'],[530,549,'WI'],[550,567,'MN'],[569,569,'DC'],
  [570,577,'SD'],[580,588,'ND'],[590,599,'MT'],[600,629,'IL'],[630,658,'MO'],
  [660,679,'KS'],[680,693,'NE'],[700,714,'LA'],[716,729,'AR'],[730,749,'OK'],
  [750,799,'TX'],[800,816,'CO'],[820,831,'WY'],[832,838,'ID'],[840,847,'UT'],
  [850,860,'AZ'],[863,865,'AZ'],[870,884,'NM'],[885,885,'TX'],[889,898,'NV'],
  [900,961,'CA'],[962,966,'AP'],[967,968,'HI'],[969,969,'GU'],[970,979,'OR'],
  [980,994,'WA'],[995,999,'AK'],
];

function stateForZip(zip) {
  const d = String(zip || '').replace(/\D/g, '');
  if (d.length < 3) return '';
  const n = parseInt(d.slice(0, 3), 10);
  for (const [a, b, st] of PREFIX_RANGES) if (n >= a && n <= b) return st;
  return '';
}
const HS = 'https://api.hubapi.com/crm/v3/objects/contacts';

const json = (status, obj) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

function shape(c) {
  const p = c.properties || {};
  const hero = (p.scopify_hero_image || '').trim();
  const portfolio = (p.scopify_portfolio_images || '')
    .split(',').map(s => s.trim()).filter(Boolean);

  const slots = { hero: !!hero };
  for (const s of SLOTS_P) slots[s] = portfolio.some(u => u.includes(`/${c.id}/${s}.`));

  return {
    id: String(c.id),
    name: [p.firstname, p.lastname].filter(Boolean).join(' ').trim(),
    firm: (p.company || '').trim(),
    city: (p.city || '').trim(),
    state: (p.state || '').trim().toUpperCase(),
    hero,
    portfolio,
    portfolioCount: portfolio.length,
    slots,
    // Filled = hero + up to three portfolio entries, legacy ones included.
    filled: (hero ? 1 : 0) + Math.min(3, portfolio.length),
    aspirations: !!(p.scopify_specializations || '').trim(),
    // Multi-checkbox: HubSpot returns the internal values SEMICOLON-joined.
    aspirationIds: (p.scopify_specializations || '')
      .split(';').map(s => s.trim()).filter(Boolean),
    website: (p.website || '').trim(),
    zip: (p.zip || '').trim(),
    zipState: stateForZip(p.zip),
    // The architect's photo descriptions (alt text), one per slot. The
    // upload page starts a re-upload's alt field from these.
    captions: {
      hero: (p.scopify_caption_hero || '').trim(),
      p1: (p.scopify_caption_p1 || '').trim(),
      p2: (p.scopify_caption_p2 || '').trim(),
      p3: (p.scopify_caption_p3 || '').trim(),
    },
  };
}

export default async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'GET only' });

  const adminKey = Netlify.env.get('ADMIN_UPLOAD_KEY');
  if (!adminKey) return json(500, { error: 'ADMIN_UPLOAD_KEY not configured' });
  if (req.headers.get('x-scopify-admin-key') !== adminKey) {
    return json(401, { error: 'unauthorized' });
  }

  // This site names it HUBSPOT_ACCESS_TOKEN; the OS site uses HUBSPOT_TOKEN.
  const token = Netlify.env.get('HUBSPOT_TOKEN') || Netlify.env.get('HUBSPOT_ACCESS_TOKEN');
  if (!token) return json(500, { error: 'No HubSpot token configured' });
  const auth = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  const url = new URL(req.url);
  const id = (url.searchParams.get('id') || '').trim();
  const q = (url.searchParams.get('q') || '').trim();

  try {
    // ── One contact by ID ─────────────────────────────────────
    if (id) {
      if (!/^\d+$/.test(id)) return json(400, { error: 'id must be numeric' });
      const r = await fetch(`${HS}/${id}?properties=${PROPS.join(',')}`, { headers: auth });
      if (r.status === 404) return json(404, { error: `No contact ${id}` });
      if (!r.ok) return json(502, { error: `HubSpot ${r.status}: ${(await r.text()).slice(0, 200)}` });
      return json(200, { ok: true, architects: [shape(await r.json())] });
    }

    const isArchitect = { propertyName: 'scopify_contact_type', operator: 'EQ', value: 'architect' };

    // ── Search ────────────────────────────────────────────────
    // HubSpot's `query` covers firstname, lastname, email, phone, company.
    if (q) {
      if (q.length < 2) return json(400, { error: 'Type at least two characters' });
      const r = await fetch(`${HS}/search`, {
        method: 'POST', headers: auth,
        body: JSON.stringify({ query: q, filterGroups: [{ filters: [isArchitect] }], properties: PROPS, limit: 25 }),
      });
      if (!r.ok) return json(502, { error: `HubSpot ${r.status}: ${(await r.text()).slice(0, 200)}` });
      const data = await r.json();
      return json(200, { ok: true, architects: (data.results || []).map(shape) });
    }

    // ── Everyone ──────────────────────────────────────────────
    // ~540 architects today. Paged at 100; the cap of 20 pages is a
    // runaway guard, not a limit anyone should reach.
    const out = [];
    let after;
    for (let page = 0; page < 20; page++) {
      const r = await fetch(`${HS}/search`, {
        method: 'POST', headers: auth,
        body: JSON.stringify({
          filterGroups: [{ filters: [isArchitect] }],
          properties: PROPS,
          sorts: [{ propertyName: 'lastname', direction: 'ASCENDING' }],
          limit: 100,
          ...(after ? { after } : {}),
        }),
      });
      if (!r.ok) return json(502, { error: `HubSpot ${r.status}: ${(await r.text()).slice(0, 200)}` });
      const data = await r.json();
      out.push(...(data.results || []).map(shape));
      after = data.paging && data.paging.next && data.paging.next.after;
      if (!after) break;
    }
    return json(200, { ok: true, architects: out });
  } catch (err) {
    return json(500, { error: err.message });
  }
};

export const config = {
  path: '/api/list-architects',
};
