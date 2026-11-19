/* ==================================================================
   Scopify · Estimator · Step components
   Scope input matches the production contract (spaces[] / upgrades[]).
   ================================================================== */

function uid(p) { return p + Math.random().toString(36).slice(2, 8); }

/* ============================== Welcome ============================== */
function WelcomeStep(props) {
  var wl = window.SCOPIFY_WL;
  return (
    <div className="welcome">
      <div className="welcome-photo">
        <span className="badge"><span className="dot"/>Free · ~10 minutes</span>
        <span className="tag">&ldquo;{wl && wl.tagline ? wl.tagline : "A real number before the first call."}&rdquo;</span>
        <image-slot id="welcome-hero" shape="rect" placeholder="Drop your own — or use this"
          src={(window.__resources && window.__resources.heroImg) || "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1400&q=80&auto=format&fit=crop"}></image-slot>
      </div>
      <div className="welcome-content">
        <span className="eyebrow">{wl ? wl.firm + " · Cost estimator" : "Project outline · Beta"}</span>
        <h1 className="welcome-h1">No drawings<span className="em">?</span><br/>No problem<span className="em">.</span></h1>
        <p className="welcome-h2">
          {wl
            ? <span>Build a clear project outline in about 10 minutes &mdash; then send it straight to {wl.firm}.</span>
            : "Build a clear, room-by-room project outline in about 10 minutes — before hiring an architect or contractor."}
        </p>
        <ul className="welcome-bullets">
          <li><span className="ic"><MapPin size={13}/></span>Priced to your ZIP code &mdash; anywhere in the U.S.</li>
          <li><span className="ic"><Phone size={13}/></span>No phone calls. No consultations. No commitment.</li>
          <li><span className="ic"><FileText size={13}/></span>{wl ? <span>A Qualified Project Outline sent straight to {wl.firm}</span> : "A Qualified Project Outline you can send to a pre-screened architect"}</li>
          <li><span className="ic"><Lock size={13}/></span>Your details stay yours until you say otherwise</li>
        </ul>
        <Btn variant="primary" size="xl" onClick={props.next} iconRight={<ArrowRight/>}>Start my project</Btn>
        <div className="welcome-meta">
          <span><Clock size={13}/>&nbsp; About 10 minutes</span>
          <span className="sep"/>
          {wl
            ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>Powered by
                <svg viewBox="0 0 280 64" style={{ height: 13, width: "auto" }} fill="none" aria-label="Scopify"><rect width="64" height="64" rx="14" fill="#094427"/><path d="M17 50 V29 L32 15 L47 29 V33 H37 A3 3 0 0 0 37 39 H47 V50 H26 V44 H39 V39" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><text x="80" y="46" fontFamily="'EB Garamond', Georgia, serif" fontWeight="600" fontSize="44" fill="#094427" letterSpacing="-0.5">Scopify</text></svg>
              </span>
            : <span><Shield size={13}/>&nbsp; Pre-screened architects</span>}
        </div>
      </div>
    </div>
  );
}

/* ============================== Step 1 · Home ============================== */
var HOME_TYPES = [
  { id: "1story",   title: "1 story",      sub: "Single level" },
  { id: "1.5story", title: "1½ story",     sub: "Habitable half-story" },
  { id: "2story",   title: "2 story",      sub: "Two full floors" },
  { id: "2.5story", title: "2½ story",     sub: "Two floors + half" },
  { id: "split",    title: "Split-level",  sub: "Stepped floors" },
  { id: "ranch",    title: "Raised ranch", sub: "Single level over basement" }
];
var FOUNDATIONS = [
  { id: "slab",           title: "Slab on grade",     sub: "Concrete slab, no basement" },
  { id: "slab-crawl",     title: "Slab + crawlspace", sub: "Partial slab, partial crawl" },
  { id: "full-crawl",     title: "Full crawlspace",   sub: "Crawl below entire footprint" },
  { id: "crawl-basement", title: "Crawl + basement",  sub: "Mix of crawl and basement" },
  { id: "full-basement",  title: "Full basement",     sub: "Basement below entire footprint" }
];

