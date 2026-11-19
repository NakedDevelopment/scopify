/* ==================================================================
   Scopify · Lead magnet · Shared components
   Loaded as Babel JSX. Exports to window for use by steps + app.
   ================================================================== */

/* ---------- Lucide-style icons ---------- */
function Icon(props) {
  var size = props.size || 16;
  var stroke = props.stroke || 1.75;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={props.className}
      aria-hidden="true"
    >
      {props.children}
    </svg>
  );
}
function ArrowLeft(p) { return <Icon {...p}><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></Icon>; }
function ArrowRight(p) { return <Icon {...p}><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></Icon>; }
function Plus(p) { return <Icon {...p}><path d="M5 12h14"/><path d="M12 5v14"/></Icon>; }
function Trash(p) { return <Icon {...p}><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></Icon>; }
function Minus(p) { return <Icon {...p}><path d="M5 12h14"/></Icon>; }
function Check(p) { return <Icon {...p}><polyline points="20 6 9 17 4 12"/></Icon>; }
function ChevronDown(p) { return <Icon {...p}><polyline points="6 9 12 15 18 9"/></Icon>; }
function ChevronRight(p) { return <Icon {...p}><polyline points="9 18 15 12 9 6"/></Icon>; }
function MapPin(p) { return <Icon {...p}><path d="M20 10c0 7-8 13-8 13s-8-6-8-13a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></Icon>; }
function Home(p) { return <Icon {...p}><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><polyline points="9 22 9 12 15 12 15 22"/></Icon>; }
function Building(p) { return <Icon {...p}><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/></Icon>; }
function Sparkles(p) { return <Icon {...p}><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.582a.5.5 0 0 1 0 .962L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></Icon>; }
function Target(p) { return <Icon {...p}><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></Icon>; }
function Hammer(p) { return <Icon {...p}><path d="m15 12-8.5 8.5a2.12 2.12 0 1 1-3-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 11.7-1.25-1.25c-.6-.6-.93-1.4-.93-2.25v-.86L16.01 4.6a5.56 5.56 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91"/></Icon>; }
function Layers(p) { return <Icon {...p}><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="M2 12a1 1 0 0 0 .58.91l8.59 3.91a2 2 0 0 0 1.66 0l8.59-3.91A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.59 3.91a2 2 0 0 0 1.66 0l8.59-3.91A1 1 0 0 0 22 17"/></Icon>; }
function Droplet(p) { return <Icon {...p}><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/></Icon>; }
function Archive(p) { return <Icon {...p}><rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></Icon>; }
function Wrench(p) { return <Icon {...p}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></Icon>; }
function DollarSign(p) { return <Icon {...p}><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></Icon>; }
function Clock(p) { return <Icon {...p}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></Icon>; }
function Shield(p) { return <Icon {...p}><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1Z"/></Icon>; }
function FileText(p) { return <Icon {...p}><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></Icon>; }
function Lock(p) { return <Icon {...p}><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></Icon>; }
function Users(p) { return <Icon {...p}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></Icon>; }
function Phone(p) { return <Icon {...p}><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></Icon>; }
function Download(p) { return <Icon {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></Icon>; }
function Share(p) { return <Icon {...p}><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></Icon>; }
function Bed(p) { return <Icon {...p}><path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/></Icon>; }
function Bath(p) { return <Icon {...p}><path d="M9 6 6.5 3.5a1.5 1.5 0 0 0-1-.5C4.683 3 4 3.683 4 4.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5h2v-2H4"/><line x1="10" y1="5" x2="8" y2="7"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="7" y1="19" x2="7" y2="21"/><line x1="17" y1="19" x2="17" y2="21"/></Icon>; }
function Sun(p) { return <Icon {...p}><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m4.93 19.07 1.41-1.41"/><path d="m17.66 6.34 1.41-1.41"/></Icon>; }
function Coffee(p) { return <Icon {...p}><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></Icon>; }
function Door(p) { return <Icon {...p}><path d="M18 20V6a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14"/><path d="M2 20h20"/><path d="M14 12v.01"/></Icon>; }
function Car(p) { return <Icon {...p}><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></Icon>; }
function Briefcase(p) { return <Icon {...p}><rect width="20" height="14" x="2" y="7" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></Icon>; }
function Trees(p) { return <Icon {...p}><path d="M10 10v.2A3 3 0 0 1 8.9 16v0H5v0h0a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z"/><path d="M7 16v6"/><path d="M13 19h6"/><path d="M14 22v-7.5a3 3 0 1 1 6 0V22"/></Icon>; }
function Heart(p) { return <Icon {...p}><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></Icon>; }
function Info(p) { return <Icon {...p}><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></Icon>; }

/* ---------- Logo mark ---------- */
/* ---------- Logo mark ---------- */
function ScopifyLockup(props) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 64" fill="none" style={props.style} aria-label="Scopify">
      <rect width="64" height="64" rx="14" fill="#094427"/>
      <path d="M17 50 V29 L32 15 L47 29 V33 H37 A3 3 0 0 0 37 39 H47 V50 H26 V44 H39 V39" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      
      
      <text x="80" y="46" fontFamily="'EB Garamond', Georgia, serif" fontWeight="600" fontSize="44" fill="#094427" letterSpacing="-0.5">Scopify</text>
    </svg>
  );
}
function ScopifyMark(props) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" style={props.style} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#094427"/>
      <path d="M17 50 V29 L32 15 L47 29 V33 H37 A3 3 0 0 0 37 39 H47 V50 H26 V44 H39 V39" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      
      
    </svg>
  );
}

