/** Kanban columns — aligned with design `scopify-os.html` / stage-config. */

export const KANBAN_STAGES = [
  {
    id: "scheduling-discovery",
    label: "Scheduling Discovery",
    court: "homeowner" as const,
    hours: 36,
    expiry: "Auto-archives if not booked",
  },
  {
    id: "scheduled-discovery",
    label: "Scheduled Discovery",
    court: null,
    hours: null,
    expiry: "Awaiting the video consultation",
  },
  {
    id: "preparing-draft",
    label: "Preparing Draft",
    court: "architect" as const,
    hours: 48,
    expiry: "Draft auto-sends (non-binding). Extendable once.",
  },
  {
    id: "draft-under-review",
    label: "Draft Under Review",
    court: "homeowner" as const,
    hours: 72,
    expiry: "Auto-issues. Comments don’t pause the clock.",
  },
  {
    id: "issuing-final-contract",
    label: "Issuing Final Contract",
    court: "architect" as const,
    hours: 24,
    expiry: "Every comment must be answered",
  },
  {
    id: "awaiting-signature",
    label: "Awaiting Signature",
    court: "homeowner" as const,
    hours: 36,
    expiry: "Auto-archives. The price expires.",
  },
] as const;

const STATUS_TO_STAGE: Record<string, string> = {
  purchased: "scheduling-discovery",
  scheduling: "scheduling-discovery",
  confirmed: "scheduled-discovery",
  completed: "preparing-draft",
};

export function boardStage(deal: { status: string; consultationStage?: string | null }): string {
  const stage = (deal.consultationStage || "").trim();
  if (stage && KANBAN_STAGES.some((s) => s.id === stage)) return stage;
  return STATUS_TO_STAGE[deal.status] || "scheduling-discovery";
}

export function courtTag(court: "homeowner" | "architect" | null): string {
  if (court === "homeowner") return "Homeowner's move";
  if (court === "architect") return "Your move";
  return "No clock";
}

export function stageLabel(deal: { status: string; consultationStage?: string | null }): string {
  const id = boardStage(deal);
  return KANBAN_STAGES.find((s) => s.id === id)?.label || deal.status;
}