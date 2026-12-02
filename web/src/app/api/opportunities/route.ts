import { apiAuth, audit } from "@/lib/auth";
import { first, now, run } from "@/lib/db";
import { listOpportunities } from "@/lib/data";
import { fail, isSameOrigin, json, readJson, str } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth();
  if (!auth) return fail("Sign in to read opportunities.", 401);
  const url = new URL(request.url);
  const result = await listOpportunities(auth.workspace.id, {
    q: url.searchParams.get("q") ?? undefined,
    state: url.searchParams.get("state") ?? undefined,
    county: url.searchParams.get("county") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    verified: url.searchParams.get("verified") ?? undefined,
    window: url.searchParams.get("window") ?? undefined,
    sort: url.searchParams.get("sort") ?? undefined,
    saved: url.searchParams.get("saved") ?? undefined,
    page: Number(url.searchParams.get("page") ?? 1),
    perPage: Number(url.searchParams.get("perPage") ?? 25),
  });
  return json({ ok: true, ...result });
}

const ACTIONS = new Set(["save", "unsave", "skip", "review", "unskip", "reset", "note"]);

export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in to update a lead.", 401);
  const body = await readJson(request);
  const id = str(body.id, 80);
  const action = str(body.action, 20);
  if (!id || !ACTIONS.has(action)) return fail("Unknown update.");

  const existing = await first<{ id: string; title: string }>(
    "SELECT id, title FROM opportunities WHERE id = ? AND workspace_id = ?",
    [id, auth.workspace.id],
  );
  if (!existing) return fail("Opportunity not found.", 404);

  const stamp = now();
  if (action === "note") {
    // notes-only update, handled below
  } else if (action === "save") {
    await run("UPDATE opportunities SET saved = 1, updated_at = ? WHERE id = ?", [stamp, id]);
  } else if (action === "unsave") {
    await run("UPDATE opportunities SET saved = 0, updated_at = ? WHERE id = ?", [stamp, id]);
  } else if (action === "skip") {
    await run("UPDATE opportunities SET status = 'skipped', updated_at = ? WHERE id = ?", [stamp, id]);
  } else if (action === "review") {
    await run("UPDATE opportunities SET status = 'reviewing', updated_at = ? WHERE id = ?", [stamp, id]);
  } else if (action === "unskip") {
    await run("UPDATE opportunities SET status = 'new', updated_at = ? WHERE id = ?", [stamp, id]);
  } else {
    await run(
      "UPDATE opportunities SET status = 'new', applied_at = NULL, saved = 0, updated_at = ? WHERE id = ? AND applied_at IS NULL",
      [stamp, id],
    );
  }

  const notes = body.notes;
  if (typeof notes === "string") {
    await run("UPDATE opportunities SET notes = ?, updated_at = ? WHERE id = ? AND workspace_id = ?", [
      notes.slice(0, 2000),
      stamp,
      id,
      auth.workspace.id,
    ]);
  }

  await audit(auth.workspace.id, auth.user.id, `lead.${action}`, existing.title);
  return json({ ok: true });
}
