// architect-defaults.js
//
// The contract boilerplate every new architect starts from. Lifted VERBATIM
// from the 21 Aug CSV seed as it landed on the 537 records already in
// HubSpot — read back off contact 518131481306, not retyped. If this text
// and the seeded records ever disagree, the records are right and this file
// is wrong.
//
// WHY THIS EXISTS: the 537 got their defaults from a one-off CSV import.
// signup.js created contacts with nine properties and none of them were
// contract terms, so every architect who signed up after that import landed
// on an empty Contract tab with no fee rate — the same wall the seed was
// meant to remove, just for a different cohort.
//
// Part 7 (architect_additional_terms) is deliberately absent. It is where an
// architect makes the agreement theirs; seeding it would put words in their
// mouth in the one section that exists to be their own.
//
// NOT a mirror file. Nothing on the OS side reads it — contract-render.js
// reads the architect's Contact and never falls back to a default. Backend
// repo only.

const DEFAULT_FEE_RATE = 7.5;
const DEFAULT_RENEWAL_MONTHS = 12;

const DEFAULT_SERVICES_INCLUDED = `**Feasibility & existing conditions.** Your first phase — documenting existing conditions and auditing zoning — determines whether your project is buildable as you envision it. That determination is a deliverable. We produce accurate as-built plans of your current layout and exterior, scoped to the project; where you already have records, we integrate them. If this phase surfaces a constraint that limits or prevents the project (a required variance, a setback or bulk conflict, a structural or site limitation), we've done the work you paid for: you have an accurate answer before committing to full design. The first invoice is earned and non-refundable. The existing-conditions drawings are yours to keep.

**Design concept.** Multiple iterations of floor plans and elevations — straight-on views of your exterior and interior walls (aka "elevations") — that reflect how you want to live, with costs tracked against your budget and preliminary contractor input throughout. Covers architectural design: building forms and materials, window selections, space layout, adjacencies, and flow; built-ins, fixture, and equipment configurations. Interior elevations are provided where they clarify architectural design. Where you're working with an interior design consultant or contractor, we coordinate with them on finishes, fixtures, cabinetry, and millwork.

**Zoning audit.** We check your project against your municipality's bulk requirements, setbacks, coverage limits, and height restrictions to confirm what you can build as of right — and to identify early where a variance would be required.

**Pricing audit.** At the end of the concept phase, we audit the project's potential construction costs against the budget established in your Qualified Project Outline. We use Scopify® for this process and reserve the right to include one of our contractor collaborators in the interest of obtaining their general assessment of potential costs for your project.

**Construction drawings.** The full set of drawings with which contractors bid and your town reviews the permit application. May include, but is not limited to, description and/or specification of all building materials and systems, state and local construction codes, and zoning regulations. We facilitate the bidding process with the contractors you are considering.

**Construction observation & remedy.** We stay on call — answering the town's and contractor's questions about our drawings, issuing clarifications or supplemental sketches, visiting the site as needed — for up to three months after the permit issues.`;

const DEFAULT_SERVICES_KEY_TERMS = `**Change orders.** Add scope after design approval and it's a change order with its own fee. Cut scope and there's no charge.

**Bring your consultants in early.** Two things reliably force late change orders: an interior designer adapting the design once construction drawings are underway, and a contractor proposing changes during bidding. Both mean reworking a completed set. Bring your interior designer and your contractor into the design concept phase, where their input costs nothing and shapes the drawings instead of undoing them.

**Reimbursables.** Hard copy printing is reimbursed at $10.00 per 24×36 sheet.`;

const DEFAULT_SERVICES_SEPARATE = `**Construction administration.** Comprehensive project co-management with your contractor — site meetings, payment review, change orders, submittals, punch lists. Most residential projects proceed without CA.

**Municipal board approvals.** Appearances before planning, zoning, or historic preservation commissions.`;

const DEFAULT_SERVICES_EXCLUDED = `These services are not included in our fee.

**Structural engineering.** Where your project requires a licensed structural engineer and we don't provide that service in-house, we can refer one and will coordinate their work with our drawings. Their fee is contracted separately.

**Interior design.** Where your project calls for an interior designer and we don't provide that service in-house, we can refer a colleague and will coordinate with them on finishes, fixtures, cabinetry, and millwork. Bring them in during the design concept phase, not once construction drawings are underway. Their fee is contracted separately.

**Third-party services.** Decorating and staging, landscape architecture, hardscaping, and engineering systems (mechanical, electrical, plumbing, civil) are outside this contract. We can refer consultants and will coordinate with whomever you engage.`;

const DEFAULT_GENERAL_CONDITIONS = `**How we work together — your part.** Give us your requirements, budget, and constraints up front, and keep us posted as they change. Respond to design decisions and requests for information within five business days, so the schedule holds. Provide property records (survey, deed, easements). Do not entertain questions your general contractor or their subcontractors have about the drawings; route them directly to us. You won't act as your own general contractor.

**Our part.** We apply our expertise to reach your design goals within budget, keep you informed, respond promptly, and deliver clear, accurate drawings.

**Changes.** Scope added after design approval — or after construction drawings begin — needs a written change order with its own fee and schedule adjustment. See also Part 3.

**Drawing ownership.** You get a non-exclusive license to use our drawings to build, occupy, and maintain this specific project. Using them for anything else releases us from any resulting claims.

**Your contractor.** You'll hire a state-licensed, fully insured contractor — one you've worked with successfully before, or one we can refer. We may terminate if the contractor is neither. Before you sign their agreement, we reconcile their duties against this contract; they must review the final drawings and commit to the full scope before starting. We don't guarantee contractor availability, or that final costs will match estimates — costs move with the market, materials, site conditions, and scope.

**Termination.** Either party may terminate with seven days' written notice — if the project is postponed more than ninety days, or if either party doesn't perform as agreed.

**Disagreements.** Mediation first, with a shared mediator. Then binding arbitration under the American Arbitration Association. Either party may consolidate related arbitrations. These terms survive termination.

**Insurance.** We carry general liability and professional liability (errors & omissions) insurance appropriate to the services described here, and workers' compensation coverage where required by law.`;

// The exact property map written at contact creation. Kept as a function so
// a caller cannot accidentally hold a reference and mutate the defaults for
// every subsequent signup in the same warm Lambda container.
function architectDefaultProperties() {
  return {
    architect_services_included:  DEFAULT_SERVICES_INCLUDED,
    architect_services_key_terms: DEFAULT_SERVICES_KEY_TERMS,
    architect_services_separate:  DEFAULT_SERVICES_SEPARATE,
    architect_services_excluded:  DEFAULT_SERVICES_EXCLUDED,
    architect_general_conditions: DEFAULT_GENERAL_CONDITIONS,
    architect_fee_rate:           DEFAULT_FEE_RATE,
    architect_renewal_months:     DEFAULT_RENEWAL_MONTHS,
  };
}

module.exports = {
  architectDefaultProperties,
  DEFAULT_FEE_RATE,
  DEFAULT_RENEWAL_MONTHS,
  DEFAULT_SERVICES_INCLUDED,
  DEFAULT_SERVICES_KEY_TERMS,
  DEFAULT_SERVICES_SEPARATE,
  DEFAULT_SERVICES_EXCLUDED,
  DEFAULT_GENERAL_CONDITIONS,
};