/* ---------- White-label co-brand bar (the architect's uploaded logo) ----------
   Renders the architect's logo as a content-level brand. Scopify stays in the
   app chrome (top-left); this is the firm's mark above the workspace. */
function WLBrandBar(props) {
  var wl = window.SCOPIFY_WL;
  if (!wl) return null;
  var variant = props.variant || "bar"; // "bar" | "center" | "plain"
  var logoSrc = (window.__resources && wl.logoResourceId && window.__resources[wl.logoResourceId]) || wl.logo;
  var content = logoSrc
    ? <img className="wl-brand-logo" src={logoSrc} alt={wl.firm}/>
    : <span className="wl-brand-word" style={{ color: wl.accent }}>{wl.firm}</span>;
  return (
    <div className={"wl-brandbar " + variant}>
      {content}
      {variant === "plain" ? null : <span className="wl-brand-tag">Your project, prepared for {wl.firm}</span>}
    </div>
  );
}

/* ---------- Button ---------- */
function Btn(props) {
  var variant = props.variant || "primary";
  var size = props.size || "md";
  var cls = "btn btn-" + variant;
  if (size === "sm") cls += " btn-sm";
  if (size === "xl") cls += " btn-xl";
  if (props.className) cls += " " + props.className;
  return (
    <button
      type={props.type || "button"}
      className={cls}
      disabled={props.disabled}
      onClick={props.onClick}
      aria-label={props["aria-label"]}
    >
      {props.iconLeft ? <span className="btn-icon-l">{props.iconLeft}</span> : null}
      {props.children}
      {props.iconRight ? <span className="btn-icon-r">{props.iconRight}</span> : null}
    </button>
  );
}

/* ---------- Counter ---------- */
function Counter(props) {
  var min = props.min == null ? 0 : props.min;
  var max = props.max == null ? 99 : props.max;
  function set(v) {
    var nv = Math.max(min, Math.min(max, v));
    props.onChange(nv);
  }
  return (
    <div className="counter">
      <button type="button" onClick={function(){ set(props.value - 1); }} disabled={props.value <= min} aria-label="Decrease">
        <Minus/>
      </button>
      <span className="value">{props.value}</span>
      <button type="button" onClick={function(){ set(props.value + 1); }} disabled={props.value >= max} aria-label="Increase">
        <Plus/>
      </button>
    </div>
  );
}

