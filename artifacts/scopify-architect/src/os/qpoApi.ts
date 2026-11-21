function functionsBase(): string {
  return import.meta.env.BASE_URL.replace(/\/$/, "") || "";
}

export function v3FixtureMode(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("v3fixture") === "1";
  } catch {
    return false;
  }
}

export async function postUpdateQpo(
  dealId: string,
  action: string,
  email: string | undefined,
  data: Record<string, unknown> = {},
) {
  if (v3FixtureMode()) {
    return { ok: true, status: 200, j: {} as { error?: string } };
  }
  const res = await fetch(`${functionsBase()}/.netlify/functions/update-qpo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ dealId, action, email, data }),
  });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: res.ok, status: res.status, j };
}

export async function postUpdateProfile(contactId: string, body: Record<string, unknown>) {
  if (v3FixtureMode()) {
    return { ok: true, status: 200, j: {} as { error?: string } };
  }
  const res = await fetch(`${functionsBase()}/.netlify/functions/update-profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ contactId, ...body }),
  });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: res.ok, status: res.status, j };
}