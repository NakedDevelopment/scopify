/** Mirrors `get-qpos.js` JSON shape (subset used by the dashboard). */

export type QpoDeal = {
  id: string;
  homeownerName: string;
  zip: string;
  scope: string;
  status: string;
  consultationStage?: string | null;
  totalCost: number;
  lowEndCost: number;
  requestedAt?: string;
  consultDate?: string | null;
  signedAt?: string | null;
  discoveryHeldAt?: string | null;
  slotDateLabel?: string | null;
  slotTimeLabel?: string | null;
  otherArchitectCount?: number;
  stageExpiresAt?: string | null;
  homeownerEmail?: string;
  homeownerPhone?: string;
  feeTotal?: number | null;
};

export type ArchiveDeal = {
  id: string;
  homeownerName: string;
  zip: string;
  scope: string;
  archiveReason?: string | null;
  requestedAt?: string;
};

export type BillingState = {
  plan?: string;
  cardOnFile?: boolean;
  needsCardToAccept?: boolean;
  freeConsultationsRemaining?: number;
};

export type DashboardPayload = {
  qpos: QpoDeal[];
  archive: ArchiveDeal[];
  pausedRequests: QpoDeal[];
  selfVetted: number | null;
  selfVettedBuild: number | null;
  billing: BillingState | null;
};

export type OsNavId = "overview" | "inbox" | "consult" | "clients" | "practice" | "archive";