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

  const workspaces = await all<{ id: string; data_json: string; plan: string }>(
    `SELECT w.id, s.data_json, w.plan FROM workspaces w
       JOIN settings s ON s.workspace_id = w.id
      ORDER BY w.created_at ASC LIMIT 3`,
  );

  const results: {
    workspaceId: string;
    status: string;
    discovered: number;
    verified: number;
    reason?: string;
  }[] = [];

  for (const ws of workspaces) {
    if (Date.now() - startedAt > 240_000) break;
    let settings: WorkspaceSettings;
    try {
      settings = JSON.parse(ws.data_json) as WorkspaceSettings;
    } catch {
      continue;
    }
    if (!settings.autopilot?.enabled) {
      results.push({ workspaceId: ws.id, status: "skipped", discovered: 0, verified: 0, reason: "autopilot off" });
      continue;
    }
    const last = await first<{ started_at: string }>(
      "SELECT started_at FROM runs WHERE workspace_id = ? ORDER BY started_at DESC LIMIT 1",
      [ws.id],
    );
    const due = CADENCE_MS[settings.autopilot.cadence] ?? CADENCE_MS.daily;
    if (last && Date.now() - new Date(last.started_at).getTime() < due) {
      results.push({ workspaceId: ws.id, status: "skipped", discovered: 0, verified: 0, reason: "not due" });
      continue;
    }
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
