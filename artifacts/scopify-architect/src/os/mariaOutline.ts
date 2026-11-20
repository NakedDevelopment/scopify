/** Maria Marchetti QPO — matches Prototype v2 `seed()` + `outlineCard()` totals. */
export const MARIA_LINE_ITEMS_JSON = JSON.stringify({
  renovations: [
    {
      name: "Kitchen",
      value: 89200,
      finish: "Good",
      intensity: "Full gut",
      floor: "1st",
      note: "Open to the family room if possible",
    },
    {
      name: "Bathroom · Full",
      value: 38100,
      finish: "Good",
      intensity: "Reconfigure",
      floor: "2nd",
    },
    {
      name: "Bedroom · Primary",
      value: 28900,
      finish: "Good",
      intensity: "Reconfigure",
      floor: "2nd",
    },
  ],
  additions: [
    {
      name: "Family Room",
      value: 31200,
      finish: "Good",
      floor: "1st",
      note: "Off the kitchen, facing the yard",
    },
    {
      name: "Mudroom",
      value: 11600,
      finish: "Good",
      floor: "1st",
      builtin: true,
    },
  ],
  wholeHouse: [
    {
      name: "Exterior door replacement",
      value: 14390,
      qty: "2 door",
      floor: "1st",
    },
  ],
  upgrades: [
    {
      name: "Contractor premium add-ons",
      value: 29875,
      spec: "Project management, protection, demolition logistics",
    },
  ],
});

export const MARIA_GOAL_IDS = ["growing-family", "ample-natural-light", "working-kitchen"];