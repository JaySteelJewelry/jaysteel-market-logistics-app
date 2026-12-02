import { apiAuth, audit } from "@/lib/auth";
import { now } from "@/lib/db";
import { fail, isSameOrigin, json, rateLimit, readJson, str } from "@/lib/http";
import { resetWorkspaceParks, setSourceState, sourceState } from "@/lib/sources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Put a parked source back on probation with a reset counter, or clear every
 * park at once. Parks are recorded against the calling workspace only, so one
 * tenant's verdict never changes another tenant's rotation.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  if (auth.role === "member") return fail("Only admins can re-trial sources.", 403);

  const limit = await rateLimit(`retrial:${auth.workspace.id}`, 30, 3600);
  if (!limit.ok) return fail("Re-trial limit reached. Try again later.", 429);

  const body = await readJson(request);
  if (body.all === true) {
    const reset = await resetWorkspaceParks(auth.workspace.id);
    if (reset === 0) return fail("No parked sources to reset.", 409);
    await audit(
      auth.workspace.id,
      auth.user.id,
      "source.parks_reset",
      `${reset} sources back on probation`,
    );
    return json({ ok: true, reset, at: now() });
  }

  const sourceId = str(body.sourceId, 80);
  if (!sourceId) return fail("A source is required.");

  const source = await sourceState(auth.workspace.id, sourceId);
  if (!source) return fail("Source not found.", 404);
  if (source.active) return fail("That source is already active.", 409);

  await setSourceState(auth.workspace.id, sourceId, {
    active: 1,
    checks: 0,
    last_status: "retrial",
  });
  await audit(auth.workspace.id, auth.user.id, "source.retrial", source.name);

  return json({ ok: true, source: { id: source.id, name: source.name }, at: now() });
}
