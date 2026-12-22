import { all, first, now, run } from "@/lib/db";
import { cronAuthorized } from "@/lib/cron";
import { getSettings } from "@/lib/data";
import { fail, json } from "@/lib/http";
import { mailConfigured, sendEmail } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Time budget for sending digests, leaving room to build the response. */
const ALERT_BUDGET_MS = 90_000;

type DueRow = {
  id: string;
  title: string;
  deadline: string;
  city: string;
  county: string;
  state: string;
  fee: string;
  url: string;
  registration_url: string;
};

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
      "Deadline alerts are disabled. Set CRON_SECRET in the environment and call this endpoint from your scheduler.",
      503,
    );
  }
  if (!cronAuthorized(request)) return fail("Unauthorized.", 401);

  const origin = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  const today = new Date().toISOString().slice(0, 10);
  // Every workspace gets a digest; the time budget stops the loop before the
  // request times out, and `unprocessed` reports anything left for the next run.
  const workspaces = await all<{ id: string; name: string }>(
    "SELECT id, name FROM workspaces ORDER BY created_at ASC",
  );

  const results: { workspaceId: string; status: string; due: number; reason?: string }[] = [];

  for (const ws of workspaces) {
    if (Date.now() - startedAt > ALERT_BUDGET_MS) break;
    const settings = await getSettings(ws.id);
    if (!settings?.alerts.enabled) {
      results.push({ workspaceId: ws.id, status: "skipped", due: 0, reason: "alerts off" });
      continue;
    }
    const owner = await first<{ email: string }>(
      `SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.workspace_id = ? AND m.role = 'owner' LIMIT 1`,
      [ws.id],
    );
    if (!owner) {
      results.push({ workspaceId: ws.id, status: "skipped", due: 0, reason: "no owner email" });
      continue;
    }

    const horizon = new Date(Date.now() + settings.alerts.daysBefore * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const due = await all<DueRow>(
      `SELECT o.id, o.title, o.deadline, o.city, o.county, o.state, o.fee, o.url, o.registration_url
         FROM opportunities o
        WHERE o.workspace_id = ? AND o.deadline >= ? AND o.deadline <= ?
          AND o.status IN ('new', 'reviewing')
          AND NOT EXISTS (
            SELECT 1 FROM deadline_alerts d
             WHERE d.workspace_id = o.workspace_id AND d.opportunity_id = o.id
          )
        ORDER BY o.deadline ASC LIMIT 25`,
      [ws.id, today, horizon],
    );
    if (!due.length) {
      results.push({ workspaceId: ws.id, status: "clear", due: 0 });
      continue;
    }
    if (!mailConfigured()) {
      results.push({
        workspaceId: ws.id,
        status: "skipped",
        due: due.length,
        reason: "email delivery is not connected",
      });
      continue;
    }

    const lines = [
      `VendorScout deadline digest for ${ws.name}`,
      `${due.length} application${due.length === 1 ? "" : "s"} due in the next ${settings.alerts.daysBefore} days.`,
      "",
      ...due.flatMap((row) => [
        `• ${row.title} — due ${row.deadline}${row.fee ? ` · fee ${row.fee}` : ""}`,
        `  ${[row.city || row.county, row.state].filter(Boolean).join(", ")}`,
        `  ${origin}/app/opportunities/${row.id}`,
      ]),
      "",
      `Open the radar: ${origin}/app`,
    ];
    const result = await sendEmail({
      to: owner.email,
      subject: `${due.length} vendor deadline${due.length === 1 ? "" : "s"} in the next ${settings.alerts.daysBefore} days`,
      body: lines.join("\n"),
    });
    if (!result.sent) {
      results.push({ workspaceId: ws.id, status: "failed", due: due.length, reason: result.reason });
      continue;
    }
    for (const row of due) {
      await run(
        "INSERT OR IGNORE INTO deadline_alerts (workspace_id, opportunity_id, sent_at) VALUES (?, ?, ?)",
        [ws.id, row.id, now()],
      );
    }
    results.push({ workspaceId: ws.id, status: "sent", due: due.length });
  }

  return json({
    ok: true,
    ranAt: now(),
    results,
    ...(results.length < workspaces.length ? { unprocessed: workspaces.length - results.length } : {}),
  });
}
