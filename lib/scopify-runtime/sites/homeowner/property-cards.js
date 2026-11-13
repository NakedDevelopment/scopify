/* ══════════════════════════════════════════════════════════════
   property-cards.js — Scopify
   Floor-configuration, foundation and construction-type card art.

   Extracted verbatim from index-calculator-site.html (2 Sep 2026) when
   the house-information block came off Step 1 of the calculator. The
   drawings are v1's, untouched; only the chrome uses v2 tokens.

   NOT loaded by the calculator. Nothing in the homeowner flow renders
   these any more. This file exists so the myProperty tab can mount the
   art without a rewrite.

   Mount:
     <script src="/property-cards.js"></script>
     ScopifyPropertyCards.mountCss();          // once, before first paint

   Then read .FLOOR_CARDS / .FOUNDATION_CARDS / .CONSTRUCTION_TYPES.

   ── Field contract, do not drift ──────────────────────────────
   ONE floor card writes TWO fields. numStories is the COUNT
   ('1', '1.5', '2', '2.5'); homeType is the SHAPE ('2bilevel',
   '1raised'). They are never set independently. homeType is not a
   dwelling-type question — Scopify is single-family only.

   CONSTRUCTION_TYPES values are v1's stored KEYS, not prose, so an
   existing record round-trips.

   ── Which property? ───────────────────────────────────────────
   These fields live at qpo_form_data → propertyInfo (an OBJECT).
   They are NOT qpo_property_info, which is a flat v1 string that
   nothing currently writes. Do not conflate the two.
   ══════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  var CSS_ID = 'scopify-property-cards-css';

  var CSS = [
    "  /* \u2500\u2500 Floor / foundation cards \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
    "     Chrome on v2 tokens; the house diagrams are v1's, verbatim. */",
    "  .card-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:6px}",
    "  .ftcard{border:1px solid var(--line);border-radius:var(--r);padding:10px 4px 8px;cursor:pointer;",
    "    text-align:center;background:var(--card);font:inherit;transition:border-color .15s,box-shadow .15s;",
    "    display:flex;flex-direction:column;align-items:center;justify-content:flex-start}",
    "  .ftcard:hover{border-color:var(--leaf)}",
    "  .ftcard.selected{border-color:var(--forest);box-shadow:inset 0 0 0 1px var(--forest);background:var(--wash)}",
    "  .ftcard .ft-label{font-size:12px;font-weight:600;color:var(--ink);line-height:1.15;margin-top:2px}",
    "  .ftcard .ft-sub{font-size:9px;color:var(--ink-soft);margin-top:1px;line-height:1.2}",
    "  .ftcard svg{display:block;margin:0 auto}",
    "/* \u2500\u2500 House diagram: CSS box stacking \u2500\u2500 */",
    ".hd { display:flex; flex-direction:column; align-items:center; width:80px; margin:2px auto 4px; position:relative; }",
    ".hd-f { width:100%; height:22px; border:2px solid #222; margin-top:-2px; background:#fff; display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; color:#222; position:relative; box-sizing:border-box; }",
    ".hd-f:first-child { margin-top:0; }",
    ".hd-f.hh { width:50%; height:18px; font-size:11px; }",
    ".hd-f.ha { border-style:dashed; }",
    "/* Grade floor: thicker bottom + extending lines + G labels */",
    ".hd-f.hg { border-bottom:3px solid #222; }",
    ".hd-f.hg::before, .hd-f.hg::after { content:''; position:absolute; bottom:-3px; width:10px; border-bottom:3px solid #222; }",
    ".hd-f.hg::before { right:100%; }",
    ".hd-f.hg::after { left:100%; }",
    ".hd-f .gl, .hd-f .gr { position:absolute; bottom:0; font-size:8px; font-weight:700; color:#555; line-height:1; }",
    ".hd-f .gl { right:calc(100% + 2px); }",
    ".hd-f .gr { left:calc(100% + 2px); }",
    ".hd-f .ght { position:absolute; top:calc(100% + 2px); font-size:6px; color:#888; white-space:nowrap; }",
    ".hd-f .ght-l { left:-14px; }",
    "/* Split-level: two columns side by side */",
    ".hd-sp { flex-direction:row; align-items:flex-start; width:auto; gap:4px; }",
    ".hd-sp .hd-c { display:flex; flex-direction:column; align-items:center; width:42px; }",
    ".hd-sp .hd-c .hd-f { width:100%; }",
    ".hd-sp .hd-c .hd-f.hh { width:50%; }",
    "/* Split grade: line extends into gap only */",
    ".hd-sp .hd-f.hg::after { width:6px; }",
    ".hd-sp .hd-f .gr { left:calc(100% + 2px); }",
    "  .diagram-key {",
    "  font-size: 11px;",
    "  color: #6b7280;",
    "  line-height: 1.5;",
    "  margin-top: 8px;",
    "  padding: 6px 10px;",
    "  background: #f9fafb;",
    "  border-radius: 6px;",
    "  border: 1px solid #e5e7eb;",
    "}"
  ].join(String.fromCharCode(10));


