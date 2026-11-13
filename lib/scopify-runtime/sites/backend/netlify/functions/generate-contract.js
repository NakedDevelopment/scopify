// generate-contract.js  v2.0
// Called from generate-report.js after QPO PDF is built.
// Produces a FULL CONTRACT .docx matching the Sweebe Architecture
// contract layout (Vigersky template).  Dynamic data from QPO fills:
//   - Cover page (name, address, date)
//   - Project Goals (no pain points)
//   - Parts 1–2 scope tables, upgrades, cost summary
//   - Part 4 fee tables (Options A & B)
//   - Part 5 timeline
// Boilerplate sections (Parts 3, 6, 7, 8) are baked in.

const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, AlignmentType, BorderStyle, WidthType, ShadingType,
  PageBreak, PageNumber, TabStopType, TabStopPosition, ImageRun
} = require("docx");
const { LOGO_BUFFER } = require("./contract-logo.js");

// ── COLORS ──
const BROWN  = "8B5E3C";
const DARK   = "333333";
const LGRAY  = "F5F2EE";
const MID    = "999999";
const BDR_C  = "D9D0C7";
const HDR_BG = "F5F2EE";
const RENO_BG = "D6EAF8";
const ADD_BG  = "D5F5D5";

const W = 9360; // content width (letter, 1" margins)

// ── BORDERS ──
const nb  = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const nbd = { top: nb, bottom: nb, left: nb, right: nb };
const bdr = { style: BorderStyle.SINGLE, size: 1, color: BDR_C };
const bd  = { top: bdr, bottom: bdr, left: bdr, right: bdr };
const pad = { top: 60, bottom: 60, left: 120, right: 120 };

// ── FORMATTERS ──
const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
const run = (text, opts = {}) => new TextRun({ text, font: "Arial", size: 22, color: DARK, ...opts });
const pText = (text, opts = {}) => {
  const runOpts = { font: "Arial", size: opts.size || 22, color: opts.color || DARK };
  if (opts.bold) runOpts.bold = true;
  if (opts.italics) runOpts.italics = true;
  const pOpts = { spacing: { after: opts.after !== undefined ? opts.after : 120 } };
  if (opts.alignment) pOpts.alignment = opts.alignment;
  if (opts.pageBreakBefore) pOpts.pageBreakBefore = true;
  pOpts.children = [new TextRun({ text, ...runOpts })];
  return new Paragraph(pOpts);
};
const note = (text) => pText(text, { size: 18, italics: true, color: MID, after: 100 });
const spacer = (h = 120) => new Paragraph({ spacing: { after: h } });

// ── DIVIDER ──
const divider = () => new Paragraph({
  spacing: { before: 200, after: 200 },
  border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: BDR_C, space: 1 } },
  children: []
});

// ── PART TITLE ──
function partTitle(text, subtitle) {
  const out = [new Paragraph({
    spacing: { before: 360, after: subtitle ? 60 : 200 },
    children: [run(text, { size: 32, bold: true })]
  })];
  if (subtitle) out.push(new Paragraph({
    spacing: { after: 200 },
    children: [run(subtitle, { size: 20, italics: true, color: MID })]
  }));
  return out;
}

// ── SECTION LABEL (brown, bold, small) ──
function sectionLabel(text) {
  return new Paragraph({
    spacing: { before: 60, after: 60 },
    children: [run(text, { size: 18, bold: true, color: BROWN })]
  });
}

// ── INITIAL LINE ──
function initialLine(label) {
  return new Paragraph({
    spacing: { before: 240, after: 120 },
    children: [
      run(label + " (please initial): "),
      run("_______________", { color: MID })
    ]
  });
}

// ═══════════════════════════════════════════════════════════
//  SCOPE TABLES (Renovations / Additions) — 3-column
// ═══════════════════════════════════════════════════════════
const SC = 4200, SD = 3360, S$ = 1800;
const TBL_W = SC + SD + S$;

function scopeHdrRow(hdrColor) {
  const mk = (text, w, align = AlignmentType.LEFT) => new TableCell({
    borders: bd, width: { size: w, type: WidthType.DXA },
    shading: { fill: hdrColor, type: ShadingType.CLEAR }, margins: pad,
    children: [new Paragraph({ alignment: align, children: [run(text, { bold: true, size: 18, color: DARK })] })]
  });
  return new TableRow({ children: [mk("Space", SC), mk("Description", SD), mk("Est. Cost", S$, AlignmentType.RIGHT)] });
}

function floorRow(name, bgColor) {
  return new TableRow({ children: [new TableCell({
    borders: bd, width: { size: TBL_W, type: WidthType.DXA }, columnSpan: 3,
    shading: { fill: bgColor, type: ShadingType.CLEAR }, margins: pad,
    children: [new Paragraph({ children: [run(name, { bold: true, size: 18 })] })]
  })] });
}

