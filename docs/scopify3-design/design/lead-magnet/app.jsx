/* ==================================================================
   Scopify · Calculator · App shell + cost engine (Scopify3 scope)
     renovation = rate × 0.40 × intensity × finish × builtIn × cci × sf [+ stack]
     addition   = rate × finish × foundation × builtIn × cci × sf
     + room upgrades (flat, × cci) folded into the room's line
     direct  = Σ renovations + additions + whole-house upgrades
     premium = round(direct × 0.80 × 0.175) ; grand = direct + premium
   Scopify3 shows the number ("Show me the number"); SHOW_COST = true.
   ================================================================== */
var SHOW_COST = true;

var STEPS = [
  { id: "welcome",  label: "Welcome",     chrome: false },
  { id: "home",     label: "Home",        chrome: true },
  { id: "goals",    label: "Goals",       chrome: true },
  { id: "reno",     label: "Renovations", chrome: true },
  { id: "add",      label: "Additions",   chrome: true },
  { id: "upgrades", label: "Whole house", chrome: true },
  { id: "contact",  label: "Your number", chrome: true },
  { id: "gen",      label: "Generating",  chrome: false },
  { id: "results",  label: "Scope",       chrome: false }
];

var DEFAULT_DATA = {
  firstName: "", lastName: "", email: "", phone: "", zip: "",
  bedrooms: 3, bathsFull: 2, bathsHalf: 1, homeType: "", foundation: "",
  goalTags: [],
  spaces: [],   // { uid, roomId, mode, floor, intensity?, finish, builtIn, roomUpgrades[], note }
  upgrades: []  // { uid, id, qty, floor, note }
};
var STORAGE_KEY = "scopify-calc-v4";
var BARE_COST_RATIO = 0.80, PREMIUM_ADDONS_RATE = 0.175, STACK_ALLOWANCE = 4000, DELAY_RATE = 0.005;

/* ---------- Neighborhood cost index (CCI) ----------
   Production resolves this per ZIP from get-multiplier.js (a full
   range table, values ~0.67–1.30). Never defaulted server-side: a
   missing index is a 422, because 1.0 is a legitimate real index and
   a fallback would be indistinguishable from an answer.
   Representative ranges below stand in until the feed is wired. */
function cciForZip(zip) {
  if (!zip || zip.length !== 5) return null;
  var n = parseInt(zip, 10);
  if (isNaN(n)) return null;
  if (n >= 6000  && n <= 6999)  return 1.18;  // CT
  if (n >= 10000 && n <= 11999) return 1.30;  // NYC metro
  if (n >= 14000 && n <= 14520) return 0.82;  // Upstate NY
  if (n >= 20000 && n <= 22999) return 1.06;  // DC / N. VA
  if (n >= 24000 && n <= 24199) return 0.67;  // SW VA
  if (n >= 30000 && n <= 31999) return 0.91;  // GA
  if (n >= 33000 && n <= 34999) return 0.95;  // FL
  if (n >= 40000 && n <= 40099) return 0.75;  // KY
  if (n >= 48000 && n <= 49999) return 0.88;  // MI
  if (n >= 60000 && n <= 60999) return 1.08;  // Chicago
  if (n >= 78700 && n <= 78799) return 0.97;  // Austin
  if (n >= 84000 && n <= 84033) return 0.67;  // UT
  if (n >= 90000 && n <= 92899) return 1.22;  // SoCal
  if (n >= 94000 && n <= 94299) return 0.88;  // Bay Area fringe
  if (n >= 98000 && n <= 98499) return 1.12;  // Seattle
  return 1.0;
}

/* ---------- Per-item pricing ---------- */
function priceSpace(s, cci) {
  var r = roomInfo(s.roomId); if (!r) return 0;
  var M = SCOPIFY_MULTIPLIERS;
  var finish = M.finish[s.finish] != null ? M.finish[s.finish] : 1;
  var bi = s.builtIn ? BUILT_IN_MULT : 1;
  var base;
  if (s.mode === "addition") {
    var found = M.foundation[M.floorImpliesFoundation[s.floor] || "No"];
    base = r.rate * finish * found * bi * cci * r.sf;
  } else {
    var inten = M.intensity[s.intensity] != null ? M.intensity[s.intensity] : 1;
    base = r.rate * M.renovationFactor * inten * finish * bi * cci * r.sf;
    if (r.wet && s.intensity === "Full Gut / From Scratch") base += STACK_ALLOWANCE * cci;
  }
  (s.roomUpgrades || []).forEach(function(id){ var u = roomUpgradeById(id); if (u) base += u.each * cci; });
  return Math.round(base);
}
function priceUpgrade(u, cci) {
  var d = upgradeById(u.id); if (!d) return 0;
  return Math.round(d.each * Math.max(0, parseInt(u.qty, 10) || 0) * cci);
}

