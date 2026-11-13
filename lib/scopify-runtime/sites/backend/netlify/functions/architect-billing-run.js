// ══════════════════════════════════════════════════════════════
// ARCHITECT-BILLING-RUN.JS — daily: start cycles, close cycles
// ══════════════════════════════════════════════════════════════
// Calculator Backend. Scheduled in this site's netlify.toml:
//
//   [functions."architect-billing-run"]
//     schedule = "17 14 * * *"     # 10:17am ET (14:17 UTC in EDT)
//
// Rules live in architect-billing.js. This file only decides WHO today.
//
// 1. START. A consultation both parties attended starts the architect's
//    first 30-day cycle, dated from when that call ended. Looked for in
//    deals held in the last 45 days, so a run that was down for a week
//    still starts the cycle on the right date.
//
// 2. CLOSE. Every contact whose scopify_billing_next_close has passed gets
//    a statement. Up to three periods per architect per run, so a run that
//    missed days catches up instead of drifting.
//
// 3. CLOSED ACCOUNTS. An account closed while its final statement failed
//    (cancel-account.js calls architect-billing-close.js and never lets a
//    billing error trap anyone) still has a next close on it. It is closed
//    here as final, dated to the cancellation.
//
// Does nothing at all while ARCHITECT_BILLING_EPOCH is unset.
//
// To run it by hand: Netlify → pre-alpha-scopify-backend → Functions →
// architect-billing-run → Run now. (Netlify does not expose scheduled
// functions at a URL in production.) Safe to run any number of times.
// ══════════════════════════════════════════════════════════════

const B = require('./architect-billing');

const HUBSPOT_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects';
const hsHeaders = () => ({ Authorization: `Bearer ${HUBSPOT_TOKEN}`, 'Content-Type': 'application/json' });

async function searchAll(object, body, max = 20) {
  const out = [];
  let after;
  for (let page = 0; page < max; page++) {
    const res = await fetch(`${HS}/${object}/search`, {
      method: 'POST',
      headers: hsHeaders(),
      body: JSON.stringify(Object.assign({}, body, { limit: 100 }, after ? { after } : {})),
    });
    if (!res.ok) throw new Error(`${object} search ${res.status}: ${await res.text()}`);
    const data = await res.json();
    out.push(...(data.results || []));
    after = data.paging && data.paging.next && data.paging.next.after;
    if (!after) break;
  }
  return out;
}

exports.handler = async () => {
  const started = Date.now();
  const now = Date.now();
  const stats = { started: 0, closed: 0, finalClosed: 0, skipped: 0, errors: 0 };

  const epoch = B.billingEpoch();
  if (!epoch) {
    console.log('architect-billing-run: ARCHITECT_BILLING_EPOCH not set — billing is off, nothing done.');
    return { statusCode: 200, body: JSON.stringify({ off: true }) };
  }

  try {
    // ── 1. Start cycles ──────────────────────────────────────
    const since = Math.max(epoch, now - 45 * B.DAY);
    const heldDeals = await searchAll('deals', {
      filterGroups: [{ filters: [
        { propertyName: 'qpo_consult_outcome', operator: 'EQ', value: 'Both Attended' },
        { propertyName: 'qpo_discovery_held_at', operator: 'GTE', value: String(since) },
        { propertyName: 'qpo_source_deal_id', operator: 'HAS_PROPERTY' },
      ] }],
      properties: ['qpo_matched_architect'],
    });
    const architects = [...new Set(heldDeals.map(d => String((d.properties || {}).qpo_matched_architect || '').trim().toLowerCase()).filter(Boolean))];
    for (const email of architects) {
      try {
        const contact = await B.findContact(email);
        if (!contact || B.toMs(contact.props.scopify_billing_cycle_start)) continue;
        const r = await B.startCycleIfDue(contact);
        if (r.started) stats.started++;
      } catch (e) {
        stats.errors++;
        console.error(`BILLING RUN: cycle start failed for ${email}:`, e.message);
      }
    }

    // ── 2 & 3. Close cycles ──────────────────────────────────
    const due = await searchAll('contacts', {
      filterGroups: [{ filters: [
        { propertyName: 'scopify_billing_next_close', operator: 'LTE', value: String(now) },
      ] }],
      properties: ['email'],
    });

    for (const row of due) {
      const id = String(row.id);
      try {
        // Read by id: search lags writes, and a stale next-close would bill
        // the same period twice.
        let contact = await B.readContact(id);
        const email = contact.props.email;

        if (contact.props.scopify_account_status === 'cancelled') {
          const at = B.toMs(contact.props.scopify_cancelled_at) || now;
          await B.closeAccount(contact, at);
          stats.finalClosed++;
          continue;
        }

        for (let i = 0; i < 3; i++) {
          const nextClose = B.toMs(contact.props.scopify_billing_next_close);
          if (!nextClose || nextClose > now) break;
          const r = await B.closePeriod({
            contact,
            periodStart: nextClose - B.CYCLE_MS,
            periodEnd: nextClose,
            final: false,
            cycleStarted: !!B.toMs(contact.props.scopify_billing_cycle_start),
          });
          if (r.error) { stats.errors++; break; }
          if (r.skipped) stats.skipped++; else stats.closed++;
          contact = await B.readContact(id);
        }
      } catch (e) {
        stats.errors++;
        console.error(`BILLING RUN: close failed for contact ${id}:`, e.message);
      }
    }
  } catch (err) {
    console.error('architect-billing-run fatal:', err.message);
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }

  console.log(`architect-billing-run: started ${stats.started} | closed ${stats.closed} | final ${stats.finalClosed} | skipped ${stats.skipped} | errors ${stats.errors} | ${Date.now() - started}ms`);
  return { statusCode: 200, body: JSON.stringify(stats) };
};