function scopeRow(space, desc, cost, shade) {
  const fill = shade ? LGRAY : "FFFFFF";
  const mk = (text, w, opts = {}) => new TableCell({
    borders: bd, width: { size: w, type: WidthType.DXA },
    shading: { fill, type: ShadingType.CLEAR }, margins: pad,
    children: [new Paragraph({ alignment: opts.align || AlignmentType.LEFT,
      children: [run(text, { size: 18 })] })]
  });
  return new TableRow({ children: [mk(space, SC), mk(desc, SD), mk(cost, S$, { align: AlignmentType.RIGHT })] });
}

function subtotalRow(label, amount) {
  return new TableRow({ children: [
    new TableCell({ borders: nbd, width: { size: SC, type: WidthType.DXA }, children: [new Paragraph({ children: [] })] }),
    new TableCell({ borders: nbd, width: { size: SD, type: WidthType.DXA }, margins: pad,
      children: [new Paragraph({ alignment: AlignmentType.RIGHT,
        children: [run(label, { bold: true, size: 18 })] })] }),
    new TableCell({ borders: { top: { style: BorderStyle.SINGLE, size: 2, color: DARK }, bottom: nb, left: nb, right: nb },
      width: { size: S$, type: WidthType.DXA }, margins: pad,
      children: [new Paragraph({ alignment: AlignmentType.RIGHT,
        children: [run(amount, { bold: true, size: 18 })] })] })
  ] });
}

function buildScopeTable(floors, grandLabel, grandTotal, hdrColor, bgColor) {
  const rows = [scopeHdrRow(hdrColor)];
  let i = 0;
  for (const fl of floors) {
    rows.push(floorRow(fl.name, bgColor));
    for (const it of fl.items) rows.push(scopeRow(it.space, it.desc, it.cost, i++ % 2 === 1));
    rows.push(subtotalRow(fl.name + " Subtotal", fl.subtotal));
  }
  rows.push(subtotalRow(grandLabel, grandTotal));
  return new Table({ width: { size: TBL_W, type: WidthType.DXA }, columnWidths: [SC, SD, S$], rows });
}

// ═══════════════════════════════════════════════════════════
//  COST SUMMARY TABLE
// ═══════════════════════════════════════════════════════════
function costSummaryRow(label, amount, opts = {}) {
  const { bold: b = false, topBorder = false, fontSize = 20 } = opts;
  const tb = topBorder ? { style: BorderStyle.DOUBLE, size: 2, color: DARK } : nb;
  return new TableRow({ children: [
    new TableCell({ borders: { top: tb, bottom: nb, left: nb, right: nb }, width: { size: SC + SD, type: WidthType.DXA },
      margins: pad, children: [new Paragraph({
        children: [run(label, { bold: b, size: fontSize })] })] }),
    new TableCell({ borders: { top: tb, bottom: nb, left: nb, right: nb }, width: { size: S$, type: WidthType.DXA },
      margins: pad, children: [new Paragraph({ alignment: AlignmentType.RIGHT,
        children: [run(amount, { bold: b, size: fontSize })] })] })
  ] });
}

// ═══════════════════════════════════════════════════════════
//  FEE TABLE
// ═══════════════════════════════════════════════════════════
const FI = 1500, FA = 2000, FD = 4000;

function feeHdr() {
  const mk = (text, w, align = AlignmentType.LEFT) => new TableCell({
    borders: bd, width: { size: w, type: WidthType.DXA },
    shading: { fill: HDR_BG, type: ShadingType.CLEAR }, margins: pad,
    children: [new Paragraph({ alignment: align, children: [run(text, { bold: true, size: 20 })] })]
  });
  return new TableRow({ children: [mk("Invoice", FI), mk("Amount", FA, AlignmentType.RIGHT), mk("Funds This Work", FD)] });
}

function feeRow(inv, amt, desc, isTotal = false) {
  const fill = isTotal ? HDR_BG : "FFFFFF";
  const b = isTotal;
  const mk = (text, w, opts = {}) => new TableCell({
    borders: bd, width: { size: w, type: WidthType.DXA },
    shading: { fill, type: ShadingType.CLEAR }, margins: pad,
    children: [new Paragraph({ alignment: opts.align || AlignmentType.LEFT,
      children: [run(text, { size: 20, bold: b || opts.bold })] })]
  });
  return new TableRow({ children: [mk(inv, FI), mk(amt, FA, { align: AlignmentType.RIGHT }), mk(desc, FD)] });
}

// ═══════════════════════════════════════════════════════════
//  TIMELINE TABLE
// ═══════════════════════════════════════════════════════════
const TM = 1500, TD = 1800, TDU = 1500, TW = 2700;

function tlHdr() {
  const mk = (text, w) => new TableCell({
    borders: bd, width: { size: w, type: WidthType.DXA },
    shading: { fill: HDR_BG, type: ShadingType.CLEAR }, margins: pad,
    children: [new Paragraph({ children: [run(text, { bold: true, size: 20 })] })]
  });
  return new TableRow({ children: [mk("Milestone", TM), mk("Est. Date", TD), mk("Duration", TDU), mk("What Happens", TW)] });
}