function HomeStep(props) {
  var d = props.data, set = props.set;
  function patch(k, v) { var o = {}; o[k] = v; set(o); }
  var zipDone = d.zip && d.zip.length === 5;

  return (
    <div>
      <span className="eyebrow">Step 1 of 6 · Your home</span>
      <h1 className="step-h1">Tell us about your home.</h1>
      <p className="step-lede">The basics that drive cost &mdash; ZIP code, size, and structure. Most homeowners don&rsquo;t know the technical details. That&rsquo;s fine. Pick what looks closest.</p>

      <div className="field">
        <label className="field-label">Your name <span className="opt">As property owner · required</span></label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <input className="input" type="text" placeholder="First name" value={d.firstName} onChange={function(e){ patch("firstName", e.target.value); }}/>
          <input className="input" type="text" placeholder="Last name" value={d.lastName} onChange={function(e){ patch("lastName", e.target.value); }}/>
        </div>
        <p className="field-help">We use your full name on the outline your architect receives.</p>
      </div>

      <div className="field">
        <label className="field-label">ZIP code</label>
        <div className="input-wrap" style={{ maxWidth: 220 }}>
          <span className="input-icon"><MapPin/></span>
          <input className="input with-prefix zip-input" type="text" inputMode="numeric" maxLength="5" placeholder="12345"
            value={d.zip} onChange={function(e){ patch("zip", e.target.value.replace(/[^0-9]/g, "").slice(0, 5)); }}/>
        </div>
        {zipDone && props.cci ? (
          <p className="field-help" style={{ color: "var(--teal-deep)", fontWeight: 600 }}>
            <Check size={12} stroke="3"/> Neighborhood cost index found for {d.zip}. Every line item is priced against it.
          </p>
        ) : zipDone ? (
          <p className="field-help" style={{ color: "var(--error)", fontWeight: 600 }}>We don&rsquo;t have a cost index for that ZIP yet. Check the digits, or contact us.</p>
        ) : (
          <p className="field-help">We price every line item against local labor and material costs.</p>
        )}
      </div>

      <div className="field">
        <label className="field-label">Rooms today</label>
        <div className="card" style={{ padding: "8px 18px" }}>
          <div className="counter-row">
            <div><div className="lbl">Bedrooms</div><div className="sub">How many today &mdash; not what you&rsquo;re planning.</div></div>
            <Counter value={d.bedrooms} min={0} max={12} onChange={function(v){ patch("bedrooms", v); }}/>
          </div>
          <div className="counter-row">
            <div><div className="lbl">Full bathrooms</div><div className="sub">Tub or shower, sink, and toilet.</div></div>
            <Counter value={d.bathsFull} min={0} max={10} onChange={function(v){ patch("bathsFull", v); }}/>
          </div>
          <div className="counter-row">
            <div><div className="lbl">Half bathrooms</div><div className="sub">Sink and toilet only.</div></div>
            <Counter value={d.bathsHalf} min={0} max={10} onChange={function(v){ patch("bathsHalf", v); }}/>
          </div>
        </div>
      </div>

      <div className="field">
        <label className="field-label">Floor configuration <span className="opt">Pick the closest match</span></label>
        <div className="tile-grid cols-3">
          {HOME_TYPES.map(function(t){
            return <Tile key={t.id} selected={d.homeType === t.id} onClick={function(){ patch("homeType", t.id); }} diagram={<HouseDiagram type={t.id}/>} title={t.title} sub={t.sub}/>;
          })}
        </div>
      </div>

      <div className="field">
        <label className="field-label">Foundation type <span className="opt">Closest match</span></label>
        <div className="tile-grid cols-3">
          {FOUNDATIONS.map(function(f){
            return <Tile key={f.id} selected={d.foundation === f.id} onClick={function(){ patch("foundation", f.id); }} diagram={<FoundationDiagram type={f.id}/>} title={f.title} sub={f.sub}/>;
          })}
        </div>
      </div>
    </div>
  );
}

