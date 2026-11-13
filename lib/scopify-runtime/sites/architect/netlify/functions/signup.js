// ══════════════════════════════════════════════════════════════
// SIGNUP.JS — Architect self-registration
// ══════════════════════════════════════════════════════════════
// Creates a new HubSpot contact with Scopify properties.
// Sets scopify_profile_complete = "false" so the architect
// is forced to complete their profile before accessing inbox.
// Returns a session object identical to login.js.
// ══════════════════════════════════════════════════════════════

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;
const { architectDefaultProperties } = require("./architect-defaults.js");

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "POST only" }) };
  }

  try {
    const { firstName, lastName, email, firm, password, zip,
            acceptedTerms, termsVersion } = JSON.parse(event.body);

    // ── Validate required fields ────────────────────────────
    if (!firstName || !lastName || !email || !password) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "First name, last name, email, and password are required." }),
      };
    }

    // Matches PASSWORD_MIN in app.jsx and change-password.js (1 Oct 2026).
    if (password.length < 8) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Password must be at least 8 characters." }),
      };
    }

    // ── Terms acceptance ────────────────────────────────────
    // Enforced server-side, not just by the disabled button. Terms §7 is
    // what makes the $99 membership and the $399 landed-consult fee
    // collectible, and it carries the licensure, insurance and
    // no-poaching obligations. An account created without it is an
    // architect we cannot bill and cannot hold to anything.
    //
    // NOTE: scopify_terms_accepted_at / scopify_terms_version are
    // deliberately NOT named architect_terms_* — that pair already exists
    // and means something else entirely (the architect confirming their
    // own CONTRACT BOILERPLATE at each issuance, per update-profile.js).
    // Conflating them would let a draft issuance imply platform
    // acceptance, or vice versa.
    if (acceptedTerms !== true) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "Please accept the Architect Terms and Privacy Notice to continue." }),
      };
    }

    const cleanEmail = email.toLowerCase().trim();

    // ── Check if email already exists ───────────────────────
    const searchRes = await fetch("https://api.hubapi.com/crm/v3/objects/contacts/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${HUBSPOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filterGroups: [{
          filters: [{
            propertyName: "email",
            operator: "EQ",
            value: cleanEmail,
          }],
        }],
        properties: ["email"],
        limit: 1,
      }),
    });

    if (!searchRes.ok) {
      console.error("HubSpot search error:", searchRes.status, await searchRes.text());
      return { statusCode: 500, headers, body: JSON.stringify({ error: "Service error. Please try again." }) };
    }

    const searchData = await searchRes.json();
    if (searchData.results && searchData.results.length > 0) {
      return {
        statusCode: 409,
        headers,
        body: JSON.stringify({ error: "An account with this email already exists. Try signing in." }),
      };
    }

    // ── Create HubSpot contact ──────────────────────────────
    const createRes = await fetch("https://api.hubapi.com/crm/v3/objects/contacts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${HUBSPOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        properties: {
          email: cleanEmail,
          firstname: firstName.trim(),
          lastname: lastName.trim(),
          company: (firm || '').trim(),
          scopify_os_password: password,
          zip: (zip || '').trim(),
          scopify_profile_complete: "false",
          scopify_contact_type: "architect",
          // Platform Terms acceptance. Server clock, not the browser's.
          scopify_terms_accepted_at: new Date().toISOString(),
          scopify_terms_version: String(termsVersion || "unversioned"),
          // Contract boilerplate + 7.5% + 12 months, seeded at creation.
          //
          // The 21 Aug CSV import seeded the 537 architects already in the
          // portal. It could not seed anyone who had not signed up yet, so
          // without this block every new architect lands on an empty
          // Contract tab with no fee rate — and a QPO routed to them dies at
          // drafting with a homeowner waiting.
          //
          // Seeded is NOT confirmed. architect_terms_confirmed_at stays
          // absent until the architect ticks the box in the send-draft
          // modal.
          //
          // Spread LAST so a default can never silently overwrite an
          // identity field above it.
          ...architectDefaultProperties(),
        },
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      console.error("HubSpot create error:", createRes.status, errText);
      return { statusCode: 500, headers, body: JSON.stringify({ error: "Failed to create account. Please try again." }) };
    }

    const created = await createRes.json();
    const contactId = created.id;
    const name = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        session: {
          email: cleanEmail,
          name,
          firm: (firm || '').trim(),
          zip: (zip || '').trim(),
          contactId,
          profileComplete: false,
        },
      }),
    };
  } catch (err) {
    console.error("Signup error:", err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: "Service error. Please try again." }) };
  }
};