function tlRow(ms, dt, dur, desc) {
  const mk = (text, w) => new TableCell({
    borders: bd, width: { size: w, type: WidthType.DXA }, margins: pad,
    children: [new Paragraph({ children: [run(text, { size: 20 })] })]
  });
  return new TableRow({ children: [mk(ms, TM), mk(dt, TD), mk(dur, TDU), mk(desc, TW)] });
}

// ═══════════════════════════════════════════════════════════
//  DATA EXTRACTION (unchanged from v1)
// ═══════════════════════════════════════════════════════════
const FLOOR_ORDER = ["basement", "first", "second", "third"];
const FLOOR_LABELS = { basement: "Basement", first: "First Floor", second: "Second Floor", third: "Third Floor / Attic" };

function getFloor(item) {
  if (item.floorLevel && item.floorLevel !== "n/a") return item.floorLevel;
  if (item.details && Array.isArray(item.details)) {
    for (const d of item.details) {
      const m = d.match(/Floor:\s*(Basement|Ground Level|1st Floor|2nd Floor|3rd Floor|Attic|Sat\s*\/\s*Attic)/i);
      if (m) {
        const t = m[1].toLowerCase();
        if (t.includes("basement")) return "basement";
        if (t.includes("ground") || t.includes("1st")) return "first";
        if (t.includes("2nd")) return "second";
        if (t.includes("3rd") || t.includes("attic") || t.includes("sat")) return "third";
      }
    }
  }
  if (item.label) {
    const l = item.label.toLowerCase();
    if (l.includes("basement")) return "basement";
    if (l.includes("1st floor") || l.includes("ground")) return "first";
    if (l.includes("2nd floor")) return "second";
    if (l.includes("3rd floor") || l.includes("attic")) return "third";
  }
  return null;
}

function parseVal(item, nf) {
  return parseFloat((item.value || "0").toString().replace(/[$,]/g, "")) * nf;
}

function buildFloors(items, nf) {
  // Default assumptions — divergences from these get shown in Description column
  const RENO_DEFAULTS = [
    /full gut/i, /from scratch/i, /stay the same/i, /same as/i,
    /finish quality.*good/i, /quality grade.*good/i,
    /custom built-ins.*included/i, /custom.*shelving.*included/i,
    /custom.*cabinetry.*included/i, /built-ins.*yes/i
  ];
  const ADD_DEFAULTS = [
    /preferred size.*average/i, /preferred finish.*good/i,
    /custom built-in.*yes/i, /built-ins.*yes/i,
    /new foundation.*yes/i, /directly on new foundation.*yes/i
  ];
  const FLOOR_PATTERNS = [
    /floor:/i, /basement/i, /ground level/i, /1st floor/i, /2nd floor/i, /3rd floor/i, /attic/i
  ];

  const byF = {}; FLOOR_ORDER.forEach(k => byF[k] = []);
  (items || []).forEach(item => {
    let f = getFloor(item);
   if (!f || !byF[f]) f = 'first';

    // Build description from details that diverge from defaults
    let desc = "";
    if (item.details && Array.isArray(item.details)) {
      const divergences = item.details.filter(d => {
        // Skip floor-identification lines
        if (FLOOR_PATTERNS.some(p => p.test(d))) return false;
        // Skip lines matching defaults
        if (RENO_DEFAULTS.some(p => p.test(d))) return false;
        if (ADD_DEFAULTS.some(p => p.test(d))) return false;
        // Keep anything else as a divergence
        return d.trim().length > 0;
      });
      desc = divergences.map(d => d.trim()).join("; ");
    }

    byF[f].push({ space: item.label || "", desc, cost: fmt(parseVal(item, nf)), raw: parseVal(item, nf) });
  });
  const floors = []; let total = 0;
  for (const k of FLOOR_ORDER) {
    if (!byF[k].length) continue;
    const s = byF[k].reduce((a, i) => a + i.raw, 0);
    total += s;
    floors.push({ name: FLOOR_LABELS[k], items: byF[k], subtotal: fmt(s) });
  }
  return { floors, total };
}

// ═══════════════════════════════════════════════════════════
//  DATE HELPERS
// ═══════════════════════════════════════════════════════════
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
function longDate(d) { return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; }
function shortDate(d) { return `${d.getMonth()+1}/${d.getDate()}/${d.getFullYear()}`; }
function addWeeks(d, w) { return new Date(d.getTime() + w * 7 * 86400000); }

