// architect-directory.js
// Auto-generated from 250808_Architects_Beta_Testers.xlsx
// Vetted architects waitlisted for Scopify full app, by state.
// NATIONAL COVERAGE: all 50 states + DC.
// Display names come from the Excel Name column (HubSpot's firstname/lastname
// split has corrupted multi-word surnames — do not regenerate names from HubSpot
// until those records are repaired).
// NJ 07000–07999 excluded — Sweebe Architecture is the provider for North/Central NJ.
//
// To update: edit this file directly, or regenerate from the Excel.

const STATE_NAMES = {
  AK: "Alaska",
  AL: "Alabama",
  AR: "Arkansas",
  AZ: "Arizona",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DC: "Washington, D.C.",
  DE: "Delaware",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  IA: "Iowa",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  MA: "Massachusetts",
  MD: "Maryland",
  ME: "Maine",
  MI: "Michigan",
  MN: "Minnesota",
  MO: "Missouri",
  MS: "Mississippi",
  MT: "Montana",
  NC: "North Carolina",
  ND: "North Dakota",
  NE: "Nebraska",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NV: "Nevada",
  NY: "New York",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VA: "Virginia",
  VT: "Vermont",
  WA: "Washington",
  WI: "Wisconsin",
  WV: "West Virginia",
  WY: "Wyoming",
};

/**
 * BETA TESTERS — zip-level routing.
 * When a homeowner's zip matches a beta-tester's target zips,
 * ONLY that architect is shown (bypasses the state-level directory).
 *
 * zipRange: { prefix: "513" } matches all 513xx zips (51300–51399).
 * zips: ["20002","20003"] matches exact zips.
 */
const BETA_TESTERS = [
  {
    name: "Bill Putnam", company: "Putnam Architects",
    city: "Washington", state: "DC",
    email: "bill@putnamarchitects.com", website: "https://www.putnamarchitects.com",
    zips: ["20002","20003","20011","20015","20016"]
  },
  {
    name: "Cheryl Lima", company: "Terra Nova Design",
    city: "Union City", state: "CA",
    email: "cheryl@tndesign.co", website: "https://tndesign.co",
    zips: ["94611","94618","94549","94301","94025"]
  },
  {
    name: "Edward J Shannon", company: "Spirit Lake Studio",
    city: "Spirit Lake", state: "IA",
    email: "edwardjshannon@edwardjshannon.com", website: "https://spiritlakestudio.com",
    zipRange: { prefix: "513" }
  },
];


