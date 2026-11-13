// ══════════════════════════════════════════════════════════════
// IDLE-QPO-SWEEP.JS — Netlify Scheduled Function (cron)
// ══════════════════════════════════════════════════════════════
// Fires the homeowner idle-nurture sequence for QPOs that were
// generated but never sent to an architect.
//
// Idle = source deal (qpo_status = 'generated') with qpo_sent_count
// of 0/empty, not archived, aged past a threshold off the window
// anchor `qpo_window_started_at` (falls back to `createdate` for
// legacy deals that predate the re-arm feature).
//
// Cadence (no sends on Sundays):
//   • homeowner-idle-1       at IDLE_1_HOURS idle (contractor-default)
//   • homeowner-idle-2       at IDLE_2_HOURS idle, only after idle-1
//   • homeowner-idle-expiry  at EXPIRY_NOTICE_HOURS (day 6 — window closing)
//   • expiry MARK            at EXPIRY_HOURS (day 7 — silent; drops from scan)
//
// Idempotency via datetime deal props — CREATE IN HUBSPOT FIRST:
//   • qpo_idle_1_sent_at        • qpo_idle_2_sent_at
//   • qpo_idle_expiry_sent_at   • qpo_idle_expired_at
//
// Calculator Backend repo ONLY. Schedule via netlify.toml (see below).
// ══════════════════════════════════════════════════════════════

const { sendNotification } = require('./send-notification');
const StageConfig = require('./stage-config');

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN || process.env.HUBSPOT_ACCESS_TOKEN;

// ── Tunables ──────────────────────────────────────────────────
const IDLE_1_HOURS        = 24;   // first nudge after ~1 day idle
const IDLE_2_HOURS        = 72;   // second nudge after ~3 days idle (~48h after #1)
const EXPIRY_NOTICE_HOURS = 144;  // day 6 — "window closing" email
const EXPIRY_HOURS        = 168;  // day 7 — mark expired (silent), drops from scan
const SCAN_WINDOW_DAYS    = 14;   // search backstop: how far back to scan (catches lagged marks)

const HS = 'https://api.hubapi.com/crm/v3/objects/deals';
const authHeaders = {
  Authorization: `Bearer ${HUBSPOT_TOKEN}`,
  'Content-Type': 'application/json',
};

const firstNameOf = (name) => (name || '').trim().split(/\s+/)[0] || 'there';