// ═══════════════════════════════════════════════════════════
//  BOILERPLATE: Part 3 — Services & Deliverables
// ═══════════════════════════════════════════════════════════
function buildPart3() {
  const out = [];
  out.push(new Paragraph({ children: [new PageBreak()] }));
  out.push(...partTitle("Part 3 \u2014 Services & Deliverables"));

  const svcHead = (text) => new Paragraph({ spacing: { before: 200, after: 60 },
    children: [run(text, { size: 24, bold: true })] });
  const svcSub = (text) => new Paragraph({ spacing: { before: 120, after: 60 },
    children: [run(text, { size: 22, bold: true })] });

  out.push(svcHead("1. Documenting Your Home"));
  out.push(pText("We measure and document your existing house to create accurate as-built plans showing your home\u2019s current layout and exterior views, as applicable to the project scope."));

  out.push(svcHead("2. Design Concept Phase"));
  out.push(pText("We develop design concepts reflecting how you want to live. This includes multiple drawing iterations, floor plan design (horizontal), and exterior/interior design development (vertical). Throughout, we monitor costs and obtain preliminary contractor estimates to keep the design aligned with your budget."));
  out.push(new Paragraph({ spacing: { before: 120, after: 60 }, children: [
    run("Architectural Design", { bold: true }), run(" focuses on quantities and locations of materials: building forms, details, window selections, space layout, adjacencies, flow, and equipment placement.")] }));
  out.push(new Paragraph({ spacing: { after: 120 }, children: [
    run("Interior Design", { bold: true }), run(" focuses on qualities of interior materials: selecting, sourcing, specifying, and quoting finishes, fixtures, cabinetry, countertops, millwork, flooring, lighting, hardware, and paint.")] }));

  out.push(svcHead("3. Construction Drawings"));
  out.push(pText("We transform the approved design into detailed construction drawings for contractor estimates and building permits. Deliverables include (as applicable): general notes, specification schedules, site plan, foundation and framing plans, construction plans, ceiling/electrical plans, floor plans, elevations, and construction details."));
  out.push(pText("Scope increases after design approval require a change order with associated fee."));
  out.push(pText("Scope decreases are made without additional fee."));

  out.push(svcHead("4. Construction Observation & Remedy (Included)"));
  out.push(pText("Like a doctor on call: we respond to questions from the town or contractor about our drawings, provide clarification letters or supplemental sketches, visit the site as needed, and update drawings to resolve issues. Available for up to eight (8) months after the construction permit is issued."));

  out.push(svcSub("Property Survey"));
  out.push(pText("We need a copy of your legal land survey showing property boundaries for zoning compliance and town submissions."));

  out.push(svcSub("Zoning Compliance"));
  out.push(pText("During design, we review state and local regulations. Variances from your municipality\u2019s zoning board may be required\u2014a normal part of the design process as we learn more about your property."));

  out.push(svcSub("Services Available Under Separate Contract"));
  out.push(pText("Construction Administration: Comprehensive project co-management with your contractor (site meetings, payment review, change orders, submittals, punch lists). Most residential projects proceed without CA."));
  out.push(pText("Interior Design Post-Design: After permit\u2014purchase orders, material procurement, on-site receiving, installation oversight."));
  out.push(pText("Municipal Board Approvals: Appearances before planning, zoning, or historic preservation commissions."));
  out.push(pText("Third-Party Services: Decorating/staging, landscape architecture, hardscaping (framed decks, masonry stoops, and raised patios are included in base plans), engineering systems."));

  return out;
}

// ═══════════════════════════════════════════════════════════
//  BOILERPLATE: Part 6 — General Conditions
// ═══════════════════════════════════════════════════════════
function buildPart6() {
  const out = [];
  out.push(new Paragraph({ children: [new PageBreak()] }));
  out.push(...partTitle("Part 6 \u2014 General Conditions"));

  const gc = (letter, title) => new Paragraph({ spacing: { before: 200, after: 60 },
    children: [run(`${letter}. ${title}`, { bold: true })] });
  const gcSub = (label, text) => new Paragraph({ spacing: { after: 60 }, children: [
    run(label, { bold: true }), run(text)] });

  out.push(gc("A", "Contract Timeline"));
  out.push(pText("This proposal expires two (2) weeks after the contract date. If services remain in progress twelve (12) months after signing, we reserve the right to continue only through a new agreement."));

  out.push(gc("B", "Termination"));
  out.push(pText("Either party may terminate with seven (7) days\u2019 written notice, if the project is postponed more than ninety (90) days, or if either party fails to perform as agreed."));

  out.push(gc("C", "Working Relationship"));
  out.push(gcSub("Team approach: ", "Michael S. Sweebe oversees all projects; aspects of design and documentation may be delegated to skilled team members."));
  out.push(gcSub("Scope changes: ", "Changes after design approval or after construction drawings begin require a written change order with fees and schedule adjustments."));
  out.push(gcSub("Your responsibilities: ", "Provide requirements, budget, and constraints upfront. Keep us informed of changes. Make timely decisions. Provide property information (surveys, deeds, easements). Communicate with your contractor through us on drawing-related matters. You agree not to act as general contractor."));
  out.push(gcSub("Our responsibilities: ", "Apply expertise to achieve your design goals within budget. Keep you informed of progress. Respond promptly. Provide clear, accurate construction drawings."));

  out.push(gc("D", "Ownership of Design Instruments"));
  out.push(pText("You receive a non-exclusive license to use our drawings solely for constructing, occupying, and maintaining this specific project. Use without our retention releases us from resulting claims."));

  out.push(gc("E", "Working with a General Contractor"));
  out.push(pText("You agree to hire a contractor within Sweebe Architecture\u2019s network or one that you have worked with previously\u2014state-licensed, fully insured, with established working relationships that yield successful outcomes. We reserve the right to terminate if the hired contractor is not in our network nor one you\u2019ve previously worked with satisfactorily."));
  out.push(initialLine("Please initial"));
  out.push(pText("Before signing your contractor\u2019s agreement, coordinate the architect\u2019s duties therein with this contract and resolve conflicts. Your contractor must review final drawings and commit to all project requirements before starting work."));
  out.push(pText("Sweebe Architecture does not guarantee contractor availability nor that final costs will match estimates. Costs fluctuate with market conditions, materials, site conditions, and scope changes."));

  out.push(gc("F", "Resolving Disagreements"));
  out.push(gcSub("Mediation first: ", "Shared mediator\u2019s fee."));
  out.push(gcSub("Then arbitration: ", "Administered by the American Arbitration Association. Either party may consolidate related arbitrations or add substantially involved parties. These provisions survive termination."));

  out.push(gc("G", "Insurance"));
  out.push(pText("Sweebe Architecture maintains general liability, professional liability, errors and omissions, and worker\u2019s compensation insurance on a claims-made basis, sufficient for services described herein."));

  return out;
}

