import { apiAuth, audit } from "@/lib/auth";
import { first, now, run } from "@/lib/db";
import { getApplications, getVendorProfile } from "@/lib/data";
import { fail, isSameOrigin, json, rateLimit, readJson, str } from "@/lib/http";
import { submitApplication } from "@/lib/apply";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const auth = await apiAuth();
  if (!auth) return fail("Sign in to view applications.", 401);
  return json({ ok: true, applications: await getApplications(auth.workspace.id) });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in to apply.", 401);

  const limit = await rateLimit(`apply:${auth.workspace.id}`, 40, 3600);
  if (!limit.ok) return fail("Application rate limit reached. Try again shortly.", 429);

  const body = await readJson(request);
  const eventId = str(body.eventId, 80);
  // The shared demo workspace never contacts a real organizer.
  const isDemo = auth.user.email === "demo@vendorscout.app";
  const mode = isDemo || body.mode === "draft" ? "draft" : "send";
  if (!eventId) return fail("Choose an opportunity first.");

  const profile = await getVendorProfile(auth.workspace.id);
  if (!profile || !profile.businessName) {
    return fail("Complete your vendor profile before applying.", 422, {
      code: "profile_required",
    });
  }

  try {
    const result = await submitApplication({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      eventId,
      profile,
      mode,
    });
    return json({
      ok: true,
      ...result,
      // Never hand a mailto: URL to a browser that did not ask for it.
      mailto: result.packet.mailto,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Application failed.";
    return fail(message, /not found/i.test(message) ? 404 : 500);
  }
}

const STATUSES = new Set(["ready", "submitted", "accepted", "declined", "paid", "withdrawn"]);

export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  const body = await readJson(request);
  const id = str(body.id, 80);
  const status = str(body.status, 20);
  if (!id || !STATUSES.has(status)) return fail("Unknown application update.");

  const app = await first<{ id: string; event_id: string }>(
    "SELECT id, event_id FROM applications WHERE id = ? AND workspace_id = ?",
    [id, auth.workspace.id],
  );
  if (!app) return fail("Application not found.", 404);

  await run("UPDATE applications SET status = ?, updated_at = ? WHERE id = ?", [
    status,
    now(),
    id,
  ]);
  const eventStatus =
    status === "accepted" ? "accepted" : status === "declined" ? "declined" : "applied";
  await run(
    "UPDATE opportunities SET status = ?, updated_at = ? WHERE id = ? AND workspace_id = ?",
    [eventStatus, now(), app.event_id, auth.workspace.id],
  );
  await audit(auth.workspace.id, auth.user.id, "application.status", `${id} to ${status}`);
  return json({ ok: true });
}
