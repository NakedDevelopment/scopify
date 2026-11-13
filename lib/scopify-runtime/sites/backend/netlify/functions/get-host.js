// ══════════════════════════════════════════════════════════════
// get-host.js — the White Label page asks "whose site am I on?"
// ══════════════════════════════════════════════════════════════
// GET /get-host            → host read from the request's Origin
// GET /get-host?host=…     → explicit hostname (for testing from app.)
//
// Returns only what the page renders: firm, name, website and the ZIP
// patterns the entry gate checks against. Never the email address — the
// page is pre-signature and public.
//
// 404 { success:false } when the hostname is Scopify's own or no
// architect claims it. The page then behaves as app.scopifyapp.com.
// ══════════════════════════════════════════════════════════════

const hubspot = require('../../../../hubspot.cjs');
const { hostFromEvent, isWhiteLabelHost, resolveHost } = require('./white-label');

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Cache-Control': 'public, max-age=60',
  };
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }

  const asked = String((event.queryStringParameters || {}).host || '').toLowerCase().trim();
  const host = asked || hostFromEvent(event);

  if (!isWhiteLabelHost(host)) {
    return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'not-a-host' }) };
  }

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });
    const h = await resolveHost(hubspotClient, host);
    if (!h || h.cancelled) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'unknown-host' }) };
    }

    // "070, 074, 07*, 29302" → patterns the page tests a ZIP against, and
    // the 3-digit labels it shows. Same grammar as matchesServiceZips.
    const patterns = String(h.area || '').split(',').map(s => s.trim()).filter(Boolean);
    const labels = patterns.map(s => s.replace(/\*$/, ''));

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        host: {
          id: h.id,
          firm: h.firm,
          name: h.name,
          website: h.website,
          domain: host,
          paused: h.paused,
          zipPatterns: patterns,
          zipLabels: labels,
        },
      }),
    };
  } catch (e) {
    console.error('get-host failed:', e.message);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'lookup-failed' }) };
  }
};
