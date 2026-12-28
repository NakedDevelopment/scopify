// Funnel Test 1 — white-label gate placement. // pragma: allowlist secret
// Test 2 (geo-matched eyebrow + early range at Step 4) should be a // pragma: allowlist secret
// change to these arm records plus a small renderer addition, not a
// rebuild of assignment, events, or the scoreboard.
//
// gatePlacement: 'screen1' | 'step8'
// gateFields: ordered field ids shown on the gate
// proofBand: Landing B testimonials + ZIP 07043 sample outline // pragma: allowlist secret
// geoEyebrow: when true, the landing eyebrow is geo-matched (Test 2) // pragma: allowlist secret
// earlyRangeAtStep4: reserved for Test 2; Test 1 leaves it false // pragma: allowlist secret

'use strict';

const GATE_FIELDS = Object.freeze(['fullName', 'zip', 'email', 'mobile']);

const SWEEBE_HOST = Object.freeze({
  id: 'sandbox-sweebe',
  firm: 'Sweebe Architecture',
  name: 'Sweebe Architecture',
  website: 'https://sweebearchitecture.com/',
  domain: 'scopify.sweebearchitecture.com',
  paused: false,
  zipPatterns: ['070', '074', '075', '076', '078', '079'],
  zipLabels: ['070', '074', '075', '076', '078', '079'],
});

module.exports = {
  testId: 'funnel-test-1', // pragma: allowlist secret
  firmSlug: 'sweebe',
  trafficPath: '/go/sweebe',
  entryPath: '/wl/sweebe',
  scoreboardPath: '/scoreboard',
  cookieArm: 'sft1_arm',
  cookieVisitor: 'sft1_vid',
  cookieQa: 'sft1_qa',
  cookieUtm: 'sft1_utm',
  cookieMaxAgeSec: 60 * 60 * 24 * 30,
  brandHost: 'scopify.sweebearchitecture.com',
  host: SWEEBE_HOST,
  events: Object.freeze([
    'visit',
    'wizard_start',
    'step4_zip',
    'step7_review',
    'gate_submit',
    'call_booked',
  ]),
  guardrail: Object.freeze({
    minVisitors: 100,
    minGateSubmits: 20,
    alpha: 0.05,
  }),
  arms: Object.freeze({
    control: Object.freeze({
      id: 'control',
      gatePlacement: 'screen1',
      gateFields: GATE_FIELDS,
      proofBand: false,
      geoEyebrow: false,
      earlyRangeAtStep4: false,
      cta: 'Start my outline',
    }),
    challenger: Object.freeze({
      id: 'challenger',
      gatePlacement: 'step8',
      gateFields: GATE_FIELDS,
      proofBand: true,
      geoEyebrow: false,
      earlyRangeAtStep4: false,
      cta: 'Start with your goals',
    }),
  }),
};