const ARCHITECTS = {
  AK: [
    { name: "Catherine Call", company: "Blue Sky Studio", city: "Anchorage", email: "anne-w@callbluesky.com", website: "https://callbluesky.com/" },
    { name: "Sam Combs", company: "Combs and Combs, AIA", city: "Anchorage", email: "samcombs@gci.net", website: "http://www.combsandcombsaia.com/" },
    { name: "Anna M. Lee", company: "Alder Architecture & Design, LLC", city: "Wasilla", email: "alderarchitecture@gmail.com", website: "https://alderarch.com/" },
    { name: "Petra Sattler-Smith", company: "Lumen Design", city: "Anchorage", email: "info@lumenak.com", website: "https://www.lumenak.com/" },
  ],
  AL: [
    { name: "Bobby McAlpine", company: "McAlpine", city: "Montgomery", email: "info@mcalpinehouse.com", website: "https://www.mcalpinehouse.com" },
    { name: "Anna Evans", company: "Anna Evans Architect LLC", city: "Birmingham", email: "anna@annaevansarchitect.com", website: "https://www.annaevansarchitect.com/" },
    { name: "Pete J. Vallas", company: "Pete J. Vallas, A.I.A., Architect", city: "Mobile", email: "pete@vallasarchitecture.com", website: "https://www.vallasarchitecture.com/" },
    { name: "Brian Roberson", company: "bDot Architecture", city: "Birmingham", email: "info@bdota.com", website: "https://www.bdota.com/" },
    { name: "Gina Walcott", company: "Walcott Adams Verneuille Architects", city: "Fairhope", email: "info@wavarchitects.com", website: "https://www.wavarchitects.com/" },
    { name: "Megan McIllwain", company: "Chambless King Architects", city: "Montgomery", email: "info@chamblessking.com", website: "https://www.chamblessking.com" },
    { name: "Jessica Hughes Bennett", company: "ArchitectureWorks", city: "Birmingham", email: "jbennett@architectureworks.com", website: "https://www.architectureworks.com" },
    { name: "Caroline Thomas", company: "Christopher Architecture & Interiors", city: "Birmingham", email: "info@christopherai.com", website: "https://www.christopherai.com" },
    { name: "Chip Gardner", company: "Gardner Architects LLC", city: "Birmingham", email: "cgard@gardnerarchitects.com", website: "https://www.gardnerarchitects.com/" },
    { name: "Sonya Lamb", company: "CCR Architecture & Interiors", city: "Birmingham", email: "info@ccrarchitecture.com", website: "https://www.ccrarchitecture.com" },
  ],
  AR: [
    { name: "Matthias Pearson", company: "Matthias J. Pearson Architect PLLC", city: "Siloam Springs", email: "matt@mjparch.com", website: "https://www.mjparch.com/" },
    { name: "David French", company: "French Architects", city: "Hot Springs", email: "david@frencharchitects.net", website: "https://www.frencharchitects.net/" },
    { name: "Chris M. Baribeau", company: "Modus Studio", city: "Fayetteville", email: "contact@modusstudio.com", website: "https://modusstudio.com" },
    { name: "Tim de Noble", company: "DEMX Architecture", city: "Fayetteville", email: "info@demxarch.com", website: "https://www.demxarchitecture.com" },
    { name: "Ashley Elliott", company: "Polk Stanley Wilcox", city: "Little Rock", email: "aelliott@polkstanleywilcox.com", website: "https://www.polkstanleywilcox.com" },
    { name: "Jennifer Herron", company: "Herron Horton Architects, Inc.", city: "Little Rock", email: "jenn@hh-architects.com", website: "https://hh-architects.com/" },
    { name: "Walter Jennings", company: "Jennings + Santa-Rita Architects", city: "Fayetteville", email: "info@jenningssantarita.com", website: "https://jenningssantarita.com" },
    { name: "Ellen Yeary", company: "Yeary Lindsey Architects", city: "Little Rock", email: "ellen.yla@att.net", website: "https://www.yearylindsey.com" },
    { name: "James Sullivan", company: "AMR Architects", city: "Little Rock", email: "james@amr-architects.com", website: "https://www.amr-architects.com" },
  ],
  AZ: [
    { name: "Erik Peterson", company: "PHX Architecture", city: "Scottsdale", email: "marketing@phxarch.com", website: "https://phxarch.com/" },
    { name: "Michael Higgins", company: "Higgins Architects", city: "Scottsdale", email: "mike@higginsarch.com", website: "https://higginsarch.com/" },
    { name: "Luis Ibarra", company: "Ibarra Rosano Design Architects", city: "Tucson", email: "mail@ibarrarosano.com", website: "https://www.ibarrarosano.com/" },
    { name: "Milos Minic", company: "Integrated Design, LLC", city: "Scottsdale", email: "info@idarchitecturestudio.com", website: "https://idarchitecturestudio.com/" },
    { name: "Jessica Hutchison-Rough", company: "Urban Design Associates, Ltd.", city: "Scottsdale", email: "office@uda.email", website: "https://www.urbandesignassociatesltd.com/" },
    { name: "James Trahan", company: "180 Degrees Design + Build", city: "Phoenix", email: "jtrahan@180degreesinc.com", website: "https://www.180degreesinc.com/" },
    { name: "Marc A Soloway", company: "Soloway Designs Architecture + Interiors", city: "Tucson", email: "Info@soloway-designs.com", website: "https://soloway-designs.com/" },
    { name: "Claire Costello", company: "The Ranch Mine", city: "Phoenix", email: "info@theranchmine.com", website: "https://www.theranchmine.com/" },
    { name: "Taz Khatri", company: "Taz Khatri Studios", city: "Phoenix", email: "hello@tazkhatristudios.com", website: "https://tazkhatristudios.com/" },
    { name: "Paul O'Connor", company: "POCA Architecture & Design", city: "Phoenix", email: "poconnor@POCAaz.com", website: "https://pocaaz.com/" },
    { name: "Mark Tate", company: "Tate Studio Architects", city: "Cave Creek", email: "info@tate-studio.com", website: "https://www.tate-studio.com/" },
  ],
  CA: [
    { name: "Jonathan Feldman", company: "Feldman Architecture", city: "San Francisco", email: "info@feldmanarch.com", website: "https://www.feldmanarchitecture.com" },
    { name: "Erla Dögg", company: "Minarc", city: "Santa Monica", email: "info@minarc.com", website: "https://www.minarc.com" },
    { name: "Joyce Lopez", company: "KAA Design", city: "Los Angeles", email: "info@kaadesigngroup.com", website: "https://www.kaadesigngroup.com" },
    { name: "Greg Warner", company: "Walker Warner", city: "San Francisco", email: "resources@walkerwarner.com", website: "https://www.walkerwarner.com" },
    { name: "Robert Swatt", company: "Swatt + Partners", city: "Emeryville", email: "info@swattpartners.com", website: "https://www.swattmiers.com" },
    { name: "Zoe Prillinger", company: "Ogrydziak Prillinger Architects", city: "San Francisco", email: "zoe@oparch.net", website: "https://www.oparch.net/" },
   { name: "Nicole Hasslinger", company: "Aidlin Darling Design", city: "San Francisco", email: "info@aidlin-darling-design.com", website: "https://www.aidlindarlingdesign.com" },
    { name: "John Maniscalco", company: "John Maniscalco Architecture", city: "San Francisco", email: "admin@m-architecture.com", website: "https://www.m-architecture.com" },
    { name: "Steven Ehrlich", company: "EYRC Architects", city: "Culver City", email: "info@eyrc.com", website: "https://www.eyrc.com" },
    { name: "David Freeland / Brennan Buck", company: "FreelandBuck", city: "Los Angeles", email: "info@freelandbuck.com", website: "https://www.freelandbuck.com" },
    { name: "Brett Terpeluk", company: "Studio Terpeluk", city: "San Francisco", email: "info@studioterpeluk.com", website: "https://www.studioterpeluk.com" },
    { name: "Cheryl Lima", company: "Terra Nova Design", city: "Union City", email: "cheryl@tndesign.co", website: "https://tndesign.co/" },
  ],
  CO: [
    { name: "Brad Tomecek", company: "Tomecek Studio Architecture", city: "Denver", email: "mail@tomecekstudio.com", website: "https://www.tomecekstudio.com/" },
    { name: "Jamie Daugaard", company: "Centre Sky Architecture LTD", city: "Parker", email: "contactus@centresky.com", website: "https://www.centresky.com/" },
    { name: "Stephanie Bingham", company: "HMH Architecture + Interiors", city: "Boulder", email: "admin@hmhai.com", website: "https://hmhai.com/" },
    { name: "Chantz Wallace", company: "Evstudio", city: "Denver", email: "design@evstudio.com", website: "https://www.evstudio.com" },
    { name: "Carson Bogage", company: "Rowland+Broughton", city: "Aspen", email: "studio@rowlandbroughton.com", website: "https://www.rowlandbroughton.com" },
    { name: "Rusty Brown", company: "Semple Brown", city: "Denver", email: "info@semplebrown.com", website: "https://www.semplebrown.com" },
    { name: "Zeke Freeman", company: "Root Architecture + Development", city: "Indian Hills", email: "zfreeman@root-ad.com", website: "https://www.root-ad.com" },
    { name: "Bob Tobiason", company: "Hammerwell", city: "Boulder", email: "info@hammerwell.com", website: "https://www.hammerwell.com" },
    { name: "Nicole Kinsler", company: "CCY Architects", city: "Basalt", email: "ccyoffice@ccyarchitects.com", website: "https://www.ccyarchitects.com" },
    { name: "Stacy Kiely", company: "Studio B Architecture + Interiors", city: "Aspen", email: "info@studiobarchitects.com", website: "https://www.studiobarchitects.com" },
  ],
  CT: [
    { name: "George Dumitru", company: "Studio Dumitru Architects", city: "Westport", email: "info@studiodumitru.com", website: "https://www.studiodumitru.com" },
    { name: "Cormac Byrne", company: "Jones Byrne Margeotes Partners", city: "Stamford", email: "info@jbmparch.com", website: "https://www.jbmparch.com" },
    { name: "Christopher Hull", company: "CAH Architecture and Design", city: "Easton", email: "info@caharchitecture.com", website: "https://caharchitecture.com" },
    { name: "Meg Matyia", company: "Beinfield Architecture", city: "Norwalk", email: "architecture@beinfield.com", website: "https://beinfield.com" },
    { name: "Joeb Moore", company: "Joeb Moore & Partners", city: "Greenwich", email: "info@joebmoore.com", website: "https://joebmoore.com" },
    { name: "Stuart Disston", company: "Austin Patterson Disston Architects", city: "Norwalk", email: "architects@apdarchitects.com", website: "https://www.apdarchitects.com" },
    { name: "Douglas VanderHorn", company: "Douglas VanderHorn Architects", city: "Greenwich", email: "info@vanderhornarchitects.com", website: "https://www.vanderhornarchitects.com" },
    { name: "Rick Staub", company: "Point One Architects", city: "Old Lyme", email: "info@pointonearchitects.com", website: "https://www.pointonearchitects.com" },
    { name: "Barbara Arelt", company: "Nautilus Architects", city: "Old Lyme", email: "barbaraarelt@gmail.com", website: "https://www.nautilusarchitects.com" },
    { name: "Peter Cadoux", company: "Peter Cadoux Architects", city: "Westport", email: "info@cadouxaia.com", website: "https://www.cadouxaia.com" },
    { name: "Charles Hilton", company: "Charles Hilton Architects", city: "Greenwich", email: "mail@hiltonarchitects.com", website: "https://www.hiltonarchitects.com" },
    { name: "Michelle Trieste", company: "Cardello Architects", city: "Norwalk", email: "projects@cardelloarchitects.com", website: "https://www.cardelloarchitects.com" },
    { name: "Charles Haver", company: "Haver & Skolnick Architects", city: "Roxbury", email: "info@haverskolnickarchitects.com", website: "https://www.haverskolnickarchitects.com" },
    { name: "Christopher Pagliaro", company: "Christopher Pagliaro Architects", city: "Darien", email: "info@pagliaroarchitects.com", website: "https://www.christopherpagliaroarchitects.com" },
  ],
  DC: [
    { name: "Ralph Cunningham", company: "Cunningham Quill Architects", city: "Washington", email: "CQA@CUNNINGHAMQUILL.COM", website: "https://www.cunninghamquill.com" },
    { name: "Justin Obringer", company: "GriD Architects", city: "Washington", email: "info@gridarchitects.com", website: "https://gridarchitects.com" },
    { name: "Bill Putnam", company: "Putnam Architects", city: "Washington", email: "bill@putnamarchitects.com", website: "https://www.putnamarchitects.com/" },
  ],
  DE: [
    { name: "Brennon J. Bickel", company: "Element Design Group", city: "Lewes", email: "info@elementdg.com", website: "https://www.elementdg.com/" },
    { name: "Cynthia Andersen Ford", company: "Andersen+Ford Architects, LLC", city: "Wilmington", email: "cford@AF-architects.com", website: "https://www.af-architects.com/" },
    { name: "Wayde Clendaniel", company: "Fearn-Clendaniel Architects", city: "Wilmington", email: "waydeclendaniel@fcarchitects.net", website: "http://www.fcarchitects.net/" },
    { name: "Gregory A. Hastings", company: "Hastings Associates, LLC", city: "Ocean View", email: "gahastings102@gmail.com", website: "https://gahastings.com/" },
    { name: "Michael Cohalan", company: "Michael Cohalan, Architect", city: "Lewes", email: "mcarchitect@comcast.net", website: "https://www.michaelcohalan.com/" },
    { name: "Todd T. Breck", company: "Breckstone Architecture", city: "Wilmington", email: "breckstone@gmail.com", website: "https://www.breckstonearchitecture.com/" },
    { name: "Robert Grove", company: "R G Architects, LLC", city: "Middletown", email: "bob@rgarchitects.net", website: "https://www.rgarchitects.net/" },
    { name: "Freddy Bada", company: "Moonlight Architecture, Inc", city: "Lewes", email: "freddy@moonlightarch.com", website: "https://www.moonlightarch.com/" },
    { name: "Todd Danner", company: "ArQitecture", city: "Wilmington", email: "tdanner@arqitecture.com", website: "https://www.arqitecture.com/" },
    { name: "Rod Maroney", company: "Homsey Architects", city: "Wilmington", email: "homseystudio@tevebaugh.com", website: "https://www.homsey.com" },
    { name: "Jenifer Edmonston", company: "SEA Studio Architects", city: "Millville", email: "jen@seagreenstudio.com", website: "https://www.seagreenstudio.com/" },
  ],
  FL: [
    { name: "Bert Bender", company: "Bender & Associates Architects PA", city: "Key West", email: "info@benderarchitects.com", website: "https://www.benderarchitects.com/" },
    { name: "John Forbes", company: "Forbes Architects", city: "Coral Gables", email: "forbes@famiami.com", website: "https://www.famiami.com/" },
    { name: "Rebecca Pacheco", company: "Pacheco Architecture", city: "Miami", email: "rebecca@pachecoarchitecture.com", website: "https://pachecoarchitecture.com/" },
    { name: "Mark Nasrallah", company: "Nasrallah Architectural Group, Inc.", city: "Winter Park", email: "info@nasrallah.com", website: "https://nasrallah.com/" },
    { name: "Joyce Owens", company: "Architecture Joyce Owens, LLC | Studio AJO", city: "Fort Myers", email: "info@studioajo.com", website: "https://www.architecturejoyceowens.com/" },
    { name: "Alex Penna", company: "Studio KHORA", city: "Pompano Beach", email: "info@studiokhora.com", website: "https://www.studiokhora.com/" },
    { name: "Ralph Choeff", company: "Choeff Levy Fischman", city: "Miami", email: "info@clfarchitects.com", website: "https://www.clfarchitects.com" },
    { name: "Max Strang", company: "Strang Design", city: "Sarasota", email: "reception@strang.design", website: "https://www.strang.design" },
    { name: "Scott Hughes", company: "Hughes Umbanhowar Architects", city: "Hobe Sound", email: "florida@huum.com", website: "https://www.huum.com" },
    { name: "Matthew Kragh", company: "MHK Architecture & Planning", city: "Naples", email: "florida@mhkarchitecture.com", website: "https://www.mhkarchitecture.com" },
    { name: "Stephanie Halfen", company: "SDH Studio Architecture + Design", city: "North Miami Beach", email: "info@sdhstudio.com", website: "https://www.sdhstudio.com" },
    { name: "Natalia Peyru", company: "SUMA Design Studio", city: "Miami", email: "info@sumadesignstudio.com", website: "https://www.sumadesignstudio.com" },
    { name: "Alberto Alfonso", company: "Alfonso Architects", city: "Tampa", email: "info@alfonsoarchitects.com", website: "https://www.alfonsoarchitects.com" },
    { name: "Jaya Kader", company: "KZ Architecture", city: "Miami", email: "info@kzarchitecture.com", website: "https://www.kzarchitecture.com" },
  ],
  GA: [
    { name: "Brian Bell", company: "BLDGS Architects", city: "Atlanta", email: "email@bldgs.org", website: "https://www.bldgs.org/" },
    { name: "Jordache K. Avery", company: "Xmetrical", city: "Atlanta", email: "office@xmetrical.co", website: "https://www.xmetrical.co/" },
    { name: "Timothy Adams", company: "T.S. Adams Studio, Architects", city: "Atlanta", email: "tsadams@tsadamsstudio.com", website: "https://tsadamsstudio.com/" },
    { name: "Greg Busch", company: "Greg Busch Architects", city: "Atlanta", email: "gb@gregbusch.com", website: "https://gregbusch.com/" },
    { name: "Lee Llewellyn", company: "Norman Davenport Askins, Architect", city: "Atlanta", email: "lee@normanaskins.com", website: "https://www.normanaskins.com/" },
    { name: "David I. Goldschmidt", company: "DiG Architects", city: "Atlanta", email: "info@digarchitects.com", website: "https://www.digarchitects.com/" },
    { name: "Eugene Cox Dunwody", company: "Dunwody/Beeland, Architects, Inc.", city: "Macon", email: "contact@dunwodybeeland.com", website: "https://www.dunwodybeeland.com/" },
    { name: "Joye K. Reno", company: "Reno Architecture, LLC", city: "Savannah", email: "jkrarchitect@gmail.com", website: "https://www.renoarchitecture.net/" },
    { name: "Molly Lay", company: "Robert M. Cain, Architect", city: "Atlanta", email: "molly@robertcain.com", website: "https://www.robertmcain.com/" },
    { name: "Enrique Montenegro", company: "SHM Cowart Studio", city: "Savannah", email: "info@shmarchitects.com", website: "https://www.shmarchitects.com/" },
    { name: "Scott West", company: "West Architecture Studio", city: "Atlanta", email: "swest@westarchitecture.com", website: "https://www.westarchitecture.com/" },
    { name: "Anne Sciarrone", company: "Anne Architecture", city: "Atlanta", email: "info@annearchitecture.com", website: "https://annearchitecture.com/" },
    { name: "Marc Mosley", company: "Mosley Architecture & Gardens", city: "Atlanta", email: "info@mosleyag.com", website: "https://www.mosleyag.com/" },
    { name: "Dawn Fritz", company: "Historical Concepts", city: "Atlanta", email: "dawn.fritz@historicalconcepts.com", website: "https://www.historicalconcepts.com" },
    { name: "Erik W. Lewitt", company: "Plexus R+D", city: "Atlanta", email: "office@plexusrd.com", website: "https://www.plexusrd.com" },
    { name: "Ili HidalgoI-Nilsson", company: "Terracotta Design Build", city: "Decatur", email: "myhome@terracottadesignbuild.com", website: "https://www.terracottadesignbuild.com" },
    { name: "Woody Vaughan", company: "Norwood Architects", city: "Atlanta", email: "hello@norwoodarchitects.com", website: "https://www.norwoodarchitects.com" },
  ],
  HI: [
    { name: "Linda Miki", company: "G70 Design", city: "Honolulu", email: "lindam@g70.design", website: "https://g70.design/" },
    { name: "Clayton Nishikawa", company: "Nishikawa Architects", city: "Wailuku", email: "nai@adcmaui.com", website: "https://www.nishikawaarchitects.com/" },
    { name: "Benjamin Woo", company: "Benjamin Woo Architects", city: "Honolulu", email: "admin@bwa-hi.com", website: "https://bwa-hi.com/" },
    { name: "Cathy Bachl", company: "Peter Vincent Architects", city: "Honolulu", email: "info@pva.com", website: "https://pva.com/" },
    { name: "Mark Eyler", company: "Architects Kauai", city: "Lihue", email: "mbeyler@yahoo.com", website: "https://www.architectskauai.com" },
    { name: "George H. Hoh", company: "Tropical Architecture Group", city: "Kailua-Kona", email: "design@tropical-architect.com", website: "https://www.tropical-architect.com" },
    { name: "Shannon Krick", company: "Walker Warner Architects", city: "Honolulu", email: "resources@walkerwarner.com", website: "https://www.walkerwarner.com" },
    { name: "Laura Ayers", company: "WhiteSpace Architects", city: "Honolulu", email: "communications@whitespacearchitects.com", website: "https://www.whitespacearchitects.com" },
    { name: "Paul Donoho", company: "Paul M. Donoho, Architect", city: "Honokaa", email: "paul@pdonoho.com", website: "https://pdonoho.com/" },
    { name: "Darrell Welch", company: "Welch and Weeks Architects", city: "Honolulu", email: "WELCHANDWEEKSINFO@GMAIL.COM", website: "https://welchandweeks.com/" },
  ],
  IA: [
    { name: "Jim Aller", company: "Aller Design Group", city: "Clive", email: "info@allerdesign.com", website: "https://www.allerdesign.com/" },
    { name: "Mike Prull", company: "Prull Custom Designs, LLC", city: "Fairfax", email: "Mike@PrullCustomDesigns.com", website: "https://prullcustomdesigns.com/" },
    { name: "Jeff Harris", company: "RMH Architects", city: "Ames", email: "jharris@rmharchitects.com", website: "https://rmharchitects.com/" },
    { name: "Sarah Heinz", company: "Bergland & Cram", city: "Mason City", email: "sarahh@berglandandcram.com", website: "https://www.berglandandcram.com/" },
    { name: "Sanjay Jani", company: "AKAR ARchiTecture", city: "Iowa City", email: "akararchitecture@gmail.com", website: "https://akararchitecture.com/" },
    { name: "Jason Dietzenbach", company: "Avec Design + Build", city: "Ames", email: "info@avecdesignbuild.com", website: "https://www.avecdesignbuild.com/" },
    { name: "Bruce Pierce", company: "Concepts in Design", city: "Des Moines", email: "cid@cidesign.net", website: "https://www.cidesign.net/" },
    { name: "Jill Colbert", company: "Neumann Monson Architects", city: "Iowa City", email: "jcolbert@neumannmonson.com", website: "https://neumannmonson.com/" },
    { name: "Karl Chambers", company: "Imprint Architects", city: "Ankeny", email: "info@imprintarchitects.com", website: "https://www.imprintarchitects.com" },
    { name: "Brent Schipper", company: "ASK Studio", city: "Des Moines", email: "bschipper@askstudio.com", website: "https://www.askstudio.com" },
    { name: "Carrie Garner", company: "Substance Architecture", city: "Des Moines", email: "cgarner@substancearchitecture.com", website: "https://www.substancearchitecture.com" },
    { name: "Nathan Kalaher", company: "Plan Architecture", city: "Sioux City", email: "admin@plan-arch.com", website: "https://www.plan-arch.com/" },
    { name: "Edward Shannon", company: "Spirit Lake Studio", city: "Sprit Lake", email: "edwardjshannon@edwardjshannon.com", website: "https://spiritlakestudio.com" },
  ],
  ID: [
    { name: "Tim Boden", company: "Boden Architecture", city: "Sandpoint", email: "info@bodenarchitecture.com", website: "https://www.bodenarchitecture.com/" },
    { name: "Cory Trapp", company: "Longwell + Trapp Architects", city: "Hayden", email: "info@ltaarchitects.com", website: "https://ltaarchitects.com/" },
    { name: "Jack Smith", company: "Smith Associates P.A.", city: "Ketchum", email: "jrs@jsfaia.com", website: "https://jacksmitharchitect.com/" },
    { name: "Michael Doty", company: "Michael Doty Associates, Architects", city: "Ketchum", email: "mike@mda-arc.com", website: "https://www.mda-arc.com/" },
    { name: "Michael Bulls", company: "RLB Architectura", city: "Ketchum", email: "rlb@rlb-sv.com", website: "https://rlb-sv.com/" },
    { name: "Jim McLaughlin", company: "McLaughlin & Associates Architects", city: "Ketchum", email: "jim@mclaughlinarchitects.com", website: "https://mclaughlinarchitects.com/" },
    { name: "Gary Sorensen", company: "Pivot North Architecture", city: "Boise", email: "connect@pivotnorthdesign.com", website: "https://www.pivotnorthdesign.com" },
    { name: "Jeff Williams", company: "Williams Partners Architects", city: "Ketchum", email: "info@williams-partners.com", website: "https://www.williams-partners.com" },
    { name: "Jason Letham", company: "Stillwater Design Group PLLC", city: "Driggs", email: "office@stillwaterdesigngroup.com", website: "https://stillwaterdesigngroup.com/" },
    { name: "Jim Armer", company: "Cushing Terrell", city: "Boise", email: "info@cushingterrell.com", website: "https://www.cushingterrell.com" },
    { name: "David Glancey", company: "Glancey Rockwell & Associates", city: "Boise", email: "office@grboise.com", website: "http://www.glanceyrockwell.com" },
  ],
  IL: [
    { name: "Dave Leonatti", company: "Melotte Morse Leonatti Parker", city: "Springfield", email: "dleonatti@mmlpltd.com", website: "https://mmlpltd.com/" },
    { name: "Frank Michalski", company: "Northlight Architects", city: "Chicago", email: "frank@northlightarchitects.com", website: "https://www.northlightarchitects.com/" },
    { name: "Bill Styczynski", company: "Studio21 Architects", city: "Downers Grove", email: "info@studio21architects.com", website: "https://www.studio21architects.com/" },
    { name: "Firmin S. Senga", company: "Senga Architects", city: "Chicago", email: "info@sengaarch.com", website: "https://www.sengaarch.com/" },
    { name: "Glenn Zagon", company: "Crimson Design & Construction", city: "Naperville", email: "info@crimsondc.com", website: "https://www.crimsondc.com/" },
    { name: "Cory Smith", company: "Aspen Creek Partners Inc.", city: "Naperville", email: "info@corysmitharchitecture.com", website: "http://www.corysmitharchitecture.com/" },
    { name: "Michael Abraham", company: "Michael Abraham Architecture", city: "Clarendon Hills", email: "ma@michael-abraham.com", website: "https://michael-abraham.com/" },
    { name: "Christopher Derrick", company: "Derrick Architecture", city: "Wheaton", email: "CED@derrickarchitecture.com", website: "https://www.derrickarchitecture.com/" },
    { name: "Jay Keller", company: "SPACE Architects + Planners", city: "Chicago", email: "info@spacearchplan.com", website: "https://www.spacearchplan.com/" },
    { name: "Jeff Klymson", company: "Collective Office, PC.", city: "Chicago", email: "info@collectiveoffice.com", website: "https://collectiveoffice.com/" },
    { name: "Garry Shumaker", company: "Shumaker Design Associates", city: "Wilmette", email: "info@shumakerdesignassociates.com", website: "https://www.shumakerdesignassociates.com" },
    { name: "Beth Garneata", company: "Wheeler Kearns Architects", city: "Chicago", email: "beth@wkarch.com", website: "https://www.wkarch.com" },
    { name: "Nathan Kipnis", company: "Kipnis Architecture + Planning", city: "Evanston", email: "info@kipnisarch.com", website: "https://www.kipnisarch.com" },
    { name: "Grant Gibson", company: "CAMESgibson, Inc.", city: "Oak Park", email: "grant@camesgibson.com", website: "https://www.camesgibson.com" },
  ],
  IN: [
    { name: "Brent Wagner", company: "Wagner Architecture", city: "Valparaiso", email: "info@wagnerarchitecture.net", website: "http://www.brentwagnerarchitects.com/" },
    { name: "Sarah Zager", company: "Zager Architecture", city: "Rensselaer", email: "sarah@zagerarch.com", website: "https://www.zagerarch.com/" },
    { name: "Barre Klapper", company: "Springpoint Architects", city: "Bloomington", email: "barre@springpointarchitects.com", website: "http://www.springpointarchitects.com/" },
    { name: "Doug Bruce", company: "Tabor Bruce Architecture & Design Inc.", city: "Bloomington", email: "dbruce@taborbruce.com", website: "https://www.taborbruce.com/" },
    { name: "Kelly Good", company: "KJG Architecture", city: "West Lafayette", email: "info@kjgarchitecture.com", website: "https://www.kjgarchitecture.com/" },
    { name: "Kristopher Floyd", company: "Matheu Architects", city: "Bloomington", email: "kgfloyd@cmatheuarchitect.com", website: "https://www.matheuarchitects.com/" },
    { name: "Glenn Gareis", company: "GMG Architects", city: "Carmel", email: "glenn@gmgarchitects.com", website: "https://gmgarchitects.com/" },
    { name: "Derek Mills", company: "HAUS | Architecture For Modern Lifestyles", city: "Indianapolis", email: "create@haus-arch.com", website: "https://haus-arch.com/" },
    { name: "Matthew Peyton", company: "Demerly Architects", city: "Indianapolis", email: "matt@pad-arch.com", website: "https://www.pad-arch.com/" },
    { name: "Clete Kunce", company: "One 10 Studio", city: "Indianapolis", email: "info@one10studio.com", website: "https://www.one10studio.com/" },
    { name: "William Tabberson", company: "Tabberson Architects", city: "Muncie", email: "contact@TabbersonArchitects.com", website: "https://www.tabbersonarchitects.com" },
  ],
  KS: [
    { name: "Doug Allison", company: "TEAM Architecture LLC", city: "Wichita", email: "doug@TEAMArchitecture-LLC.com", website: "https://www.teamarchitecture-llc.com/" },
    { name: "Jared Hoke", company: "Hoke-Ley", city: "Lawrence", email: "jared@hoke-ley.com", website: "https://hoke-ley.com/" },
    { name: "Scott Bickford", company: "Bickford & Company", city: "Overland Park", email: "scott@bick.com", website: "https://www.bick.com/" },
    { name: "Dan Rockhill", company: "Rockhill and Associates", city: "Lecompton", email: "dan@rockhillandassociates.com", website: "https://www.rockhillandassociates.com" },
    { name: "Sarah Buie", company: "SPT Architecture", city: "Wichita", email: "info@sptarchitecture.com", website: "https://www.sptarchitecture.com" },
    { name: "Travis Willson", company: "Veritas Architecture + Design", city: "Kansas City", email: "travis@veritas-ad.com", website: "https://veritas-ad.com/" },
  ],
  KY: [
    { name: "D. Craig Rushing", company: "RC3", city: "Lexington", email: "craig@rc3.us", website: "https://www.rc3.us/" },
    { name: "Frank Pierce", company: "Frank Pierce Architecture", city: "Louisville", email: "Frank@FrankPierceArchitect.com", website: "https://www.frankpiercearchitect.com/" },
    { name: "Greg Burrus", company: "Burrus Architecture & Design", city: "Louisville", email: "info@burrusarc.com", website: "https://www.burrusarc.com/" },
    { name: "Mark Foxworth", company: "Foxworth Architecture PLLC", city: "Louisville", email: "info@foxworth-arch.com", website: "https://www.foxworth-arch.com/" },
    { name: "Jason Hoppe", company: "JH Designs", city: "Prospect", email: "info@jhdesignstudio.com", website: "https://www.jhdesignstudio.com/" },
    { name: "Ji S. Kim", company: "VBN Architects", city: "Louisville", email: "jikim@vbnarchitects.com", website: "https://vbnarchitects.com/" },
    { name: "Ken Parel-Sewell", company: "One World Architecture", city: "Louisville", email: "imagine@oneworldarchitecture.com", website: "https://www.oneworldarchitecture.com/" },
    { name: "Jennifer Nix", company: "Bayus Design Works", city: "Louisville", email: "jennifer@bayusdesign.com", website: "http://www.bayusdesign.com/" },
    { name: "Scott Guyon", company: "Guyon Architects", city: "Lexington", email: "guyon_design@msn.com", website: "https://www.guyonarchitecture.com/" },
    { name: "Romi Kalova", company: "Pohl Rosa Pohl Architects", city: "Lexington", email: "romi@prparc.com", website: "https://prparc.com/" },
    { name: "Lynsey Jordan", company: "Alt32 Architecture + Design", city: "Lexington", email: "lynsey@alt32.com", website: "https://www.alt32.com" },
    { name: "Baron Gibson", company: "Gibson Taylor Thompson", city: "Lexington", email: "baron@gibsontaylorthompson.com", website: "https://www.gibsontaylorthompson.com/" },
    { name: "Roberto de Leon", company: "De Leon & Primmer Architecture Workshop", city: "Louisville", email: "office@deleon-primmer.com", website: "https://www.dpa-architects.com" },
  ],
  LA: [
    { name: "Trey Pamplin", company: "Brian Gille Architects, LTD", city: "New Orleans", email: "tpamplin@gillearchitects.com", website: "https://gillearchitects.com/" },
    { name: "Daniel Zangara", company: "Zangara + Partners", city: "New Orleans", email: "mail@zangarapartners.com", website: "https://www.zangarapartners.com/" },
    { name: "Ben Jones", company: "Al Jones Architects", city: "Baton Rouge", email: "admin@aljonesarch.com", website: "https://aljonesarchitect.com/" },
    { name: "Calvin Rice", company: "Koch and Wilson Architects", city: "New Orleans", email: "architects@kochandwilson.com", website: "https://www.kochandwilson.com/" },
    { name: "Nathan Fell", company: "Nathan Fell Architecture", city: "New Orleans", email: "office@nathanfellarchitecture.com", website: "https://www.nathanfellarchitecture.com/" },
    { name: "Amanda Carlin", company: "DNA Workshop", city: "Baton Rouge", email: "info@DNA-Workshop.com", website: "https://dna-workshop.com/" },
    { name: "Charles J. Neyrey", company: "M2 Studio", city: "New Orleans", email: "info@m2studiodesign.com", website: "https://www.m2studiodesign.com/" },
    { name: "Stephen P. Jackson", company: "Cockfield Jackson Architects", city: "Baton Rouge", email: "steve@cjarchitects.com", website: "https://www.cjarchitects.com/" },
    { name: "Michele Steib", company: "Remson Haley Herpin Architects", city: "Baton Rouge", email: "reception@rhharchitects.com", website: "https://www.rhharchitects.com" },
    { name: "Lionel Bailey", company: "Lionel F. Bailey AIA Architect LLC", city: "Baton Rouge", email: "lionel@lfbarch.com", website: "https://lfbarch.com/" },
    { name: "Terri Dreyer", company: "Nano Architecture", city: "New Orleans", email: "info@nanollc.net", website: "https://nanollc.net/" },
    { name: "Katie Watts", company: "Farmer Payne Architects", city: "Shreveport", email: "katie@farmerpaynearchitects.com", website: "https://farmerpaynearchitects.com/" },
    { name: "Tracie Ashe", company: "Practis", city: "New Orleans", email: "connect@practis.design", website: "https://www.practis.design" },
    { name: "Seth Welty", company: "Colectivo", city: "New Orleans", email: "seth@colectivonola.com.", website: "https://www.colectivonola.com" },
    { name: "Bahareh Javadi", company: "Concordia", city: "New Orleans", email: "bjavadi@concordia.com", website: "https://www.concordia.com" },
    { name: "Michael Mantese", company: "EskewDumezRipple", city: "New Orleans", email: "mmantese@eskewdumezripple.com", website: "https://www.eskewdumezripple.com" },
  ],
  MA: [
    { name: "Keith Moskow", company: "Moskow Linn Architects", city: "Boston", email: "info@moskowlinn.com", website: "https://www.moskowlinn.com" },
    { name: "Fran Amacher", company: "Amacher & Associates", city: "Cambridge", email: "fran@amacher-associates.net", website: "https://www.amacher-associates.net" },
    { name: "Henry Bobek", company: "Signature Designs Architecture", city: "Sharon", email: "henrybobek@signaturedesignsarchitecture.com", website: "https://signaturedesignsarchitecture.com" },
    { name: "Matthew Holmes", company: "MJH Architects", city: "Bridgewater", email: "holmesarch@gmail.com", website: "https://www.mjharchitects.com" },
    { name: "Evan Stellman", company: "Khalsa Design Inc.", city: "Somerville", email: "khalsadesign@tkgeast.com", website: "https://kdiarch.com" },
    { name: "Vincent James Sorrentino", company: "Studio S Architecture", city: "Stoughton", email: "info@studiosarchitecture.net", website: "https://www.studiosarchitecture.net" },
    { name: "Stephen Kelleher", company: "Stephen Kelleher Architects", city: "Fairhaven", email: "steve@stephenkelleherarchitects.com", website: "https://stephenkelleherarchitects.com" },
    { name: "Amy Bloom", company: "Amy Bloom Architecture", city: "Brookline", email: "amyebloom@gmail.com", website: "https://amybloomarchitecture.com" },
    { name: "John Winslow", company: "Winslow Architects Inc.", city: "Arlington", email: "office@winslowarchitects.com", website: "https://winslowarchitects.com" },
    { name: "Halsey Smith", company: "Flavin Architects", city: "Boston", email: "hsmith@flavinarchitects.com", website: "https://www.flavinarchitects.com" },
    { name: "Mills Whitaker", company: "Mills Whitaker Architects", city: "Arlington", email: "mwallc@millswhitaker.com", website: "https://www.millswhitaker.com" },
    { name: "Stephen Egan", company: "Egan Architects", city: "Hingham", email: "steve@eganarchitects.com", website: "https://www.eganarchitects.com" },
  ],
  MD: [
    { name: "Jeff McInturff", company: "McInturff Architects", city: "Bethesda", email: "McIA@McInturffArchitects.com", website: "https://www.mcinturffarchitects.com" },
    { name: "Gregory Wiedemann", company: "Wiedemann Architects", city: "Bethesda", email: "office@wiedemannarchitects.com", website: "https://www.wiedemannarchitects.com" },
    { name: "Brian Grieb", company: "GriD Architects", city: "Baltimore", email: "INFO@GRIDARCHITECTS.COM", website: "https://www.gridarchitects.com" },
    { name: "Marta Hansen", company: "Hansen Architects", city: "Annapolis", email: "info@hansenarchitects.net", website: "https://www.hansenarchitects.net" },
    { name: "Peter Twohy", company: "2e Architects", city: "Baltimore", email: "peter@2e-architects.com", website: "https://2e-architects.com" },
    { name: "William Kirwan", company: "Muse | Kirwan Architects", city: "Bethesda", email: "wkirwan@musekirwan.com", website: "https://musekirwan.com" },
    { name: "Stephanie Sola-Sol\u00e9", company: "Sola-Sol\u00e9 Architects", city: "Bethesda", email: "stephanie@solasolearch.com", website: "https://www.solasolearch.com" },
    { name: "Devin Kimmel", company: "Kimmel Studio Architects", city: "Annapolis", email: "contact@kimmelstudio.com", website: "https://www.kimmelstudio.com" },
    { name: "Cathy Purple Cherry", company: "Purple Cherry", city: "Annapolis", email: "info@purplecherry.com", website: "https://www.purplecherry.com" },
    { name: "Carib Daniel Martin", company: "Carib Daniel Martin", city: "Kensington", email: "hello@caribdanielmartin.com", website: "https://www.caribdanielmartin.com" },
  ],
  ME: [
    { name: "David Matero", company: "David Matero Architecture", city: "Bath", email: "info@davidmatero.com", website: "https://davidmatero.com/" },
    { name: "Korina Buožys", company: "Opal", city: "Belfast", email: "contact@opalarch.us", website: "https://www.opalarch.us/" },
    { name: "Emily Mottram", company: "Mottram Architecture", city: "Cumberland", email: "info@mottramarch.com", website: "https://www.mottramarch.com/" },
    { name: "Adrienne Stauffer", company: "Kaplan Thompson Architects", city: "Portland", email: "info@kaplanthompson.com", website: "https://www.kaplanthompson.com" },
    { name: "Christopher Briley", company: "Briburn", city: "Portland", email: "design@briburn.com", website: "https://www.briburn.com" },
    { name: "William M. Hanley", company: "WMH Architects", city: "Ellsworth", email: "info@wmharchitects.com", website: "https://www.wmharchitects.com" },
    { name: "Nate Barrett", company: "Barrett Made", city: "Portland", email: "inquiry@barrettmade.com", website: "https://www.barrettmade.com" },
    { name: "Kevin Browne", company: "Kevin Browne Architecture", city: "Falmouth", email: "info@kevinbrownearchitecture.com", website: "https://www.kevinbrownearchitecture.com" },
    { name: "Amanda Cleary", company: "Caleb Johnson Studio", city: "Portland", email: "info@woodhullmaine.com", website: "https://www.calebjohnsonstudio.com" },
    { name: "Rob Whitten", company: "Whitten Architects", city: "Portland", email: "info@whittenarchitects.com", website: "https://www.whittenarchitects.com" },
    { name: "Roch Le Blanc", company: "Roch Le Blanc Architect", city: "Bangor", email: "roch@rlbarch.com", website: "https://www.rlbarch.com/" },
  ],
  MI: [
    { name: "Rosalinda Palazzolo (Owner)", company: "RP Design Studio", city: "Macomb", email: "rpdesign03@gmail.com", website: "https://rpdesignstudiollc.com" },
    { name: "Brian Neeper (Principal)", company: "Brian Neeper Architecture", city: "Birmingham", email: "contact@brianneeper.com", website: "https://www.brianneeper.com" },
    { name: "Jeff Klatt", company: "Krieger Klatt Architects", city: "Royal Oak", email: "info@kriegerklatt.com", website: "https://www.kriegerklatt.com" },
    { name: "Dawn Zuber, FAIA (Principal)", company: "Studio Z Architecture", city: "Plymouth", email: "info@studiozarch.com", website: "https://www.studiozarch.com" },
    { name: "Christopher Hornbeck", company: "Hornbeck Architects", city: "Bloomfield Hills", email: "info@hornbeckarchitects.com", website: "https://hornbeckarchitects.com" },
    { name: "Dax Richer (Owner)", company: "RG Design Company", city: "Marquette", email: "info@rg-design.co", website: "https://www.rg-design.co" },
    { name: "Lisa Franzoni", company: "CBI Design Professionals", city: "Bloomfield Hills", email: "info@cbidesign.net", website: "https://cbidesign.net" },
    { name: "Jeffrey S. Ferweda", company: "Sedgewick + Ferweda Architects", city: "Flint", email: "Jeffrey@sfarch.us", website: "https://architectsinmichigan.com" },
    { name: "John Van Brouck", company: "VanBrouck & Associates, Inc", city: "Birmingham", email: "john@vanbrouck.com", website: "https://www.vanbrouck.com/" },
    { name: "Jonathan Disbrow", company: "Disbrow Iannuzzi", city: "Ferndale", email: "info@di.studio", website: "www.di.studio" },
    { name: "David J. Mayville", company: "BMA Architects", city: "Spring Lake", email: "dmayville@bmaarch.com", website: "https://www.bmaarch.com/" },
    { name: "Strategic Director", company: "Fitzpatrick Residential Design", city: "Ypsilanti", email: "fitz@fitzresdesign.com", website: "https://www.fitzresdesign.com/" },
  ],
  MN: [
    { name: "Shelley Santine", company: "CSA Architects", city: "Shoreview", email: "Shelley@CS-Architects.com", website: "http://www.cs-architects.com" },
    { name: "Charles R. Stinson", company: "Charles R. Stinson Architecture + Design", city: "Wayzata", email: "HELLO@CHARLESRSTINSON.COM", website: "https://www.charlesrstinson.com" },
    { name: "Tim Alt", company: "ALTUS Architecture + Design", city: "Minneapolis", email: "taalt@altusarch.com", website: "https://www.altusarch.com" },
    { name: "James G. Dayton", company: "JDD Studio", city: "Minneapolis", email: "info@jddltd.com", website: "https://jddstudio.com" },
    { name: "Charlie Simmons", company: "Charlie & Co. Design", city: "St. Louis Park", email: "charlie@charlieandcodesign.com", website: "https://www.charlieandcodesign.com" },
    { name: "David Salmela, FAIA", company: "Salmela Architect", city: "Duluth", email: "info@salmelaarchitect.com", website: "https://www.salmelaarchitect.com" },
    { name: "David Heide", company: "David Heide Design Studio", city: "Minneapolis", email: "info@dhdstudio.com", website: "https://dhdstudio.com" },
    { name: "Gabriel Keller", company: "Peterssen/Keller Architecture", city: "Minneapolis", email: "info@pkarch.com", website: "https://pkarch.com" },
    { name: "Andrea Swan", company: "Swan Architecture", city: "Minneapolis", email: "hello@swanarchitecture.com", website: "https://swanarchitecture.com" },
    { name: "Jean Rehkamp Larson", company: "Rehkamp Larson Architects", city: "Minneapolis", email: "info@rehkamplarson.com", website: "https://rehkamplarson.com" },
  ],
  MO: [
    { name: "Chris Fein", company: "Forward Design Architecture", city: "Kansas City", email: "info@design-fwd.com", website: "https://design-fwd.com/" },
    { name: "David Dowell", company: "El Dorado Inc", city: "Kansas City", email: "info@eldo.us", website: "https://www.eldo.us" },
    { name: "Josh Shelton", company: "DRAW Architecture + Urban Design", city: "Kansas City", email: "draw@drawarch.com", website: "https://www.drawarch.com" },
    { name: "Matthew Hufft, AIA", company: "Hufft", city: "Kansas City", email: "info@hufft.com", website: "https://www.hufft.com" },
    { name: "Nathan Burkholder, AIA", company: "Burkholder Architecture", city: "Springfield", email: "hello@burkholderarchitecture.com", website: "https://www.burkholderarchitecture.com" },
    { name: "Andrew Wells", company: "Dake Wells Architecture", city: "Springfield", email: "awells@dake-wells.com", website: "https://www.dakewells.com" },
    { name: "Brad Satterwhite, AIA", company: "KEM STUDIO", city: "Kansas City", email: "bsatterwhite@kemstudio.com", website: "https://www.kemstudio.com" },
    { name: "Mike Killeen, AIA", company: "Killeen Studio Architects", city: "St. Louis", email: "info@killeenstudio.com", website: "https://killeenstudio.com" },
    { name: "David Schaub, AIA", company: "Schaub Projects Architecture + Design", city: "St. Louis", email: "info@schaubprojects.com", website: "https://schaubprojects.com" },
    { name: "Randy Russell", company: "Russell Architects", city: "Springfield", email: "info@russellarchitectspc.com", website: "https://russellarchitectspc.com" },
    { name: "Dick Busch", company: "Dick Busch Architects", city: "Chesterfield", email: "contact@dickbuscharchitects.com", website: "https://www.dickbuscharchitects.com/" },
    { name: "Henry Dougherty", company: "B+A Architecture", city: "Kansas City", email: "info@baarchitecture.com", website: "https://www.baarchitecture.com/" },
    { name: "Curtiss W. Byrne", company: "Curtiss W. Byrne Architect, LLC", city: "Chesterfield", email: "curtiss@cwbarchitect.com", website: "https://www.cwbarchitect.com/" },
  ],
  MS: [
    { name: "Bill Holloway", company: "Lake + Land Studio", city: "Hattiesburg", email: "info@lakeandlandstudio.com", website: "https://www.lakeandlandstudio.com" },
    { name: "Sam R. Coker", company: "Sam R. Coker Architect", city: "Ridgeland", email: "sam@srcarchitect.com", website: "https://samrcokerarchitect.com" },
    { name: "Meredith Head", company: "Design Studio Plans", city: "Madison", email: "meredith@designstudioplans.com", website: "https://designstudioplans.com" },
    { name: "Michael Howorth", company: "Howorth & Associates Architects", city: "Oxford", email: "howo@howortharch.com", website: "https://www.howortharch.com" },
    { name: "Edward H. Wikoff", company: "Edward H. Wikoff Architect", city: "Bay St Louis", email: "ed@ehw-architects.com", website: "https://www.wikoffarchitect.com/" },
    { name: "John A. Weaver", company: "Weaver Architecture", city: "Jackson", email: "info@weaverarchitects.om", website: "https://www.weaverarchitects.com/" },
    { name: "Jeff Seabold", company: "Seabold Architecture Studio", city: "Ridgeland", email: "Jeff@seabold-studio.com", website: "https://www.seabold-studio.com/" },
    { name: "Allison Anderson", company: "unabridged Architecture", city: "Bay St. Louis", email: "info@unarch.com", website: "https://www.unarch.com" },
    { name: "William H. Rosamond", company: "Rosamond Architecture, PLLC", city: "Columbus", email: "rosarch33@gmail.com", website: "https://rosamondarch.com" },
  ],
  MT: [
    { name: "Logan Hendricks", company: "Larch Architecture", city: "Billings", email: "lhendricks@larchmt.com", website: "https://www.larchmt.com" },
    { name: "David Koel", company: "Cushing Terrell", city: "Missoula", email: "info@cushingterrell.com", website: "https://www.cushingterrell.com/" },
    { name: "George Gibson", company: "Gibson Architecture", city: "Bigfork", email: "george@gibsonarchitecture.com", website: "https://www.gibsonarchitecture.com/" },
    { name: "Casey Butler", company: "CRB Design, LLC", city: "Kalispell", email: "casey@crb-design.com", website: "https://www.crb-design.com/" },
    { name: "Van K. Bryan", company: "Studio Architects", city: "Bozeman", email: "vbryan@studioarchitects.net", website: "https://www.studioarchitects.net/" },
    { name: "Paul East", company: "Uplift Architecture", city: "Bozeman", email: "paul.east@upliftarchitecture.com", website: "https://www.upliftarchitecture.com/" },
    { name: "Keith Beck", company: "KB Architecture", city: "Bigfork", email: "keith@kbarchitecture.net", website: "https://www.kbarchitecture.net/" },
    { name: "Casey", company: "Forge Design", city: "Missoula", email: "casey@forge-design.net", website: "https://www.forge-design.net/" },
    { name: "Frank Nienaber", company: "Studio 4 Architects", city: "Billings", email: "fhniv@studio4architects.com", website: "https://www.studio4architects.com" },
    { name: "Lindsay Whelan", company: "45 Architecture & Interiors", city: "Bozeman", email: "hello@45arch.com", website: "https://www.45arch.com" },
    { name: "Jessica Jellison", company: "Jessica Jellison Architect", city: "Bozeman", email: "jessica@jessicajellisondesigngroup.com", website: "https://jessicajellisonarchitect.com/" },
  ],
  NC: [
    { name: "Day Palmer", company: "Pursley Dixon Architecture", city: "Charlotte", email: "info@pursleydixon.com", website: "https://www.pursleydixon.com" },
    { name: "Toby Witte", company: "Wittehaus", city: "Charlotte", email: "toby@witteha.us", website: "https://www.witteha.us" },
    { name: "Frank Smith", company: "Frank Smith Residential Design", city: "Charlotte", email: "fsmith@franksmithdesign.com", website: "https://franksmithdesign.com" },
    { name: "Robby Johnston & Craig Kerins", company: "ThoughtCraft Architects", city: "Durham", email: "studio@thoughtcraftarchitects.com", website: "https://www.thoughtcraftarchitects.com" },
    { name: "Coby Linton", company: "Linton Architects", city: "Durham", email: "info@lintonarchitects.com", website: "https://www.lintonarchitects.com" },
    { name: "Bryan Mermans", company: "Mermans Architecture", city: "Charlotte", email: "hello@mermansarchitecture.com", website: "https://mermansarchitecture.com/" },
    { name: "Patric Le Beau", company: "le Beau Architect", city: "Wilmington", email: "lebeau.architect@gmail.com", website: "https://www.lebeauarchitect.com/" },
    { name: "David Lisle", company: "Lisle Architecture & Design", city: "Wilmington", email: "laura@lislearchitecture.com", website: "https://www.lislearchitecture.com/" },
    { name: "Carly James", company: "Pfahl Architects", city: "Charlotte", email: "info@pfahl.com", website: "https://www.pfahlarchitects.com/" },
    { name: "Brian Hollars", company: "S3Architects", city: "Wilmington", email: "info@s3architects.com", website: "https://www.s3architects.com/" },
    { name: "Ruard A. Veltman", company: "Ruard Veltman Architecture + Interiors", city: "Charlotte", email: "info@ruardveltmanarchitecture.com", website: "https://www.ruardveltmanarchitecture.com/" },
    { name: "Greg Perry", company: "Greg Perry Design", city: "Charlotte", email: "greg@gregperrydesign.com", website: "https://www.gregperrydesign.com/" },
  ],
  ND: [
    { name: "Jackson Strom", company: "Strom Architecture", city: "West Fargo", email: "hello@stromarch.com", website: "https://stromarch.com/" },
    { name: "Mike Dawson", company: "Craftwell Architecture + Construction", city: "Fargo", email: "info@wecraftwell.com", website: "https://www.chaarch.com/" },
    { name: "Jan Mevold", company: "Mevold Studio", city: "Fargo", email: "jmevold@mevoldstudio.com", website: "https://www.mevoldstudio.com/" },
    { name: "Rhet Fiskness", company: "RHET Architecture", city: "Fargo", email: "rhet@rhet-arch.com", website: "https://www.rhet-arch.com/" },
    { name: "Bobbi Hepper Olson", company: "Hepper Olson Architects", city: "Buxton", email: "bobbi@hepperolson.com", website: "https://www.hepperolson.com/" },
    { name: "Clay C. Dietrich", company: "Dietrich Homes", city: "Fargo", email: "info@dietrichhomes.com", website: "https://www.dietrichhomes.com/" },
    { name: "Hollie Kietzer", company: "Platinum Homes", city: "West Fargo", email: "hollie@platinumfargo.com", website: "https://platinumfargo.com/" },
    { name: "Strategic Director", company: "Omni Improvements", city: "West Fargo", email: "info@omni-improvements.com", website: "https://www.omni-improvements.org/" },
    { name: "Strategic Director", company: "Building Concepts", city: "Fargo", email: "info@BuildingConcepts.us", website: "https://www.buildingconcepts.us/" },
  ],
  NE: [
    { name: "Sarah Buie", company: "SPT Architecture", city: "Lincoln", email: "info@sptarchitecture.com", website: "https://www.sptarchitecture.com" },
    { name: "Strategic Directors", company: "TACKarchitects", city: "Omaha", email: "info@tackarch.com", website: "https://www.tackarch.com" },
    { name: "Strategic Directors", company: "Erickson Sullivan Architects", city: "Lincoln", email: "info@ericksonsullivan.net", website: "https://ericksonsullivan.net" },
    { name: "Geoff DeOld, Emily Andersen", company: "DeOld Andersen Architecture", city: "Omaha", email: "office@d-aarch.com", website: "https://d-aarch.com" },
    { name: "Brad Brooks", company: "B2 Lab Architeture", city: "Omaha", email: "info@b2lab.com", website: "https://www.b2lab.com/" },
    { name: "Strategic Directors", company: "Cramer Kreski Designs", city: "Omaha", email: "office@cramerkreskidesigns.com", website: "https://www.cramerkreskidesigns.com/" },
  ],
  NH: [
    { name: "Jeremy & Kimberly Bonin", company: "Bonin Architects & Associates", city: "New London", email: "info@boninarchitects.com", website: "https://www.boninarchitects.com" },
    { name: "Paul Bourbeau", company: "PHB Architects PLLC", city: "Manchester", email: "paul@phbarchitects.com", website: "https://phbarchitects.com" },
    { name: "Market Square Architects", company: "Market Square Architects", city: "Portsmouth", email: "info@marketsquarearchitects.com", website: "https://www.marketsquarearchitects.com" },
    { name: "Anne Ketterer", company: "Novo Studio Architects", city: "Manchester", email: "info@novostudioarchitects.com", website: "https://www.novostudioarchitects.com" },
    { name: "Casey Dowgiert", company: "i3 Architects", city: "Londonderry", email: "hello@i3architects.com", website: "https://www.i3architects.com" },
    { name: "Christopher Guay", company: "Elevation LLC", city: "Nashua", email: "elevatingvisions@gmail.com", website: "https://www.elevatingvisions.com" },
  ],
  NJ: [
    // 08000–8999 ZIP coverage — South/Central NJ architects (hand-curated; do not auto-append)
    { name: "Malcolm C. Burton", company: "Malcolm C. Burton Architect LLC", city: "Manahawkin", email: "architect@mcburtonaia.com", website: "https://mcburtonaia.com" },
    { name: "Stephen Giogio", company: "Liederbach & Graham Architects", city: "Haddon", email: "sgiorgio@lgarch.com", website: "https://www.lgarch.com" },
    { name: "Kimberley Hoffman", company: "Studio Hillier", city: "Princeton", email: "contact@studiohillier.com", website: "https://studiohillier.com" },
    { name: "John T. Conroy", company: "Princeton Design Collaborative", city: "Lawrenceville", email: "info@360pdc.com", website: "https://360pdc.com" },
    { name: "Susan Rochelle", company: "Susan M Rochelle Architect", city: "Milford", email: "", website: "https://www.susanrochellearchitect.com" },
  ],
  NM: [
    { name: "Jon Dick", company: "Archaeo Architects", city: "Santa Fe", email: "info@archaeoarchitects.com", website: "https://www.archaeoarchitects.com" },
    { name: "Mark Rea Baker", company: "Baker Architecture + Design", city: "Albuquerque", email: "studio@bakerad.com", website: "https://www.bakerad.com" },
    { name: "Edward Fitzgerald", company: "Edward Fitzgerald Architects", city: "Albuquerque", email: "ed@efarchitects.com", website: "https://www.efarchitects.com" },
    { name: "Michael Krupnick", company: "Krupnick Studio LLC", city: "Santa Fe", email: "architectnewmexico@gmail.com", website: "https://www.krupnickstudio.com" },
    { name: "Hector Chalé", company: "Chalé Architecture Studio", city: "Ruidoso", email: "hector@chalearchitecture.com", website: "https://www.chalearchitecture.com" },
    { name: "Steve Shaw", company: "Steve Shaw Architecture", city: "Santa Fe", email: "shawsf14@gmail.com", website: "https://shawsf.net" },
    { name: "Ron Campbell", company: "Campbell Architecture", city: "Las Cruces", email: "ron@campbellarch.com", website: "https://www.campbellarch.com/" },
    { name: "Barbara J. Felix", company: "Woven Architecture", city: "Santa Fe", email: "info@wovenarchitecture.com", website: "https://www.bjfelix.com/" },
    { name: "William Kleinschmidt", company: "William Kleinschmidt Architect", city: "Santa Fe", email: "bill@wk-architect.com", website: "https://www.wk-architect.com/" },
  ],
  NV: [
    { name: "Michael A. Gardner", company: "Studio G ARCHITECTURE", city: "Henderson", email: "info@studiogarchitecture.com", website: "https://www.studiogarchitecture.com" },
    { name: "Henry CJ Hoogland", company: "Hoogland Architecture", city: "Las Vegas", email: "CJ@hooglandarchitecture.com", website: "https://www.hooglandarchitecture.com" },
    { name: "Baron Hershberger", company: "Baron Hershberger, Architect", city: "Reno", email: "baron@hershbergerarchitecture.com", website: "https://www.hershbergerarchitecture.com/" },
    { name: "Cad Morris", company: "Morris Residential Design", city: "Gardnerville", email: "CADMORRIS@CHARTER.NET", website: "https://www.slmrd.net/" },
    { name: "Sam Updike", company: "Architectural Design Group", city: "Reno", email: "info@adgreno.com", website: "https://adgreno.wixsite.com/adgreno" },
    { name: "Jeff Frame", company: "Frame Architetcure, Inc", city: "Reno", email: "info@framearchitecture.com", website: "https://www.framearchitecture.com/" },
    { name: "Richard Luke", company: "Richard Luke Architects P.C.", city: "Las Vegas", email: "glassicart@glassicart.com", website: "https://www.richardlukearchitects.com/" },
  ],
  NY: [
    { name: "LJ Porter", company: "PorterFanna Architecture", city: "Brooklyn", email: "info@porterfanna.com", website: "https://www.porterfanna.com" },
    { name: "Andrew Hart", company: "Orange Door Architecture", city: "Brooklyn", email: "afh@od-ds.com", website: "https://www.od-ds.com" },
    { name: "Juhee Lee-Hartford", company: "River Architects", city: "Cold Spring", email: "info@riverarchitects.com", website: "https://www.riverarchitects.com" },
    { name: "Hal A. Dorfman", company: "Hal Dorfman Architects", city: "Riverdale", email: "contact@dorfmanarchitects.com", website: "https://www.dorfmanarchitects.com" },
    { name: "Paul Masi", company: "Bates Masi + Architects", city: "East Hampton", email: "info@batesmasi.com", website: "https://www.batesmasi.com" },
    { name: "John Van Oort", company: "Studio Seven Architects", city: "Albany", email: "john.vanoort@studioseventarchitects.com", website: "https://studiosevenarchitects.com" },
    { name: "Evan Sakofsky", company: "Sakofsky Architecture Studio", city: "Rye Brook", email: "evan@sakofskyarchitecture.com", website: "https://www.sakofskyarchitecture.com" },
    { name: "Jack Wettling", company: "Wettling Architects", city: "New York", email: "info@wettling.com", website: "https://www.wettling.com" },
    { name: "Jess Walker", company: "Walker Architecture", city: "Woodstock", email: "info@walkerarchitecture.com", website: "https://www.walkerarchitecture.com" },
    { name: "T.J. Costello", company: "Hierarchy Architecture + Design", city: "Manhasset", email: "info@hierarchyarchitecture.com", website: "https://www.hierarchyarchitecture.com" },
    { name: "Alexander Gorlin", company: "Alexander Gorlin Architects", city: "New York", email: "info@gorlinarchitects.com", website: "https://www.gorlinarchitects.com" },
  ],
  OH: [
    { name: "David Bullock", company: "Nau & Bullock Architects", city: "Worthingon", email: "david@naubull.com", website: "https://www.naubullockarchitects.com" },
    { name: "Richard Taylor", company: "Richard Taylor Architects", city: "Dublin", email: "rich@rtastudio.com", website: "https://rtastudio.com" },
    { name: "Jamee Parish", company: "Jamee Parish Architecture & Design", city: "Columbus", email: "jamee@jameeparish.com", website: "https://jameeparish.com" },
    { name: "Kelly Gaddes", company: "RWA Architects", city: "Cincinnati", email: "rwa@rwaarchitects.com", website: "https://rwaarchitects.com" },
    { name: "Mike Sampson", company: "Behal Sampson Dietz", city: "Columbus", email: "info@bsdarchitects.com", website: "https://bsdarchitects.com" },
    { name: "Ryan Duebber", company: "Ryan Duebber Architect", city: "Cincinnati", email: "ryan@rda-architecture.com", website: "https://www.rda-architecture.com/" },
    { name: "Mark Kawalek", company: "Kawalek Architects", city: "Cleveland", email: "KawalekArchitects@gmail.com", website: "http://www.kawalekarchitects.com/" },
    { name: "Not listed", company: "Horton Harper Architects", city: "Cleveland", email: "studio@hortonharper.com", website: "https://hortonharper.com/" },
    { name: "Andrew Maletz", company: "Maletz Architecture + Build", city: "New Albany", email: "info@maletzarchitects.com", website: "https://maletzarchitects.com/" },
    { name: "John Senhauser", company: "John Senhauser Architects", city: "Cincinnati", email: "jsenhauser@senhauserarchitects.com", website: "https://www.senhauserarchitects.com/" },
  ],
  OK: [
    { name: "Brian Fitzsimmons", company: "Fitzsimmons Architects", city: "Oklahoma City", email: "info@fitzsimmons-arch.com", website: "https://fitzsimmons-arch.com" },
    { name: "Timothy Ambrose", company: "TASK Design Inc.", city: "Oklahoma City", email: "ken@task-design.com", website: "https://task-design.com" },
    { name: "Melissa Branscomb", company: "Bockus Payne Associates Architects", city: "Oklahoma City", email: "INFO@BOCKUS-PAYNE.COM", website: "https://bockus-payne.com" },
    { name: "Charles Ward", company: "TriArch Architecture", city: "Tulsa", email: "scott@tri-arch.com", website: "https://tri-arch.com" },
    { name: "James Boswell", company: "Boswell Architect", city: "Tulsa", email: "james@boswellarchitect.com", website: "https://boswellarchitect.com" },
    { name: "Megan and Cale Lopp", company: "Green Couch Design", city: "Oklahoma City", email: "hello@greencouchdesign.net", website: "www.greencouchdesign.net" },
    { name: "Andrew C. Thomas", company: "Andrew C. Thomas Architect", city: "Oklahoma City", email: "andrew@andrewcthomas.com", website: "https://www.andrewcthomas.com/" },
    { name: "Rachel Smith-Streck", company: "TAP Architecture", city: "Oklahoma City", email: "info@tapokc.com", website: "https://www.taparchitecture.com/" },
  ],
  OR: [
    { name: "Alan Rilling", company: "Ten Over Studio", city: "Bend", email: "info@tenoverstudio.com", website: "https://www.tenoverstudio.com" },
    { name: "Kristina Haver", company: "Studio Coalesce", city: "Portland", email: "hello@studiocoalesce.com", website: "https://studiocoalesce.com" },
    { name: "Blake Koble", company: "Koble Creative Architecture", city: "Portland", email: "hello@koblecreative.com", website: "https://www.koblecreative.com" },
    { name: "Michael Daby", company: "M.O. Daby Design", city: "Portland", email: "mattd@modabydesign.com", website: "https://www.modabydesign.com" },
    { name: "Patrick Donaldson", company: "Harka Architecture", city: "Portland", email: "Office@HarkaHQ.com", website: "https://harkahq.com/" },
    { name: "Stephen Lapp", company: "Colab Architecture + Urban Design", city: "Bend", email: "colab@colabarchitecture.com", website: "https://www.colabarchitecture.com" },
    { name: "Lisa Christie", company: "Christie Architecture", city: "Portland", email: "lisa@christiearchitecture.com", website: "https://www.christiearchitecture.com/" },
    { name: "Nick Mira & Tuan Vu", company: "Propel Studio Architecture", city: "Portland", email: "hello@propelstudio.com", website: "https://www.propelstudio.com/" },
    { name: "Chris Brown & Brent Linden", company: "Observation Studio", city: "Portland", email: "info@observationstudio.com", website: "https://www.observationstudio.com/" },
    { name: "Alan W. Jones & Meaghan Bullard", company: "Jones Architecture", city: "Portland", email: "info@jonesarc.com", website: "https://www.jonesarc.com/" },
  ],
  PA: [
    { name: "Mario Gentile", company: "SHIFTSPACE", city: "Philadelphia", email: "info@shiftspacedesign.com", website: "https://shiftspacedesign.com" },
    { name: "Jules Dingle", company: "DIGSAU", city: "Philadelphia", email: "info@digsau.com", website: "https://www.digsau.com" },
    { name: "Tim Kerner", company: "Terra Studio", city: "Philadelphia", email: "info@terra-studio.com", website: "https://terrastudio.com" },
    { name: "Richard Buchanan", company: "Archer & Buchanan Architecture", city: "West Chester", email: "buchanan@archerbuchanan.com", website: "https://archerbuchanan.com" },
    { name: "Andrew Moss", company: "mossArchitects", city: "Pittsburgh", email: "mail@mossarc.com", website: "https://mossarc.com" },
    { name: "Eric Fisher", company: "FISHER ARCHitecture", city: "Pittsburgh", email: "eric@fisherarch.com", website: "https://fisherarch.com" },
    { name: "Daniel Margittai", company: "Margittai Architects", city: "Pittsburgh", email: "admin@margittai.com", website: "https://margittai.com" },
    { name: "Peter Zimmerman", company: "Peter Zimmerman Architects", city: "Berwyn", email: "Design@PZArchitects.com", website: "https://pzarchitects.com" },
    { name: "Karen Ramsey", company: "KW Ramsey Architect LLC", city: "Ardmore", email: "kwramsey53@gmail.com", website: "https://www.kwramseyarchitect.com" },
    { name: "Chris Blakelock", company: "Blakelock Architects", city: "Philadelphia", email: "info@blakelockarch.com", website: "https://blakelockarch.com" },
    { name: "Timothy Cox", company: "Meister Cox Architects", city: "Wyomissing", email: "info@meister-cox.com", website: "https://www.meister-cox.com" },
    { name: "Richard Pedranti", company: "Richard Pedranti Architect", city: "Milford", email: "richard@richardpedranti.com", website: "https://richardpedranti.com" },
    { name: "Pat Baker", company: "Gardner Fox", city: "Bryn Mawr", email: "info@gardnerfox.com", website: "https://www.gardnerfox.com" },
    { name: "Abby Plesser", company: "Bohlin Cywinski Jackson", city: "Philadelphia", email: "newbusiness@bcj.com", website: "https://www.bcj.com" },
  ],
  RI: [
    { name: "David Sisson", company: "David Sisson Architecture", city: "East Providence", email: "info@ds-arch.com", website: "https://www.ds-arch.com" },
    { name: "Barbara Thornton", company: "Brewster Thornton Group Architects", city: "Providence", email: "mail@brewsterthornton.com", website: "https://brewsterthornton.com" },
    { name: "Donald Powers", company: "Union Studio Architecture & Community Design", city: "Providence", email: "info@unionstudioarch.com", website: "https://unionstudioarch.com" },
    { name: "Peter Gill Case", company: "Truth Box Architects", city: "Providence", email: "pgc@truthbox.com", website: "https://www.truthbox.com" },
    { name: "Jason Grover", company: "Cordtsen Design Architecture", city: "Barrington", email: "jgrover@cordtsendesign.com", website: "https://cordtsendesign.com" },
    { name: "Kyna Leski", company: "3six0 Architecture", city: "Providence", email: "info@3six0.com", website: "https://3six0.com" },
    { name: "Donald Richardson", company: "Richardson Pribuss Architects", city: "Wakefield", email: "info@rp-architects.com", website: "https://rp-architects.com" },
    { name: "Alex Silva", company: "DBVW Architects", city: "Providence", email: "asilva@dbvw.com", website: "https://dbvw.com" },
    { name: "Laura Krekorian", company: "Laura Krekorian Architect", city: "Wakefield", email: "laurakrekorian@cox.net", website: "https://www.laurakrekorian.com" },
    { name: "Lisa Carlisle", company: "Lisa Carlisle Architect", city: "Jamestown", email: "lcarlisle@LisaCarlisleArchitect.com", website: "https://www.lisacarlislearchitect.com" },
    { name: "Steve Medeiros", company: "SPM Design Architect", city: "Pawtucket", email: "steve@spmdesignarchitect.com", website: "https://www.spmdesignarchitect.com" },
    { name: "Jonathan Chambers", company: "Jonathan Chambers Architects", city: "Providence", email: "jon@jcari.com", website: "https://www.jcari.com" },
    { name: "Spencer Alexander", company: "Anderson Alexander Architects", city: "Barrington", email: "Hello@Anderson-Alexander.com", website: "https://www.anderson-alexander.com" },
  ],
  SC: [
    { name: "Rachel Burton", company: "SWALLOWTAIL ARCHITECTURE", city: "Daniel Island", email: "Rachel@SwallowtailArchitecture.com", website: "https://swallowtailarchitecture.com" },
    { name: "Steve Herlong", company: "HERLONG ARCHITECTS", city: "Mt Pleasant", email: "info@herlongarchitects.com", website: "https://www.herlongarchitects.com" },
    { name: "Cooter Ramsey", company: "ALLISON RAMSEY ARCHITECTS", city: "Beaufort", email: "info@allisonramseyarchitect.com", website: "https://allisonramseyarchitect.com" },
    { name: "Timothy Sawyer", company: "CATALYST ARCHITECTS", city: "Columbia", email: "tim@catalystarchitects.com", website: "https://www.catalystarchitects.com" },
    { name: "Losse Knight", company: "LFK ARCHITECTS", city: "Charleston", email: "info@lfkarchitect.com", website: "https://lfkarchitect.com" },
    { name: "Neil Stevenson", company: "NEIL STEVENSON ARCHITECTS", city: "Charleston", email: "neil@neilstevensonarchitects.com", website: "https://www.neilstevensonarchitects.com/" },
    { name: "Whitney Newman", company: "WHITNEY NEWMAN ARCHITECTS", city: "Pawleys Island", email: "whitney@wnarchitects.com", website: "https://www.wnarchitects.com/" },
    { name: "Sara Senst", company: "Senst Architecture", city: "Charleston", email: "sara@senstarchitecture.com", website: "https://www.senstarchitecture.com/" },
    { name: "April Magill", company: "Root Down Designs, LLC", city: "Charleston", email: "info@rootdowndesigns.com", website: "https://www.rootdowndesigns.com/" },
    { name: "Ashley Hefner", company: "Hefner Residential Architecture", city: "Beaufort", email: "ashley.hefner@outlook.com", website: "https://www.hefnerresidentialarchitecture.com" },
  ],
  SD: [
    { name: "Jeff Hazard", company: "Koch Hazard Architects", city: "Sioux Falls", email: "shogan@kochhazard.com", website: "https://kochhazard.com/" },
    { name: "Jared Cuka", company: "ID8 Architecture", city: "Brookings", email: "info@id8arc.com", website: "https://id8arc.com/" },
    { name: "Mark Ciavarella", company: "Ciavarella Design", city: "Mitchell", email: "info@ciavarelladesign.com", website: "https://www.ciavarelladesign.com/" },
    { name: "Angela McKillip", company: "Arise Design Stucio", city: "Nunda", email: "amckillip@arisetodesign.com", website: "https://www.arisetodesign.com/" },
    { name: "Kait Kingman", company: "Habeeb & Associates, Inc", city: "Rapid City", email: "Architects@habeebarch.com", website: "https://habeebarch.com/" },
  ],
  TN: [
    { name: "Matt Seltzer", company: "Archimania", city: "Memphis", email: "mseltzer@archimania.com", website: "https://www.archimania.com" },
    { name: "John Sanders", company: "Sanders Pace Architecture", city: "Knoxville", email: "info@sanderspace.com", website: "https://sanderspace.com" },
    { name: "Brad Shapiro", company: "Shapiro & Company Architects", city: "Memphis", email: "admin@shapiroandco.com", website: "https://www.shapiroandco.com" },
    { name: "Tom Bauer", company: "Bauer Askew Architecture", city: "Nashville", email: "info@baueraskewarchitecture.com", website: "https://baueraskewarchitecture.com" },
    { name: "Timothy Zechar", company: "TKZ Architecture", city: "Nashville", email: "info@tkzarch.com", website: "https://tkzarch.com" },
    { name: "Matt Zink", company: "Carlton Edwards", city: "Nashville", email: "info@carlton-edwards.com", website: "https://carlton-edwards.com/" },
    { name: "Kate Kronenberg", company: "Hefferlin + Kronenberg Architects", city: "Chattanooga", email: "contact@hkarchitects.net", website: "https://www.hkarchitects.net/" },
    { name: "Michelle Chapman", company: "Chapman Residential Studio", city: "Franklin", email: "info@chapmanresidential.com", website: "https://www.chapmanresidentialstudio.com/" },
    { name: "Scott Wilson", company: "Scott Wilson Architects, LLC", city: "Franklin", email: "scott@swallc.com", website: "https://scottwilsonarchitect.com/" },
    { name: "Michael Goorevich", company: "Michael Goorevich, Architect", city: "Nashville", email: "mgoorevich@michaelgoorevich.com", website: "https://www.michaelgoorevich.com/" },
  ],
  TX: [
    { name: "Gene W. Johnston", company: "PARADIGM DESIGN", city: "Houston", email: "gene@paradigmhouston.com", website: "https://paradigmhouston.com" },
    { name: "Dawn Finley", company: "INTERLOOP ARCHITECTURE", city: "Houston", email: "info@interlooparchitecture.com", website: "https://interlooparchitecture.com" },
    { name: "Jeremy McFarland", company: "BRICKMOON DESIGN", city: "Austin", email: "hello@brickmoondesign.com", website: "https://brickmoondesign.com" },
    { name: "Matt Fajkus", company: "MF ARCHITECTURE", city: "Austin", email: "info@mfarchitecture.com", website: "https://www.mfarchitecture.com" },
    { name: "Arthur W. Andersson", company: "ANDERSSON / WISE ARCHITECTS", city: "Austin", email: "info@anderssonwise.com", website: "https://www.anderssonwise.com" },
    { name: "R. Hruska", company: "Intexure", city: "Houston", email: "info@intexure.com", website: "https://www.intexure.com" },
    { name: "Joshua Nimmo", company: "Nimmo Architecture", city: "Austin", email: "info@nimmo.am", website: "https://nimmoarchitecture.com" },
    { name: "Enrique Montenegro", company: "SHM Architects", city: "Dallas", email: "info@shmarchitects.com", website: "https://www.shmarchitects.com" },
    { name: "Jakeb Novak", company: "Specht Novak Architects", city: "Austin", email: "info@spechtnovak.com", website: "https://spechtnovak.com" },
    { name: "Ernesto Cragnolino", company: "Alter Studio", city: "Austin", email: "ernesto@alterstudio.net", website: "https://alterstudio.net/" },
    { name: "Braxton Werner", company: "Wernerfield", city: "Dallas", email: "info@wernerfield.com", website: "https://www.wernerfield.com" },
    { name: "Sarah Hannah", company: "Four Square Design Studio", city: "Houston", email: "evan@foursquaredesignstudio.com", website: "https://foursquaredesignstudio.com" },
  ],
  UT: [
    { name: "John Sparano", company: "SPARANO + MOONEY ARCHITECTURE", city: "Salt Lake City", email: "info@sparanomooney.com", website: "https://www.sparanomooney.com" },
    { name: "Warren Lloyd", company: "LLOYD ARCHITECTS", city: "Murray", email: "inquiries@lloyd-arch.com", website: "https://www.lloyd-arch.com" },
    { name: "Chris Price", company: "KLIMA ARCHITECTURE", city: "Salt Lake City", email: "hello@klimaarchitecture.com", website: "https://klimaarchitecture.com" },
    { name: "Scott Jaffa", company: "JAFFA GROUP", city: "Park City", email: "Scott@jaffagroup.net", website: "https://jaffagroup.com" },
    { name: "Nick Lorenzo", company: "Wow Atelier", city: "Salt Lake City", email: "plugin@be-wow.com", website: "https://www.wowatelier.com/" },
    { name: "Lafe Harris", company: "BHD Architects", city: "Draper", email: "lafe@bhdarchitects.com", website: "https://www.bhdarchitects.com/" },
    { name: "Kory Cox", company: "Oxford Architect", city: "Salt Lake City", email: "kory@oxfordachitectslc.com", website: "https://www.oxfordarchitectslc.com/" },
    { name: "Andrew Daigle", company: "Interfuse Architects", city: "Salt Lake City", email: "andrew@interfusearchitects.com", website: "https://www.interfusearchitects.com/" },
    { name: "Rob White", company: "Sugar House Architects", city: "Park City", email: "rob.white@sugarhousearchitects.com", website: "https://www.sugarhousearchitects.com/" },
  ],
  VA: [
    { name: "Cathy Purple Cherry", company: "Purple Cherry Architects", city: "Charlottesville", email: "info@purplecherry.com", website: "https://purplecherry.com/" },
    { name: "Tony and Francisca Alonso", company: "AV Architects + Builders", city: "Great Falls", email: "info@avarchitectsbuild.com", website: "https://avarchitectsbuild.com/" },
    { name: "Patrick Zampetti", company: "Studio Z Architecture", city: "Richmond", email: "patrick@studiozonline.com", website: "https://www.studiozonline.com/" },
    { name: "Chris Lyon", company: "Lyon Architecture", city: "Alexandria", email: "INFO@LYONARCHITECTURE.COM", website: "https://www.lyonarchitecture.com/" },
    { name: "Martin G. Yantis", company: "Sutton Yantis Associates Architects", city: "Tysons", email: "gyantis@syaa.com", website: "https://www.syaa.com/" },
    { name: "Josh McCullar", company: "Josh McCullar Architects", city: "Richmond", email: "mail@joshmccullararchitects.com", website: "https://www.joshmccullararchitects.com/" },
    { name: "CHRIS HUBBARD", company: "WHA Architecture and Planning", city: "Arlington", email: "info@whapc.com", website: "https://www.whapc.com/" },
    { name: "Leesa Mayfield", company: "DFC-LMA Architecture", city: "Winchester", email: "info@dfc-lma.com", website: "https://www.dfc-lma.com/" },
    { name: "Anila Angjeli", company: "Aline Architecture", city: "Alexandria", email: "anila@aline-architecture.com", website: "https://www.aline-architecture.com/" },
  ],
  VT: [
    { name: "Stephen M. Frey", company: "Arocordis Design", city: "Montpelier", email: "info@arocordisdesign.com", website: "https://www.arocordisdesign.com" },
    { name: "Joan Heaton", company: "Joan Heaton Architects", city: "Bristol", email: "joan@joanheatonarchitects.com", website: "https://joanheatonarchitects.com" },
    { name: "John McLeod", company: "McLeod Kredell Architects", city: "Middlebury", email: "info@mcleod-architects.com", website: "https://www.mcleod-architects.com" },
    { name: "Brian Mac", company: "Birdseye", city: "Richmond", email: "brian@birdseyevt.com", website: "https://birdseyevt.com" },
    { name: "Adam Davis", company: "J. Graham Goldsmith Architects", city: "Burlington", email: "info@goldsmithanddavis.com", website: "https://jggarchitects.com" },
    { name: "Bill Maclay", company: "Maclay Architects", city: "Waitsfield", email: "info@maclayarchitects.com", website: "https://www.maclayarchitects.com" },
    { name: "Kristina Dahl", company: "Cushman Design Group", city: "Stowe", email: "inquiry@cushmandesign.com", website: "https://cushmandesign.com" },
    { name: "Tracey Dengler", company: "TruexCullins Architecture + Interior Design", city: "Burlington", email: "tdengler@truexcullins.com", website: "https://truexcullins.com" },
    { name: "Gregg Gossens", company: "gbA Architecture & Planning", city: "Montpelier", email: "contact@gbarchitecture.com", website: "https://www.gbarchitecture.com" },
    { name: "Prema Agate", company: "Cotton Design", city: "Newfane", email: "prema@cottondesign.com", website: "https://cottondesign.com" },
    { name: "Gabriel Stadecker", company: "Gabriel Stadecker Architect", city: "Burlington", email: "contact@stadecker.com", website: "https://www.stadecker.com" },
    { name: "Adam Ginsburg", company: "A. Ginsburg Architects", city: "Vergennes", email: "adam@aginsburgarchitects.com", website: "https://www.aginsburgarchitects.com" },
  ],
  WA: [
    { name: "Jeff Pelletier", company: "Board & Vellum", city: "Seattle", email: "info@boardandvellum.com", website: "https://www.boardandvellum.com/" },
    { name: "Kellen White", company: "Lane Williams Architects", city: "Seattle", email: "kellen@lanewilliams.com", website: "https://www.lanewilliams.com/" },
    { name: "Noelia Pirsic", company: "AOME Architects", city: "Seattle", email: "NoeliaP@AOMEarchitects.com", website: "https://www.aomearchitects.com/" },
    { name: "Matthew Coates", company: "Coates Design Architects", city: "Bainbridge Island", email: "hello@coatesdesign.com", website: "https://coatesdesign.com/" },
    { name: "Principal Architects", company: "Prentiss Balance Wickline Architects", city: "Seattle", email: "info@pbwarchitects.com", website: "https://pbwarchitects.com/" },
    { name: "Principal Architects", company: "CTA Design Builders", city: "Seattle", email: "info@ctabuilds.com", website: "https://ctabuilds.com/" },
    { name: "Principal Architects", company: "Donnally Architects", city: "Seattle", email: "info@donnallyarchitects.com", website: "http://donnallyarchitects.com/" },
    { name: "Tom Kundig", company: "Olson Kundig", city: "Seattle", email: "info@olsonkundig.com", website: "https://olsonkundig.com/" },
    { name: "Principals And Owners", company: "Fivedot Architects", city: "Seattle", email: "info@fivedotarch.com", website: "https://www.fivedotarch.com/" },
    { name: "Stephan Hampden", company: "Cast Architecture", city: "Seattle", email: "stefan@castarchitecture.com", website: "https://www.castarchitecture.com/" },
    { name: "Ray Sayers", company: "Plot Design + Architecture", city: "Seattle", email: "info@plot-design.com", website: "https://www.plot-design.com/" },
  ],
  WI: [
    { name: "John Vetter", company: "Vetter Architects", city: "Milwaukee", email: "info@vetterarchitects.com", website: "https://www.vetterarchitects.com/" },
    { name: "Brian Johnsen & Sebastian Schmaling", company: "Johnsen Schmaling Architects", city: "Milwaukee", email: "info@johnsenschmaling.com", website: "https://www.johnsenschmaling.com/" },
    { name: "Elizabeth Martin", company: "Racinowski Design Studio", city: "Brewerytown", email: "contact@racydesign.com", website: "https://www.racydesign.com/" },
    { name: "Ken Dahlin", company: "Genesis Architecture", city: "Racine", email: "info@genesisarchitecture.com", website: "https://www.genesisarchitecture.com/" },
    { name: "Julie Kardatzke", company: "Julie Kardatzke Architect", city: "Spring Green", email: "julie@jkarchitecture.com", website: "https://www.jkarchitecture.com/" },
    { name: "David Van Dixhorn", company: "Abacus Architects", city: "Sheboygan", email: "dvandixhorn@abacusarch.com", website: "https://www.abacusarchitects.net/" },
    { name: "Mike Malloy", company: "Live By Design Architects", city: "Bristol", email: "mike@livebydesignarchitects.com", website: "https://www.livebydesignarchitects.com/" },
    { name: "Strategic Directors", company: "Galbraith Carnahan Architects", city: "Wauwatosa", email: "info@galbraithcarnahan.com", website: "https://www.galbraithcarnahan.com/" },
    { name: "Melissa Destree", company: "Destree Architecture & Design", city: "Madison", email: "contact@destreearchitects.com", website: "https://www.destreearchitects.com/" },
  ],
  WV: [
    { name: "Jody Driggs", company: "Silling Architects", city: "Charleston", email: "info@silling.com", website: "https://silling.com/" },
    { name: "Michael Mills & Ryan Hess", company: "Mills Group", city: "Morgantown", email: "mmills@millsgrouponline.com", website: "https://www.millsgrouponline.com/" },
    { name: "Adam Krason", company: "ZMM Architects and Engineers", city: "Charleston", email: "zmm@zmm.com", website: "https://zmm.com/" },
    { name: "Ed Weber", company: "Ed Weber Architects", city: "Charleston", email: "ed@edweberarchitects.com", website: "https://www.edweberarchitects.com/" },
    { name: "Gus Kayafas", company: "Kayafas Architects", city: "Wheeling", email: "gkayafas@kayafasarchitects.com", website: "https://www.kayafasarchitects.com/" },
    { name: "Rosalind E. Welsh", company: "Rosalind E. Welsh", city: "Summit Point", email: "welsharch@yahoo.com", website: "https://architectrosalindwelsh.com/" },
    { name: "Dolores John", company: "Dolores John Architect", city: "Morgantown", email: "info@djohnarchitect.com", website: "https://djohnarchitect.com/" },
  ],
  WY: [
    { name: "Ramsey Skrepenski", company: "CLB Architects", city: "Jackson", email: "rskrepenski@clbarchitects.com", website: "https://clbarchitects.com/" },
    { name: "Ashley Sullivan", company: "JLF Architects", city: "Jackson", email: "info@jlfarchitects.com", website: "https://jlfarchitects.com/" },
    { name: "Kurt Dubbe & Chris Moulder", company: "Dubbe Moulder Architects", city: "Jackson", email: "info@dubbe-moulder.com", website: "https://www.dubbe-moulder.com/" },
    { name: "Katie Watts", company: "Farmer Payne Architects", city: "Jackson", email: "katie@farmerpaynearchitects.com", website: "https://farmerpaynearchitects.com/" },
    { name: "Karen Parent", company: "Dynia Architects", city: "Jackson", email: "info@dynia.com", website: "https://dynia.com/" },
    { name: "Veronica Schreibeis Smith", company: "Vera Iconica Architecture", city: "Jackson", email: "info@veraiconica.com", website: "https://veraiconica.com/" },
    { name: "Principal Architects", company: "Ward+Blake Architects", city: "Jackson", email: "info@wardblakearchitects.com", website: "https://www.wardblakearchitects.com/" },
    { name: "Bruce A. Hawtin", company: "Hawtin Jorgensen Architects", city: "Jackson", email: "info@hawtinjorgensen.com", website: "https://hawtinjorgensen.com/" },
    { name: "John Carney & Danny Wicke", company: "Prospect Studio", city: "Jackson", email: "studio@prospectjh.com", website: "https://www.prospectjh.com/" },
  ],
};