/* ============================== Step 2 · Goals (15 chips, pick 1–6) ============================== */
function GoalsStep(props) {
  var d = props.data, sel = d.goalTags || [];
  function toggle(v) {
    if (sel.indexOf(v) >= 0) props.set({ goalTags: sel.filter(function(x){ return x !== v; }) });
    else if (sel.length < GOAL_TAG_MAX) props.set({ goalTags: sel.concat([v]) });
  }
  var full = sel.length >= GOAL_TAG_MAX;
  return (
    <div>
      <span className="eyebrow">Step 2 of 6 · Your goals</span>
      <h1 className="step-h1">What should this project <span className="em">do</span> for you?</h1>
      <p className="step-lede">Pick up to six. We use them to match you with architects who care about the same things.</p>
      <div className="goal-grid">
        {GOAL_TAGS.map(function(g){
          var on = sel.indexOf(g.v) >= 0;
          return (
            <button key={g.v} type="button" className={"goal-tile" + (on ? " on" : "")} disabled={!on && full} onClick={function(){ toggle(g.v); }} aria-pressed={on}>
              <span className="gt-box">{on ? <Check size={13} stroke="3"/> : null}</span>
              <span>{g.l}</span>
            </button>
          );
        })}
      </div>
      <p className="field-help tabular" style={{ marginTop: 14 }}>{sel.length} of {GOAL_TAG_MAX} picked{full ? " — remove one to choose another." : sel.length === 0 ? " — pick at least one." : "."}</p>
    </div>
  );
}

/* ============================== Room card ============================== */
function RoomCard(props) {
  var s = props.space, isAdd = s.mode === "addition";
  var r = roomInfo(s.roomId);
  function patch(k, v) { props.onPatch(s.uid, k, v); }
  function toggleUp(id) {
    var cur = s.roomUpgrades || [];
    patch("roomUpgrades", cur.indexOf(id) >= 0 ? cur.filter(function(x){ return x !== id; }) : cur.concat([id]));
  }
  return (
    <div className="space-card">
      <div className="space-head">
        <span className="space-title">{props.label}</span>
        {SHOW_COST && props.cost > 0 ? <span className="sf-pill tabular">{fmtUSD(props.cost)}</span> : null}
        <button type="button" className="rc-remove" onClick={function(){ props.onRemove(s.uid); }}><Trash size={13}/> Remove</button>
      </div>
      <div className="space-grid">
        <div className="config-field">
          <span className="lbl">Floor</span>
          <div className="chips tight">
            {SPACE_FLOORS.map(function(f){ return <Chip key={f} selected={s.floor === f} onClick={function(){ patch("floor", f); }}>{f}</Chip>; })}
          </div>
          {isAdd ? <div className="micro-note">{SCOPIFY_MULTIPLIERS.floorImpliesFoundation[s.floor] === "Yes" ? "New foundation required at this level." : "Sits above existing structure — no new foundation."}</div> : null}
        </div>
        {!isAdd ? (
          <div className="config-field">
            <span className="lbl">How much work</span>
            <Segmented value={s.intensity} onChange={function(v){ patch("intensity", v); }} options={INTENSITY_OPTIONS.map(function(o){ return { value: o.value, label: o.label }; })}/>
            <div className="micro-note">{(INTENSITY_OPTIONS.find(function(o){ return o.value === s.intensity; }) || {}).hint}{r && r.wet && s.intensity === "Full Gut / From Scratch" ? " · Includes a plumbing stack allowance." : ""}</div>
          </div>
        ) : null}
        <div className="config-field">
          <span className="lbl">Finish quality</span>
          <Segmented value={s.finish} onChange={function(v){ patch("finish", v); }} options={FINISH_OPTIONS}/>
        </div>
        <div className="config-field">
          <span className="lbl">Furnishings</span>
          <Segmented value={s.builtIn ? "built" : "free"} onChange={function(v){ patch("builtIn", v === "built"); }} options={[{ value: "built", label: "Built-in" }, { value: "free", label: "Free-standing" }]}/>
        </div>
      </div>
      <div className="config-field" style={{ marginTop: 16 }}>
        <span className="lbl">Room upgrades <span className="lbl-opt">· optional</span></span>
        <div className="chips tight">
          {ROOM_UPGRADES.map(function(u){ return <Chip key={u.id} selected={(s.roomUpgrades || []).indexOf(u.id) >= 0} onClick={function(){ toggleUp(u.id); }}>{u.name}</Chip>; })}
        </div>
      </div>
      <div className="config-field" style={{ marginTop: 14 }}>
        <span className="lbl">Note for your architect <span className="lbl-opt">· optional</span></span>
        <input className="input note-input" maxLength="200" placeholder="Anything unusual about this space?" value={s.note || ""} onChange={function(e){ patch("note", e.target.value); }}/>
      </div>
    </div>
  );
}

