// Custom properties and ZZQA architects for the sandbox CRM.
//
// Mike's scopify-hubspot-properties.md was not in the repo (he sent it
// through Pulse with the Nov 7 file drop). Internal names and dropdown
// values below are the ones this codebase reads and writes:
//   goal tags — index.html GOAL_TAGS (same enum as scopify_specializations)
//   qpo_status — generate-report, send-qpo, update-qpo, book-slot
//   consultation days/slots — update-profile.js, verified against the
//     live portal's option lists on Aug 3, 2026 (names only; we do not
//     read that portal)
//   archive reasons — get-consultation-status.js AUTO_ARCHIVE_REASONS
//
// Field types are the HubSpot types that accept the values this code
// writes. Enumerations carry the dropdown values. Free text stays string
// so an ISO timestamp or a long JSON blob is not rejected.

const TEST_ZIP = '07042';

const GOAL_TAG_OPTIONS = [
  ['old-charm-character', 'Old-house charm and character'],
  ['historic-preservation', 'Meets my town’s historic preservation rules'],
  ['open-concept-living', 'Open-concept living areas'],
  ['ample-natural-light', 'Ample natural light'],
  ['built-ins-millwork', 'Built-ins and custom millwork'],
  ['interior-design', 'Help with finishes and interiors'],
  ['energy-efficiency', 'Energy efficiency'],
  ['mobility-access', 'Design that works with mobility challenges'],
  ['growing-family', 'Room for a growing family'],
  ['office-study', 'Dedicated office or study space'],
  ['indoor-outdoor', 'Strong indoor–outdoor connection'],
  ['gathering-spaces', 'Room to gather and entertain'],
  ['working-kitchen', 'A kitchen that fits cooks and company'],
  ['multigenerational', 'Space for parents or adult kids to live with us'],
  ['sense-of-place', 'Fits its setting and neighborhood'],
];

const QPO_STATUS_OPTIONS = [
  'generated',
  'consultation-requested',
  'purchased',
  'scheduling',
  'confirmed',
  'completed',
  'declined',
  'converted',
  'archived',
  'expired',
  'withdrawn',
  'client-converted',
];

const ARCHIVE_REASONS = [
  "Homeowner didn't schedule discovery consult",
  "Homeowner didn't schedule on-site visit",
  "Homeowner didn't sign contract",
  "Homeowner didn't respond to contract draft",
];

const CONSULTATION_STAGES = [
  'Scheduled',
  'Held First',
  'Revising QPO',
  'Held Second',
  'Held Third',
  'Preparing Contract',
  'Held Final',
];

const DAY_OPTIONS = ['Wednesday', 'Thursday', 'Friday', 'Tuesday'];
const SLOT_OPTIONS = ['12:30-1:30', '2:30-3:30', '4:30-5:30'];

const GROUP = 'scopify';

function enumOptions(pairs) {
  return pairs.map(([value, label], displayOrder) => ({
    label: label || value,
    value,
    displayOrder,
    hidden: false,
  }));
}

function fromValues(values) {
  return enumOptions(values.map((value) => [value, value]));
}

function enumeration(name, label, fieldType, options) {
  return {
    name,
    label,
    type: 'enumeration',
    fieldType,
    groupName: GROUP,
    options,
  };
}

function boolProp(name, label) {
  return enumeration(name, label, 'booleancheckbox', enumOptions([['true', 'Yes'], ['false', 'No']]));
}

function textProp(name, label, fieldType = 'text') {
  return { name, label, type: 'string', fieldType, groupName: GROUP };
}