// ═══════════════════════════════════════════════════════════
//  BOILERPLATE: Part 7 — Investment Opportunity
// ═══════════════════════════════════════════════════════════
function buildPart7() {
  const out = [];
  out.push(new Paragraph({ children: [new PageBreak()] }));
  out.push(...partTitle("Part 7 \u2014 Investment Opportunity"));

  out.push(pText("Turn an expense into ownership: redirect one-half of your first invoice as Scopify equity in your name."));
  out.push(pText("Scopify is the app platform that gives homeowners construction cost intelligence before engaging professionals\u2014and you\u2019ve already used it!"));

  // Placeholder investment table — Mike fills in per client
  out.push(spacer(100));
  out.push(new Table({ width: { size: TBL_W, type: WidthType.DXA }, columnWidths: [SC + SD, S$], rows: [
    costSummaryRow("Current Valuation", "[VALUATION]"),
    costSummaryRow("Your Investment", "[AMOUNT]"),
    costSummaryRow("Your Equity Stake", "[STAKE]"),
    costSummaryRow("Projected Return at Series A", "[PROJECTED]"),
    costSummaryRow("Projected Return at Year 8 Exit", "[PROJECTED]"),
  ] }));

  out.push(new Paragraph({ spacing: { before: 200, after: 60 },
    children: [run("How It Works", { size: 24, bold: true })] }));
  out.push(pText("At contract signing, invest your chosen amount into Scopify at https://wefunder.com/scopify.3 under your name. This plus WeFunder\u2019s service fee is subtracted from the first invoice. You pay the remainder through QuickBooks. Total project fee is unchanged\u2014the first invoice becomes equity instead of expense."));
  out.push(initialLine("Opt in"));
  out.push(note("Not financial advice. Consult your financial advisor. Startup investments carry inherent risk; this redirects fees already agreed to, not additional capital. Scopify LLC is separate from Sweebe Architecture LLC. Neither entity is responsible for the other\u2019s performance or liabilities. Investment decision has no bearing on architectural services."));

  return out;
}

// ═══════════════════════════════════════════════════════════
//  BOILERPLATE: Part 8 — Agreement
// ═══════════════════════════════════════════════════════════
function buildPart8(ownerNames) {
  const out = [];
  out.push(new Paragraph({ children: [new PageBreak()] }));
  out.push(...partTitle("Part 8 \u2014 Agreement"));

  out.push(pText("Sweebe Architecture, LLC and the undersigned property owner(s) agree to all terms and conditions of this contract agreement. The undersigned accept full responsibility for payment of services as outlined herein."));

  for (const name of ownerNames) {
    out.push(new Paragraph({ spacing: { before: 400, after: 40 }, children: [
      run(name, { bold: true, color: BROWN }),
      run("  _________________________________  __________", { color: MID })
    ] }));
    out.push(note("(Printed Name)                                          (Signature)                                         (Date)"));
  }

  out.push(spacer(200));
  out.push(divider());
  out.push(pText("Michael S. Sweebe, RA, AIA", { bold: true }));
  out.push(pText("Founder & CEO, Sweebe Architecture, LLC"));
  out.push(pText("251 Park Street, Montclair, NJ 07043"));
  out.push(note("NJ RA LIC 21AI0193570 \u00B7 NY RA LIC 035875 \u00B7 OH RA LIC 2118232 \u00B7 NCARB 75568 \u00B7 AIA 38321737"));

  return out;
}

