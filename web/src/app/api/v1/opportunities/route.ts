import { all, count } from "@/lib/db";
import { apiKeyAuth, fail, getIp, json, rateLimit } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public read-only feed for partners and automations.
 * Authorization: Bearer vs_live_…
 * GET /api/v1/opportunities?state=GA&county=Fulton&since=2026-11-01&page=1
 */
export async function GET(request: Request) {
  const auth = await apiKeyAuth(request);
  if (!auth) {
    return fail(
      "A valid API key is required. Create one under Settings, then API, and send it as 'Authorization: Bearer vs_live_…'.",
      401,
    );
  }
  const limit = await rateLimit(`v1:${getIp(request)}`, 120, 60);
  if (!limit.ok) return fail("Rate limit: 120 requests per minute.", 429, { retryAfter: limit.retryAfter });

  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const county = url.searchParams.get("county");
  const q = url.searchParams.get("q");
  const since = url.searchParams.get("since");
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("perPage") ?? 50)));

  const where = ["workspace_id = ?", "status != 'skipped'"];
  const params: (string | number)[] = [auth.workspaceId];
  if (state === "GA" || state === "FL") {
    where.push("state = ?");
    params.push(state);
  }
  if (county) {
    where.push("county = ?");
    params.push(county);
  }
  if (q) {
    where.push("(title LIKE ? OR org LIKE ? OR city LIKE ?)");
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (since) {
    where.push("event_date >= ?");
    params.push(since);
  }
  const total = await count(`SELECT COUNT(*) AS n FROM opportunities WHERE ${where.join(" AND ")}`, params);
  const rows = await all<Record<string, string | number | null>>(
    `SELECT id, title, org, state, county, city, event_date, end_date, category, fee,
            deadline, verified, relevance, url, registration_url, source, discovered_at
       FROM opportunities WHERE ${where.join(" AND ")}
      ORDER BY CASE WHEN event_date = '' THEN 1 ELSE 0 END, event_date ASC
      LIMIT ? OFFSET ?`,
    [...params, perPage, (page - 1) * perPage],
  );

  return json({
    ok: true,
    meta: { total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)), coverage: "Georgia + Florida" },
    data: rows,
  });
}