const dealProperties = [
  textProp('qpo_homeowner_name', 'QPO homeowner name'),
  textProp('qpo_homeowner_email', 'QPO homeowner email'),
  textProp('qpo_homeowner_phone', 'QPO homeowner phone'),
  textProp('qpo_homeowner_zip', 'QPO homeowner ZIP'),
  textProp('qpo_homeowner_address', 'QPO homeowner address'),
  textProp('homeowner_city', 'Homeowner city'),
  textProp('homeowner_state', 'Homeowner state'),
  textProp('qpo_scope_summary', 'QPO scope summary', 'textarea'),
  textProp('qpo_project_goals', 'QPO project goals', 'textarea'),
  enumeration('qpo_goal_tags', 'QPO goal tags', 'checkbox', enumOptions(GOAL_TAG_OPTIONS)),
  textProp('qpo_line_items', 'QPO line items', 'textarea'),
  textProp('qpo_form_data', 'QPO form data', 'textarea'),
  textProp('qpo_property_info', 'QPO property info', 'textarea'),
  textProp('qpo_total_cost', 'QPO total cost'),
  textProp('qpo_low_end_cost', 'QPO low end cost'),
  textProp('qpo_low_end_cost_snapshot', 'QPO low end cost snapshot'),
  textProp('architect_fee_total_snapshot', 'Architect fee total snapshot'),
  enumeration('qpo_status', 'QPO status', 'select', fromValues(QPO_STATUS_OPTIONS)),
  textProp('qpo_generation_count', 'QPO generation count'),
  textProp('qpo_sent_count', 'QPO sent count'),
  textProp('qpo_version_sent', 'QPO version sent'),
  textProp('qpo_host_architect_id', 'QPO host architect id'),
  boolProp('qpo_id_requested', 'QPO interior design requested'),
  textProp('qpo_counted_at', 'QPO counted at'),
  textProp('qpo_source_deal_id', 'QPO source deal id'),
  textProp('qpo_matched_architect', 'QPO matched architect'),
  textProp('qpo_routing_expires_at', 'QPO routing expires at'),
  textProp('qpo_architect_rank', 'QPO architect rank'),
  textProp('qpo_terms_acknowledged_at', 'QPO terms acknowledged at'),
  textProp('qpo_purchased_at', 'QPO purchased at'),
  textProp('qpo_accepted_at', 'QPO accepted at'),
  boolProp('qpo_archived', 'QPO archived'),
  enumeration('qpo_archive_reason', 'QPO archive reason', 'select', fromValues(ARCHIVE_REASONS)),
  textProp('qpo_archived_at', 'QPO archived at'),
  textProp('qpo_scheduling_expired_at', 'QPO scheduling expired at'),
  textProp('qpo_sched_not_now_at', 'QPO not right now at'),
  boolProp('qpo_trashed_by_architect', 'QPO trashed by architect'),
  textProp('qpo_locked_at', 'QPO locked at'),
  textProp('qpo_scope_updated', 'QPO scope updated'),
  textProp('qpo_final_issued_at', 'QPO final issued at'),
  textProp('qpo_homeowner_signed_at', 'QPO homeowner signed at'),
  textProp('qpo_draft_comments', 'QPO draft comments', 'textarea'),
  textProp('qpo_workflow_stage', 'QPO workflow stage'),
  enumeration('qpo_consultation_stage', 'QPO consultation stage', 'select', fromValues(CONSULTATION_STAGES)),
  textProp('qpo_stage_expires_at', 'QPO stage expires at'),
  textProp('qpo_close_reason', 'QPO close reason'),
  textProp('qpo_fee_rate', 'QPO fee rate'),
  textProp('qpo_hold_status', 'QPO hold status'),
  boolProp('qpo_second_chance', 'QPO second chance'),
  boolProp('qpo_second_chance_declined', 'QPO second chance declined'),
  textProp('qpo_room_url', 'QPO room url'),
  textProp('qpo_room_name', 'QPO room name'),
  textProp('qpo_slot_start_at', 'QPO slot start'),
  textProp('qpo_slot_end_at', 'QPO slot end'),
  textProp('qpo_reschedule_count', 'QPO reschedule count'),
  textProp('qpo_sched_week_offset', 'QPO scheduling week offset'),
  textProp('qpo_onsite_required', 'QPO onsite required'),
  textProp('qpo_revision_rounds', 'QPO revision rounds'),
  textProp('qpo_consult_outcome', 'QPO consult outcome'),
  textProp('qpo_discovery_held_at', 'QPO discovery held at'),
  textProp('qpo_homeowner_joined_at', 'QPO homeowner joined at'),
  textProp('qpo_architect_joined_at', 'QPO architect joined at'),
  textProp('qpo_homeowner_light', 'QPO homeowner light'),
];

