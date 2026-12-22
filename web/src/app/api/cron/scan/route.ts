import { all, first, now, prunePageCache, pruneSeenLinks } from "@/lib/db";
import { cronAuthorized } from "@/lib/cron";
import { fail, json } from "@/lib/http";
import { PAGE_CACHE_MAX_TTL_HOURS } from "@/lib/page-windows";
import { SEEN_LINK_TTL_DAYS, runScan } from "@/lib/scan";
import { audit } from "@/lib/auth";
import type { WorkspaceSettings } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const CADENCE_MS = {
  hourly: 3_600_000,
  daily: 86_400_000,
  weekly: 604_800_000,
} as const;

/** How many sweeps one scheduled call starts. */
const SWEEPS_PER_CALL = 3;
/** Time budget for starting sweeps, leaving room to build the response. */
const SWEEP_BUDGET_MS = 240_000;

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}

async function handle(request: Request) {
  const startedAt = Date.now();
  if (!process.env.CRON_SECRET) {
    return fail(
      "Scheduled sweeps are disabled. Set CRON_SECRET in the environment and call this endpoint from your scheduler.",
      503,
    );
  }
  if (!cronAuthorized(request)) return fail("Unauthorized.", 401);

  // Vendor-portal link verdicts are only read inside their TTL window, so the
  // scheduled pass is the natural place to drop the expired ones.
  const prunedLinks = await pruneSeenLinks(SEEN_LINK_TTL_DAYS);
  const prunedPages = await prunePageCache(PAGE_CACHE_MAX_TTL_HOURS);

  // Pick the workspaces that are actually due, longest-waiting first. A fixed
  // `created_at` order would keep picking the same first three workspaces and
  // every workspace past them would never get a scheduled sweep.
  const hourlyCutoff = new Date(startedAt - CADENCE_MS.hourly).toISOString();
  const dailyCutoff = new Date(startedAt - CADENCE_MS.daily).toISOString();
  const weeklyCutoff = new Date(startedAt - CADENCE_MS.weekly).toISOString();
  const workspaces = await all<{ id: string; data_json: string; plan: string }>(
    `WITH candidates AS (
       SELECT w.id, w.created_at, s.data_json, w.plan,
              CASE WHEN json_valid(s.data_json) THEN s.data_json ELSE '{}' END AS settings_json,
              (SELECT MAX(r.started_at) FROM runs r WHERE r.workspace_id = w.id) AS last_run_at
         FROM workspaces w
         JOIN settings s ON s.workspace_id = w.id
     )
     SELECT id, data_json, plan
       FROM candidates
      WHERE COALESCE(json_extract(settings_json, '$.autopilot.enabled'), 0) = 1
        AND (
          last_run_at IS NULL
          OR (COALESCE(json_extract(settings_json, '$.autopilot.cadence'), 'daily') = 'hourly'
              AND last_run_at <= ?)
          OR (COALESCE(json_extract(settings_json, '$.autopilot.cadence'), 'daily') = 'weekly'
              AND last_run_at <= ?)
          OR (COALESCE(json_extract(settings_json, '$.autopilot.cadence'), 'daily') NOT IN ('hourly', 'weekly')
              AND last_run_at <= ?)
        )
      ORDER BY last_run_at IS NOT NULL, last_run_at ASC, created_at ASC
      LIMIT ?`,
    [hourlyCutoff, weeklyCutoff, dailyCutoff, SWEEPS_PER_CALL],
  );

  const results: {
    workspaceId: string;
    status: string;
    discovered: number;
    verified: number;
  }[] = [];

  for (const ws of workspaces) {
    if (Date.now() - startedAt > SWEEP_BUDGET_MS) break;
    let settings: WorkspaceSettings;
    try {
      settings = JSON.parse(ws.data_json) as WorkspaceSettings;
    } catch {
      continue;
    }
    if (!settings.autopilot?.enabled) continue;
    const agent = await first<{ id: string }>(
      "SELECT id FROM agents WHERE workspace_id = ? AND role = 'scout' ORDER BY name LIMIT 1",
      [ws.id],
    );
    const result = await runScan(ws.id, {
      agentId: agent?.id,
      trigger: "scheduler",
      maxCounties: 2,
    });
    await audit(ws.id, null, "scan.scheduled", `${result.stats.discovered} new · ${result.stats.verified} verified`);
    results.push({
      workspaceId: ws.id,
      status: result.status,
      discovered: result.stats.discovered,
      verified: result.stats.verified,
    });
  }

  return json({ ok: true, ranAt: now(), prunedLinks, prunedPages, results });
}