/* ============================== Steps 3 & 4 · Scope by trunk ============================== */
function ScopeStep(props) {
  var d = props.data, mode = props.mode, isAdd = mode === "addition";
  var tState = React.useState(TRUNKS[0].id); var trunkId = tState[0], setTrunkId = tState[1];
  var vState = React.useState(null); var openChip = vState[0], setOpenChip = vState[1];
  var all = d.spaces || [];
  var mine = all.filter(function(s){ return s.mode === mode; });
  var cci = cciForZip(d.zip) || 1;
  var labelled = labelSpaces(all).filter(function(e){ return e.space.mode === mode; });
  var trunk = TRUNKS.find(function(t){ return t.id === trunkId; });

  function addRoom(roomId) {
    var s = { uid: "s" + Math.random().toString(36).slice(2, 8), roomId: roomId, mode: mode, floor: "1st", finish: "Good", builtIn: false, roomUpgrades: [], note: "" };
    if (!isAdd) s.intensity = "Full Gut / From Scratch";
    props.set({ spaces: all.concat([s]) });
    setOpenChip(null);
  }
  function patchSpace(u, k, v) { props.set({ spaces: all.map(function(s){ if (s.uid !== u) return s; var n = Object.assign({}, s); n[k] = v; return n; }) }); }
  function removeSpace(u) { props.set({ spaces: all.filter(function(s){ return s.uid !== u; }) }); }
  function countRooms(ids) { return mine.filter(function(s){ return ids.indexOf(s.roomId) >= 0; }).length; }
  function chipRooms(c) { return c.variants ? c.variants.map(function(v){ return v.room; }) : [c.room]; }

  var rows = [];
  trunk.chips.forEach(function(c){ var key = c.row || ""; var row = rows.find(function(r){ return r.key === key; }); if (!row) { row = { key: key, chips: [] }; rows.push(row); } row.chips.push(c); });

  return (
    <div>
      <span className="eyebrow">{isAdd ? "Step 4 of 6 · Additions" : "Step 3 of 6 · Renovations"}</span>
      <h1 className="step-h1">{isAdd ? "What are you adding?" : "What’s changing in the home you have?"}</h1>
      <p className="step-lede">{isAdd ? "Brand-new rooms built onto — or above — your house. Tap the rooms you have in mind." : "Rooms that already exist and are being reworked. Tap the ones you recognise — add the same room more than once if you need to."}</p>

      <div className="tabs">
        {TRUNKS.map(function(t){
          var n = mine.filter(function(s){ var r = roomInfo(s.roomId); return r && r.trunk === t.id; }).length;
          return (
            <button key={t.id} type="button" className={"tab" + (t.id === trunkId ? " active" : "")} onClick={function(){ setTrunkId(t.id); setOpenChip(null); }}>
              {t.label}{n > 0 ? <span className="count">{n}</span> : null}
            </button>
          );
        })}
      </div>

      {rows.map(function(row){
        return (
          <div key={row.key || "all"}>
            {row.key ? <div className="row-label">{row.key}</div> : null}
            <div className="room-picker">
              {row.chips.map(function(c){
                var n = countRooms(chipRooms(c));
                var open = openChip === c.label;
                return (
                  <button type="button" key={c.label} className={"room-chip" + (open ? " open" : "")} aria-expanded={c.variants ? open : undefined}
                    onClick={function(){ if (c.variants) setOpenChip(open ? null : c.label); else addRoom(c.room); }}>
                    {c.variants ? <ChevronDown size={13}/> : <Plus size={13}/>}
                    <span>{c.label}</span>
                    {n > 0 ? <span className="rc-count tabular">{n}</span> : null}
                  </button>
                );
              })}
            </div>
            {row.chips.filter(function(c){ return c.variants && openChip === c.label; }).map(function(c){
              return (
                <div className="variant-row" key={c.label + "-v"}>
                  <span className="vr-label">Which {c.label.toLowerCase()}?</span>
                  {c.variants.map(function(v){
                    return <button type="button" key={v.room} className="variant-chip" onClick={function(){ addRoom(v.room); }}><Plus size={12}/>{v.label}</button>;
                  })}
                </div>
              );
            })}
          </div>
        );
      })}

      {labelled.length === 0 ? (
        <div className="scope-empty">
          <span className="se-ic"><Home size={22}/></span>
          <div className="se-t">{isAdd ? "No additions yet" : "No rooms yet"}</div>
          <div className="se-s">{isAdd ? "This step is optional. Skip it if you’re only reworking rooms you already have." : "Pick a group above, then tap a room."}</div>
        </div>
      ) : (
        <div className="space-list">
          {labelled.map(function(e){
            return <RoomCard key={e.space.uid} space={e.space} label={e.label} cost={priceSpace(e.space, cci)} onPatch={patchSpace} onRemove={removeSpace}/>;
          })}
        </div>
      )}
    </div>
  );
}

