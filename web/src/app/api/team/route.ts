import crypto from "node:crypto";
import { apiAuth, audit, findUserByEmail, randomId, slugify } from "@/lib/auth";
import { all, count, first, now, run } from "@/lib/db";
import { getMembers } from "@/lib/data";
import { PLAN_LIMITS } from "@/lib/plans";
import { fail, isSameOrigin, json, readJson, str, validEmail } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  const members = await getMembers(auth.workspace.id);
  const invites = await all<{ id: string; email: string; role: string; created_at: string }>(
    "SELECT id, email, role, created_at FROM invites WHERE workspace_id = ? AND accepted_at IS NULL ORDER BY created_at DESC",
    [auth.workspace.id],
  );
  return json({ ok: true, members, invites });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  if (auth.role === "member") return fail("Only admins can invite teammates.", 403);

  const body = await readJson(request);
  const email = str(body.email, 254).toLowerCase();
  const role = body.role === "admin" ? "admin" : "member";
  if (!validEmail(email)) return fail("Enter a valid email address.");

  const plan = PLAN_LIMITS[auth.workspace.plan] ?? PLAN_LIMITS.scout;
  const seats = await count("SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ?", [
    auth.workspace.id,
  ]);
  const pending = await count(
    "SELECT COUNT(*) AS n FROM invites WHERE workspace_id = ? AND accepted_at IS NULL",
    [auth.workspace.id],
  );
  if (seats + pending >= plan.seats) {
    return fail(`The ${plan.label} plan has ${plan.seats} seats. Upgrade to add more teammates.`, 402);
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    const already = await count(
      "SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ? AND user_id = ?",
      [auth.workspace.id, existing.id],
    );
    if (already) return fail("That person is already in this workspace.", 409);
    await run(
      "INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
      [auth.workspace.id, existing.id, role, now()],
    );
    await audit(auth.workspace.id, auth.user.id, "team.member_added", email);
    return json({ ok: true, added: true, email });
  }

  const token = crypto.randomBytes(16).toString("base64url");
  await run(
    "INSERT INTO invites (id, workspace_id, email, role, token, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [randomId("inv"), auth.workspace.id, email, role, token, now()],
  );
  await audit(auth.workspace.id, auth.user.id, "team.invited", email);
  return json({
    ok: true,
    invited: true,
    email,
    joinUrl: `/signup?email=${encodeURIComponent(email)}`,
    note: "Share this link with them — the invite is claimed automatically when they sign up with this email.",
    workspace: slugify(auth.workspace.name),
  });
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  if (auth.role === "member") return fail("Only admins can remove teammates.", 403);
  const id = new URL(request.url).searchParams.get("userId") ?? "";
  if (!id) return fail("Missing member id.");
  if (id === auth.user.id) return fail("You cannot remove yourself.");
  const target = await first<{ role: string; email: string }>(
    `SELECT m.role, u.email FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = ? AND m.user_id = ?`,
    [auth.workspace.id, id],
  );
  if (!target) return fail("Member not found.", 404);
  if (target.role === "owner") return fail("The workspace owner cannot be removed.");
  await run("DELETE FROM memberships WHERE workspace_id = ? AND user_id = ?", [
    auth.workspace.id,
    id,
  ]);
  await run("DELETE FROM sessions WHERE user_id = ? AND workspace_id = ?", [
    id,
    auth.workspace.id,
  ]);
  await audit(auth.workspace.id, auth.user.id, "team.member_removed", target.email);
  return json({ ok: true });
}