const contactProperties = [
  enumeration('scopify_contact_type', 'Scopify contact type', 'select', fromValues(['homeowner', 'architect', 'designer'])),
  textProp('scopify_os_password', 'Scopify OS password'),
  textProp('scopify_service_prefixes', 'Scopify service prefixes'),
  textProp('scopify_service_zips', 'Scopify service ZIPs'),
  textProp('scopify_portfolio_images', 'Scopify portfolio images', 'textarea'),
  enumeration('scopify_specializations', 'Scopify specializations', 'checkbox', enumOptions(GOAL_TAG_OPTIONS)),
  textProp('scopify_min_budget', 'Scopify minimum budget'),
  boolProp('scopify_paused', 'Scopify paused'),
  boolProp('scopify_takes_refinish_only', 'Scopify takes refinish only'),
  enumeration('scopify_account_status', 'Scopify account status', 'select', fromValues(['active', 'cancelled'])),
  textProp('scopify_properties', 'Scopify properties', 'textarea'),
  boolProp('scopify_beta_tester', 'Scopify beta tester'),
  boolProp('scopify_profile_complete', 'Scopify profile complete'),
  enumeration('scopify_day', 'Scopify day', 'checkbox', fromValues(DAY_OPTIONS)),
  enumeration('scopify_slot_times', 'Scopify slot times', 'checkbox', fromValues(SLOT_OPTIONS)),
  textProp('scopify_white_label_domain', 'Scopify white label domain'),
  textProp('scopify_paused_at', 'Scopify paused at'),
  textProp('scopify_pause_nudged_at', 'Scopify pause nudged at'),
  textProp('scopify_scheduling_url', 'Scopify scheduling URL'),
  textProp('scopify_project_types', 'Scopify project types'),
];

const propertyGroups = [
  { objectType: 'contacts', name: GROUP, label: 'Scopify' },
  { objectType: 'deals', name: GROUP, label: 'Scopify' },
];

function architect(n, slug, firm, specs) {
  const id = String(8800000000000 + n);
  return {
    id,
    properties: {
      email: `zzqa.architect.${slug}@example.com`,
      firstname: 'ZZQA',
      lastname: firm.replace('ZZQA ', ''),
      company: firm,
      city: 'Montclair',
      state: 'NJ',
      zip: TEST_ZIP,
      phone: '5550100700',
      website: `https://example.com/zzqa-architect-${n}`,
      scopify_contact_type: 'architect',
      scopify_os_password: 'sandbox-not-a-login',
      scopify_service_zips: TEST_ZIP,
      scopify_service_prefixes: `${TEST_ZIP},070*`,
      scopify_portfolio_images: [1, 2, 3].map((i) => `https://example.com/zzqa-${n}-${i}.jpg`).join(','),
      scopify_specializations: specs.join(';'),
      scopify_min_budget: '0',
      scopify_paused: 'false',
      scopify_takes_refinish_only: 'true',
      scopify_account_status: 'active',
      scopify_profile_complete: 'true',
      scopify_day: 'Wednesday;Thursday;Friday',
      scopify_slot_times: '12:30-1:30;2:30-3:30;4:30-5:30',
    },
  };
}

const testArchitects = [
  architect(1, 'north', 'ZZQA North Studio', ['open-concept-living', 'working-kitchen', 'ample-natural-light']),
  architect(2, 'south', 'ZZQA South Studio', ['interior-design', 'built-ins-millwork', 'old-charm-character']),
  architect(3, 'east', 'ZZQA East Studio', ['energy-efficiency', 'indoor-outdoor', 'growing-family']),
];

const PRIVATE_APP_SCOPES = [
  'crm.objects.contacts.read',
  'crm.objects.contacts.write',
  'crm.objects.deals.read',
  'crm.objects.deals.write',
  'crm.schemas.contacts.read',
  'crm.schemas.contacts.write',
  'crm.schemas.deals.read',
  'crm.schemas.deals.write',
];

module.exports = {
  TEST_ZIP,
  GROUP,
  GOAL_TAG_OPTIONS,
  dealProperties,
  contactProperties,
  propertyGroups,
  testArchitects,
  PRIVATE_APP_SCOPES,
};
