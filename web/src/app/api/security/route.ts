import {
  apiAuth,
  audit,
  clientInfo,
  findUserByEmail,
  hashPassword,
  listSessions,
  sha256,
  verifyPassword,
} from "@/lib/auth";
import { first, run } from "@/lib/db";
import { fail, isSameOrigin, json, passwordProblem, rateLimit, readJson, str } from "@/lib/http";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  const sessions = await listSessions(auth.user.id);
  const jar = await cookies();
  const currentHash = sha256(jar.get(SESSION_COOKIE)?.value ?? "");
  const current = await first<{ id: string }>(
    "SELECT id FROM sessions WHERE token_hash = ?",
    [currentHash],
  );
  return json({ ok: true, sessions, currentId: current?.id ?? null });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  const body = await readJson(request);
  const action = str(body.action, 30);
  const ip = (await clientInfo()).ip;

  if (action === "revoke_others") {
    const jar = await cookies();
    const currentHash = sha256(jar.get(SESSION_COOKIE)?.value ?? "");
    await run("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", [
      auth.user.id,
      currentHash,
    ]);
    await audit(auth.workspace.id, auth.user.id, "security.sessions_revoked", `from ${ip}`);
    return json({ ok: true, message: "All other sessions were signed out." });
  }

  if (action === "revoke") {
    const id = str(body.sessionId, 80);
    const jar = await cookies();
    const currentHash = sha256(jar.get(SESSION_COOKIE)?.value ?? "");
    await run(
      "DELETE FROM sessions WHERE id = ? AND user_id = ? AND token_hash != ?",
      [id, auth.user.id, currentHash],
    );
    await audit(auth.workspace.id, auth.user.id, "security.session_revoked", id);
    return json({ ok: true, message: "Session revoked." });
  }

  if (action === "change_password") {
    const limit = await rateLimit(`pw:${auth.user.id}`, 5, 3600);
    if (!limit.ok) return fail("Too many password changes. Try again later.", 429);
    const problem = passwordProblem(body.newPassword);
    if (problem) return fail(problem);
    const user = await findUserByEmail(auth.user.email);
    if (!user) return fail("Account not found.", 404);
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    if (!(await verifyPassword(currentPassword, user.password_salt, user.password_hash))) {
      return fail("Your current password is incorrect.", 401);
    }
    const { hash, salt } = await hashPassword(body.newPassword as string);
    const jar = await cookies();
    const currentHash = sha256(jar.get(SESSION_COOKIE)?.value ?? "");
    await run("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?", [
      hash,
      salt,
      auth.user.id,
    ]);
    await run("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", [
      auth.user.id,
      currentHash,
    ]);
    await audit(auth.workspace.id, auth.user.id, "security.password_changed", "");
    return json({ ok: true, message: "Password updated. Other devices were signed out." });
  }

  return fail("Unknown security action.");
}
