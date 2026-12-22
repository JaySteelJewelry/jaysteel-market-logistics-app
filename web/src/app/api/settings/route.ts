import { apiAuth, audit } from "@/lib/auth";
import { first, now, run } from "@/lib/db";
import { getSettings, getVendorProfile } from "@/lib/data";
import { PLAN_LIMITS } from "@/lib/plans";
import { fail, isSameOrigin, json, readJson, str } from "@/lib/http";
import type { StateCode, VendorProfile, WorkspaceSettings } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROFILE_FIELDS: (keyof VendorProfile)[] = [
  "businessName",
  "contactName",
  "email",
  "phone",
  "website",
  "address",
  "city",
  "state",
  "category",
  "products",
  "booth",
  "insurance",
  "license",
  "ein",
  "pitch",
  "priorMarkets",
  "social",
];

export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  if (auth.role === "member") return fail("Only admins can change settings.", 403);

  const body = await readJson(request);
  const section = str(body.section, 30);
  const stamp = now();

  if (section === "workspace") {
    const name = str(body.name, 80);
    if (name.length < 2) return fail("Workspace name is required.");
    const timezone = str(body.timezone, 60) || "America/New_York";
    await run("UPDATE workspaces SET name = ?, timezone = ? WHERE id = ?", [name, timezone, auth.workspace.id]);
    const settingsRow = await first<{ data_json: string }>(
      "SELECT data_json FROM settings WHERE workspace_id = ?",
      [auth.workspace.id],
    );
    let settingsData: Record<string, unknown> = {};
    try {
      settingsData = settingsRow
        ? (JSON.parse(settingsRow.data_json) as Record<string, unknown>)
        : {};
    } catch {
      settingsData = {};
    }
    settingsData.timezone = timezone;
    await run(
      `INSERT INTO settings (workspace_id, data_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      [auth.workspace.id, JSON.stringify(settingsData), stamp],
    );
    await audit(auth.workspace.id, auth.user.id, "workspace.updated", name);
    return json({ ok: true });
  }

  if (section === "vendor") {
    const current = (await getVendorProfile(auth.workspace.id)) ?? ({} as VendorProfile);
    const next: VendorProfile = { ...current };
    for (const field of PROFILE_FIELDS) {
      if (field in body) {
        const value = body[field];
        if (typeof value === "boolean") next[field] = value as never;
        else (next[field] as string) = str(value, field === "pitch" || field === "products" ? 2500 : 200);
      }
    }
    if (typeof body.power === "boolean") next.power = body.power;
    await run(
      `INSERT INTO vendor_profiles (workspace_id, data_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      [auth.workspace.id, JSON.stringify(next), stamp],
    );
    await audit(auth.workspace.id, auth.user.id, "vendor_profile.updated", next.businessName);
    return json({ ok: true });
  }

  if (section === "autopilot") {
    const current = await getSettings(auth.workspace.id);
    if (!current) return fail("Settings are not initialised for this workspace.", 409);
    // Rebuild explicitly so stale keys from older settings shapes are dropped.
    const next: WorkspaceSettings = {
      autopilot: {
        enabled: current.autopilot.enabled,
        cadence: current.autopilot.cadence,
        minRelevance: current.autopilot.minRelevance,
      },
      alerts: { ...current.alerts },
      scan: { states: [...current.scan.states] },
    };

    const a = body.autopilot as Record<string, unknown> | undefined;
    if (a) {
      if (typeof a.enabled === "boolean") next.autopilot.enabled = a.enabled;
      if (a.cadence === "hourly" || a.cadence === "daily" || a.cadence === "weekly") {
        next.autopilot.cadence = a.cadence;
      }
      if (typeof a.minRelevance === "number") {
        next.autopilot.minRelevance = Math.max(0, Math.min(100, Math.round(a.minRelevance)));
      }
    }
    const s = body.scan as Record<string, unknown> | undefined;
    if (s && Array.isArray(s.states)) {
      const states = s.states.filter((v): v is StateCode => v === "GA" || v === "FL");
      if (states.length) next.scan.states = states;
    }
    const al = body.alerts as Record<string, unknown> | undefined;
    if (al) {
      if (typeof al.enabled === "boolean") next.alerts.enabled = al.enabled;
      if (typeof al.daysBefore === "number") {
        next.alerts.daysBefore = Math.max(1, Math.min(30, Math.round(al.daysBefore)));
      }
    }

    await run(
      `INSERT INTO settings (workspace_id, data_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      [auth.workspace.id, JSON.stringify(next), stamp],
    );
    await audit(auth.workspace.id, auth.user.id, "autopilot.updated", next.scan.states.join("+"));
    return json({ ok: true });
  }

  if (section === "plan") {
    const plan = str(body.plan, 20);
    if (!(plan in PLAN_LIMITS)) return fail("Unknown plan.");
    const memberCount = await first<{ n: number }>(
      "SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ?",
      [auth.workspace.id],
    );
    const limit = PLAN_LIMITS[plan as keyof typeof PLAN_LIMITS];
    if (Number(memberCount?.n ?? 0) > limit.seats) {
      return fail(`The ${limit.label} plan supports ${limit.seats} seats. Remove members first.`);
    }
    await run("UPDATE workspaces SET plan = ? WHERE id = ?", [plan, auth.workspace.id]);
    await audit(auth.workspace.id, auth.user.id, "plan.changed", plan);
    return json({ ok: true, plan });
  }

  return fail("Unknown settings section.");
}
