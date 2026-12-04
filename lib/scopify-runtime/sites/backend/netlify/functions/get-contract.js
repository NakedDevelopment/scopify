// ══════════════════════════════════════════════════════════════
// get-contract.js — data source for the Architectural Services
// Agreement. Single endpoint feeding BOTH surfaces:
//
//   • beta  contract.html        homeowner view/sign  (mode: 'homeowner')
//   • OS    ContractOverlay      architect preview    (mode: 'architect')
//
// Returns the CLONE deal's properties plus the architect contact
// resolved from qpo_matched_architect. contract-render.js consumes
// this shape directly:
//
//   ContractRender.build(res.deal, res.architect, { role, frozen })
//
// ── MIRROR FILE ───────────────────────────────────────────────
// Physical copies in BOTH repos' netlify/functions directories.
// Both surfaces call it on a relative path, so each site needs its
// own copy. Any edit must be applied to both or the two views drift.
//
// Uses raw fetch rather than @hubspot/api-client: the Scopify OS repo
// has no SDK dependency (nodemailer only) and calls HubSpot directly,
// same as update-qpo.js. Raw fetch runs in both repos; the SDK does not.
//
// The two repos also use DIFFERENT env var names for the same token —
// HUBSPOT_TOKEN in OS, HUBSPOT_ACCESS_TOKEN in Calculator Backend — so
// both are accepted below.
//
// HOMEOWNER GATE — matches homeowner-login.js: email plus the last 4
// digits of the phone on file. Additionally scoped: the email must match
// THIS clone's qpo_homeowner_email, so valid credentials for one project
// can't open another.
// ══════════════════════════════════════════════════════════════

const StageConfig = require('./stage-config');
const { resolveHomeownerLink, resolveArchitectLink } = require('../../../../access-links.cjs');

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN || process.env.HUBSPOT_ACCESS_TOKEN;
const HS_DEALS = 'https://api.hubapi.com/crm/v3/objects/deals';
const HS_CONTACTS_SEARCH = 'https://api.hubapi.com/crm/v3/objects/contacts/search';