/* ============================== Step 5 · Whole house ============================== */
function UpgradesStep(props) {
  var d = props.data, list = d.upgrades || [];
  function add(id) { props.set({ upgrades: list.concat([{ uid: "u" + Math.random().toString(36).slice(2, 8), id: id, qty: 1, floor: "", note: "" }]) }); }
  function patch(u, k, v) { props.set({ upgrades: list.map(function(x){ if (x.uid !== u) return x; var n = Object.assign({}, x); n[k] = v; return n; }) }); }
  function remove(u) { props.set({ upgrades: list.filter(function(x){ return x.uid !== u; }) }); }
  return (
    <div>
      <span className="eyebrow">Step 5 of 6 · Whole house</span>
      <h1 className="step-h1">Anything that touches the whole house?</h1>
      <p className="step-lede">Roof, siding, systems, structural work. Room-level upgrades like windows and skylights live on each room card instead.</p>
      <div className="room-picker">
        {UPGRADES.map(function(u){
          var n = list.filter(function(x){ return x.id === u.id; }).length;
          return <button type="button" key={u.id} className="room-chip" onClick={function(){ add(u.id); }}><Plus size={13}/><span>{u.name}<span className="rc-note">{u.unit}</span></span>{n > 0 ? <span className="rc-count tabular">{n}</span> : null}</button>;
        })}
      </div>
      {list.length === 0 ? (
        <div className="scope-empty"><span className="se-ic"><Wrench size={22}/></span><div className="se-t">No whole-house work</div><div className="se-s">Optional — skip it if your project stays inside the rooms you’ve scoped.</div></div>
      ) : (
        <div className="space-list">
          {list.map(function(u){
            var def = upgradeById(u.id);
            return (
              <div className="space-card" key={u.uid}>
                <div className="space-head">
                  <span className="space-title">{def ? def.name : u.id}</span>
                  {!u.floor ? <span className="sf-pill warn">Needs a location</span> : null}
                  <button type="button" className="rc-remove" onClick={function(){ remove(u.uid); }}><Trash size={13}/> Remove</button>
                </div>
                <div className="space-grid">
                  <div className="config-field">
                    <span className="lbl">Quantity <span className="lbl-opt">· {def ? def.unit : ""}</span></span>
                    <Counter value={u.qty} min={1} max={60} onChange={function(v){ patch(u.uid, "qty", v); }}/>
                  </div>
                  <div className="config-field">
                    <span className="lbl">Where</span>
                    <div className="chips tight">{UPGRADE_FLOORS.map(function(f){ return <Chip key={f} selected={u.floor === f} onClick={function(){ patch(u.uid, "floor", f); }}>{f}</Chip>; })}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================== Step 6 · Contact gate ============================== */
function ContactStep(props) {
  var d = props.data, s = props.summary;
  function patch(k, v) { var o = {}; o[k] = v; props.set(o); }
  return (
    <div>
      <span className="eyebrow">Step 6 of 6 · Your number</span>
      <h1 className="step-h1">Where should we send your outline<span className="scope-dot">?</span></h1>
      <p className="step-lede">We’ll email your Qualified Project Outline. You sign back in with this email and the last 4 digits of your phone — no password.</p>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="field">
          <label className="field-label">Email</label>
          <input className="input" type="email" placeholder="you@example.com" value={d.email} onChange={function(e){ patch("email", e.target.value.trim()); }}/>
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label className="field-label">Mobile phone <span className="opt">Last 4 digits become your sign-in</span></label>
          <input className="input tabular" type="tel" placeholder="(203) 555-0147" value={d.phone} onChange={function(e){ patch("phone", e.target.value.replace(/[^0-9()+\- ]/g, "")); }}/>
        </div>
      </div>
      <div className="ready-strip">
        <span><b className="tabular">{s.renoCount}</b> renovations</span><span><b className="tabular">{s.addCount}</b> additions</span><span><b className="tabular">{s.upCount}</b> whole-house</span><span><b className="tabular">{(d.goalTags || []).length}</b> goals</span>
      </div>
    </div>
  );
}

/* ============================== Generating ==============================
   ~9.6s on purpose: the homeowner should see the work happen. */
var GEN_PATH = "M17 50 V29 L32 15 L47 29 V33 H37 A3 3 0 0 0 37 39 H47 V50 H26 V44 H39 V39";
function GeneratingStep(props) {
  var s = props.summary, d = props.data;
  var items = [].concat(s.renovations || [], s.additions || [], s.upgradeLines || []).map(function(r){ return r.label; });
  var steps = [
    ["Reading your home", 1.2],
    ["Applying the cost index for ZIP " + d.zip, 1.3],
    ["Pricing " + s.totalItems + (s.totalItems === 1 ? " line item" : " line items"), 2.8],
    ["Adding contractor premiums", 1.4],
    ["Working out design days and build time", 1.3],
    ["Ranking architects by your goals", 1.6]
  ];
  var TOTAL = steps.reduce(function(a, x){ return a + x[1]; }, 0);
  var tState = React.useState(0); var t = tState[0], setT = tState[1];
  React.useEffect(function(){
    var start = performance.now(), raf, done;
    function tick(now){
      var e = (now - start) / 1000;
      setT(Math.min(e, TOTAL));
      if (e < TOTAL) raf = requestAnimationFrame(tick);
      else done = setTimeout(props.done, 700);
    }
    raf = requestAnimationFrame(tick);
    return function(){ cancelAnimationFrame(raf); clearTimeout(done); };
  }, []);

  var acc = 0, cur = steps.length, within = 1, starts = [];
  for (var k = 0; k < steps.length; k++) {
    starts.push(acc);
    if (cur === steps.length && t < acc + steps[k][1]) { cur = k; within = (t - acc) / steps[k][1]; }
    acc += steps[k][1];
  }
  var pct = Math.round((t / TOTAL) * 100);
  var priceFrom = starts[2], priceTo = starts[4];
  var pp = Math.max(0, Math.min(1, (t - priceFrom) / (priceTo - priceFrom)));
  var eased = 1 - Math.pow(1 - pp, 3);
  var showCost = typeof SHOW_COST === "undefined" ? true : SHOW_COST;
  var lowRun = pp >= 1 ? (s.directCostsTotal || 0) : Math.round((s.directCostsTotal || 0) * eased / 100) * 100;
  var running = pp >= 1 ? (s.grandTotal || 0) : Math.round((s.grandTotal || 0) * eased / 100) * 100;
  var currentItem = items.length ? items[Math.min(items.length - 1, Math.floor(within * items.length))] : "";

  return (
    <div className="gen-screen">
      <div className="gen-inner">
        <div className="gen-mark" aria-hidden="true">
          <span className="gm-ring"/><span className="gm-ring two"/>
          <svg viewBox="0 0 64 64" fill="none">
            <rect width="64" height="64" rx="14" fill="#094427"/>
            <path d={GEN_PATH} stroke="rgba(255,255,255,.18)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
            <path className="gm-draw" d={GEN_PATH} pathLength="100" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <h1 className="gen-h">Working out your number<span className="gen-dot">.</span></h1>

        {showCost ? (
          <div className="gen-number tabular" aria-live="polite">{pp > 0 ? <span>{fmtUSD(lowRun)}<span className="gen-sep">–</span>{fmtUSD(running)}</span> : "$—"}</div>
        ) : null}

        <div className="gen-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}>
          <div className="gen-bar-fill" style={{ width: pct + "%" }}/>
        </div>
        <div className="gen-bar-meta">
          <span>{cur < steps.length ? steps[cur][0] : "Done"}{cur === 2 && currentItem ? <span className="gen-item"> &middot; {currentItem}</span> : null}</span>
          <span className="tabular">{pct}%</span>
        </div>

        <ul className="gen-list">
          {steps.map(function(x, k){
            return <li key={k} className={k < cur ? "done" : k === cur ? "now" : ""}><span className="gl-ic">{k < cur ? <Check size={12} stroke="3"/> : null}</span>{x[0]}</li>;
          })}
        </ul>
      </div>
    </div>
  );
}

/* ============================== Results ============================== */
function ResultsStep(props) {
  var s = props.summary, d = props.data;
  var goals = d.goalTags || [];
  var pool = s.refinishOnly ? DESIGNERS : ARCHITECTS;
  var top = rankByGoals(pool, goals);
  var who = s.refinishOnly ? "interior designers" : "architects";

  function group(title, rows, icon) {
    if (!rows.length) return null;
    return (
      <div className="outline-group">
        <div className="og-h"><span className="og-ic">{icon}</span>{title}<span className="og-n tabular">{rows.length}</span></div>
        {rows.map(function(r){
          return (
            <div className="og-row" key={r.uid}>
              <span className="og-label">{r.label}{r.extras && r.extras.length ? <span className="og-note">+ {r.extras.join(", ")}</span> : null}{r.note ? <span className="og-note">{r.note}</span> : null}</span>
              <span className="og-floor">{r.floorLevel || "—"}</span>
              {SHOW_COST ? <span className="og-cost tabular">{fmtUSD(r.value)}</span> : null}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      <div className="results-hero">
        <ScopifyMark style={{ width: 56, height: 56, margin: "0 auto 22px", display: "block" }}/>
        <span className="eyebrow" style={{ justifyContent: "center", display: "inline-flex" }}>Your number · ZIP {d.zip}</span>
        <h1 className="results-h1">{fmtUSD(s.directCostsTotal)}<span className="rh-sep">–</span>{fmtUSD(s.grandTotal)}</h1>
        <p className="results-h2">Construction cost for {s.totalItems} {s.totalItems === 1 ? "line item" : "line items"}. The spread is the caliber of contractor you hire. Your architect’s design fee is separate.</p>
      </div>

      <div className="delay-callout">
        <span className="dc-ic"><Clock size={18}/></span>
        <div><b>Waiting has a cost.</b> Construction prices rise about 0.5% a month. On this project that’s roughly <b className="tabular">{fmtUSD(s.delayPerMonth)}</b> for every month you wait.</div>
      </div>

      <div className="info-card" style={{ marginTop: 16 }}>
        <div className="info-card-h"><span className="ic"><FileText/></span><span className="t">Your scope, line by line</span></div>
        {group("Renovations", s.renovations, <Hammer size={15}/>)}
        {group("Additions", s.additions, <Plus size={15}/>)}
        {group("Whole house", s.upgradeLines, <Wrench size={15}/>)}
        <div className="og-total"><span>Contractor premium add-ons</span><span className="tabular">{fmtUSD(s.premiumAddOnsTotal)}</span></div>
      </div>

      <div className="info-card" style={{ marginTop: 16 }}>
        <div className="info-card-h"><span className="ic"><Users/></span><span className="t">Your top 3 {who}</span></div>
        <p style={{ marginBottom: 14 }}>{s.refinishOnly ? "Your project is surfaces only, so we’ve matched you with interior designers rather than architects." : "Ranked by how closely their work matches the goals you picked."}</p>
        {top.map(function(a){
          return (
            <div className="architect static" key={a.id}>
              <span className="architect-avatar">{a.initials}</span>
              <span className="architect-body">
                <span className="n">{a.name}</span>
                <span className="meta"><span>{a.city}</span><span>{a.shared.length ? "Shares " + a.shared.length + " of your goals" : "Serves your area"}</span></span>
                {a.shared.length ? <span className="shared-goals">{a.shared.slice(0, 3).map(function(g){ return <span key={g}>{goalLabel(g)}</span>; })}</span> : null}
              </span>
            </div>
          );
        })}
      </div>

      <div className="results-actions">
        <Btn variant="ghost" iconLeft={<ArrowLeft/>} onClick={props.changeScope}>Change scope</Btn>
        <Btn variant="primary" size="xl" iconRight={<ArrowRight/>} onClick={function(){
          try { localStorage.setItem("scopify-qpo-v1", JSON.stringify({ data: d, summary: s, who: who, goals: goals.map(goalLabel), top: top.map(function(a){ return { id: a.id, initials: a.initials, name: a.name, city: a.city, shared: a.shared.map(goalLabel) }; }) })); } catch (e) {}
          window.location.href = "qpo.html";
        }}>See available {who}</Btn>
      </div>
      <div style={{ textAlign: "center", marginTop: 18, fontSize: 12.5, color: "var(--muted)" }}>Your outline is saved automatically and emailed to {d.email || "you"}. It stays open for 7 days.</div>
    </div>
  );
}

Object.assign(window, {
  WelcomeStep: WelcomeStep, HomeStep: HomeStep, GoalsStep: GoalsStep, ScopeStep: ScopeStep,
  UpgradesStep: UpgradesStep, ContactStep: ContactStep, GeneratingStep: GeneratingStep, ResultsStep: ResultsStep
});
