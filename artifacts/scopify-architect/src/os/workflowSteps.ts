/** Seven-beat consultation arc — design Prototype v2 / stage-config. */

export const WORKFLOW_STEPS = [
  { id: "scheduling-discovery", label: "Scheduling Discovery" },
  { id: "scheduled-discovery", label: "Scheduled Discovery" },
  { id: "preparing-draft", label: "Preparing Draft" },
  { id: "draft-under-review", label: "Draft Under Review" },
  { id: "issuing-final-contract", label: "Issuing Final Contract" },
  { id: "awaiting-signature", label: "Awaiting Signature" },
  { id: "client-converted", label: "Client Converted" },
] as const;

export function activeWorkflowIndex(deal: { status: string; consultationStage?: string | null }): number {
  if (deal.status === "consultation-requested") return 0;
  const stage = (deal.consultationStage || "").trim();
  if (stage === "client-converted" || deal.status === "converted") return 6;
  const idx = WORKFLOW_STEPS.findIndex((s) => s.id === stage);
  if (idx >= 0) return idx;
  if (deal.status === "scheduling" || deal.status === "purchased") return 0;
  if (deal.status === "confirmed") return 1;
  return 0;
}