/**
 * Find a beta-tester architect whose target zips match the homeowner's zip.
 * Returns the matching beta-tester object, or null.
 */
function findBetaTester(zipCode) {
  if (!zipCode) return null;
  const zip = String(zipCode).trim();
  for (const bt of BETA_TESTERS) {
    // Exact zip match
    if (bt.zips && bt.zips.includes(zip)) return bt;
    // Prefix-range match (e.g. "513" matches 51300–51399)
    if (bt.zipRange && bt.zipRange.prefix && zip.startsWith(bt.zipRange.prefix)) return bt;
  }
  return null;
}

/**
 * Build HTML block for architect directory.
 * For NJ: only show directory for 08000–08999 ZIPs (South/Central NJ).
 * 07000–07999 ZIPs are Sweebe Architecture territory — handled in generate-report.js.
 * Returns empty string for states not in our directory.
 */
function buildArchitectDirectoryHtml(stateCode, zipCode) {
  if (!stateCode) return '';

  // ── 1. Beta-tester zip-level routing (takes priority over everything) ──
  const betaTester = findBetaTester(zipCode);
  if (betaTester) {
    return buildSingleArchitectHtml(betaTester);
  }

  // 2. NJ ZIP-based routing
  if (stateCode === 'NJ') {
    const zip = parseInt(zipCode, 10);
    // 07000–07999: Sweebe territory, no directory (Sweebe blurb is in generate-report.js)
    if (zip >= 7000 && zip <= 7999) return '';
    // 08000–08999: show NJ architect directory
    if (zip < 8000 || zip > 8999) return '';
  }

  const architects = ARCHITECTS[stateCode];
  if (!architects || architects.length === 0) return '';

  const stateName = STATE_NAMES[stateCode] || stateCode;

  let rows = '';
  architects.forEach((a, i) => {
    const bg = i % 2 === 0 ? '#ffffff' : '#f9f9f9';
    rows += `
      <tr style="background:${bg};">
        <td style="padding:8px 12px; border-bottom:1px solid #eee; font-size:12px;">
          <strong>${a.name}</strong><br>
          <span style="color:#666;">${a.company} &bull; ${a.city}</span>
        </td>
        <td style="padding:8px 12px; border-bottom:1px solid #eee; font-size:12px; text-align:right; white-space:nowrap;">
          ${a.email ? `<a href="mailto:${a.email}?subject=Inquiry via Scopify" style="color:#3b82f6;">${a.email}</a><br>` : ''}
          <a href="${a.website}" style="color:#3b82f6; font-size:11px;" target="_blank">Website &rarr;</a>
        </td>
      </tr>`;
  });

  return `
    <div style="margin-top:30px; padding-top:20px; border-top:2px solid #e5e7eb;">
      <h3 style="color:#000; margin-bottom:4px;">&#127968; Architects in ${stateName}</h3>
      <p style="font-size:12px; color:#666; margin-top:0;">
        These architects have been vetted by Scopify and are waitlisted to join our platform.
        Forward your Qualified Project Outline to any of them as a Request for Proposal.
      </p>
      <table style="width:100%; border-collapse:collapse; margin-top:10px;" cellpadding="0" cellspacing="0">
        <tr style="background:#2c2c2c;">
          <td style="padding:8px 12px; color:#fff; font-size:12px; font-weight:bold;">Architect</td>
          <td style="padding:8px 12px; color:#fff; font-size:12px; font-weight:bold; text-align:right;">Contact</td>
        </tr>
        ${rows}
      </table>
      <p style="font-size:11px; color:#999; margin-top:8px;">
        Tell them Scopify sent you! Each architect operates independently &mdash; Scopify does not receive referral fees.
      </p>
    </div>`;
}

