/* ══════════════════════════════════════════════════════════════
   activity-icons.js — Scopify
   Art for the family-activity pills on the Renovations and
   Additions steps of the calculator.

   WHY THIS FILE EXISTS
   The activity is the trunk. A homeowner does not think "I need a
   180 sq ft room off the kitchen" — they think "there is nowhere
   for the kids to do homework." Activity-first, pictured, lets a
   person who is not an architect see their own household in the
   app before they are asked to name a single room.

   THE ART CONTRACT — read before replacing anything
   get(key) returns an HTML STRING, not an SVG element. It can be
   inline SVG (what ships here), an <img>, or a <picture>. Anything
   that renders inside a square box works. That is deliberate: the
   pictograms below are PLACEHOLDERS. When the real illustrations
   land — the bubble.io set, or whatever Naked Development
   produces — they drop in as:

       'BATHING': '<img src="https://img.scopifyapp.com/activities/bathing.svg" alt="">'

   and nothing else in the calculator changes.

   Inline SVG here uses stroke="currentColor" with no hardcoded
   colour, so a pill inherits its own selected / unselected state
   from CSS. Keep that property if you replace art with SVG. If you
   replace with raster, the pill styling still works — you just lose
   colour inheritance, which is fine.

   KEYS ARE THE ACTIVITY KEYS, VERBATIM
   They must match ACTIVITY_LABEL in index.html, which in turn must
   match SD.activities in scopify-data.js. Two of them carry
   punctuation and spaces — 'HANGING OUT / ENTERTAINING' and
   'MOVING AROUND'. Do not tidy them here; they are join keys.

   Unknown key -> a neutral square. Never throws, never blank.
   ══════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  var VB = 'viewBox="0 0 48 48" width="48" height="48" fill="none" ' +
           'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" ' +
           'stroke-linejoin="round" aria-hidden="true" focusable="false"';

  function svg(body){ return '<svg ' + VB + '>' + body + '</svg>'; }

  var ART = {
    // Tub, water line, tap.
    'BATHING': svg(
      '<path d="M7 26h34v5a9 9 0 0 1-9 9H16a9 9 0 0 1-9-9v-5Z"/>' +
      '<path d="M4 26h40"/>' +
      '<path d="M14 26v-11a4 4 0 0 1 8 0v2"/>' +
      '<path d="M13 40v3M35 40v3"/>'),

    // Bottle on a rack shelf.
    'CELLARING': svg(
      '<path d="M9 10h30M9 24h30M9 38h30"/>' +
      '<path d="M20 10v5c0 2-3 3-3 6v3h10v-3c0-3-3-4-3-6v-5Z"/>' +
      '<path d="M17 24h10"/>' +
      '<circle cx="16" cy="31" r="2"/><circle cx="24" cy="31" r="2"/><circle cx="32" cy="31" r="2"/>'),

    // Washer drum and door.
    'CLEANING': svg(
      '<rect x="9" y="7" width="30" height="34" rx="4"/>' +
      '<circle cx="24" cy="27" r="8"/><circle cx="24" cy="27" r="3"/>' +
      '<path d="M14 13h6"/><circle cx="33" cy="13" r="1.4"/>'),

    // Pot with steam.
    'COOKING': svg(
      '<path d="M8 22h32v9a8 8 0 0 1-8 8H16a8 8 0 0 1-8-8v-9Z"/>' +
      '<path d="M8 26H5M40 26h3"/>' +
      '<path d="M18 16c0-3 3-3 3-6M27 16c0-3 3-3 3-6"/>'),

    // Easel and brush.
    'CREATING': svg(
      '<rect x="11" y="7" width="26" height="20" rx="2"/>' +
      '<path d="M16 41l4-14M32 41l-4-14M18 34h12"/>' +
      '<path d="M17 21l6-8 5 6 3-3 2 5"/>'),

    // Plate, fork, knife.
    'EATING': svg(
      '<circle cx="24" cy="24" r="11"/><circle cx="24" cy="24" r="6"/>' +
      '<path d="M8 9v9a3 3 0 0 0 3 3v18M8 9v8M11 9v8"/>' +
      '<path d="M40 9c-3 2-3 12 0 12v18"/>'),

    // Open book: two pages splayed from a centre spine.
    'FOCUSING': svg(
      '<path d="M24 15c-3.6-2.9-8.6-4.2-15.2-4.2v21.4c6.6 0 11.6 1.3 15.2 4.2V15Z"/>' +
      '<path d="M24 15c3.6-2.9 8.6-4.2 15.2-4.2v21.4c-6.6 0-11.6 1.3-15.2 4.2V15Z"/>' +
      '<path d="M24 15v21.4"/>' +
      '<path d="M13 18.5c2.6.2 4.9.7 6.8 1.6M13 24c2.6.2 4.9.7 6.8 1.6"/>' +
      '<path d="M35 18.5c-2.6.2-4.9.7-6.8 1.6M35 24c-2.6.2-4.9.7-6.8 1.6"/>'),

    // Sofa.
    'HANGING OUT / ENTERTAINING': svg(
      '<path d="M8 24v-6a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v6"/>' +
      '<path d="M8 24a3 3 0 0 0-3 3v7h38v-7a3 3 0 0 0-3-3 3 3 0 0 0-3 3v3H14v-3a3 3 0 0 0-3-3Z"/>' +
      '<path d="M9 34v4M39 34v4"/>'),

    // Stair run with a handrail.
    'MOVING AROUND': svg(
      '<path d="M6 40h8v-8h8v-8h8v-8h12"/>' +
      '<path d="M6 40v-4M42 12v-4"/>' +
      '<path d="M10 30l24-18"/>'),

    // Car under a garage roof.
    'PARKING': svg(
      '<path d="M6 20 24 9l18 11"/>' +
      '<path d="M11 34h26M11 34v-5l3-6h20l3 6v5"/>' +
      '<circle cx="16" cy="34" r="2.5"/><circle cx="32" cy="34" r="2.5"/>'),

    // Stacked blocks and a ball.
    'PLAYING': svg(
      '<rect x="8" y="26" width="13" height="13" rx="2"/>' +
      '<rect x="14" y="13" width="13" height="13" rx="2"/>' +
      '<circle cx="35" cy="32" r="7"/><path d="M28 32h14M35 25v14"/>'),

    // Lotus. Five petals radiating from one base point, on water.
    // The yoga flower, deliberately NOT a seated figure \u2014 a person in a
    // pose reads as a class you have to attend. A lotus reads as the
    // room being calm, which is the thing being asked about.
    'SELF-CARE': svg(
      '<path d="M24 35c-4.2-5.8-4.2-13.4 0-20.4 4.2 7 4.2 14.6 0 20.4Z"/>' +
      '<path d="M24 35c-6.2-3.6-9.4-9.8-9.2-16.6 5.2 3.4 8.6 9.6 9.2 16.6Z"/>' +
      '<path d="M24 35c6.2-3.6 9.4-9.8 9.2-16.6-5.2 3.4-8.6 9.6-9.2 16.6Z"/>' +
      '<path d="M24 35c-8 .4-14.8-3.6-18-10.6 6.6-1 13.8 3.2 18 10.6Z"/>' +
      '<path d="M24 35c8 .4 14.8-3.6 18-10.6-6.6-1-13.8 3.2-18 10.6Z"/>' +
      '<path d="M8 40c3-1.6 5-1.6 8 0s5 1.6 8 0 5-1.6 8 0"/>'),

    // Bed.
    'SLEEPING': svg(
      '<path d="M6 34V14M6 24h36a4 4 0 0 1 4 4v6M6 34h40"/>' +
      '<path d="M8 38v3M44 38v3M6 34h40v4H6z"/>' +
      '<path d="M12 24v-5h11v5"/><circle cx="17" cy="17" r="0"/>'),

    // Shelving with boxes.
    'STORING': svg(
      '<rect x="8" y="7" width="32" height="34" rx="3"/>' +
      '<path d="M8 19h32M8 30h32"/>' +
      '<rect x="12" y="10" width="9" height="7" rx="1"/>' +
      '<rect x="27" y="22" width="9" height="6" rx="1"/>' +
      '<path d="M14 33h6M28 33h6"/>')
  };

  var FALLBACK = svg('<rect x="10" y="10" width="28" height="28" rx="4"/>');

  window.ScopifyActivityIcons = {
    ART:  ART,
    has:  function(key){ return Object.prototype.hasOwnProperty.call(ART, key); },
    get:  function(key){ return ART[key] || FALLBACK; },
    keys: function(){ return Object.keys(ART); }
  };
})();