async function runIdleSweep() {
  // No-Sundays rule: don't send on Sundays.
  if (new Date().getUTCDay() === 0) {
    console.log('idle-sweep: Sunday — skipping.');
    return { statusCode: 200, body: 'skipped: Sunday' };
  }

  const sinceMs = String(Date.now() - SCAN_WINDOW_DAYS * 86400000);

  const searchRes = await fetch(`${HS}/search`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      filterGroups: [
        {
          // New / re-armed window: anchor is qpo_window_started_at.
          filters: [
            { propertyName: 'qpo_status', operator: 'EQ', value: 'generated' },
            { propertyName: 'qpo_idle_expired_at', operator: 'NOT_HAS_PROPERTY' },
            { propertyName: 'qpo_window_started_at', operator: 'GTE', value: sinceMs },
          ],
        },
        {
          // Legacy deals predating re-arm: no window anchor → use createdate.
          filters: [
            { propertyName: 'qpo_status', operator: 'EQ', value: 'generated' },
            { propertyName: 'qpo_idle_expired_at', operator: 'NOT_HAS_PROPERTY' },
            { propertyName: 'qpo_window_started_at', operator: 'NOT_HAS_PROPERTY' },
            { propertyName: 'createdate', operator: 'GTE', value: sinceMs },
          ],
        },
      ],
      properties: [
        'createdate', 'qpo_status', 'qpo_sent_count', 'qpo_archived',
        'qpo_homeowner_email', 'qpo_homeowner_name',
        'qpo_idle_1_sent_at', 'qpo_idle_2_sent_at',
        'qpo_idle_expiry_sent_at', 'qpo_idle_expired_at',
        'qpo_window_started_at',
        // Timezone source for the window-closing date in the expiry email.
        'qpo_homeowner_zip',
      ],
      sorts: [{ propertyName: 'createdate', direction: 'DESCENDING' }],
      limit: 100,
    }),
  });

  if (!searchRes.ok) {
    console.error('idle-sweep: search failed', searchRes.status, await searchRes.text());
    return { statusCode: 500, body: 'search failed' };
  }

  const { results = [] } = await searchRes.json();
  const now = Date.now();
  let sent1 = 0, sent2 = 0, expiryNotices = 0, expired = 0;

  for (const deal of results) {
    const p = deal.properties || {};

    // Must still be idle.
    if (p.qpo_status !== 'generated') continue;
    if (p.qpo_archived === 'true') continue;
    if ((parseInt(p.qpo_sent_count) || 0) > 0) continue;

    const email = (p.qpo_homeowner_email || '').trim();
    if (!email) continue;

    // Anchor = window start (first-gen / re-arm); legacy deals fall back to createdate.
    const anchor = p.qpo_window_started_at || p.createdate;
    const created = Date.parse(anchor) || Number(anchor);
    if (!created) continue;
    if (p.qpo_idle_expired_at) continue;   // already past the window
    const ageHours = (now - created) / 3600000;

    const data = { firstName: firstNameOf(p.qpo_homeowner_name), qpoDealId: deal.id };

    // One action per deal per run, most-advanced stage first.
    // Window clock anchors to qpo_window_started_at (set on first-gen and
    // post-expiry re-arm only; an in-window regenerate does NOT reset it).
    if (ageHours >= EXPIRY_HOURS && p.qpo_idle_expiry_sent_at) {
      // Day 7 — silent expiry mark. Gated on the notice having gone out,
      // so the homeowner is always warned before the window closes.
      await stamp(deal.id, 'qpo_idle_expired_at');
      expired++;
    } else if (ageHours >= EXPIRY_NOTICE_HOURS && !p.qpo_idle_expiry_sent_at) {
      // Day 6 — window-closing email. Clamp expiresAt to the future so a
      // pre-existing past-window deal never shows a stale date at first sweep.
      const windowEnd = created + EXPIRY_HOURS * 3600000;
      const expiresAt = new Date(Math.max(windowEnd, now + 12 * 3600000)).toISOString();
      await sendNotification('homeowner-idle-expiry', email, {
        ...data, expiresAt,
        timeZone: StageConfig.timeZoneForZip(p.qpo_homeowner_zip),
      });
      await stamp(deal.id, 'qpo_idle_expiry_sent_at');
      expiryNotices++;
    } else if (p.qpo_idle_1_sent_at && !p.qpo_idle_2_sent_at && ageHours >= IDLE_2_HOURS) {
      await sendNotification('homeowner-idle-2', email, data);
      await stamp(deal.id, 'qpo_idle_2_sent_at');
      sent2++;
    } else if (!p.qpo_idle_1_sent_at && ageHours >= IDLE_1_HOURS) {
      await sendNotification('homeowner-idle-1', email, data);
      await stamp(deal.id, 'qpo_idle_1_sent_at');
      sent1++;
    }
  }

  console.log(`idle-sweep: scanned ${results.length} | idle-1 ${sent1} | idle-2 ${sent2} | expiry-notice ${expiryNotices} | expired ${expired}`);
  return { statusCode: 200, body: `idle-1:${sent1} idle-2:${sent2} expiry-notice:${expiryNotices} expired:${expired}` };
}

async function stamp(dealId, prop) {
  try {
    const res = await fetch(`${HS}/${dealId}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ properties: { [prop]: new Date().toISOString() } }),
    });
    if (!res.ok) console.error(`idle-sweep: stamp ${prop} on ${dealId} failed`, res.status, await res.text());
  } catch (err) {
    console.error(`idle-sweep: stamp ${prop} on ${dealId} threw`, err.message);
  }
}

exports.handler = async () => runIdleSweep();
exports.runIdleSweep = runIdleSweep;