/* Prototype v2 screen renderer for fixture routes.
   View functions are the Claude Design prototype (homeowner flow, results,
   send, status, book, not now, mail). Sample project is Maria Marchetti,
   ZIP 06880, low end $384,491. No demo toolbar. */
(function (global) {
  'use strict';

  var RATES = {
    "HANGING OUT": [245, 300], "EATING": [235, 180], "PLAYING": [220, 320],
    "FOCUSING": [245, 140], "CREATING": [250, 200], "SLEEPING": [240, 180],
    "SELF-CARE": [230, 160], "BATHING": [520, 70], "CLEANING": [380, 60],
    "COOKING": [520, 220], "STORING": [260, 50], "CELLARING": [300, 60],
    "PARKING": [150, 280], "MOVING": [210, 70]
  };
  var SF = {
    "bedroom-primary": 280, "bedroom-nursery": 120, "bathroom-half": 35, "bathroom-primary": 140,
    "bathroom-guest-ensuite": 75, "laundry-closet": 25, "kitchenette": 90, "kitchen-outdoor": 120,
    "bar-wet": 40, "bar-dry": 30, "coffee-station": 20, "beverage-center": 20,
    "closet-reach-in": 20, "closet-walk-in": 70, "closet-coat": 12, "closet-linen": 10,
    "pantry-reach-in": 15, "pantry-walk-in": 50, "pantry-butler-s": 70,
    "mudroom": 90, "utility-mechanical-room": 80, "reading-nook": 50, "library": 220,
    "dinette": 110, "dining-room-formal": 220, "deck": 280, "patio": 300,
    "three-season-room": 240, "porch-open-roofed": 200, "porch-enclosed-roofed": 220,
    "carport-1-car-open-aired-roofed": 260, "porte-cochere-1-car-loading-space-1-side": 300,
    "foyer": 90, "stairs-interior": 60, "stoop-masonry": 30, "portico": 60,
    "stairs-exterior-basement": 50, "steps-to-deck": 30
  };
  var GOALS = [
    ["old-charm-character", "Old-house charm and character"],
    ["historic-preservation", "Meets my town’s historic preservation rules"],
    ["open-concept-living", "Open-concept living areas"],
    ["ample-natural-light", "Ample natural light"],
    ["built-ins-millwork", "Built-ins and custom millwork"],
    ["interior-design", "Help with finishes and interiors"],
    ["energy-efficiency", "Energy efficiency"],
    ["mobility-access", "Design that works with mobility challenges"],
    ["growing-family", "Room for a growing family"],
    ["office-study", "Dedicated office or study space"],
    ["indoor-outdoor", "Strong indoor–outdoor connection"],
    ["gathering-spaces", "Room to gather and entertain"],
    ["working-kitchen", "A kitchen that fits cooks and company"],
    ["multigenerational", "Space for parents or adult kids to live with us"],
    ["sense-of-place", "Fits its setting and neighborhood"]
  ];
  var TRUNK_SRC = [
    ["living", "Living", "HANGING OUT", [
      ["Family Room", "family-room"], ["Living Room", "living-room"], ["Den", "den"],
      ["Dining", null, [["formal", "dining-room-formal"], ["dinette", "dinette"], ["eat-in / banquette", "dining-area-eat-in"]], "EATING"],
      ["Rec Room", "rec-room", null, "PLAYING"],
      ["3-Season Room", "three-season-room"],
      ["Porch", null, [["open", "porch-open-roofed"], ["enclosed", "porch-enclosed-roofed"]]],
      ["Deck", "deck"], ["Patio", "patio"]
    ]],
    ["thinking", "Thinking", "FOCUSING", [
      ["Office / Study", null, [["office", "office"], ["study", "study"]]],
      ["Reading Nook", "reading-nook"], ["Library", "library"],
      ["Studio", null, [["general", "studio"], ["art", "art-studio"], ["music", "music-studio"], ["photo", "photography-studio"], ["recording", "recording-studio"]], "CREATING"]
    ]],
    ["sleeping", "Recharging", "SLEEPING", [
      ["Bedroom", null, [["family", "bedroom-family"], ["guest", "bedroom-guest"], ["nursery", "bedroom-nursery"], ["primary", "bedroom-primary"]]],
      ["Yoga / Meditation", "yoga-space", null, "SELF-CARE"],
      ["Home Gym", "home-gym", null, "SELF-CARE"]
    ]],
    ["bathing", "Bathing", "BATHING", [
      ["Bathroom", null, [["half", "bathroom-half"], ["full", "bathroom-full"], ["guest / ensuite", "bathroom-guest-ensuite"], ["primary", "bathroom-primary"]]],
      ["Laundry", null, [["room", "laundry-room"], ["closet", "laundry-closet"]], "CLEANING"]
    ]],
    ["cooking", "Cooking", "COOKING", [
      ["Kitchen", "kitchen"], ["Kitchenette", "kitchenette"], ["Outdoor Kitchen", "kitchen-outdoor"],
      ["Bar", null, [["wet", "bar-wet"], ["dry", "bar-dry"], ["coffee station", "coffee-station"], ["beverage center", "beverage-center"]]]
    ]],
    ["storing", "Storing / Utility", "STORING", [
      ["Closet", null, [["reach-in", "closet-reach-in"], ["walk-in", "closet-walk-in"], ["coat", "closet-coat"], ["linen", "closet-linen"]]],
      ["Pantry", null, [["reach-in", "pantry-reach-in"], ["walk-in", "pantry-walk-in"], ["butler’s", "pantry-butler-s"]]],
      ["Mudroom", "mudroom"],
      ["Wine Storage", "wine-storage", null, "CELLARING"],
      ["Car Parking", null, [["garage, finished", "garage-1-car-enclosed-finished"], ["garage, unfinished", "garage-1-car-enclosed-unfinished"], ["carport", "carport-1-car-open-aired-roofed"], ["porte cochère", "porte-cochere-1-car-loading-space-1-side"]], "PARKING"],
      ["Utility / Mechanical", "utility-mechanical-room"]
    ]],
    ["getting-around", "Getting Around", "MOVING", [
      ["Foyer", "foyer"], ["Hall / Vestibule", "hall-vestibule"], ["Stairs (interior)", "stairs-interior"],
      ["Stoop", "stoop-masonry"], ["Portico", "portico"],
      ["Stairs to basement", "stairs-exterior-basement"], ["Steps to deck", "steps-to-deck"]
    ]]
  ];
  var ROOMS = {};
  var TRUNKS = TRUNK_SRC.map(function (t) {
    var chips = t[3].map(function (c) {
      var act = c[3] || t[2];
      var chip = { l: c[0] };
      if (c[2]) {
        chip.v = c[2];
        c[2].forEach(function (v) {
          ROOMS[v[1]] = { label: c[0] + " · " + v[0], t: t[0], a: act };
        });
      } else {
        ROOMS[c[1]] = { label: c[0], t: t[0], a: act };
      }
      return chip;
    });
    return { id: t[0], label: t[1], chips: chips };
  });
  var RUP = [["ru-windows","New windows",4800],["ru-skylight","Skylight",3900],["ru-radiant","Radiant floor heat",3200],["ru-lighting","Recessed lighting",2400],["ru-ceiling","Vaulted / raised ceiling",7600]];
  var HUP = [["roof","Roof replacement","per square",950],["siding","Siding replacement","per side",7400],["hvac","HVAC system","per system",14500],["electrical","Electrical service upgrade","per panel",5200],["wall-removal","Structural wall removal","per wall",8600],["ext-doors","Exterior door replacement","per door",3100],["insulation","Insulation upgrade","per floor",4700],["solar","Solar array","per kW",3100]];
  var FINISH = {"Bargain":.66,"Good":1,"Superior":1.33};
  var INTENS = [["Full gut","Down to the studs",1],["Reconfigure","Move walls, keep bones",.66],["Refinish","Surfaces only",.33]];
  var FLOORS = ["Basement","1st","2nd","3rd/attic"];
  var ARCH = [{id:"HA",n:"Hollow Architecture",c:"Westport, CT",lead:"Dana Hollow, RA",g:["old-charm-character","built-ins-millwork","ample-natural-light","sense-of-place","historic-preservation","growing-family"]},{id:"MR",n:"Maren Reece Studio",c:"Fairfield, CT",lead:"Maren Reece, AIA",g:["open-concept-living","working-kitchen","gathering-spaces","indoor-outdoor","growing-family"]},{id:"BC",n:"Bell & Court Architects",c:"New Canaan, CT",lead:"Owen Bell, RA",g:["energy-efficiency","mobility-access","multigenerational","office-study","growing-family"]},{id:"TW",n:"Thornwood Residential",c:"Darien, CT",lead:"Ava Thorn, AIA",g:["indoor-outdoor","ample-natural-light","sense-of-place","energy-efficiency"]}];
  var HOMES = [["1story","1 story"],["1.5story","1½ story"],["2story","2 story"],["2.5story","2½ story"],["split","Split level"],["ranch","Ranch, no basement"]];
  var FOUND = [["slab","Slab"],["full-crawl","Crawlspace"],["full-basement","Full basement"],["crawl-basement","Part crawl, part basement"]];
  var ZIP_MULT = 1.12, DAYS_OPEN = 7, DAYS_USED = 2;
  var STEPS = [["home","Home"],["goals","Goals"],["renovation","Renovations"],["addition","Additions"],["whole","Whole house"],["contact","Your number"]];
  var O = { practice: { contact: "Dana Hollow, RA" }, leads: [] };
  var S, H, UI, uid = 0;

function freshS(){return {step:0,first:"",last:"",zip:"",beds:3,baths:2,home:"",found:"",goals:[],tab:{renovation:"living",addition:"living"},open:null,spaces:[],ups:[],email:"",phone:""}}
function freshH(){return {sel:[],sentTo:[],accepted:null,house:{built:"",live:"",url:""},booking:null,reschedules:0,notNow:null,notNowReason:"",pickDay:null,pickTime:null,card:{n:"",e:"",c:""},session:false,tab:"projects",comments:{},editing:null,finalIssued:false,signed:false,sig:"",joined:false,wrapped:false,feedback:null,signErr:false,draftSent:false,doneCommenting:false,disp:{},declined:false,muted:false,camOff:false,props:[]}}

function addSpace(m,r,o){var s={uid:++uid,mode:m,room:r,floor:"1st",finish:"Good",intensity:0,builtin:false,rups:[],note:""};for(var k in (o||{}))s[k]=o[k];S.spaces.push(s);return s}
function seed(){if(S.spaces.length&&S.zip)return;S=freshS();S.first="Maria";S.last="Marchetti";S.zip="06880";S.home="2story";S.found="full-basement";S.goals=["growing-family","ample-natural-light","working-kitchen"];S.email="maria@example.com";S.phone="(203) 555-0148";
 addSpace("renovation","kitchen",{builtin:true,rups:["ru-lighting"],note:"Open to the family room if possible"});addSpace("renovation","bathroom-full",{floor:"2nd"});addSpace("renovation","bedroom-primary",{floor:"2nd",intensity:1});
 addSpace("addition","family-room",{note:"Off the kitchen, facing the yard",rups:["ru-skylight"]});addSpace("addition","mudroom",{builtin:true});S.ups=[{id:"ext-doors",qty:2,floor:"1st"}];S.step=5}
function seedSent(){seed();if(!H.sentTo.length){H.sel=["HA","MR"];H.sentTo=["HA","MR"];H.house={built:"1940–1979",live:"Yes, we live there",url:""}}}
function seedAccepted(){seedSent();H.accepted="HA"}
function seedBooked(){seedAccepted();if(!H.booking)H.booking={arch:"HA",label:"Thursday, Nov 19 · 10:00 am"}}

/* ---------------- HELPERS ---------------- */

function roomBase(id){var r=ROOMS[id];var a=RATES[r.a]||[240,150];return a[0]*(SF[id]||a[1])}
function spaceCost(s){var b=roomBase(s.room)*FINISH[s.finish];if(s.mode==="renovation")b*=INTENS[s.intensity][2];else b*=(s.floor==="2nd"||s.floor==="3rd/attic")?1.0:1.18;if(s.builtin)b*=1.15;s.rups.forEach(function(u){b+=RUP.filter(function(x){return x[0]===u})[0][2]});return Math.round(b*ZIP_MULT)}
function upCost(u){var h=hup(u.id);return Math.round(h[3]*u.qty*ZIP_MULT)}
function hup(id){return HUP.filter(function(x){return x[0]===id})[0]}
function totals(){var low=0;S.spaces.forEach(function(s){low+=spaceCost(s)});S.ups.forEach(function(u){low+=upCost(u)});var prem=Math.round(low*.14);return {low:low,high:low+prem,prem:prem,n:S.spaces.length+S.ups.length}}
function $(n){return "$"+Math.round(n).toLocaleString("en-US")}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function gl(v){var g=GOALS.filter(function(x){return x[0]===v})[0];return g?g[1]:v}
function arch(id){return ARCH.filter(function(a){return a.id===id})[0]}
function ranked(){return ARCH.map(function(a){return {a:a,s:a.g.filter(function(g){return S.goals.indexOf(g)>=0})}}).sort(function(x,y){return y.s.length-x.s.length}).slice(0,3)}
function stg(id){return STAGES.filter(function(s){return s.id===id})[0]}
function leadById(id){syncL1();return O.leads.filter(function(l){return l.id===id})[0]}
function l1Stage(){if(H.signed)return "client-converted";if(H.finalIssued)return "awaiting-signature";if(H.doneCommenting)return "issuing-final-contract";if(H.draftSent)return "draft-under-review";if(H.wrapped)return "preparing-draft";if(H.booking)return "scheduled-discovery";if(H.accepted)return "scheduling-discovery";return "requested"}
function syncL1(){var l=O.leads.filter(function(x){return x.id==="L1"})[0];if(!l){l={id:"L1",rank:1};O.leads.unshift(l)}
 var t=totals(),names=S.spaces.map(function(x){return ROOMS[x.room].label.split(" · ")[0]});
 l.visible=H.sentTo.indexOf("HA")>=0&&!H.declined&&!H.notNow;l.name=(S.first||"Maria")+" "+(S.last||"Marchetti");l.zip=S.zip||"06880";l.city=l.zip==="06880"?"Westport, CT":"ZIP "+l.zip;
 l.lo=t.low||213390;l.hi=t.high||243265;l.goals=S.goals.slice();l.scope=names.slice(0,2).join(" · ")+(names.length>2?" · "+(names.length-2)+" more":"")||"Outline";
 l.stage=l1Stage();l.left={"requested":31,"scheduling-discovery":34,"preparing-draft":46,"draft-under-review":70,"issuing-final-contract":22,"awaiting-signature":34}[l.stage];if(l.left==null)l.left=null;
 l.when=H.booking?H.booking.label:null;l.email=S.email;l.phone=S.phone;
 l.comments=Object.keys(H.comments).map(function(i){return {q:CLAUSES[i][0]+": "+H.comments[i],d:H.disp[i]||null,i:+i}});return l}
function osLeads(){syncL1();return O.leads.filter(function(l){return l.id!=="L1"||l.visible})}
function demoHint(text,dest,label){return '<div class="callout info demo-hint" style="margin-top:18px"><span class="ic">'+ic("users")+'</span><div><b>Demo:</b> '+text+' <button class="link" data-act="as" data-v="'+dest+'">'+label+' →</button></div></div>'}
function last4(){return (S.phone||"").replace(/\D/g,"").slice(-4)||"0148"}
function toast(m){UI.toast=m;paintLayer();clearTimeout(toast.t);toast.t=setTimeout(function(){UI.toast=null;paintLayer()},2600)}

/* ---------------- ICONS ---------------- */
function I(p,sz){return '<svg width="'+(sz||18)+'" height="'+(sz||18)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+p+'</svg>'}
var IC={arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',back:'<path d="M19 12H5M11 18l-6-6 6-6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',check:'<path d="M5 12l5 5L20 7"/>',cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',video:'<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/>',mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',file:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',card:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',home:'<path d="M3 11l9-8 9 8v10H3z"/><path d="M9 21v-6h6v6"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',inbox:'<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5 5h14l3 7v7H2v-7z"/>',users:'<circle cx="9" cy="8" r="4"/><path d="M1 21a8 8 0 0 1 16 0M17 4a4 4 0 0 1 0 8M23 21a8 8 0 0 0-5-7.4"/>',brief:'<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',archive:'<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v13h16V8M10 12h4"/>',msg:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',pen:'<path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>',alert:'<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',trend:'<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>',list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',out:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'};
function ic(n,sz){return I(IC[n],sz)}
function logo(h,dark){return '<svg viewBox="0 0 230 48" height="'+(h||34)+'" fill="none" aria-label="Scopify"><rect width="48" height="48" rx="11" fill="#4b5842"/><path d="M12.75 37.5 V21.75 L24 11.25 L35.25 21.75 V24.75 H27.75 A2.25 2.25 0 0 0 27.75 29.25 H35.25 V37.5 H19.5 V33 H29.25 V29.25" stroke="#d6a668" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><text x="62" y="34" font-family="Inter, sans-serif" font-weight="700" font-size="30" fill="'+(dark?"#fff":"#233a2d")+'" letter-spacing="-0.8">Scopify<tspan font-size="13" dy="-14" font-weight="600">®</tspan></text></svg>'}
function mark(sz){return '<svg viewBox="0 0 64 64" width="'+sz+'" height="'+sz+'" fill="none"><rect width="64" height="64" rx="15" fill="#4b5842"/><path d="M17 50 V29 L32 15 L47 29 V33 H37 A3 3 0 0 0 37 39 H47 V50 H26 V44 H39 V39" stroke="#d6a668" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
function homeDia(t){var R='<polyline points="6,30 50,8 94,30" stroke="#233a2d" stroke-width="2" fill="none" stroke-linejoin="round"/>';function b(x,y,w,h,l,bl){return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="2" fill="'+(bl?"#f3f1ea":"#fff")+'" stroke="'+(bl?"#c8b07f":"#233a2d")+'" stroke-width="1.5" '+(bl?'stroke-dasharray="2,2"':'')+'/><text x="'+(x+w/2)+'" y="'+(y+h/2+3)+'" text-anchor="middle" font-family="Inter" font-size="8" font-weight="600" fill="'+(bl?"#7a857e":"#233a2d")+'">'+l+'</text>'}
 var e="";if(t==="1story")e=R+b(20,30,60,20,"1")+b(20,50,60,12,"B",1);else if(t==="1.5story")e=R+b(20,14,60,16,"½")+b(20,30,60,20,"1")+b(20,50,60,12,"B",1);else if(t==="2story")e=R+b(20,12,60,18,"2")+b(20,30,60,20,"1")+b(20,50,60,12,"B",1);else if(t==="2.5story")e=R+b(20,4,60,12,"½")+b(20,16,60,14,"2")+b(20,30,60,20,"1")+b(20,50,60,12,"B",1);else if(t==="split")e='<polyline points="6,32 50,12 94,32" stroke="#233a2d" stroke-width="2" fill="none"/>'+b(14,32,36,18,"1")+b(50,20,36,16,"2")+b(50,36,36,14,"1")+b(14,50,36,12,"B",1);else e=R+b(20,30,60,24,"1");
 return '<svg class="dia" viewBox="0 0 100 66">'+e+'<line x1="2" y1="62" x2="98" y2="62" stroke="#c8b07f" stroke-width="1"/></svg>'}
function foundDia(t){function b(x,y,w,h,l,bl){return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="1.5" fill="'+(bl?"#f3f1ea":"#fff")+'" stroke="'+(bl?"#c8b07f":"#233a2d")+'" stroke-width="1.5" '+(bl?'stroke-dasharray="2,2"':'')+'/><text x="'+(x+w/2)+'" y="'+(y+h/2+3)+'" text-anchor="middle" font-family="Inter" font-size="8" font-weight="600" fill="#7a857e">'+l+'</text>'}
 var e='<line x1="2" y1="22" x2="98" y2="22" stroke="#c8b07f" stroke-width="1"/>'+b(14,10,72,12,"House");if(t==="slab")e+=b(14,22,72,10,"S");else if(t==="full-crawl")e+=b(14,26,72,16,"Crawl",1);else if(t==="full-basement")e+=b(14,26,72,28,"Basement",1);else e+=b(14,26,34,14,"C",1)+b(50,26,36,26,"B",1);
 return '<svg class="dia" viewBox="0 0 100 60">'+e+'</svg>'}

function hdrHome(mid,right,prog){return '<header class="hdr"><div class="hdr-in"><button class="logo" data-go="landing" aria-label="Scopify home">'+logo(34)+'</button>'+(mid||"")+'<div class="right">'+(right||"")+'</div></div>'+(prog!=null?'<div class="prog"><span style="width:'+prog+'%"></span></div>':"")+'</header>'}
function myRight(){return H.session?'<span class="hide-m">'+esc(S.email)+'</span><button data-act="my-signout">Sign out</button>':'<button data-go="my-signin">Sign in</button>'}

/* ---------------- LANDING ---------------- */
/* Hero photos from the live Scopify site. Credit = architect firm · state (shown under the photo, as on the live site). */
var HERO=[["home-08.jpg","Walker Warner · CA"],["home-02.jpg","Feldman Architecture · CA"],["home-06.jpg","Swatt + Partners · CA"],["home-12.jpg","EYRC Architects · CA"],["home-11.jpg","FreelandBuck · CA"],["home-05.jpg","Ogrydziak Prillinger Architects · CA"],["home-01.jpg",""],["home-04.jpg",""],["home-09.jpg",""],["home-10.jpg",""]];

function heroCarousel(){var i=UI.hi||0;return '<figure class="hero-fig rv"><div class="hero-img" id="heroBand">'+HERO.map(function(h,k){return '<img class="slide'+(k===i?" on":"")+'" src="/proto-img/'+h[0]+'" alt="Home by '+esc(h[1]?h[1].split(" · ")[0]:"a Scopify architect")+'" '+(k?'loading="lazy"':'')+'>'}).join("")+'</div><div class="band-foot"><span class="credit" id="heroCredit">'+esc(HERO[i][1])+'</span><span class="dots">'+HERO.map(function(h,k){return '<button class="'+(k===i?"on":"")+'" data-act="hero" data-v="'+k+'" aria-label="Photo '+(k+1)+'"></button>'}).join("")+'</span></div></figure>'}
function setHero(k){UI.hi=(k+HERO.length)%HERO.length;var b=document.getElementById("heroBand");if(!b)return;b.querySelectorAll(".slide").forEach(function(e,j){e.classList.toggle("on",j===UI.hi)});document.querySelectorAll(".band-foot .dots button").forEach(function(e,j){e.classList.toggle("on",j===UI.hi)});var c=document.getElementById("heroCredit");if(c)c.textContent=HERO[UI.hi][1]}
function vLanding(){
 var goals=["A quiet place to work","Rooms that open up","A bathroom of your own","A place for all the gear","A way to bring the outdoors in","More room without moving","A kitchen for cooks and company","Space for parents to move in"];
 var g2=goals.concat(goals).map(function(g){return "<span>"+g+"</span>"}).join("");
 return hdrHome("",'<button data-go="my-signin"><span class="hide-m">Already have an outline?&nbsp;</span><b>Sign in</b></button><button data-go="os-signin" class="hide-m">Architects</button>')+
 '<div class="strip">RENOVATION COST ESTIMATOR · FREE · ABOUT 10 MINUTES · NO DRAWINGS REQUIRED</div>'+
 '<main><div class="wrap"><section class="hero">'+
  heroCarousel()+
  '<div><p class="eb rv" style="animation-delay:.1s;color:var(--ink)">Northern California</p>'+
  '<h1 class="rv" style="animation-delay:.18s">Tell us how you want to <span class="it">live.</span></h1>'+
  '<p class="sub rv" style="animation-delay:.3s">We’ll tell you what it costs to build and connect you with <span class="it">San Francisco</span> architects who can deliver it.</p>'+
  '<div class="rv" style="animation-delay:.42s"><button class="btn btn-d" data-act="start">Tell us how you live '+ic("arrow")+'</button></div>'+
  '<div class="meta rv" style="animation-delay:.5s"><span>Free</span><span>·</span><span>About 10 minutes</span><span>·</span><span>No drawings required</span></div></div>'+
 '</section></div>'+
 '<div class="ticker"><div class="ticker-t">'+g2+'</div></div>'+
 '<div class="wrap"><section class="lsec"><p class="eb">Why the number comes first</p><h2>Most families find out<br>what it costs <span class="it">last.</span></h2>'+
  '<div class="big-num"><div class="card"><h3>You’re asked for a budget before anyone can give you one.</h3><p>Architects and builders ask what you want to spend. Nobody has priced your project yet.</p></div><div class="card"><h3>The drawings come before the price.</h3><p>Design fees are paid before a builder prices the plans. If the bids come back too high, that money is gone.</p></div><div class="card"><h3>Online averages aren’t your house.</h3><p>Square-foot numbers don’t know your town, or what your family needs each room to do.</p></div></div></section>'+
 '<section class="lsec" style="padding-top:0"><p class="eb">How it works</p><h2>From your family’s needs<br>to <span class="it">a real construction cost.</span></h2>'+
  '<div class="hiw"><figure class="hiw-img"><img src="/proto-img/home-03.jpg" alt="A family kitchen and dining room" loading="lazy"><figcaption>Rooms your family already lives in. Priced before anyone draws a line.</figcaption></figure><div class="big-num">'+
  [["State your goals","Room to gather, more light, a home office that’s actually quiet."],["Select your rooms","Rooms you have and need to change, or rooms you need to add."],["Tell us each room’s features","Scopify sizes each room from what you put in it. No tape measure."],["See your number","A cost calibrated to your ZIP code, room by room. Then meet up to three architects."]].map(function(s,i){return '<div class="card"><div class="stepn">'+(i+1)+'</div><h3>'+s[0]+'</h3><p>'+s[1]+'</p></div>'}).join("")+'</div></div></section>'+
 '<section class="lsec" style="padding-top:0"><p class="eb">From the founder</p><p class="quote">“For thirty years I watched families pay for drawings of homes they couldn’t afford to build. Scopify gives the budget the first word, not the last.”</p><p style="margin-top:22px;font-size:16px"><b>Michael S. Sweebe, RA, AIA</b><br><span style="color:var(--muted)">Founder &amp; CEO, Scopify</span></p></section></div>'+
 '<section class="band band-photo"><h2>You know what your family needs.<br><span class="it">Find out if you’re ready to build it.</span></h2><div style="margin-top:34px"><button class="btn btn-l" data-act="start">Tell us how you live '+ic("arrow")+'</button></div><div class="trust">FREE · ABOUT 10 MINUTES · NO DRAWINGS REQUIRED</div><p style="margin-top:34px;color:rgba(255,255,255,.75)">Are you an architect? <button class="link" style="color:#fff" data-go="os-signin">Go to Scopify OS →</button></p></section>'+
 '<div class="foot"><span>Privacy Notice · Terms &amp; Conditions · hi@scopifyapp.com</span><span>© 2026 Scopify, LLC</span></div></main>'}

/* ---------------- CALCULATOR ---------------- */

function tracker(){return '<nav class="tracker">'+STEPS.map(function(s,i){return '<button class="tk '+(i===S.step?"on":i<S.step?"done":"")+'" data-act="jump" data-i="'+i+'"><i></i>'+s[1]+'</button>'}).join("")+'</nav>'}
function rail(){var t=totals();var items=S.spaces.slice(-4).map(function(s){return '<li><span>'+esc(ROOMS[s.room].label)+'</span><span>'+$(spaceCost(s))+'</span></li>'}).join("");
 return '<aside class="rail"><div class="card"><div><div class="k">Running total · ZIP '+(S.zip||"—")+'</div><div class="v '+(t.n?"":"blank")+'">'+(t.n?$(t.low):"$—")+'</div></div>'+
 (t.n?'<ul>'+items+(S.spaces.length>4?'<li><span>+ '+(S.spaces.length-4)+' more</span><span></span></li>':'')+(S.ups.length?'<li><span>Whole house · '+S.ups.length+'</span><span>'+$(S.ups.reduce(function(a,u){return a+upCost(u)},0))+'</span></li>':'')+'</ul>':'')+
 '<p class="hint">'+(t.n?"Low end, before contractor premium. Your full range comes at the end.":"Add rooms and watch your number build, line by line.")+'</p></div></aside>'}
function canStep(k){if(k==="home")return !!(S.first&&S.last&&/^\d{5}$/.test(S.zip)&&S.home&&S.found);if(k==="goals")return S.goals.length>0;if(k==="whole")return S.ups.every(function(u){return u.floor});if(k==="contact")return /\S+@\S+\.\S+/.test(S.email)&&S.phone.replace(/\D/g,"").length>=10&&totals().n>0;return true}
function stepMsg(k){return {home:"Name, ZIP, house and foundation to continue.",goals:"Pick at least one goal.",whole:"Choose a location for each item.",contact:"Email and a 10-digit mobile."}[k]||""}
function vFlow(){var key=STEPS[S.step][0],body="",can=canStep(key),eb="Step "+(S.step+1)+" of 6 · "+STEPS[S.step][1];
 if(key==="home"){
  body='<h1 class="h1">Tell us about <span class="it">your home.</span></h1><p class="lede">The basics that drive cost: ZIP code, size and structure. Most homeowners don’t know the technical details. Pick what looks closest.</p>'+
  '<div class="blk"><div class="field-l">Your name <small>As property owner · required</small></div><div class="row2"><input class="inp" data-f="first" placeholder="First" value="'+esc(S.first)+'"><input class="inp" data-f="last" placeholder="Last" value="'+esc(S.last)+'"></div><p class="help">We use your full name on the outline your architect receives.</p></div>'+
  '<div class="blk" style="max-width:280px"><div class="field-l">ZIP code</div><input class="inp num" data-f="zip" inputmode="numeric" maxlength="5" placeholder="06880" value="'+esc(S.zip)+'"><p class="help" id="zipok">'+zipMsg()+'</p></div>'+
  '<div class="blk"><div class="field-l">Rooms today</div><div class="row2" style="max-width:560px"><div class="ctr"><span>Bedrooms</span><button data-act="ctr" data-k="beds" data-d="-1" aria-label="Fewer">−</button><b class="num">'+S.beds+'</b><button data-act="ctr" data-k="beds" data-d="1" aria-label="More">+</button></div><div class="ctr"><span>Bathrooms</span><button data-act="ctr" data-k="baths" data-d="-1" aria-label="Fewer">−</button><b class="num">'+S.baths+'</b><button data-act="ctr" data-k="baths" data-d="1" aria-label="More">+</button></div></div></div>'+
  '<div class="blk"><div class="field-l">Which looks most like your house?</div><div class="tiles t5">'+HOMES.map(function(x){return '<button class="tile '+(S.home===x[0]?"on":"")+'" data-act="set" data-k="home" data-v="'+x[0]+'">'+homeDia(x[0])+x[1]+'<span class="chk"></span></button>'}).join("")+'</div></div>'+
  '<div class="blk"><div class="field-l">What’s underneath it?</div><div class="tiles t5">'+FOUND.map(function(x){return '<button class="tile '+(S.found===x[0]?"on":"")+'" data-act="set" data-k="found" data-v="'+x[0]+'">'+foundDia(x[0])+x[1]+'<span class="chk"></span></button>'}).join("")+'</div></div>';
 } else if(key==="goals"){var full=S.goals.length>=6;
  body='<h1 class="h1">What should this project <span class="it">do</span> for you?</h1><p class="lede">Pick up to six. We use them to match you with architects who care about the same things.</p>'+
  '<div class="field-l">Your goals <small class="num">'+S.goals.length+' of 6</small></div><div class="tiles t3">'+GOALS.map(function(g){var on=S.goals.indexOf(g[0])>=0;return '<button class="tile goal '+(on?"on":"")+(full&&!on?" dim":"")+'" data-act="goal" data-v="'+g[0]+'">'+g[1]+'<span class="chk"></span></button>'}).join("")+'</div>';
 } else if(key==="renovation"||key==="addition"){
  body=(key==="renovation"?'<h1 class="h1">What’s changing in the home <span class="it">you have?</span></h1><p class="lede">Rooms that already exist and are being reworked. Tap the ones you recognize. Add the same room more than once if you need to.</p>':'<h1 class="h1">What are you <span class="it">adding?</span></h1><p class="lede">Brand-new rooms built onto, or above, your house. Tap the rooms you have in mind.</p>')+roomPicker(key);
 } else if(key==="whole"){
  body='<h1 class="h1">Anything that touches the <span class="it">whole house?</span></h1><p class="lede">Roof, siding, systems, structural work. Room-level upgrades like windows and skylights live on each room card instead.</p>'+
  '<div class="chips">'+HUP.map(function(u){var on=S.ups.some(function(x){return x.id===u[0]});return '<button class="chip '+(on?"on":"")+'" data-act="hup" data-v="'+u[0]+'"><span class="pl">'+(on?"✓":"+")+'</span>'+u[1]+' <small>'+u[2]+'</small></button>'}).join("")+'</div>'+
  (S.ups.length?S.ups.map(function(u){var h=hup(u.id);return '<div class="room"><div class="room-h"><h4>'+h[1]+'</h4><span class="price">'+$(upCost(u))+'</span><button class="rm" data-act="hup" data-v="'+u.id+'">Remove</button></div><div class="room-b"><div><p class="lbl">Quantity · '+h[2]+'</p><div class="ctr" style="max-width:220px"><span>'+h[2]+'</span><button data-act="hq" data-v="'+u.id+'" data-d="-1">−</button><b class="num">'+u.qty+'</b><button data-act="hq" data-v="'+u.id+'" data-d="1">+</button></div></div><div><p class="lbl">Location · required</p><div class="mini">'+["Roof","Basement","1st","2nd","Multiple"].map(function(f){return '<button class="'+(u.floor===f?"on":"")+'" data-act="hf" data-v="'+u.id+'" data-f="'+f+'">'+f+'</button>'}).join("")+'</div></div></div></div>'}).join(""):'<div class="empty">Nothing whole-house? That’s common. Continue to your number.</div>');
 } else if(key==="contact"){
  body='<h1 class="h1">Where should we send your <span class="it">outline?</span></h1><p class="lede">We’ll email your Qualified Project Outline. You sign back in with this email and the last 4 digits of your phone. No password.</p>'+
  '<div class="card" style="max-width:640px"><div class="blk" style="margin-bottom:24px"><div class="field-l">Email</div><input class="inp" data-f="email" type="email" placeholder="maria@example.com" value="'+esc(S.email)+'"></div><div><div class="field-l">Mobile phone <small>Last 4 digits become your sign-in</small></div><input class="inp num" data-f="phone" inputmode="tel" placeholder="(203) 555-0148" value="'+esc(S.phone)+'"></div></div>'+
  (totals().n===0?'<div class="callout err" style="margin-top:18px;max-width:640px"><span class="ic">'+ic("alert")+'</span><div>Add at least one room or whole-house item to price. <button class="link" data-act="jump" data-i="2">Add rooms</button></div></div>':'')+
  '<p class="help" style="max-width:640px;margin-top:18px">By continuing you agree to the Terms. We never sell your details. Architects only see your outline when you choose to send it.</p>';
 }
 var last=S.step===STEPS.length-1;
 return hdrHome(tracker(),'<button data-go="landing">Save &amp; exit</button>',(S.step+1)/STEPS.length*100)+
 '<main class="wrap"><div class="step"><div><p class="eb">'+eb+'</p>'+body+'</div>'+rail()+'</div></main>'+
 '<div class="bbar"><div class="bbar-in">'+(S.step>0?'<button class="btn btn-g" data-act="prev">'+ic("back")+' Back</button>':'<button class="btn btn-g" data-go="landing">'+ic("back")+' Home</button>')+'<span class="msg">'+(can?"Saved as you go.":stepMsg(key))+'</span><button class="btn btn-d" data-act="next" '+(can?"":"disabled")+'>'+(last?"Show me the number":"Continue")+' '+ic("arrow")+'</button></div></div>'}
function zipMsg(){return /^\d{5}$/.test(S.zip)?'<span class="ok">Cost index found for '+S.zip+'.</span> Every line is priced to it.':'Five digits.'}
function roomPicker(mode){var tabId=S.tab[mode],trunk=TRUNKS.filter(function(t){return t.id===tabId})[0];
 var count=function(tid){return S.spaces.filter(function(s){return s.mode===mode&&ROOMS[s.room].t===tid}).length};
 var h='<div class="tabs" role="tablist">'+TRUNKS.map(function(t){var c=count(t.id);return '<button class="tab '+(t.id===tabId?"on":"")+'" data-act="tab" data-m="'+mode+'" data-v="'+t.id+'">'+t.label+(c?'<span class="bd">'+c+'</span>':"")+'</button>'}).join("")+'</div>';
 h+='<div class="chips">'+trunk.chips.map(function(c,i){var op=S.open&&S.open.m===mode&&S.open.t===tabId&&S.open.i===i;return '<button class="chip '+(op?"on":"")+'" data-act="chip" data-m="'+mode+'" data-i="'+i+'"><span class="pl">'+(c.v?(op?"–":"⌄"):"+")+'</span>'+c.l+'</button>'}).join("")+'</div>';
 if(S.open&&S.open.m===mode&&S.open.t===tabId){var c=trunk.chips[S.open.i];h+='<div class="variants"><b>Which '+c.l.toLowerCase()+'?</b>'+c.v.map(function(v){return '<button class="chip" data-act="add" data-m="'+mode+'" data-r="'+v[1]+'"><span class="pl">+</span>'+v[0]+'</button>'}).join("")+'</div>'}
 var list=S.spaces.filter(function(s){return s.mode===mode});
 h+=list.length?list.slice().reverse().map(roomCard).join(""):'<div class="empty">'+(mode==="renovation"?"No renovations yet. Tap a room above.":"Nothing to add? Skip ahead to whole-house work.")+'</div>';
 return h}
function roomCard(s){return '<div class="room"><div class="room-h"><h4>'+esc(ROOMS[s.room].label)+'</h4><span class="price">'+$(spaceCost(s))+'</span><button class="rm" data-act="rm" data-u="'+s.uid+'">Remove</button></div><div class="room-b">'+
 '<div><p class="lbl">Floor</p><div class="mini">'+FLOORS.map(function(f){return '<button class="'+(s.floor===f?"on":"")+'" data-act="sp" data-u="'+s.uid+'" data-k="floor" data-v="'+f+'">'+f+'</button>'}).join("")+'</div></div>'+
 '<div><p class="lbl">Finish quality</p><div class="seg">'+Object.keys(FINISH).map(function(f){return '<button class="'+(s.finish===f?"on":"")+'" data-act="sp" data-u="'+s.uid+'" data-k="finish" data-v="'+f+'">'+f+'</button>'}).join("")+'</div></div>'+
 (s.mode==="renovation"?'<div><p class="lbl">How much work</p><div class="seg">'+INTENS.map(function(x,i){return '<button class="'+(s.intensity===i?"on":"")+'" data-act="sp" data-u="'+s.uid+'" data-k="intensity" data-v="'+i+'">'+x[0]+'</button>'}).join("")+'</div><p class="help">'+INTENS[s.intensity][1]+'</p></div>':'')+
 '<div><p class="lbl">Furnishings</p><div class="seg"><button class="'+(s.builtin?"on":"")+'" data-act="sp" data-u="'+s.uid+'" data-k="builtin" data-v="1">Built-in</button><button class="'+(!s.builtin?"on":"")+'" data-act="sp" data-u="'+s.uid+'" data-k="builtin" data-v="0">Free-standing</button></div></div>'+
 '<div class="full"><p class="lbl">Room upgrades · optional</p><div class="mini">'+RUP.map(function(u){return '<button class="'+(s.rups.indexOf(u[0])>=0?"on":"")+'" data-act="rup" data-u="'+s.uid+'" data-v="'+u[0]+'">'+u[1]+'</button>'}).join("")+'</div></div>'+
 '<div class="full"><p class="lbl">Note for your architect · optional</p><input class="note" data-note="'+s.uid+'" maxlength="200" placeholder="Anything unusual about this space?" value="'+esc(s.note)+'"></div></div></div>'}

function vCalc(){return hdrHome("","")+'<main class="calc"><div><div class="mark" style="display:inline-block">'+mark(84)+'</div><h1>Working out <span class="it">your number.</span></h1><div class="run" id="run">$0</div><div class="bar"><span id="bar"></span></div><ul class="ticks" id="ticks">'+["Reading your home","Applying the cost index for ZIP "+S.zip,"Pricing "+totals().n+" line items","Adding contractor premium","Matching your goals to local architects","Building your outline"].map(function(t){return '<li><i></i>'+esc(t)+'</li>'}).join("")+'</ul></div></main>'}
function runCalc(){var t=totals(),dur=matchMedia("(prefers-reduced-motion: reduce)").matches?600:5200,st=performance.now(),run=document.getElementById("run"),bar=document.getElementById("bar"),li=document.querySelectorAll("#ticks li");
 (function f(now){if(document.documentElement.dataset.calcHold||UI.view!=="calc")return;var p=Math.min(1,(now-st)/dur),e=1-Math.pow(1-p,4);run.textContent=$(t.low*e);bar.style.width=(p*100)+"%";li.forEach(function(l,i){if(p>=(i+1)/li.length-.02)l.classList.add("done")});if(p<1)requestAnimationFrame(f);else setTimeout(function(){if(UI.view==="calc"){H.mail="ready";go("results")}},650)})(st)}

/* ---------------- OUTLINE (shared by results + myScopify) ---------------- */
function outlineCard(){var t=totals();var grp=function(cls,title,items){return items.length?'<div class="grp '+cls+'"><div class="gh"><span>'+title+'</span><span>'+items.length+'</span></div>'+items.join("")+'</div>':""};
 var ren=S.spaces.filter(function(s){return s.mode==="renovation"}).map(function(s){return '<div class="line"><div>'+esc(ROOMS[s.room].label)+'<small>'+s.finish+' finishes · '+INTENS[s.intensity][0]+' · '+s.floor+(s.note?' · “'+esc(s.note)+'”':'')+'</small></div><span class="price">'+$(spaceCost(s))+'</span></div>'});
 var add=S.spaces.filter(function(s){return s.mode==="addition"}).map(function(s){return '<div class="line"><div>'+esc(ROOMS[s.room].label)+'<small>'+s.finish+' finishes · '+s.floor+(s.builtin?' · Built-in':'')+(s.note?' · “'+esc(s.note)+'”':'')+'</small></div><span class="price">'+$(spaceCost(s))+'</span></div>'});
 var wh=S.ups.map(function(u){var h=hup(u.id);return '<div class="line"><div>'+h[1]+'<small>'+u.qty+' '+h[2].replace("per ","")+' · '+u.floor+'</small></div><span class="price">'+$(upCost(u))+'</span></div>'});
 return '<div class="card qpo"><div class="qpo-h"><h3>Qualified Project Outline</h3><small>Prepared for '+esc(S.first+" "+S.last)+' · ZIP '+esc(S.zip)+' · Powered by Scopify</small></div>'+grp("r","Renovations",ren)+grp("a","Additions",add)+grp("w","Whole house",wh)+'<div class="grp"><div class="line"><div>Contractor premium add-ons<small>Project management, protection, demolition logistics</small></div><span class="price">'+$(t.prem)+'</span></div></div><div class="total"><span>TOTAL CONSTRUCTION COST — LOW END</span><b>'+$(t.low)+'</b></div></div>'}
function journey(){var st=[["Outline ready",true],["Sent to architects",H.sentTo.length>0],["Accepted",!!H.accepted],["Consultation booked",!!H.booking],["Consultation held",H.wrapped],["Draft contract",H.draftSent],["Signed",H.signed]];
 var nowI=st.findIndex(function(x){return !x[1]});return '<ol class="tl">'+st.map(function(x,i){return '<li class="'+(x[1]?"done":i===nowI?"now":"")+'"><b>'+x[0]+'</b></li>'}).join("")+'</ol>'}

function vResults(){var t=totals(),delay=Math.round(t.low*.005),R=ranked();
 return hdrHome('<span class="hide-m" style="margin:0 auto;font-size:14px;color:var(--muted)">Project outline · '+esc(S.first+" "+S.last)+'</span>','<span class="tag hide-m">'+ic("check",14)+' Saved · open '+(DAYS_OPEN-DAYS_USED)+' more days</span><button data-go="my-signin" class="hide-m">myScopify</button>')+
 '<main class="wrap"><section class="res-hero"><p class="eb rv" style="justify-content:center">Your number · ZIP '+S.zip+'</p><div class="figure rv" style="animation-delay:.1s">'+$(t.low)+'<span class="dash">–</span>'+$(t.high)+'</div><p class="rv" style="animation-delay:.25s">Construction cost for '+t.n+' line item'+(t.n>1?"s":"")+'. The low end is direct construction cost. The high end adds the premium services larger contractors itemize. Your architect’s design fee is separate.</p>'+
 '<div class="stats rv" style="animation-delay:.32s;max-width:620px;margin-left:auto;margin-right:auto"><div><b>21</b><span>Design days</span></div><div><b>5</b><span>Build months</span></div><div><b>'+t.n+'</b><span>Line items</span></div></div>'+
 '<div class="callout rv" style="animation-delay:.4s;max-width:760px;margin:28px auto 0"><span class="ic">'+ic("trend")+'</span><div><b>Waiting has a cost.</b> Construction prices rise about 0.5% a month. On this project that’s roughly <b class="num">'+$(delay)+'</b> for every month you wait.</div></div></section>'+
 '<div class="res-grid"><div>'+outlineCard()+'<div class="card soft" style="margin-top:20px"><div class="card-t">'+ic("home")+' Your goals</div><div class="tags">'+S.goals.map(function(g){return "<span>"+esc(gl(g))+"</span>"}).join("")+'</div><p class="help" style="margin-top:12px">Your goals decide which architects you see. We rank them by how much they share, not by who pays the most.</p></div></div>'+
 '<div><div class="card"><p class="eb">Your top 3 architects</p><p style="margin:-6px 0 6px;font-size:14px;color:var(--muted)">Ranked by how closely their work matches the goals you picked.</p>'+R.map(function(r,i){return '<div class="arch"><div class="av">'+r.a.id+'</div><div style="flex:1"><h4>'+r.a.n+'</h4><div class="c">'+r.a.c+' · Shares '+r.s.length+' of your goals</div><div class="tags">'+r.s.slice(0,2).map(function(g){return "<span>"+esc(gl(g))+"</span>"}).join("")+'</div></div><span class="rank">'+(i+1)+'</span></div>'}).join("")+'</div>'+
 '<div class="card soft" style="margin-top:20px"><div class="card-t">'+ic("list")+' Where you are</div>'+journey()+'</div></div></div></main>'+
 '<div class="bbar"><div class="bbar-in"><button class="btn btn-g" data-act="jump" data-i="2">'+ic("back")+' Change scope</button><span class="msg">Auto-saved · emailed to '+esc(S.email)+'</span><button class="btn btn-d" data-go="send">See available architects '+ic("arrow")+'</button></div></div>'}

/* ---------------- SEND / STATUS / BOOK ---------------- */
function vSend(){var R=ranked(),C=2*Math.PI*26,used=DAYS_USED/DAYS_OPEN,n=H.sel.length;
 return hdrHome("",'<button data-go="results">Back to outline</button>')+'<main class="wrap narrow" style="padding:56px 32px 160px"><button class="back" data-go="results">'+ic("back")+' Your outline</button><p class="eb">Your top 3 architects</p><h1 class="h1">Who should see <span class="it">your project?</span></h1><p class="lede">Ranked by how closely their work matches your goals. Send to one, or all three. Each has 36 business hours to accept.</p>'+
 '<div class="card soft" style="display:flex;gap:18px;align-items:center;margin-bottom:24px"><svg width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="none" stroke="#e3e1d8" stroke-width="6"/><circle cx="32" cy="32" r="26" fill="none" stroke="#b39a63" stroke-width="6" stroke-linecap="round" stroke-dasharray="'+C+'" stroke-dashoffset="'+(C*used)+'" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle" font-family="Inter" font-weight="800" font-size="16" fill="#233a2d">'+(DAYS_OPEN-DAYS_USED)+'</text></svg><div><b>'+(DAYS_OPEN-DAYS_USED)+' of '+DAYS_OPEN+' days left on this outline</b><p class="help" style="margin:4px 0 0">After that the prices age out and you start a fresh outline with current numbers.</p></div></div>'+
 R.map(function(r,i){var on=H.sel.indexOf(r.a.id)>=0;return '<button class="selcard '+(on?"on":"")+'" data-act="sel" data-v="'+r.a.id+'"><span class="rank">'+(i+1)+'</span><div class="av">'+r.a.id+'</div><div style="flex:1"><h4>'+r.a.n+'</h4><div class="help" style="margin-top:3px">'+r.a.c+' · '+(i===0?"Best fit for your goals":i===1?"Strong fit":"Serves your area")+'</div>'+(r.s.length?'<div class="tags">'+r.s.map(function(g){return "<span>"+esc(gl(g))+"</span>"}).join("")+'</div>':'')+'</div><span class="chk"></span></button>'}).join("")+
 '<div class="card" style="margin-top:24px"><div class="card-t">'+ic("home")+' A few questions about the house</div><div class="row2"><div><div class="field-l">Roughly when was it built?</div><select class="inp" data-h="built"><option value="">Choose…</option>'+["Before 1940","1940–1979","1980–1999","2000 or later","Not sure"].map(function(o){return '<option'+(H.house.built===o?" selected":"")+'>'+o+'</option>'}).join("")+'</select></div><div><div class="field-l">Do you live there now?</div><select class="inp" data-h="live"><option value="">Choose…</option>'+["Yes, we live there","Just bought it","Buying it soon","It’s a rental"].map(function(o){return '<option'+(H.house.live===o?" selected":"")+'>'+o+'</option>'}).join("")+'</select></div></div><div style="margin-top:18px"><div class="field-l">Listing link <small>Optional · helps the architect see the house</small></div><input class="inp" data-h="url" placeholder="https://" value="'+esc(H.house.url)+'"></div></div>'+
 '<div class="callout info" style="margin-top:20px"><span class="ic">'+ic("card")+'</span><div><b>About the $199 hold.</b> Sending is free. When you book a consultation we place a $199 hold on your card. It’s released when you both attend, and only charged if you don’t show up.</div></div></main>'+
 '<div class="bbar"><div class="bbar-in"><button class="btn btn-g" data-go="results">'+ic("back")+' Back</button><span class="msg">'+n+' selected</span><button class="btn btn-d" data-act="dosend" '+(n?"":"disabled")+'>'+(n===0?"Pick at least one":n===1?"Send to "+arch(H.sel[0]).n:"Send to all "+n)+' '+ic("arrow")+'</button></div></div>'}
function vStatus(){var b=H.booking;
 var rows=H.sentTo.map(function(id,i){var a=arch(id),acc=id===H.accepted,dec=id==="HA"&&H.declined;return '<div class="arch"><div class="av">'+a.id+'</div><div style="flex:1"><h4>'+a.n+'</h4><div class="c">'+(dec?"Not available right now":acc?(b?"Consultation booked":"Accepted · pick a time"):"Requested · reviewing your outline")+'</div></div>'+(dec?'<span class="tag mute">Declined</span>':acc?(b?'<span class="tag">'+ic("check",14)+' Booked</span>':'<button class="btn btn-d btn-s" data-go="book">'+ic("cal")+' Book a time</button>'):'<span class="clock">'+ic("clock",13)+' '+(31-i*4)+'h left</span>')+'</div>'}).join("");
 return hdrHome("",myRight())+'<main class="wrap narrow" style="padding:56px 32px 140px"><button class="back" data-go="results">'+ic("back")+' Your outline</button><p class="eb">Your consultations</p><h1 class="h1">'+(b?'You’re <span class="it">booked.</span>':H.accepted?'Good news. <span class="it">They said yes.</span>':'Sent. <span class="it">Now we wait.</span>')+'</h1>'+
 '<p class="lede">'+(b?"Your consultation is a 45-minute video call in a private Scopify room. We’ll email you the link and remind you the day before.":H.accepted?arch(H.accepted).n+" accepted your outline. Pick a time from their calendar within 36 business hours.":"We emailed you a copy. Each architect has 36 business hours to accept. The clock pauses on weekends. You’ll hear either way.")+'</p>'+
 (b?'<div class="card" style="margin-bottom:20px"><div class="row" style="gap:18px"><span class="av">'+ic("video",22)+'</span><div style="flex:1;min-width:220px"><b style="font-size:18px">Discovery consultation with '+arch(b.arch).n+'</b><div class="help" style="margin-top:4px">'+esc(b.label)+' · 45 minutes · $199 hold placed, released when you both attend</div></div></div><div class="row" style="margin-top:20px"><button class="btn btn-d btn-s" data-act="my-room">'+ic("video")+' Open consultation room</button><button class="btn btn-o btn-s" data-act="resched" '+(H.reschedules>=1?"disabled":"")+'>'+ic("cal")+' '+(H.reschedules>=1?"Already rescheduled once":"Reschedule")+'</button><button class="btn btn-g btn-s" data-act="notnow">Not right now</button></div></div>':'')+
 (!H.accepted&&!H.declined&&H.sentTo.indexOf("HA")>=0?demoHint("Hollow Architecture sees this request in Scopify OS right now.","os-lead:L1","Play the architect and accept it"):'')+
 '<div class="card" style="margin-bottom:20px"><div class="card-t">'+ic("users")+' Where each request stands</div>'+rows+'</div><div class="card soft"><div class="card-t">'+ic("list")+' Where you are</div>'+journey()+'</div></main>'}
function bookDays(){var out=[],d=new Date(2026,10,17);while(out.length<10){var w=d.getDay();if(w>0&&w<6)out.push(new Date(d));d.setDate(d.getDate()+1)}return out}
function vBook(){var a=arch(H.accepted||"HA"),days=bookDays(),DN=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],MN=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],times=["9:00 am","10:00 am","11:30 am","1:00 pm","2:30 pm","4:00 pm"],ok=H.pickDay!=null&&H.pickTime&&H.card.n.replace(/\D/g,"").length>=15&&H.card.e.length>=4&&H.card.c.length>=3;
 return hdrHome("",myRight())+'<main class="wrap narrow" style="padding:56px 32px 160px"><button class="back" data-go="status">'+ic("back")+' Back</button><p class="eb">Book your discovery consultation</p><h1 class="h1">Pick a time with <span class="it">'+a.n+'.</span></h1><p class="lede">45 minutes on video. Times are shown in your time zone. '+a.n+' keeps standing hours on Tuesdays and Thursdays, with Friday as an overflow day.</p>'+
 '<div class="blk"><div class="field-l">Day</div><div class="days">'+days.map(function(x,i){var w=x.getDay(),av=w===2||w===4||w===5;return '<button class="day '+(H.pickDay===i?"on":"")+'" data-act="pday" data-i="'+i+'" '+(av?"":"disabled")+'><small>'+DN[w]+'</small><b>'+x.getDate()+'</b><small>'+(w===5?"overflow":av?MN[x.getMonth()]:"—")+'</small></button>'}).join("")+'</div></div>'+
 (H.pickDay!=null?'<div class="blk"><div class="field-l">Time</div><div class="times">'+times.map(function(t){return '<button class="'+(H.pickTime===t?"on":"")+'" data-act="ptime" data-v="'+t+'">'+t+'</button>'}).join("")+'</div></div>':'')+
 '<div class="card"><div class="card-t">'+ic("card")+' $199 hold <span class="r help" style="margin:0">Charged only on a no-show</span></div><div class="stripe"><input data-c="n" inputmode="numeric" placeholder="Card number" value="'+esc(H.card.n)+'"><input data-c="e" placeholder="MM / YY" value="'+esc(H.card.e)+'"><input data-c="c" inputmode="numeric" placeholder="CVC" value="'+esc(H.card.c)+'"></div><p class="help">'+ic("lock",13)+' Payments by Stripe. Scopify never sees your full card number. <button class="link" data-act="fillcard">Use test card</button></p></div>'+
 '<p class="help" style="margin-top:16px">You can reschedule once, up to 24 hours before. “Not right now” closes the request and releases the hold.</p></main>'+
 '<div class="bbar"><div class="bbar-in"><button class="btn btn-g" data-go="status">'+ic("back")+' Back</button><span class="msg">'+(ok?"Hold of $199 on confirm":"Choose a day, time and card")+'</span><button class="btn btn-d" data-act="confirmbook" '+(ok?"":"disabled")+'>'+ic("lock")+' Confirm &amp; place hold</button></div></div>'}
function vNotNow(){return hdrHome("",myRight())+'<main class="wrap narrow" style="padding:80px 32px 140px">'+(H.notNow?'<p class="eb">Closed</p><h1 class="h1">No problem. It’s here <span class="it">when you are.</span></h1><p class="lede">We closed the request and released the $199 hold. Your outline stays in myScopify, and you can start a fresh one with current prices anytime.</p><div class="card soft"><div class="lbl">Reason you gave</div><p>'+esc(H.notNowReason||"—")+'</p></div><div class="row" style="margin-top:28px"><button class="btn btn-d" data-act="my-home">Go to myScopify '+ic("arrow")+'</button><button class="btn btn-g" data-act="reopen">Undo for this prototype</button></div>':
 '<button class="back" data-go="status">'+ic("back")+' Back</button><p class="eb">Not right now</p><h1 class="h1">Before you <span class="it">step back.</span></h1><p class="lede">This closes your request with '+arch(H.accepted||"HA").n+' and releases your $199 hold. Tell us why, so we can do better.</p><div class="tiles t3" style="margin-bottom:22px">'+["Timing changed","The number is higher than we planned","We want to save up first","We chose another architect","Something else"].map(function(o){return '<button class="tile '+(H.notNowReason===o?"on":"")+'" data-act="nnr" data-v="'+o+'">'+o+'<span class="chk"></span></button>'}).join("")+'</div><button class="btn btn-x" data-act="confirmnotnow" '+(H.notNowReason?"":"disabled")+'>Close the request</button>')+'</main>'}

/* ---------------- EMAILS ---------------- */
var MAILS={ready:["Your QPO is ready","QPO ready"],accepted:["Hollow Architecture accepted your outline","Architect accepted"],reminder:["Tomorrow: your consultation with Hollow Architecture","Consultation reminder"],draft:["Your draft contract is ready to review","Draft contract"],final:["Your final contract is ready to sign","Final contract"],newlead:["New outline in 06880 · $213,390 to $243,265","Architect · new request"]};
function vMail(k){seed();var m=MAILS[k]||MAILS.ready,isArch=k==="newlead",name=isArch?O.practice.contact.split(" ")[0]:S.first;
 var body={ready:'<p>You just did something most homeowners never do: you got a real, honest cost for your project before spending a dime on drawings or committing to anyone.</p><p>That’s your QPO, your Qualified Project Outline. It’s the clear-eyed starting point that keeps a project from going sideways later.</p><div style="background:var(--cream);border-radius:14px;padding:18px 20px;margin:0 0 18px;text-align:center"><div class="lbl" style="margin:0">Your number · ZIP '+S.zip+'</div><div style="font-size:30px;font-weight:800;letter-spacing:-.03em" class="num">'+$(totals().low)+'–'+$(totals().high)+'</div></div><p>Whenever you’re ready, see your top 3 architects, ranked by how closely their work matches your goals, and send your outline to one or all of them. Sending is free.</p>',
  accepted:'<p>Hollow Architecture reviewed your outline and wants to meet. Pick a 45-minute video consultation from their calendar within 36 business hours.</p><p>When you book, we place a $199 hold on your card. It’s released when you both attend.</p>',
  reminder:'<p>Your discovery consultation with Hollow Architecture is tomorrow, Thursday, Nov 19 at 10:00 am. It’s a 45-minute video call in a private Scopify room. Your outline is shared on screen.</p><p>Need to move it? You can reschedule once, up to 24 hours before.</p>',
  draft:'<p>Hollow Architecture sent a non-binding draft of their design services agreement. Read it and leave a comment on anything you’d like changed. They must answer each one.</p><p>You have 72 business hours. The clock doesn’t pause while you comment.</p>',
  final:'<p>Hollow Architecture answered every comment and issued the final contract. Sign within 36 business hours, or the price expires and they’ll need to re-issue.</p><p>Contact details are released to both of you after signature.</p>',
  newlead:'<p>Maria M. in Westport, CT sent you her Qualified Project Outline. Her budget is above your minimum and she picked 3 goals, 2 of which match your aspirations.</p><div style="background:var(--cream);border-radius:14px;padding:18px 20px;margin:0 0 18px"><div class="lbl" style="margin:0">Scope</div><div style="font-weight:700;margin-top:4px">Kitchen · Family room addition · 3 more</div><div class="num" style="font-size:24px;font-weight:800;margin-top:6px">$213,390 to $243,265</div></div><p>You have 36 business hours to accept or decline. Do nothing and it auto-declines.</p>'}[k];
 var cta={ready:"View your outline &amp; architects",accepted:"Book a time",reminder:"Open consultation room",draft:"Review the draft",final:"Review &amp; sign",newlead:"Open in Scopify OS"}[k];
 var dest={ready:"results",accepted:"book",reminder:"my-room",draft:"my-contract",final:"my-contract",newlead:"os-lead:L1"}[k];
 return hdrHome('<span class="pill-tag" style="margin:0 auto">Email preview</span>','<button data-go="landing">Exit</button>')+'<main class="wrap"><div class="mail-list" style="justify-content:center">'+Object.keys(MAILS).map(function(x){return '<button class="chip '+(x===k?"on":"")+'" data-go="mail:'+x+'">'+MAILS[x][1]+'</button>'}).join("")+'</div><div class="mail"><div class="mail-top"><i></i><i></i><i></i></div><div class="mail-meta"><div><b>From</b> Scopify &lt;no-reply@scopifyapp.com&gt;</div><div><b>To</b> '+(isArch?"dana@hollowarch.com":esc(S.email))+'</div><div><b>Subject</b> '+esc(m[0])+'</div></div><div class="mail-body"><div class="em"><div class="em-h">'+logo(30,true)+'</div><div class="em-b"><h1>Hi '+esc(name)+', '+(k==="ready"?'your QPO is <span class="it">ready.</span>':esc(m[0].charAt(0).toLowerCase()+m[0].slice(1))+'.')+'</h1>'+body+'<div style="text-align:center;margin:26px 0 8px"><button class="btn btn-d" data-go="'+dest+'">'+cta+'</button></div></div><div class="em-f">This email comes from a no-reply address, so replies won’t reach us. To act on anything, sign in at <b style="color:var(--ink)">'+(isArch?"Scopify OS":"myScopify")+'</b>'+(isArch?'':' with this email and the last 4 digits of your mobile ('+last4()+')')+'.<br><br>© 2026 Scopify, LLC</div></div></div></div></main>'}

/* ---------------- myScopify ---------------- */


  function resetState() {
    uid = 0;
    S = freshS();
    H = freshH();
    UI = { view: "landing", hi: 0, idx: false, modal: null, share: false };
  }
  function renderScreen(key) {
    resetState();
    key = key || "landing";
    var p = key.split(":");
    var html;
    if (key === "landing") { UI.view = "landing"; html = vLanding(); }
    else if (p[0] === "flow") {
      var n = +p[1] || 0;
      if (n > 0) seed();
      S.step = n;
      UI.view = "flow";
      html = vFlow();
    } else if (key === "calc") { seed(); UI.view = "calc"; html = vCalc(); }
    else if (key === "results") { seed(); UI.view = "results"; html = vResults(); }
    else if (key === "send") { seed(); H.sel = H.sel.length ? H.sel : ["HA"]; UI.view = "send"; html = vSend(); }
    else if (p[0] === "status") {
      if (p[1] === "sent") { seedSent(); H.accepted = null; H.booking = null; }
      else if (p[1] === "acc") { seedAccepted(); H.booking = null; }
      else seedBooked();
      UI.view = "status";
      html = vStatus();
    } else if (key === "book") { seedAccepted(); H.booking = null; UI.view = "book"; html = vBook(); }
    else if (key === "notnow") { seedBooked(); H.notNow = null; H.notNowReason = ""; UI.view = "notnow"; html = vNotNow(); }
    else if (p[0] === "mail") { UI.view = key; html = vMail(p[1]); }
    else html = "<p>Unknown screen</p>";
    return html;
  }
  function startCalc() { if (UI && UI.view === "calc") runCalc(); }
  function sampleTotals() { resetState(); seed(); return totals(); }

  global.ScopifyProtoRender = {
    html: renderScreen,
    startCalc: startCalc,
    sampleTotals: sampleTotals
  };
})(typeof window !== "undefined" ? window : globalThis);
