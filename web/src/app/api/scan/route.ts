import { audit, apiAuth } from "@/lib/auth";
import { count } from "@/lib/db";
import { getSettings } from "@/lib/data";
import { PLAN_LIMITS } from "@/lib/plans";
import { fail, isSameOrigin, json, rateLimit, readJson, str } from "@/lib/http";
import { latestRun, runScan } from "@/lib/scan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET() {
  const auth = await apiAuth();
  if (!auth) return fail("Sign in to view scan status.", 401);
  const run = await latestRun(auth.workspace.id);
  return json({
    ok: true,
    run: run
      ? {
          id: run.id,
          status: run.status,
          startedAt: run.started_at,
          finishedAt: run.finished_at,
          agent: run.agent_name,
          stats: JSON.parse(run.stats_json || "{}"),
          log: JSON.parse(run.log_json || "[]"),
        }
      : null,
  });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in to run a sweep.", 401);
  if (auth.role === "member") return fail("Ask a workspace admin to run sweeps.", 403);

  const limit = await rateLimit(`scan:${auth.workspace.id}`, 30, 3600);
  if (!limit.ok) return fail("Sweep rate limit reached. Try again later.", 429);

  const settings = await getSettings(auth.workspace.id);
  const plan = PLAN_LIMITS[auth.workspace.plan] ?? PLAN_LIMITS.scout;
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const runsThisMonth = await count(
    "SELECT COUNT(*) AS n FROM runs WHERE workspace_id = ? AND started_at >= ?",
    [auth.workspace.id, monthStart.toISOString()],
  );
  if (runsThisMonth >= plan.scansPerMonth) {
    return fail(
      `Your ${plan.label} plan includes ${plan.scansPerMonth} sweeps per month. Upgrade to keep the fleet running.`,
      402,
    );
  }

  const body = await readJson(request);
  const agentId = str(body.agentId, 80) || undefined;
  if (agentId) {
    const owned = await count(
      "SELECT COUNT(*) AS n FROM agents WHERE id = ? AND workspace_id = ?",
      [agentId, auth.workspace.id],
    );
    if (!owned) return fail("Agent not found.", 404);
  }

  try {
    const result = await runScan(auth.workspace.id, {
      agentId,
      trigger: "manual",
      maxCounties: Math.min(plan.pagesPerScan / 4, 6),
    });
    await audit(
      auth.workspace.id,
      auth.user.id,
      "scan.completed",
      `${result.stats.discovered} new · ${result.stats.verified} verified · ${result.stats.countiesScanned} counties`,
    );
    return json({ ok: true, ...result, settings });
  } catch (err) {
    console.error("scan error", err);
    return fail("The sweep failed before it could start. Check the agent console.", 500);
  }
}