/* ---------- Slider ---------- */
function Slider(props) {
  var min = props.min == null ? 0 : props.min;
  var max = props.max == null ? 100 : props.max;
  var step = props.step || 1;
  var pct = ((props.value - min) / (max - min)) * 100;
  return (
    <div className="slider-block">
      <div className="slider-head">
        <span className="lbl">{props.label}</span>
        <span className="val">{props.valueLabel || props.value}</span>
      </div>
      <div className="slider-rail-wrap slider" style={{ position: 'relative' }}>
        <div className="slider-rail">
          <div className="slider-fill" style={{ width: pct + "%" }}/>
          <div className="slider-thumb" style={{ left: pct + "%" }}/>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={props.value}
          onChange={function(e){ props.onChange(parseInt(e.target.value, 10)); }}
          aria-label={props.label}
        />
      </div>
      {props.ticks ? (
        <div className="slider-ticks">
          {props.ticks.map(function(t, i){ return <span key={i}>{t}</span>; })}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Chip / chip-toggle ---------- */
function Chip(props) {
  var cls = "chip";
  if (props.selected) cls += " selected";
  return (
    <button type="button" className={cls} onClick={props.onClick}>
      {props.selected ? <Check stroke="2.5"/> : null}
      {props.children}
    </button>
  );
}

/* ---------- Tile (visual select card) ---------- */
function Tile(props) {
  var cls = "tile";
  if (props.selected) cls += " selected";
  if (props.className) cls += " " + props.className;
  return (
    <button type="button" className={cls} onClick={props.onClick} aria-pressed={props.selected ? "true" : "false"}>
      {props.diagram ? <div className="tile-diagram">{props.diagram}</div> : null}
      <div>
        <p className="tile-title">{props.title}</p>
        {props.sub ? <p className="tile-sub">{props.sub}</p> : null}
      </div>
    </button>
  );
}

/* ---------- CheckRow ---------- */
function CheckRow(props) {
  var cls = "checkrow";
  if (props.checked) cls += " checked";
  return (
    <div className={cls} onClick={props.onChange} role="checkbox" aria-checked={props.checked ? "true" : "false"} tabIndex="0">
      <span className="box"><Check stroke="3"/></span>
      <div>
        <div className="label">{props.label}</div>
        {props.sub ? <div className="sub">{props.sub}</div> : null}
      </div>
    </div>
  );
}

/* ---------- Segmented ---------- */
function Segmented(props) {
  return (
    <div className="segmented">
      {props.options.map(function(opt){
        var cls = props.value === opt.value ? "active" : "";
        return (
          <button
            key={opt.value}
            type="button"
            className={cls}
            onClick={function(){ props.onChange(opt.value); }}
          >{opt.label}</button>
        );
      })}
    </div>
  );
}

/* ---------- Accordion ---------- */
function Accordion(props) {
  return (
    <div className={"accordion-item " + (props.open ? "open" : "")}>
      <button type="button" className="accordion-trigger" onClick={props.onToggle}>
        <span className="accordion-icon">{props.icon}</span>
        <span className="accordion-title">
          <span className="t">{props.title}</span>
          {props.sub ? <span className="s">{props.sub}</span> : null}
        </span>
        {props.count > 0 ? (
          <span className="accordion-meta"><span className="pill">{props.count}</span> added</span>
        ) : null}
        <span className="accordion-chev"><ChevronDown/></span>
      </button>
      {props.open ? <div className="accordion-body">{props.children}</div> : null}
    </div>
  );
}

/* ---------- Progress bar / stepper chrome ---------- */
function ProgressDots(props) {
  return (
    <div className="stepper">
      {props.steps.map(function(s, i){
        var cls = "stepper-item";
        if (i < props.current) cls += " done";
        if (i === props.current) cls += " active";
        return (
          <React.Fragment key={i}>
            <span className={cls}>
              <span className="stepper-dot"/>
              {s}
            </span>
            {i < props.steps.length - 1 ? <span className="stepper-sep"/> : null}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function ProgressBar(props) {
  var pct = Math.round((props.current / Math.max(1, props.total - 1)) * 100);
  return (
    <div className="progress-bar" aria-label="Progress">
      <div className="progress-bar-fill" style={{ width: pct + "%" }}/>
    </div>
  );
}

/* ---------- Format helpers ---------- */
function fmtUSD(n) {
  if (n == null) return "—";
  return "$" + Math.round(n).toLocaleString("en-US");
}
function fmtRange(lo, hi) {
  return fmtUSD(lo) + "–" + fmtUSD(hi);
}

Object.assign(window, {
  Icon: Icon,
  ArrowLeft: ArrowLeft, ArrowRight: ArrowRight,
  Plus: Plus, Minus: Minus, Check: Check, Trash: Trash,
  ChevronDown: ChevronDown, ChevronRight: ChevronRight,
  MapPin: MapPin, Home: Home, Building: Building,
  Sparkles: Sparkles, Target: Target, Hammer: Hammer,
  Layers: Layers, Droplet: Droplet, Archive: Archive, Wrench: Wrench,
  DollarSign: DollarSign, Clock: Clock, Shield: Shield, FileText: FileText, Lock: Lock,
  Users: Users, Phone: Phone, Download: Download, Share: Share,
  Bed: Bed, Bath: Bath, Sun: Sun, Coffee: Coffee, Door: Door, Car: Car,
  Briefcase: Briefcase, Trees: Trees, Heart: Heart, Info: Info,
  ScopifyLockup: ScopifyLockup, ScopifyMark: ScopifyMark, WLBrandBar: WLBrandBar,
  Btn: Btn, Counter: Counter, Slider: Slider, Chip: Chip,
  Tile: Tile, CheckRow: CheckRow, Segmented: Segmented,
  Accordion: Accordion, ProgressDots: ProgressDots, ProgressBar: ProgressBar,
  fmtUSD: fmtUSD, fmtRange: fmtRange
});