// ── Floor configuration + foundation cards ────────────────────
// Lifted VERBATIM from the v1 calculator: house sections drawn as CSS
// box stacks and SVG, with their diagram keys and sub-labels. Only the
// card chrome is restyled to v2 tokens; the drawings are untouched.
//
// ONE card writes TWO fields. numStories is the count ('1', '1.5', '2',
// '2.5'); homeType is the SHAPE ('2bilevel', '1raised'). homeType is not
// a dwelling-type question — Scopify is single-family only.
var FLOOR_CARDS = [
  { key:'1story', stories:'1', label:'1 Story', sub:'',
    art:'<div class="hd">' +
      '          <div class="hd-f hh ha">A</div>' +
      '          <div class="hd-f hg">1<span class="gl">G</span><span class="gr">G</span></div>' +
      '        </div>' },
  { key:'1.5story', stories:'1.5', label:'1½ Story', sub:'',
    art:'<div class="hd">' +
      '          <div class="hd-f hh">½</div>' +
      '          <div class="hd-f hg">1<span class="gl">G</span><span class="gr">G</span></div>' +
      '        </div>' },
  { key:'2story', stories:'2', label:'2 Story', sub:'',
    art:'<div class="hd">' +
      '          <div class="hd-f hh ha">A</div>' +
      '          <div class="hd-f">2</div>' +
      '          <div class="hd-f hg">1<span class="gl">G</span><span class="gr">G</span></div>' +
      '        </div>' },
  { key:'2.5story', stories:'2.5', label:'2½ Story', sub:'',
    art:'<div class="hd">' +
      '          <div class="hd-f hh">½</div>' +
      '          <div class="hd-f">2</div>' +
      '          <div class="hd-f hg">1<span class="gl">G</span><span class="gr">G</span></div>' +
      '        </div>' },
  { key:'1split', stories:'1', label:'1 Story<br>Split&#8209;Level', sub:'Where G to highest 1 &lt; 6 feet',
    art:'<svg width="130" height="52" viewBox="-8 0 128 52">' +
      '          <!-- LEFT: A (dashed, half-width) -->' +
      '          <rect x="22" y="0" width="24" height="9" fill="#fff" stroke="#222" stroke-width="2" stroke-dasharray="4 2"/>' +
      '          <text x="34" y="7" text-anchor="middle" font-size="9" fill="#222" font-weight="700">A</text>' +
      '          <!-- LEFT: continuous walls from top of 1 to bottom of B -->' +
      '          <rect x="10" y="9" width="48" height="36" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <!-- LEFT: floor line (bottom of 1) -->' +
      '          <line x1="10" y1="27" x2="58" y2="27" stroke="#222" stroke-width="2"/>' +
      '          <text x="34" y="21" text-anchor="middle" font-size="12" fill="#222" font-weight="700">1</text>' +
      '          <text x="34" y="39" text-anchor="middle" font-size="12" fill="#222" font-weight="700">B</text>' +
      '          <!-- RIGHT: A (dashed, half-width) -->' +
      '          <rect x="70" y="10" width="22" height="8" fill="#fff" stroke="#222" stroke-width="2" stroke-dasharray="4 2"/>' +
      '          <text x="81" y="16" text-anchor="middle" font-size="8" fill="#222" font-weight="700">A</text>' +
      '          <!-- RIGHT: 1 (18px, bottom at grade) -->' +
      '          <rect x="60" y="18" width="42" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="81" y="31" text-anchor="middle" font-size="12" fill="#222" font-weight="700">1</text>' +
      '          <!-- grade line at y=36 (hits B at mid-height) -->' +
      '          <line x1="-8" y1="36" x2="10" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="102" y1="36" x2="118" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-4" y="33" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <text x="106" y="33" font-size="10" fill="#222" font-weight="700">G</text>' +
      '        </svg>' },
  { key:'1.5split', stories:'1.5', label:'1½ Story<br>Split&#8209;Level', sub:'Where G to highest 1 &lt; 6 feet',
    art:'<svg width="130" height="52" viewBox="-8 0 128 52">' +
      '          <!-- LEFT: A (dashed, half-width) -->' +
      '          <rect x="22" y="0" width="24" height="9" fill="#fff" stroke="#222" stroke-width="2" stroke-dasharray="4 2"/>' +
      '          <text x="34" y="7" text-anchor="middle" font-size="9" fill="#222" font-weight="700">A</text>' +
      '          <!-- LEFT: continuous walls from top of 1 to bottom of B -->' +
      '          <rect x="10" y="9" width="48" height="36" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <!-- LEFT: floor line (bottom of 1) -->' +
      '          <line x1="10" y1="27" x2="58" y2="27" stroke="#222" stroke-width="2"/>' +
      '          <text x="34" y="21" text-anchor="middle" font-size="12" fill="#222" font-weight="700">1</text>' +
      '          <text x="34" y="39" text-anchor="middle" font-size="12" fill="#222" font-weight="700">B</text>' +
      '          <!-- RIGHT: ½ (solid, half-width, standard 18px height) -->' +
      '          <rect x="70" y="0" width="22" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="81" y="13" text-anchor="middle" font-size="11" fill="#222" font-weight="700">½</text>' +
      '          <!-- RIGHT: 1 (18px, bottom at grade) -->' +
      '          <rect x="60" y="18" width="42" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="81" y="31" text-anchor="middle" font-size="12" fill="#222" font-weight="700">1</text>' +
      '          <!-- grade line at y=36 (hits B at mid-height) -->' +
      '          <line x1="-8" y1="36" x2="10" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="102" y1="36" x2="118" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-4" y="33" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <text x="106" y="33" font-size="10" fill="#222" font-weight="700">G</text>' +
      '        </svg>' },
  { key:'2split', stories:'2', label:'2 Story<br>Split&#8209;Level', sub:'Where G to lowest 2 &gt; 6 feet',
    art:'<svg width="130" height="52" viewBox="-8 0 128 52">' +
      '          <!-- LEFT: A (dashed, half-width) -->' +
      '          <rect x="22" y="0" width="24" height="9" fill="#fff" stroke="#222" stroke-width="2" stroke-dasharray="4 2"/>' +
      '          <text x="34" y="7" text-anchor="middle" font-size="9" fill="#222" font-weight="700">A</text>' +
      '          <!-- LEFT: continuous walls from top of 2 to bottom of 1 -->' +
      '          <rect x="10" y="9" width="48" height="36" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <!-- LEFT: floor line (bottom of 2) -->' +
      '          <line x1="10" y1="27" x2="58" y2="27" stroke="#222" stroke-width="2"/>' +
      '          <text x="34" y="21" text-anchor="middle" font-size="12" fill="#222" font-weight="700">2</text>' +
      '          <text x="34" y="39" text-anchor="middle" font-size="12" fill="#222" font-weight="700">1</text>' +
      '          <!-- RIGHT: 2 (solid, full-width, standard 18px height) -->' +
      '          <rect x="60" y="0" width="42" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="81" y="13" text-anchor="middle" font-size="12" fill="#222" font-weight="700">2</text>' +
      '          <!-- RIGHT: 1 (18px, bottom at grade) -->' +
      '          <rect x="60" y="18" width="42" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="81" y="31" text-anchor="middle" font-size="12" fill="#222" font-weight="700">1</text>' +
      '          <!-- grade line at y=36 (hits left 1 at mid-height) -->' +
      '          <line x1="-8" y1="36" x2="10" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="102" y1="36" x2="118" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-4" y="33" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <text x="106" y="33" font-size="10" fill="#222" font-weight="700">G</text>' +
      '        </svg>' },
  { key:'2bilevel', stories:'2', label:'2 Story<br>Bi&#8209;Level', sub:'Where G/E to 2 &gt; 6 feet',
    art:'<svg width="100" height="56" viewBox="-16 0 124 56">' +
      '          <!-- A (dashed, half-width) -->' +
      '          <rect x="28" y="0" width="24" height="9" fill="#fff" stroke="#222" stroke-width="2" stroke-dasharray="4 2"/>' +
      '          <text x="40" y="7" text-anchor="middle" font-size="9" fill="#222" font-weight="700">A</text>' +
      '          <!-- 2 -->' +
      '          <rect x="10" y="9" width="60" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="40" y="22" text-anchor="middle" font-size="12" fill="#222" font-weight="700">2</text>' +
      '          <!-- 1 -->' +
      '          <rect x="10" y="27" width="60" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="40" y="40" text-anchor="middle" font-size="12" fill="#222" font-weight="700">1</text>' +
      '          <!-- G/E line at mid-height of 1 (y=36) -->' +
      '          <line x1="-14" y1="36" x2="10" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="70" y1="36" x2="88" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-10" y="33" font-size="9" fill="#222" font-weight="700">G/E</text>' +
      '          <text x="74" y="33" font-size="9" fill="#222" font-weight="700">G/E</text>' +
      '        </svg>' },
  { key:'1raised', stories:'1', label:'1 Story<br>&#8220;Raised Ranch&#8221;', sub:'Where G/E to 1 &lt; 6 feet',
    art:'<svg width="100" height="56" viewBox="-16 0 124 56">' +
      '          <!-- A (dashed, half-width) -->' +
      '          <rect x="28" y="0" width="24" height="9" fill="#fff" stroke="#222" stroke-width="2" stroke-dasharray="4 2"/>' +
      '          <text x="40" y="7" text-anchor="middle" font-size="9" fill="#222" font-weight="700">A</text>' +
      '          <!-- 1 -->' +
      '          <rect x="10" y="9" width="60" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="40" y="22" text-anchor="middle" font-size="12" fill="#222" font-weight="700">1</text>' +
      '          <!-- B -->' +
      '          <rect x="10" y="27" width="60" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <text x="40" y="40" text-anchor="middle" font-size="12" fill="#222" font-weight="700">B</text>' +
      '          <!-- G/E line at mid-height of B (y=36) -->' +
      '          <line x1="-14" y1="36" x2="10" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="70" y1="36" x2="88" y2="36" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-10" y="33" font-size="9" fill="#222" font-weight="700">G/E</text>' +
      '          <text x="74" y="33" font-size="9" fill="#222" font-weight="700">G/E</text>' +
      '        </svg>' },
];

