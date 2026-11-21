import { useCallback, useEffect, useState } from "react";
import { FIXTURE_DETAIL_PROPS } from "./fixtureDetailProps";
import type { QpoDeal } from "./types";

export type QpoDetailProperties = {
  qpo_homeowner_name?: string;
  qpo_homeowner_zip?: string;
  homeowner_city?: string;
  homeowner_state?: string;
  qpo_scope_summary?: string;
  qpo_project_goals?: string;
  qpo_goal_tags?: string;
  qpo_line_items?: string;
  qpo_total_cost?: number | string;
  qpo_low_end_cost?: number | string;
  qpo_status?: string;
  qpo_workflow_stage?: string;
};

function functionsBase(): string {
  return import.meta.env.BASE_URL.replace(/\/$/, "") || "";
}

function v3FixtureMode(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("v3fixture") === "1";
  } catch {
    return false;
  }
}

function dealToProperties(deal: QpoDeal): QpoDetailProperties {
  return {
    qpo_homeowner_name: deal.homeownerName,
    qpo_homeowner_zip: deal.zip,
    homeowner_city: deal.city,
    qpo_scope_summary: deal.scope,
    qpo_project_goals: deal.projectGoals,
    qpo_goal_tags: Array.isArray(deal.goalTags) ? deal.goalTags.join(";") : deal.goalTags,
    qpo_line_items: deal.lineItems,
    qpo_total_cost: deal.totalCost,
    qpo_low_end_cost: deal.lowEndCost,
    qpo_status: deal.status,
    qpo_workflow_stage: deal.consultationStage || undefined,
  };
}

export function useQpoDetail(dealId: string | undefined, email: string | undefined, seedDeal?: QpoDeal | null) {
  const [props, setProps] = useState<QpoDetailProperties | null>(null);
  const [loading, setLoading] = useState(Boolean(dealId));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!dealId) return;
    if (v3FixtureMode()) {
      const fixtureProps = FIXTURE_DETAIL_PROPS[dealId];
      if (fixtureProps) {
        setProps(fixtureProps);
        setError(null);
        setLoading(false);
        return;
      }
      if (seedDeal) {
        setProps(dealToProperties(seedDeal));
        setError(null);
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`${functionsBase()}/fixtures/qpo-detail-v3.json`, { cache: "no-store" });
        const data = (await res.json()) as { properties?: QpoDetailProperties };
        setProps(data.properties ?? (data as QpoDetailProperties));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Fixture failed");
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!email) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        `${functionsBase()}/.netlify/functions/get-qpo-detail?dealId=${encodeURIComponent(dealId)}&email=${encodeURIComponent(email)}`,
        { credentials: "same-origin", cache: "no-store" },
      );
      const data = (await res.json()) as { error?: string; properties?: QpoDetailProperties };
      if (!res.ok) throw new Error(data.error || "Unable to load outline");
      setProps(data.properties ?? (data as QpoDetailProperties));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load outline");
    } finally {
      setLoading(false);
    }
  }, [dealId, email, seedDeal]);

  useEffect(() => {
    void load();
  }, [load]);

  return { props, loading, error, reload: load };
}