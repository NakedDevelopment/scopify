import { useCallback, useEffect, useState } from "react";
import { OS_DASHBOARD_FIXTURE } from "./fixtureData";
import type { DashboardPayload } from "./types";

const REFRESH_MS = 2 * 60 * 1000;

function v3FixtureMode(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("v3fixture") === "1";
  } catch {
    return false;
  }
}

function functionsBase(): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return base || "";
}

async function fetchGetQpos(email: string): Promise<DashboardPayload> {
  const res = await fetch(`${functionsBase()}/.netlify/functions/get-qpos?email=${encodeURIComponent(email)}`, {
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) {
    const err = new Error(data.error || "Failed to load dashboard") as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data as DashboardPayload;
}

export function useDashboardData(email: string | undefined, enabled: boolean) {
  const [payload, setPayload] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<{ message: string; status?: number; code?: string } | null>(null);

  const load = useCallback(
    async (quiet = false) => {
      if (!enabled) return;
      if (v3FixtureMode()) {
        setPayload(OS_DASHBOARD_FIXTURE);
        setError(null);
        setLoading(false);
        return;
      }
      if (!email) {
        setLoading(false);
        return;
      }
      if (!quiet) setLoading(true);
      try {
        const data = await fetchGetQpos(email);
        setPayload(data);
        setError(null);
      } catch (e) {
        const err = e as Error & { status?: number; code?: string };
        if (!quiet) {
          setError({
            message: err.message,
            status: err.status,
            code: err.code,
          });
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [email, enabled],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(() => {
    if (!enabled || v3FixtureMode() || !email) return;
    const t = window.setInterval(() => void load(true), REFRESH_MS);
    const onVis = () => {
      if (!document.hidden) void load(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [email, enabled, load]);

  return { payload, loading, error, reload: () => load(false) };
}