var FOUNDATION_CARDS = [
  { key:'slab', label:'Slab on Grade',
    art:'<svg width="100" height="50" viewBox="-6 0 112 50">' +
      '          <line x1="-6" y1="32" x2="10" y2="32" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="90" y1="32" x2="106" y2="32" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-2" y="29" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <text x="96" y="29" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <polygon points="6,14 50,2 94,14" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <rect x="10" y="14" width="80" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <line x1="10" y1="34" x2="90" y2="34" stroke="#222" stroke-width="2" stroke-dasharray="4 2"/>' +
      '          <text x="50" y="46" text-anchor="middle" font-size="9" fill="#222" font-weight="700">S</text>' +
      '        </svg>' },
  { key:'slabCrawl', label:'Slab &amp;<br>Crawlspace',
    art:'<svg width="100" height="48" viewBox="-6 0 112 48">' +
      '          <line x1="-6" y1="32" x2="10" y2="32" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="90" y1="32" x2="106" y2="32" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-2" y="29" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <text x="96" y="29" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <polygon points="6,14 50,2 94,14" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <rect x="10" y="14" width="80" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <line x1="10" y1="34" x2="50" y2="34" stroke="#222" stroke-width="2" stroke-dasharray="4 2"/>' +
      '          <text x="30" y="44" text-anchor="middle" font-size="9" fill="#222" font-weight="700">S</text>' +
      '          <line x1="50" y1="32" x2="50" y2="41" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="90" y1="32" x2="90" y2="41" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="50" y1="41" x2="90" y2="41" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <text x="70" y="39" text-anchor="middle" font-size="9" fill="#222" font-weight="700">C</text>' +
      '        </svg>' },
  { key:'crawlspace', label:'Full Crawlspace',
    art:'<svg width="100" height="48" viewBox="-6 0 112 48">' +
      '          <line x1="-6" y1="32" x2="10" y2="32" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="90" y1="32" x2="106" y2="32" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-2" y="29" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <text x="96" y="29" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <polygon points="6,14 50,2 94,14" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <rect x="10" y="14" width="80" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <line x1="10" y1="32" x2="10" y2="41" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="90" y1="32" x2="90" y2="41" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="10" y1="41" x2="90" y2="41" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <text x="50" y="39" text-anchor="middle" font-size="9" fill="#222" font-weight="700">FC</text>' +
      '        </svg>' },
  { key:'partialCombo', label:'Crawlspace<br>&amp; Basement',
    art:'<svg width="100" height="52" viewBox="-6 0 112 52">' +
      '          <line x1="-6" y1="28" x2="10" y2="28" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="90" y1="28" x2="106" y2="28" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-2" y="25" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <text x="96" y="25" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <polygon points="6,10 50,0 94,10" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <rect x="10" y="10" width="80" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <!-- LEFT: C 9px -->' +
      '          <line x1="10" y1="28" x2="10" y2="37" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="50" y1="28" x2="50" y2="37" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="10" y1="37" x2="50" y2="37" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <text x="30" y="35" text-anchor="middle" font-size="9" fill="#222" font-weight="700">C</text>' +
      '          <!-- RIGHT: B 18px -->' +
      '          <line x1="50" y1="28" x2="50" y2="46" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="90" y1="28" x2="90" y2="46" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="50" y1="46" x2="90" y2="46" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <text x="70" y="41" text-anchor="middle" font-size="9" fill="#222" font-weight="700">B</text>' +
      '        </svg>' },
  { key:'fullBasement', label:'Full Basement',
    art:'<svg width="100" height="54" viewBox="-6 0 112 54">' +
      '          <line x1="-6" y1="30" x2="10" y2="30" stroke="#222" stroke-width="2.5"/>' +
      '          <line x1="90" y1="30" x2="106" y2="30" stroke="#222" stroke-width="2.5"/>' +
      '          <text x="-2" y="27" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <text x="96" y="27" font-size="10" fill="#222" font-weight="700">G</text>' +
      '          <polygon points="6,12 50,0 94,12" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <rect x="10" y="12" width="80" height="18" fill="#fff" stroke="#222" stroke-width="2"/>' +
      '          <line x1="10" y1="30" x2="10" y2="48" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="90" y1="30" x2="90" y2="48" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <line x1="10" y1="48" x2="90" y2="48" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>' +
      '          <text x="50" y="43" text-anchor="middle" font-size="9" fill="#222" font-weight="700">FB</text>' +
      '        </svg>' },
];

// Values are v1's stored KEYS, not prose — an existing record round-trips.
var CONSTRUCTION_TYPES = [
  { v: 'vinyl',      t: 'Wood-Framed with Vinyl Siding' },
  { v: 'composite',  t: 'Wood-Framed with Composite Siding' },
  { v: 'brickStone', t: 'Wood-Framed with Brick/Stone Veneer Siding' },
  { v: 'mixed',      t: 'Wood-Framed with Mixed Siding' }
];

  // Idempotent. Safe to call on every mount of the myProperty tab.
  function mountCss(){
    if(document.getElementById(CSS_ID)) return;
    var s = document.createElement('style');
    s.id = CSS_ID;
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  window.ScopifyPropertyCards = {
    FLOOR_CARDS:        FLOOR_CARDS,
    FOUNDATION_CARDS:   FOUNDATION_CARDS,
    CONSTRUCTION_TYPES: CONSTRUCTION_TYPES,
    mountCss:           mountCss
  };
})();
