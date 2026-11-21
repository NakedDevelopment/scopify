/** Prototype v2 `GOALS` ids → labels (os-lead goals). */
export const GOAL_LABELS: Record<string, string> = {
  "growing-family": "Room for a growing family",
  "ample-natural-light": "Ample natural light",
  "working-kitchen": "A kitchen that fits cooks and company",
  "office-study": "Dedicated office or study space",
  "dedicated-office": "Dedicated office or study space",
  "open-concept-living": "Open-concept living areas",
  "built-ins-millwork": "Built-ins and custom millwork",
  "old-charm-character": "Old-house charm and character",
  "historic-preservation": "Meets my town’s historic preservation rules",
  multigenerational: "Space for parents or adult kids to live with us",
  "energy-efficiency": "Energy efficiency",
  "gathering-spaces": "Room to gather and entertain",
};

export const PRACTICE_ASPIRATIONS = [
  "old-charm-character",
  "built-ins-millwork",
  "ample-natural-light",
  "sense-of-place",
  "historic-preservation",
];

export function goalLabel(idOrText: string): string {
  return GOAL_LABELS[idOrText] || idOrText;
}