function computeSummary(data) {
  var cci = cciForZip(data.zip);
  var renovations = [], additions = [], upgradeLines = [];
  if (cci) {
    labelSpaces(data.spaces).forEach(function(e){
      var s = e.space;
      var row = { uid: s.uid, label: e.label, value: priceSpace(s, cci), floorLevel: s.floor || null, note: s.note || "",
        extras: (s.roomUpgrades || []).map(function(id){ var u = roomUpgradeById(id); return u ? u.name : id; }), builtIn: !!s.builtIn };
      (s.mode === "addition" ? additions : renovations).push(row);
    });
    (data.upgrades || []).forEach(function(u){
      var d = upgradeById(u.id);
      upgradeLines.push({ uid: u.uid, label: d ? d.name : u.id, value: priceUpgrade(u, cci), floorLevel: u.floor || null, qty: u.qty, note: u.note || "" });
    });
  }
  function sum(l){ return l.reduce(function(t, i){ return t + (i.value || 0); }, 0); }
  var direct = sum(renovations) + sum(additions) + sum(upgradeLines);
  var premium = Math.round(direct * BARE_COST_RATIO * PREMIUM_ADDONS_RATE);
  var grand = direct + premium;
  var total = renovations.length + additions.length + upgradeLines.length;
  var refinishOnly = additions.length === 0 && renovations.length > 0 &&
    (data.spaces || []).every(function(s){ return s.mode !== "renovation" || s.intensity === "Replace / Refinish Only"; });
  var homeLabel = "—";
  if (data.homeType) {
    var L = { "1story": "1 story", "1.5story": "1½ story", "2story": "2 story", "2.5story": "2½ story", "split": "Split-level", "ranch": "Raised ranch" };
    homeLabel = (L[data.homeType] || data.homeType) + " · " + data.bedrooms + "bd/" + data.bathsFull + "ba";
  }
  return {
    cci: cci, renovations: renovations, additions: additions, upgradeLines: upgradeLines,
    renoCount: renovations.length, addCount: additions.length, upCount: upgradeLines.length, totalItems: total,
    directCostsTotal: direct, premiumAddOnsTotal: premium, grandTotal: grand,
    delayPerMonth: Math.round(grand * DELAY_RATE),
    designDays: total === 0 ? 0 : Math.max(7, Math.round(7 + total * 2 + additions.length * 3)),
    buildMonths: grand > 0 ? Math.max(1, Math.round(grand / 100000)) : 0,
    refinishOnly: refinishOnly, homeLabel: homeLabel
  };
}