// HubSpot returns datetimes as epoch-ms strings or ISO 8601 depending on
// how they were written. Mirrors toDate() in update-qpo.js; null for
// anything unparseable, so an absent clock reads as "no clock" and never
// as "expired" — there are live clones with an empty value.
function toEpoch(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) {
    const n = parseInt(s, 10);
    return Number.isFinite(n) ? n : null;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

// Why a clone was archived, reduced to the four cases anything downstream
// actually branches on. The raw qpo_archive_reason is sentence-form and
// written by three different callers (manual archive in update-qpo.js, the
// stage sweep, and the blocked-window path), so matching on substrings is
// deliberate — an exact-value map would break the first time a dropdown
// label is edited in the HubSpot UI.
//
// NOT sent to the homeowner as-is. Several of these read as an accusation
// ("Homeowner non-responsive") and none of them is copy. The client maps
// the CAUSE to its own wording; the raw string goes to architect mode only,
// where it is the architect's own note back to themselves.
//
// This is also the eligibility key the reopen circuit will read: the party
// who did NOT run out the clock is the party who gets the button.
function archiveCause(reason) {
  const r = String(reason || '').toLowerCase();
  if (!r) return 'unknown';
  if (r.includes('chose another')) return 'chose-another';
  if (r.includes("didn't") || r.includes('didn\u2019t') ||
      r.includes('non-responsive') || r.includes('went silent') ||
      r.includes('ended project') || r.includes('walked away')) return 'homeowner-lapsed';
  if (r.includes("couldn't-get-to-final") || r.includes('blocked')) return 'architect-lapsed';
  return 'architect-closed';
}

// Stages at which a contract document exists for the homeowner to see.
// Before draft-under-review the architect is still drafting.
//
// 'finalizing-draft' was specced here and is NOT to be created. The
// comment loop does not need it: a comment is a MESSAGE, not a stage
// transition. Flipping stage per round would run buildStageProps(),
// rewrite qpo_stage_expires_at and reset the review window on every
// round — the window is anchored at draft 1 and does not re-anchor.
const HOMEOWNER_VIEWABLE_STAGES = [
  'draft-under-review',
  'issuing-final-contract',
  'awaiting-signature',
  'client-converted',
];

// Where the thread accepts new posts. Readable everywhere it is viewable;
// writable here only. Must stay identical to COMMENTABLE_STAGES in
// update-qpo.js — this one decides whether the composer renders, that one
// decides whether the post is accepted. If they drift, the homeowner gets
// a live textarea and a 409.
const COMMENTABLE_STAGES = ['draft-under-review'];

// Frozen once the final contract has been issued.
const FROZEN_STAGES = ['awaiting-signature', 'client-converted'];

const DEAL_PROPS = [
  'dealname',
  'qpo_source_deal_id',
  'qpo_status',
  'qpo_workflow_stage',
  'qpo_matched_architect',
  // Archive triple. qpo_archived alone told us a clone was dead but nothing
  // about why or when, which is exactly what the read-only view has to say
  // to the person looking at it. Omitting either of the other two is silent
  // — HubSpot returns only what is asked for — and the banner would render
  // with no reason and no date.
  'qpo_archived', 'qpo_archive_reason', 'qpo_archived_at',
  // homeowner
  'qpo_homeowner_name', 'qpo_homeowner_email', 'qpo_homeowner_phone',
  'qpo_homeowner_zip', 'qpo_homeowner_address',
  'homeowner_city', 'homeowner_state',
  // scope + cost
  'qpo_scope_summary', 'qpo_line_items', 'qpo_form_data',
  'qpo_project_goals', 'qpo_property_info',
  // Contract-only narrative. Not derived from the QPO and never written
  // back to it. Omitted from DEAL_PROPS and the section silently vanishes
  // from BOTH surfaces — HubSpot returns only what is asked for.
  'qpo_architect_comments',
  'qpo_total_cost', 'qpo_low_end_cost',
  'qpo_id_requested',
  // The draft discussion thread. JSON array, append-only, both parties in
  // one order. Stripped off `deal` below before the response is built, so
  // it can never reach contract-render.js: comments negotiate the scope
  // and must not land in a legal document.
  'qpo_draft_comments',
  // fee
  // qpo_fee_rate is the ONLY fee input the contract needs. Omitting it
  // was silent: contract-render.js fell back to the architect's live
  // Contact rate and printed that instead of the rate frozen on this
  // clone at send. HubSpot returns only what is asked for.
  'qpo_fee_rate',
  'architect_fee_total',
  'architect_retainer_1', 'architect_retainer_2',
  'architect_retainer_3', 'architect_retainer_4',
  // snapshots (frozen values)
  'qpo_low_end_cost_snapshot', 'architect_fee_total_snapshot',
  'architect_retainer_1_snapshot', 'architect_retainer_2_snapshot',
  'architect_retainer_3_snapshot', 'architect_retainer_4_snapshot',
  // The PROSE freeze, written at issue-final-contract. Omitting it is
  // silent in the worst way: contract-render.js falls back to the
  // architect's live Contact sections, so a signed contract would quietly
  // render whatever their profile says today rather than what the
  // homeowner agreed to.
  'qpo_contract_snapshot',
  'qpo_final_issued_at', 'qpo_revision_rounds',
  // Signatures. contract-render.js prints these, and contract.html restores
  // a co-signer entered in an earlier session from qpo_cosigner_name —
  // omitting any of them is SILENT, since HubSpot returns only what is asked
  // for, so the page would simply show a blank field over saved data.
  'qpo_architect_signed_at', 'qpo_homeowner_signed_at', 'qpo_cosigner_name',
  // The architect's retainer link. Rendered on the signed contract page so
  // closing the confirmation modal is not the only chance to pay it.
  'qpo_payment_url', 'architect_retainer_1_snapshot',
  // The review clock, so the composer is never rendered on a window the
  // server will refuse.
  'qpo_stage_expires_at',
];

const ARCHITECT_PROPS = [
  'email', 'firstname', 'lastname',
  'company', 'company_structure', 'jobtitle',
  'architect_title', 'architect_credentials', 'architect_fee_rate',
  // Parts 3, 6 and 7. Omitting any of these is SILENT — HubSpot returns
  // only what is asked for, so a missing name here means the section simply
  // vanishes from the contract with no error anywhere.
  'architect_services_included', 'architect_services_key_terms',
  'architect_services_separate', 'architect_general_conditions',
  'architect_additional_terms',
  // Added 22 Aug. contract-render.js has rendered a FOURTH Part 3 slot
  // ("Excluded From This Contract") and a Part 6 Renewal clause since the
  // 21 Aug deploy, but neither name was ever added here — so HubSpot never
  // returned them, both read undefined, and both sections silently vanished
  // from every contract rendered since. Exactly the failure the note above
  // warns about, three lines below the note.
  'architect_services_excluded', 'architect_renewal_months',
  'phone', 'address', 'city', 'state', 'zip', 'website',
];

// ── HubSpot primitives (raw fetch, matching update-qpo.js) ────

async function fetchDeal(dealId, propNames) {
  const qs = encodeURIComponent(propNames.join(','));
  const res = await fetch(`${HS_DEALS}/${dealId}?properties=${qs}`, {
    headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Deal fetch failed (${res.status}): ${err}`);
  }
  const data = await res.json();
  return data.properties || {};
}

async function findContactByEmail(email, propNames) {
  const res = await fetch(HS_CONTACTS_SEARCH, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${HUBSPOT_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filterGroups: [{
        filters: [{ propertyName: 'email', operator: 'EQ', value: email }],
      }],
      properties: propNames,
      limit: 1,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Contact search failed (${res.status}): ${err}`);
  }
  const data = await res.json();
  return (data.results && data.results[0] && data.results[0].properties) || null;
}

// ══════════════════════════════════════════════════════════════

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }

  const fail = (code, error) => ({
    statusCode: code,
    headers: corsHeaders,
    body: JSON.stringify({ success: false, error }),
  });

  try {
    const body = JSON.parse(event.body || '{}');
    const mode = body.mode === 'architect' ? 'architect' : 'homeowner';
    const gate = mode === 'architect'
      ? resolveArchitectLink(event, ['lead'])
      : resolveHomeownerLink(event, ['project', 'qpo', 'report']);
    if (!gate.ok) {
      return {
        statusCode: gate.statusCode,
        headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
        body: JSON.stringify(gate.body),
      };
    }
    const dealId = gate.dealId;

    // ── 1. Fetch the clone ────────────────────────────────────
    const p = await fetchDeal(dealId, DEAL_PROPS);
    if (!p) return fail(404, 'Contract not found.');

    // Must be a clone. Source deals carry no architect and no contract.
    if (!p.qpo_source_deal_id) {
      return fail(400, 'This record has no contract. Contracts live on the architect pairing, not the original outline.');
    }

    // ARCHIVED IS NOT A 404, and this check no longer refuses here.
    //
    // A 410 thrown at this point — before any credential was checked — did
    // four things at once. It shut the homeowner out of the contract written
    // for them. It shut the architect out of their own archived deal, so
    // there was no way to review one from OS. It disclosed archived state to
    // anyone holding a dealId, with no credentials at all. And every "Also
    // considered" pill in myscopify.html points at /contract?deal=, so every
    // homeowner who picked one architect out of three had a button on their
    // dashboard that could only ever fail.
    //
    // An archived contract is READ-ONLY, not gone. Frozen, no composer, no
    // signature, Print/Save intact. The refusal that remains is narrower and
    // lives after authorization: see the homeowner stage gate below.
    const archived = p.qpo_archived === 'true';

    const stage = p.qpo_workflow_stage || '';
    // Archived implies frozen. A dead clone must never render an editable
    // surface, whatever stage it happens to have died on.
    const frozen = FROZEN_STAGES.indexOf(stage) > -1 || archived;

    // ── 2. Authorize ──────────────────────────────────────────
    if (mode === 'homeowner') {
      const email = String(body.email || '').toLowerCase().trim();
      const last4 = String(body.phoneLast4 || '').trim();

      if (!email || !last4) {
        return fail(400, 'Email and last 4 digits of phone are required.');
      }
      if (!/^\d{4}$/.test(last4)) {
        return fail(400, 'Please enter exactly 4 digits.');
      }

      // Scope the credentials to THIS project.
      const dealEmail = String(p.qpo_homeowner_email || '').toLowerCase().trim();
      if (!dealEmail || dealEmail !== email) {
        return fail(401, 'That email doesn\u2019t match this project. Please use the email you entered when generating your Project Outline.');
      }

      // Verify last 4 against the phone on the deal, falling back to the
      // contact record if the deal never captured one.
      let storedPhone = String(p.qpo_homeowner_phone || '').replace(/\D/g, '');
      if (storedPhone.length < 4) {
        try {
          const c = await findContactByEmail(email, ['phone']);
          if (c) storedPhone = String(c.phone || '').replace(/\D/g, '');
        } catch (err) {
          console.error('Contact phone fallback failed:', err.message);
        }
      }

      if (storedPhone.length < 4) {
        return fail(401, 'No phone number on file. Please contact support@scopifyapp.com for assistance.');
      }
      if (storedPhone.slice(-4) !== last4) {
        return fail(401, 'The last 4 digits don\u2019t match the phone number on file. Please try again.');
      }

      // Nothing to show before a draft has been sent. An archived clone that
      // never reached a draft has no document either — and telling someone
      // their architect is "still preparing" a consultation that closed weeks
      // ago is worse than telling them nothing. This is the only remaining
      // refusal on an archived deal, and it runs AFTER the credential check,
      // so it discloses nothing to a stranger.
      if (HOMEOWNER_VIEWABLE_STAGES.indexOf(stage) === -1) {
        return archived
          ? fail(410, 'This consultation was closed before a draft was prepared. Your Project Outline is unchanged and still yours.')
          : fail(409, 'Your architect is still preparing this draft. You\u2019ll get an email the moment it\u2019s ready.');
      }

    } else {
      // Architect mode. OS supplies the signed-in architect's email; it
      // must match the clone's matched architect. Inherits whatever trust
      // model the other OS endpoints already use for architect identity.
      const architectEmail = String(body.architectEmail || '').toLowerCase().trim();
      const matched = String(p.qpo_matched_architect || '').toLowerCase().trim();

      if (!architectEmail) return fail(400, 'Missing required field: architectEmail');
      if (!matched || matched !== architectEmail) {
        return fail(403, 'This consultation belongs to another architect.');
      }
    }

    // ── 3. Resolve the architect contact ──────────────────────
    // The clone stores the architect only as an email string; there is no
    // association. Everything on the contract header, fee rate, and
    // signature block comes from this lookup.
    let architect = {};
    const matchedEmail = String(p.qpo_matched_architect || '').toLowerCase().trim();
    if (matchedEmail) {
      try {
        const a = await findContactByEmail(matchedEmail, ARCHITECT_PROPS);
        if (a) architect = a;
        else console.warn(`No contact found for architect ${matchedEmail} (deal ${dealId})`);
      } catch (err) {
        console.error('Architect contact lookup failed:', err.message);
      }
    }

    // Fail loudly rather than rendering a contract with a blank firm name.
    if (!architect.company && !architect.lastname) {
      return fail(500, 'Architect profile is incomplete. Please contact support@scopifyapp.com.');
    }

    // ── 4. Comment thread ─────────────────────────────────────
    // Parsed out and DELETED from `deal`. contract-render.js is handed
    // `deal` verbatim; leaving the thread on it is one careless line away
    // from printing a negotiation into an agreement.
    let comments = [];
    if (p.qpo_draft_comments) {
      try {
        const parsed = JSON.parse(p.qpo_draft_comments);
        if (Array.isArray(parsed)) comments = parsed;
        else console.error(`Comment thread on deal ${dealId} is not an array`);
      } catch (err) {
        // Show the document and say the thread is empty. A message log
        // that will not parse must not take the contract down with it.
        console.error(`Unparseable comment thread on deal ${dealId}`);
      }
    }
    delete p.qpo_draft_comments;

    // ── HOMEOWNER CONTACT: architect-side redaction ───────────
    // contract-render.js prints "Owner contact" ONLY once
    // qpo_homeowner_signed_at is set, and that rule is correct. But the
    // renderer runs in the ARCHITECT'S BROWSER on this `deal` object, so
    // withholding it at render time withheld it from the document while
    // shipping it to the architect anyway — visible in devtools from the
    // first time they opened the draft overlay at preparing-draft.
    //
    // get-qpos.js already strips these two for exactly this reason and
    // says so; this endpoint never got the same treatment. Privacy Notice
    // §6 says they are not released before conversion, so make it true on
    // the wire and not just in the markup.
    //
    // UNCONDITIONAL as of 1 Sep 2026. The signature exception is gone.
    //
    // It existed because contract-render.js printed an "Owner contact" row
    // on the signed document and read the values off this object to do it.
    // That block has been removed: contact details are no longer on the
    // document at any stage, because a contract is a file that gets
    // forwarded and a personal cell number should not travel inside one.
    //
    // The architect still gets their client's email and phone after
    // signature — from the OS Clients tab, behind their sign-in, where the
    // values are read from HubSpot directly rather than smuggled through a
    // contract payload. Nothing on this endpoint needs them any more, so
    // this endpoint stops sending them. Homeowner mode is untouched: it is
    // their own data, and the credential check above has already run.
    if (mode === 'architect') {
      delete p.qpo_homeowner_email;
      delete p.qpo_homeowner_phone;
    }

    // THREE gates, any one of which closes the thread. Evaluated with the
    // same stage-config helpers update-qpo.js uses on write — rendering a
    // composer the server will 409 is worse than rendering no composer.
    //
    // The round cap is the HOMEOWNER's. An architect reply does not spend a
    // review, and the architect must be able to answer a live thread even
    // once the homeowner is out of rounds.
    const roundsUsed = StageConfig.countDraftRounds(comments);
    const windowEndsAt = toEpoch(p.qpo_stage_expires_at);

    let closedReason = null;
    // First, and before the stage is even consulted. An archived clone can
    // sit at draft-under-review with an unexpired window and open rounds —
    // every other gate would pass and hand the homeowner a live composer on
    // a dead deal. update-qpo.js refuses the post; this stops us offering.
    if (archived) closedReason = 'archived';
    else if (COMMENTABLE_STAGES.indexOf(stage) === -1) closedReason = 'stage';
    else if (windowEndsAt && Date.now() > windowEndsAt) closedReason = 'window';
    else if (mode === 'homeowner' && !StageConfig.canHomeownerComment(comments)) closedReason = 'rounds';
    const canComment = closedReason === null;

    // ── 5. Return ─────────────────────────────────────────────
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        dealId: dealId,
        // The SOURCE deal, so the archived view can offer a way forward.
        //
        // contract.html only ever knows the clone it was opened with, and
        // the outline a homeowner would re-route lives on the source. Without
        // this the read-only card could tell someone their outline was still
        // theirs and still give them no way to reach it — which is what it
        // did on the morning of 1 Sep.
        sourceDealId: p.qpo_source_deal_id || null,
        stage: stage,
        frozen: frozen,
        // The read-only banner's inputs. `archived` drives whether it shows
        // at all; `archiveCause` drives which sentence; `archivedAt` dates
        // it. The RAW reason is architect-only — see archiveCause() above.
        archived: archived,
        archiveCause: archived ? archiveCause(p.qpo_archive_reason) : null,
        archivedAt: archived ? (toEpoch(p.qpo_archived_at) || null) : null,
        archiveReason: (archived && mode === 'architect')
          ? (p.qpo_archive_reason || null)
          : null,
        revisionRounds: parseInt(p.qpo_revision_rounds) || 0,
        comments: comments,
        canComment: canComment,
        commentsClosedReason: canComment ? null : closedReason,
        draftRounds: {
          used: roundsUsed,
          max: StageConfig.MAX_DRAFT_ROUNDS,
        },
        deal: p,
        architect: architect,
      }),
    };

  } catch (error) {
    console.error('Error loading contract:', error);
    return fail(500, error.message);
  }
};