// ═══════════════════════════════════════════════════════════
//  MAIN EXPORT
// ═══════════════════════════════════════════════════════════
async function generateContract(formData, neighborhoodFactor) {
  const nf = neighborhoodFactor || 1.0;
  const fullName = formData.fullName || "Homeowner";
  const lastName = fullName.split(" ").pop();
  const city = formData.city || "";
  const state = formData.state || "NJ";
  const zip = formData.zipCode || "";
  const address = formData.address || formData.streetAddress || "";

  // ── Calculations (unchanged from v1) ──
  const reno = buildFloors(formData.renovationCosts, nf);
  const add  = buildFloors(formData.additionCosts, nf);
  const renoML = reno.total;
  const addML  = add.total;

  let upgradesTotal = 0;
  (formData.upgradeCosts || []).forEach(item => { upgradesTotal += parseVal(item, nf); });

  const totalML   = renoML + addML + upgradesTotal;
  const demo      = totalML * 0.045;
  const propProt  = totalML * 0.045;
  const pm        = totalML * 0.07;
  const insFuel   = totalML * 0.015;
  const supportSub = demo + propProt + pm + insFuel;
  const totalEst  = totalML + supportSub;

  const feeA = totalEst * 0.09;
  const feeB = totalEst * 0.075;
  const spA = [0.5, 0.25, 0.15, 0.1].map(r => fmt(feeA * r));
  const spB = [0.5, 0.25, 0.15, 0.1].map(r => fmt(feeB * r));

  const today = new Date();
  const m1 = addWeeks(today, 6);
  const m2 = addWeeks(m1, 8);
  const m3 = addWeeks(m2, 4);
  const bid = addWeeks(m3, 4);
  const m4  = addWeeks(bid, 2);
  const cMonths = Math.max(2, Math.round(totalEst / 100000));
  const cStart = addWeeks(m4, 2);
  const completion = new Date(cStart.getTime() + cMonths * 30 * 86400000);

  // Owner names — try to parse two from fullName or use as single
  const ownerNames = [fullName];

  // ── Header/Footer for pages 2+ ──
  const headerLine = new Header({ children: [new Paragraph({
    spacing: { after: 200 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: BDR_C, space: 4 } },
    children: [
      run("SWEEBE ARCHITECTURE", { size: 16, bold: true, color: BROWN }),
      run(`  ${lastName} \u2022 ${address}${city ? ", " + city : ""}`, { size: 16, color: MID })
    ]
  })] });

  const footerLine = new Footer({ children: [new Paragraph({
    spacing: { before: 200 },
    border: { top: { style: BorderStyle.SINGLE, size: 1, color: BDR_C, space: 4 } },
    tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
    children: [
      run("Sweebe Architecture, LLC \u00B7 251 Park Street \u00B7 Montclair, NJ 07043", { size: 16, color: MID }),
      run("\tPage ", { size: 16, color: MID }),
      new TextRun({ children: [PageNumber.CURRENT], font: "Arial", size: 16, color: MID })
    ]
  })] });

  // ══════════════════════════════════════════════
  //  SECTION 1: COVER PAGE
  // ══════════════════════════════════════════════
  const cover = [
    // Logo image
    new Paragraph({ spacing: { after: 200 }, children: [
      new ImageRun({
        type: "jpg",
        data: LOGO_BUFFER,
        transformation: { width: 280, height: 50 },
        altText: { title: "Sweebe Architecture", description: "Sweebe Architecture logo", name: "SA_Logo" }
      })
    ] }),

    // Title
    new Paragraph({ spacing: { before: 200, after: 40 }, children: [
      run("Contract Agreement", { size: 52, bold: true })
    ] }),
    new Paragraph({ spacing: { after: 20 }, children: [
      run("Proposal for Professional Services", { size: 26, italics: true, color: MID })
    ] }),
    new Paragraph({ spacing: { after: 200 }, children: [
      run("Improvements to Single-Family Residential Property", { size: 22, color: MID })
    ] }),

    divider(),

    // Address
    new Paragraph({ spacing: { before: 300, after: 40 }, children: [run(address)] }),
    new Paragraph({ spacing: { after: 300 }, children: [run(`${city}, ${state} ${zip}`)] }),

    // Property Owners
    sectionLabel("PROPERTY OWNERS"),
    new Paragraph({ spacing: { after: 300 }, children: [run(fullName)] }),

    // Contract Date
    sectionLabel("CONTRACT DATE"),
    new Paragraph({ children: [run(longDate(today), { bold: true })] }),
  ];

  // ══════════════════════════════════════════════
  //  SECTION 2: ALL CONTENT PAGES
  // ══════════════════════════════════════════════
  const ch = [];

  // ── YOUR PROJECT GOALS ──
  ch.push(new Paragraph({ spacing: { after: 200 },
    children: [run("Your Project Goals", { size: 32, bold: true })] }));

  if (formData.projectGoals) {
    const goals = formData.projectGoals.split(/\n|;/).map(g => g.trim()).filter(g => g);
    for (const g of goals) {
      ch.push(pText(g));
    }
  } else {
    ch.push(note("[Project goals to be discussed at Discovery Consultation]"));
  }

  // ── PART 1 — RENOVATIONS ──
  ch.push(new Paragraph({ children: [new PageBreak()] }));
  ch.push(...partTitle("Part 1 \u2014 Renovations and Upgrades",
    "Work occurring within existing spaces and volume of your house. These improvements do not increase the footprint or overall mass of your home."));
  ch.push(note("Includes: framing, windows, insulation, partitions, doors, carpentry, HVAC/plumbing/electrical, cabinetry, countertops, millwork, tile, flooring, built-ins, fixtures, finishes, and painting."));

  if (reno.floors.length > 0) {
    ch.push(spacer(100));
    ch.push(new Paragraph({ spacing: { after: 100 },
      children: [run("Renovations & Remodeling", { size: 24, bold: true, color: DARK })] }));
    ch.push(buildScopeTable(reno.floors, "Total Renovation Materials & Labor", fmt(renoML), RENO_BG, RENO_BG));
  } else {
    ch.push(note("No renovations in scope."));
  }

  // Upgrades
  const upgrades = (formData.upgradeCosts || []).map(item => ({
    label: item.label || "Upgrade", cost: fmt(parseVal(item, nf))
  }));
  if (upgrades.length > 0) {
    ch.push(spacer(300));
    ch.push(new Paragraph({ spacing: { after: 100 },
      children: [run("Property Upgrades", { size: 24, bold: true, color: DARK })] }));
    const uRows = [scopeHdrRow(RENO_BG)];
    upgrades.forEach(u => uRows.push(scopeRow(u.label, "", u.cost)));
    uRows.push(subtotalRow("Total Property Upgrades", fmt(upgradesTotal)));
    ch.push(new Table({ width: { size: TBL_W, type: WidthType.DXA }, columnWidths: [SC, SD, S$], rows: uRows }));
  }

  // ── PART 2 — ADDITIONS ──
  ch.push(new Paragraph({ children: [new PageBreak()] }));
  ch.push(...partTitle("Part 2 \u2014 Additions",
    "New construction that increases the footprint and/or volume of your home."));
  ch.push(note("Includes everything in Part 1 plus: excavation, foundation work, roofing, siding, and exterior finishes."));

  if (add.floors.length > 0) {
    ch.push(spacer(100));
    ch.push(buildScopeTable(add.floors, "Total Addition Materials & Labor", fmt(addML), ADD_BG, ADD_BG));
  } else {
    ch.push(note("No additions in scope."));
  }

  // ── COST SUMMARY ──
  ch.push(spacer(400));
  ch.push(new Paragraph({ spacing: { after: 200 },
    children: [run("Estimated Cost of Construction", { size: 28, bold: true })] }));

  const summaryRows = [
    costSummaryRow("Renovation Materials & Labor", fmt(renoML)),
    costSummaryRow("Addition Materials & Labor", fmt(addML)),
  ];
  if (upgradesTotal > 0) summaryRows.push(costSummaryRow("Property Upgrades", fmt(upgradesTotal)));
  summaryRows.push(
    costSummaryRow("Materials & Labor Subtotal", fmt(totalML), { bold: true, topBorder: true }),
    costSummaryRow("(inc. 20% avg contractor profit & overhead)", "", { fontSize: 18 }),
    costSummaryRow("", ""),
    costSummaryRow("Demolition, Dumpsters, Crew Restroom (4.5%)", fmt(demo)),
    costSummaryRow("Property Protection (4.5%)", fmt(propProt)),
    costSummaryRow("Dedicated Project Manager (7%)", fmt(pm)),
    costSummaryRow("Insurance / Fuel (1.5%)", fmt(insFuel)),
    costSummaryRow("Project Support Subtotal", fmt(supportSub), { bold: true, topBorder: true }),
    costSummaryRow("", ""),
    costSummaryRow("Total Estimated Cost of Construction", fmt(totalEst), { bold: true, topBorder: true }),
  );
  ch.push(new Table({ width: { size: TBL_W, type: WidthType.DXA }, columnWidths: [SC + SD, S$], rows: summaryRows }));

  ch.push(initialLine("Agreed Estimated Cost of Construction"));

  ch.push(note("Line-item costs include an industry-average breakdown: 40% materials/finishes/fixtures/equipment (excluding appliances), 40% labor, and 20% general contractor profit and overhead. Project support costs cover construction logistics and builder-provided staff and insurance. Professional service fees for architecture, interior design, engineering, and permitting are not included (see Part 4 below)."));
  ch.push(new Paragraph({ spacing: { before: 100, after: 100 }, children: [
    run("Note on abatements (1.2%): ", { size: 18, bold: true, italics: true, color: MID }),
    run("If hazardous materials (e.g., asbestos, lead paint) are discovered during the contractor\u2019s pre-construction exploratory demolition, abatement costs may apply. Your general contractor will advise on scope and cost at that time.", { size: 18, italics: true, color: MID })
  ] }));

  // ── PART 3 — SERVICES (boilerplate) ──
  ch.push(...buildPart3());

  // ── PART 4 — FEES ──
  ch.push(new Paragraph({ children: [new PageBreak()] }));
  ch.push(...partTitle("Part 4 \u2014 Fees for Services"));

  // Option A
  ch.push(new Paragraph({ spacing: { before: 200, after: 60 },
    children: [run("Option A \u2014 Architecture + Interior Design", { size: 24, bold: true })] }));
  ch.push(pText("Full-service design including architectural plans and interior design: material selection, sourcing, specification, and quoting of all interior finishes, fixtures, and equipment."));
  ch.push(new Paragraph({ spacing: { before: 60, after: 200 }, children: [
    run("Fee: "), run(fmt(feeA), { bold: true, color: BROWN }),
    run(" (9% of Total Estimated Cost of Construction)", { size: 20, color: MID })
  ] }));
  ch.push(note("6.5% architectural services + 2.5% interior design"));

  ch.push(new Table({ width: { size: FI + FA + FD, type: WidthType.DXA }, columnWidths: [FI, FA, FD], rows: [
    feeHdr(),
    feeRow("Invoice 1", spA[0], "As-built documentation; floor plan concepts"),
    feeRow("Invoice 2", spA[1], "Interior & exterior design concepts"),
    feeRow("Invoice 3", spA[2], "Construction drawings for contractor bids"),
    feeRow("Invoice 4", spA[3], "Permit application drawings"),
    feeRow("Total Fee \u2014 Option A", fmt(feeA), "9.0% of Estimated Cost of Construction (6.5% architectural services + 2.5% interior design)", true),
  ] }));

  // Option B
  ch.push(spacer(300));
  ch.push(new Paragraph({ spacing: { before: 200, after: 60 },
    children: [run("Option B \u2014 Architecture Only", { size: 24, bold: true })] }));
  ch.push(pText("Architectural design services only. Interior design (material selection, sourcing, specification, and quoting of finishes and fixtures) would be handled by a separate interior design consultant retained by the homeowner. Sweebe Architecture will coordinate with that consultant to ensure design continuity."));

  ch.push(new Table({ width: { size: FI + FA + FD, type: WidthType.DXA }, columnWidths: [FI, FA, FD], rows: [
    feeHdr(),
    feeRow("Invoice 1", spB[0], "As-built documentation; floor plan concepts"),
    feeRow("Invoice 2", spB[1], "Interior & exterior design concepts"),
    feeRow("Invoice 3", spB[2], "Construction drawings for contractor bids"),
    feeRow("Invoice 4", spB[3], "Permit application drawings"),
    feeRow("Total Fee \u2014 Option B", fmt(feeB), "7.5% of Estimated Cost of Construction", true),
  ] }));

  ch.push(note("Selected option (please initial):"));
  ch.push(pText("Option A (Architecture + Interior Design): _______________"));
  ch.push(pText("Option B (Architecture Only): _______________"));
  ch.push(note("Services cannot be performed out of sequence. Paid invoices are non-refundable for completed work."));
  ch.push(note("Hard copy printing: $10.00 per 24\u00D736-inch sheet."));

  // ── PART 5 — TIMELINE ──
  ch.push(new Paragraph({ children: [new PageBreak()] }));
  ch.push(...partTitle("Part 5 \u2014 Project Timeline (Contract Option A)",
    "Factors external to Sweebe Architecture (contractor availability, township approvals) may affect these dates."));

  ch.push(new Table({ width: { size: TM + TD + TDU + TW, type: WidthType.DXA }, columnWidths: [TM, TD, TDU, TW], rows: [
    tlHdr(),
    tlRow("Contract", shortDate(today), "\u2014", "You sign this agreement"),
    tlRow("Milestone 1", shortDate(today), "6 weeks", "As-built documentation; floor plan concepts"),
    tlRow("Milestone 2", shortDate(m1), "8 weeks", "Interior & exterior design concepts"),
    tlRow("Milestone 3", shortDate(m2), "4 weeks", "Construction drawings for contractor bids"),
    tlRow("(Bidding)", shortDate(m3), "(4 weeks)", "Contractors prepare bids/estimates"),
    tlRow("Milestone 4", shortDate(bid), "2 weeks", "Permit application drawings"),
  ] }));

  ch.push(new Paragraph({ spacing: { before: 200, after: 60 }, children: [
    run("Total Sweebe services duration: 20 weeks", { bold: true })] }));
  ch.push(new Paragraph({ spacing: { after: 40 }, children: [
    run("Estimated Construction Start: ", { bold: true }), run(shortDate(cStart))] }));
  ch.push(new Paragraph({ spacing: { after: 200 }, children: [
    run("Estimated Construction Completion: ", { bold: true }), run(shortDate(completion))] }));
  ch.push(note("Your general contractor will provide the actual construction timeline upon being retained for the project."));

  // ── PART 6 — GENERAL CONDITIONS (boilerplate) ──
  ch.push(...buildPart6());

  // ── PART 7 — INVESTMENT (boilerplate) ──
  ch.push(...buildPart7());

  // ── PART 8 — AGREEMENT ──
  ch.push(...buildPart8(ownerNames));

  // ══════════════════════════════════════════════
  //  BUILD DOCUMENT
  // ══════════════════════════════════════════════
  const doc = new Document({
    styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
    sections: [
      // Cover page — no header/footer
      {
        properties: { page: { size: { width: 12240, height: 15840 },
          margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
        children: cover,
      },
      // Content pages — header/footer
      {
        properties: { page: { size: { width: 12240, height: 15840 },
          margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
        headers: { default: headerLine },
        footers: { default: footerLine },
        children: ch,
      }
    ]
  });

  return Packer.toBuffer(doc);
}

module.exports = { generateContract };