/**
 * Build HTML block for a single beta-tester architect.
 * Same visual style as the directory table, but with one row
 * and messaging tailored to the beta-test context.
 */
function buildSingleArchitectHtml(bt) {
  const location = bt.state ? `${bt.city}, ${bt.state}` : bt.city;
  return `
    <div style="margin-top:30px; padding-top:20px; border-top:2px solid #e5e7eb;">
      <h3 style="color:#000; margin-bottom:4px;">&#127968; Recommended Architect in ${location}</h3>
      <p style="font-size:12px; color:#666; margin-top:0;">
        This architect is a vetted Scopify partner serving your area.
        Forward your Qualified Project Outline to them as a Request for Proposal.
      </p>
      <table style="width:100%; border-collapse:collapse; margin-top:10px;" cellpadding="0" cellspacing="0">
        <tr style="background:#2c2c2c;">
          <td style="padding:8px 12px; color:#fff; font-size:12px; font-weight:bold;">Architect</td>
          <td style="padding:8px 12px; color:#fff; font-size:12px; font-weight:bold; text-align:right;">Contact</td>
        </tr>
        <tr style="background:#ffffff;">
          <td style="padding:8px 12px; border-bottom:1px solid #eee; font-size:12px;">
            <strong>${bt.name}</strong><br>
            <span style="color:#666;">${bt.company} &bull; ${location}</span>
          </td>
          <td style="padding:8px 12px; border-bottom:1px solid #eee; font-size:12px; text-align:right; white-space:nowrap;">
            ${bt.email ? `<a href="mailto:${bt.email}?subject=Inquiry via Scopify" style="color:#3b82f6;">${bt.email}</a><br>` : ''}
            <a href="${bt.website}" style="color:#3b82f6; font-size:11px;" target="_blank">Website &rarr;</a>
          </td>
        </tr>
      </table>
      <p style="font-size:11px; color:#999; margin-top:8px;">
        Tell them Scopify sent you! This architect operates independently &mdash; Scopify does not receive referral fees.
      </p>
    </div>`;
}

module.exports = { ARCHITECTS, BETA_TESTERS, STATE_NAMES, buildArchitectDirectoryHtml };