/* ================================================================== */
function App() {
  var initial = (function(){
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        var d = Object.assign({}, DEFAULT_DATA, p.data || {});
        ["spaces", "upgrades", "goalTags"].forEach(function(k){ if (!Array.isArray(d[k])) d[k] = []; });
        var st = p.step || 0; if (STEPS[st] && STEPS[st].id === "gen") st = st + 1;
        return { step: st, data: d };
      }
    } catch (e) {}
    return { step: 0, data: DEFAULT_DATA };
  })();
  var stt = React.useState(initial); var state = stt[0], setState = stt[1];
  React.useEffect(function(){ try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch(e) {} }, [state]);

  function setData(patch) { setState(function(s){ return Object.assign({}, s, { data: Object.assign({}, s.data, patch) }); }); }
  function go(delta) {
    setState(function(s){ var n = Math.max(0, Math.min(STEPS.length - 1, s.step + delta)); return Object.assign({}, s, { step: n }); });
    requestAnimationFrame(function(){ window.scrollTo({ top: 0, behavior: "instant" }); });
  }
  function jumpTo(id) {
    var i = STEPS.findIndex(function(x){ return x.id === id; });
    setState(function(s){ return Object.assign({}, s, { step: i }); });
    window.scrollTo({ top: 0 });
  }
  function reset() { if (confirm("Start over? Your current scope will be cleared.")) { setState({ step: 0, data: DEFAULT_DATA }); window.scrollTo({ top: 0 }); } }

  var summary = computeSummary(state.data);
  var step = STEPS[state.step];
  var d = state.data;
  var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email || "");
  var phoneOk = (d.phone || "").replace(/\D/g, "").length >= 10;

  var ctaCopy = "Continue", canGo = true;
  if (step.id === "home") { ctaCopy = "Continue to goals"; canGo = d.zip.length === 5 && !!summary.cci && !!d.homeType && !!d.foundation && !!d.firstName.trim() && !!d.lastName.trim(); }
  else if (step.id === "goals") { ctaCopy = "Continue to renovations"; canGo = d.goalTags.length >= 1; }
  else if (step.id === "reno") ctaCopy = "Continue to additions";
  else if (step.id === "add") ctaCopy = "Continue to whole house";
  else if (step.id === "upgrades") { ctaCopy = "Continue"; canGo = summary.totalItems > 0 && (d.upgrades || []).every(function(u){ return !!u.floor; }); }
  else if (step.id === "contact") { ctaCopy = "Show me the number"; canGo = emailOk && phoneOk; }

  var body = null;
  if (step.id === "welcome") body = <WelcomeStep next={function(){ go(1); }}/>;
  else if (step.id === "home") body = <HomeStep data={d} set={setData} cci={summary.cci}/>;
  else if (step.id === "goals") body = <GoalsStep data={d} set={setData}/>;
  else if (step.id === "reno") body = <ScopeStep data={d} set={setData} mode="renovation"/>;
  else if (step.id === "add") body = <ScopeStep data={d} set={setData} mode="addition"/>;
  else if (step.id === "upgrades") body = <UpgradesStep data={d} set={setData}/>;
  else if (step.id === "contact") body = <ContactStep data={d} set={setData} summary={summary} emailOk={emailOk} phoneOk={phoneOk}/>;
  else if (step.id === "gen") return <GeneratingStep data={d} summary={summary} done={function(){ go(1); }}/>;
  else if (step.id === "results") body = <ResultsStep data={d} summary={summary} changeScope={function(){ jumpTo("reno"); }}/>;

  var chromeSteps = STEPS.filter(function(s){ return s.chrome; });
  var chromeIdx = chromeSteps.findIndex(function(s){ return s.id === step.id; });
  var stepperLabels = chromeSteps.map(function(s){ return s.label; });

  if (step.id === "welcome") {
    return (
      <div className="app">
        <header className="appbar">
          <div className="appbar-inner">
            <div className="appbar-logo"><ScopifyLockup style={{ height: 28 }}/></div>
            <div className="appbar-center"/>
            <div className="appbar-right">
              <a href="#" className="exit-link" onClick={function(e){ e.preventDefault(); alert('Sign in with your email + last 4 digits of your phone.'); }}>
                Already have an outline? <span style={{ color: "var(--forest)", fontWeight: 600 }}>Sign in</span>
              </a>
            </div>
          </div>
        </header>
        <main style={{ minHeight: "calc(100vh - 64px)" }}>{body}</main>
      </div>
    );
  }

  if (step.id === "results") {
    return (
      <div className="app">
        <header className="appbar">
          <div className="appbar-inner">
            <div className="appbar-logo"><ScopifyLockup style={{ height: 28 }}/></div>
            <div className="appbar-center">
              <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>Project outline &middot; {((d.firstName || "") + " " + (d.lastName || "")).trim() || "Unnamed scope"}</span>
            </div>
            <div className="appbar-right">
              <a href="#" className="exit-link" onClick={function(e){ e.preventDefault(); reset(); }}>Start over</a>
            </div>
          </div>
        </header>
        <main className="main"><div className="main-inner">{body}</div></main>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="appbar">
        <div className="appbar-inner">
          <div className="appbar-logo"><ScopifyLockup style={{ height: 28 }}/></div>
          <div className="appbar-center"><ProgressDots steps={stepperLabels} current={chromeIdx}/></div>
          <div className="appbar-right">
            <a href="#" className="exit-link" onClick={function(e){ e.preventDefault(); reset(); }}>Save &amp; exit</a>
          </div>
        </div>
      </header>

      <main className="main">
        <div className="main-inner">
          <div style={{ marginBottom: 22 }}><ProgressBar current={chromeIdx} total={chromeSteps.length}/></div>
          {body}
        </div>
      </main>

      <footer className="actionbar">
        <div className="actionbar-inner">
          <Btn variant="ghost" iconLeft={<ArrowLeft/>} onClick={function(){ go(-1); }}>Back</Btn>
          <div className="actionbar-meta">
            <span className="step-count">Step {chromeIdx + 1}</span> of {chromeSteps.length}
            {summary.totalItems > 0 ? (
              <span style={{ marginLeft: 12, color: "var(--teal)", fontWeight: 600 }} className="tabular">
                &middot; {summary.totalItems} {summary.totalItems === 1 ? "line item" : "line items"}
                {SHOW_COST && summary.grandTotal > 0 ? " · " + fmtUSD(summary.grandTotal) : ""}
              </span>
            ) : null}
          </div>
          <Btn variant="primary" disabled={!canGo} iconRight={<ArrowRight/>} onClick={function(){ go(1); }}>
            <span dangerouslySetInnerHTML={{ __html: ctaCopy }}/>
          </Btn>
        </div>
      </footer>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App/>);
