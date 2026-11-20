// designer-directory.js — 16 Sep 2026
//
// Interior designers for a homeowner whose project is replace-and-refinish
// only. These are NOT Scopify account holders: a directory of published
// contact info, contacted directly, outside the QPO flow. No slots, no
// contract, no exclusion, no ranking beyond "nearest first" — three at most.
//
// Website and phone only. No email addresses to the browser; a mailto
// list in page source is the one thing the 1 Sep matching change undid.
//
// DATA SHAPE (verified against portal 242039746, 16 Sep 2026):
//   scopify_contact_type = 'interior designer'  → 153 records, national.
//   provider_type = 'Interior Design' is NOT usable: it also tags architects.
//   Designers carry city + state + website; almost none carry zip or phone.
//   Full name sits in firstname ("Lauren Griffith"); lastname is usually blank.
// So: match on STATE derived from the homeowner's ZIP, and sort the few
// with a zip by 3-digit-prefix match first.
//
// Callers: myscopify.html (project card, only when match-architects reports
// refinishOnly and returned nobody).
const hubspot = require('../../../../hubspot.cjs');
const { authorizeHomeownerZip } = require('../../../../deal-access.cjs');

// How designers are identified in HubSpot. Edit here and nowhere else.
const DESIGNER_FILTER = { propertyName: 'scopify_contact_type', operator: 'EQ', value: 'interior designer' };
const MAX_DESIGNERS = 3;

// USPS 3-digit ZIP prefix → state. Inclusive ranges, first match wins.
const PREFIX_RANGES = [
  ['005','005','NY'], ['006','009','PR'], ['010','027','MA'], ['028','029','RI'],
  ['030','038','NH'], ['039','049','ME'], ['050','054','VT'], ['055','055','MA'],
  ['056','059','VT'], ['060','069','CT'], ['070','089','NJ'], ['100','149','NY'],
  ['150','196','PA'], ['197','199','DE'], ['200','200','DC'], ['201','201','VA'],
  ['202','205','DC'], ['206','219','MD'], ['220','246','VA'], ['247','268','WV'],
  ['270','289','NC'], ['290','299','SC'], ['300','319','GA'], ['320','349','FL'],
  ['350','369','AL'], ['370','385','TN'], ['386','397','MS'], ['398','399','GA'],
  ['400','427','KY'], ['430','459','OH'], ['460','479','IN'], ['480','499','MI'],
  ['500','528','IA'], ['530','549','WI'], ['550','567','MN'], ['570','577','SD'],
  ['580','588','ND'], ['590','599','MT'], ['600','629','IL'], ['630','658','MO'],
  ['660','679','KS'], ['680','693','NE'], ['700','714','LA'], ['716','729','AR'],
  ['730','749','OK'], ['750','799','TX'], ['800','816','CO'], ['820','831','WY'],
  ['832','838','ID'], ['840','847','UT'], ['850','865','AZ'], ['870','884','NM'],
  ['885','885','TX'], ['889','898','NV'], ['900','961','CA'], ['967','968','HI'],
  ['970','979','OR'], ['980','994','WA'], ['995','999','AK'],
];
function stateOfZip(zip) {
  const p = zip.slice(0, 3);
  for (const [lo, hi, st] of PREFIX_RANGES) if (p >= lo && p <= hi) return st;
  return null;
}

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: corsHeaders, body: '' };

  const query = event.queryStringParameters || {};
  const zip = (query.zip || '').trim();
  if (!/^\d{5}$/.test(zip)) {
    return {
      statusCode: 400, headers: corsHeaders,
      body: JSON.stringify({ success: false, error: 'Missing or invalid zip parameter' })
    };
  }

  const state = stateOfZip(zip);
  if (!state) {
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, designers: [] }) };
  }

  try {
    const client = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });
    const access = await authorizeHomeownerZip(query, zip, client, event);
    if (!access.ok) {
      return {
        statusCode: access.statusCode,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: access.error, code: access.code }),
      };
    }
    const prefix = zip.slice(0, 3);

    const res = await client.crm.contacts.searchApi.doSearch({
      filterGroups: [{
        filters: [
          DESIGNER_FILTER,
          { propertyName: 'state', operator: 'EQ', value: state },
        ]
      }],
      properties: ['firstname', 'lastname', 'company', 'city', 'state', 'zip', 'website', 'phone'],
      limit: 100,
    });

    // Nearest first: exact zip, then same 3-digit prefix, then the rest of
    // the state in HubSpot order. Most designers have no zip and land in
    // the third bucket — that is the expected case, not a failure.
    const rank = c => {
      const z = String(c.properties.zip || '');
      return z === zip ? 0 : z.startsWith(prefix) ? 1 : 2;
    };
    const designers = (res.results || [])
      .map((c, i) => ({ c, i, r: rank(c) }))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .slice(0, MAX_DESIGNERS)
      .map(({ c }) => ({
        id: c.id,
        name: [c.properties.firstname, c.properties.lastname].filter(Boolean).join(' ').trim(),
        company: c.properties.company || '',
        city: (c.properties.city || '').trim(),
        state: c.properties.state || '',
        website: c.properties.website || '',
        phone: c.properties.phone || '',
      }));

    return {
      statusCode: 200, headers: corsHeaders,
      body: JSON.stringify({ success: true, designers })
    };
  } catch (error) {
    console.error('designer-directory:', error);
    return {
      statusCode: 500, headers: corsHeaders,
      body: JSON.stringify({ success: false, error: error.message })
    };
  }
};
