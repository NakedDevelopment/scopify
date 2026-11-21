/** Maria Marchetti QPO — matches Prototype v2 `seed()` + `outlineCard()` totals. */
export const MARIA_LINE_ITEMS_JSON = JSON.stringify({
  renovations: [
    {
      name: "Kitchen",
      value: 150035,
      finish: "Good",
      intensity: "Full gut",
      floor: "1st",
      note: "Open to the family room if possible",
    },
    {
      name: "Bathroom · full",
      value: 40768,
      finish: "Good",
      intensity: "Full gut",
      floor: "2nd",
    },
    {
      name: "Bedroom · primary",
      value: 49674,
      finish: "Good",
      intensity: "Reconfigure",
      floor: "2nd",
    },
  ],
  additions: [
    {
      name: "Family Room",
      value: 101506,
      finish: "Good",
      floor: "1st",
      note: "Off the kitchen, facing the yard",
    },
    {
      name: "Mudroom",
      value: 35564,
      finish: "Good",
      floor: "1st",
      builtin: true,
    },
  ],
  wholeHouse: [
    {
      name: "Exterior door replacement",
      value: 6944,
      qty: "2 door",
      floor: "1st",
    },
  ],
  upgrades: [
    {
      name: "Contractor premium add-ons",
      value: 53829,
      spec: "Project management, protection, demolition logistics",
    },
  ],
});

export const MARIA_GOAL_IDS = ["growing-family", "ample-natural-light", "working-kitchen"];