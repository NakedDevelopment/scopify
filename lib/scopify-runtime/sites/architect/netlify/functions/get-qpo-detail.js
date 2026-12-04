const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;
const { resolveArchitectLink } = require('../../../../access-links.cjs');

// ── Identity gate ───────────────────────────────────────────
// Pre-consultation an architect sees first name, last initial, ZIP.
// Nothing else. Reveal anchors on qpo_discovery_held_at; the stage
// clause covers consults that predate Scopify Time. '' is in the set
// so a deal with no stage yet fails CLOSED.
const PRE_CONSULT_STAGES = new Set(['', 'scheduling-discovery', 'scheduled-discovery']);

function identityOpen(p) {
  return !!p.qpo_discovery_held_at || !PRE_CONSULT_STAGES.has(p.qpo_workflow_stage || '');
}

function maskName(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Homeowner';
  const initial = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return initial ? `${parts[0]} ${initial}.` : parts[0];
}


exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers, body: "" };

  const gate = resolveArchitectLink(event, ['lead']);
  if (!gate.ok) {
    return {
      statusCode: gate.statusCode,
      headers: { ...headers, 'Cache-Control': 'no-store' },
      body: JSON.stringify(gate.body),
    };
  }
  const dealId = gate.dealId;
  const architectEmail = gate.email;

  if (!dealId || dealId === '*' || !architectEmail) {
    return { statusCode: 403, headers, body: JSON.stringify({ success: false, code: 'LINK_DENIED' }) };
  }

  try {
    const res = await fetch(`https://api.hubapi.com/crm/v3/objects/deals/${dealId}?properties=qpo_homeowner_name,qpo_homeowner_zip,qpo_homeowner_address,homeowner_city,homeowner_state,qpo_scope_summary,qpo_project_goals,qpo_goal_tags,qpo_line_items,qpo_total_cost,qpo_status,qpo_matched_architect,qpo_generation_count,qpo_property_info,qpo_scope_updated,qpo_discovery_held_at,qpo_workflow_stage,qpo_form_data,qpo_low_end_cost,qpo_fee_rate`, {
      headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}` },
    });

    if (!res.ok) {
      return { statusCode: 404, headers, body: JSON.stringify({ error: "QPO not found" }) };
    }

    const deal = await res.json();
    const p = deal.properties;

    // Validate: architect must be the matched architect on this deal
    if ((p.qpo_matched_architect || "").toLowerCase() !== architectEmail.toLowerCase()) {
      return { statusCode: 403, headers, body: JSON.stringify({ error: "You do not have access to this QPO" }) };
    }

    // Validate: architect must still hold this QPO.
    //
    // "consultation-requested" is INCLUDED deliberately. The old gate opened
    // the scope only after acceptance, which meant the only way to find out a
    // project was wrong for you was to accept it and then withdraw — burning
    // days of the homeowner's scheduling clock to learn something the QPO
    // already said. Nothing was being protected: the $399 doesn't attach at
    // acceptance, and homeowner IDENTITY is gated separately below on
    // qpo_discovery_held_at, so the name stays masked and the address stays
    // empty right through scheduling either way. What opens here is scope,
    // goals, line items, and cost — exactly the material an architect needs
    // to decide, and none of it lets them route around the platform.
    //
    // Declined and archived stay out: the QPO is no longer theirs to read.
    const allowedStatuses = ["consultation-requested", "purchased", "scheduling", "confirmed", "completed", "converted"];
    if (!allowedStatuses.includes(p.qpo_status)) {
      return { statusCode: 403, headers, body: JSON.stringify({ error: "This QPO is no longer available to you" }) };
    }

    // Return QPO data — no email or phone
    const open = identityOpen(p);

    // ── Property info ─────────────────────────────────────────
    // Lives inside qpo_form_data (v2), written by send-qpo.js. Stories,
    // foundation and room counts describe a house without locating it, so
    // they pass the gate. listingUrl locates it — one click to a street
    // address — and is withheld with the address until identity opens.
    // The raw form-data string is scrubbed too: returning it whole would
    // hand the URL through the gate that everything above it enforces.
    let formData = {};
    try { formData = JSON.parse(p.qpo_form_data || '{}') || {}; } catch (e) { formData = {}; }
    let propertyInfo = null;
    if (formData && typeof formData === 'object' && formData.propertyInfo && typeof formData.propertyInfo === 'object') {
      propertyInfo = Object.assign({}, formData.propertyInfo);
      if (!open) {
        propertyInfo.listingUrl = '';
        formData.propertyInfo = Object.assign({}, formData.propertyInfo, { listingUrl: '' });
      }
    }
    const formDataOut = p.qpo_form_data ? JSON.stringify(formData) : '';

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        properties: {
          identityRevealed: open,
          qpo_homeowner_name: open ? p.qpo_homeowner_name : maskName(p.qpo_homeowner_name),
          qpo_homeowner_zip: p.qpo_homeowner_zip,
          qpo_homeowner_address: open ? p.qpo_homeowner_address : '',
          homeowner_city: open ? p.homeowner_city : '',
          homeowner_state: open ? p.homeowner_state : '',
          qpo_scope_summary: p.qpo_scope_summary,
          qpo_project_goals: p.qpo_project_goals,
          qpo_goal_tags: p.qpo_goal_tags || '',
          qpo_line_items: p.qpo_line_items,
          qpo_total_cost: p.qpo_total_cost,
          qpo_low_end_cost: p.qpo_low_end_cost,
          qpo_status: p.qpo_status,
          qpo_generation_count: p.qpo_generation_count,
          qpo_property_info: p.qpo_property_info,
          qpo_scope_updated: p.qpo_scope_updated,
          qpo_form_data: formDataOut,
          propertyInfo,
          qpo_workflow_stage: p.qpo_workflow_stage || '',
          // Percentage points, frozen onto the clone at send. null when
          // absent — never a default; revisions.html prints an em dash.
          qpo_fee_rate: p.qpo_fee_rate == null || p.qpo_fee_rate === ''
            ? null : (Number(p.qpo_fee_rate) || null),
        },
      }),
    };
  } catch (err) {
    console.error("get-qpo-detail error:", err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};