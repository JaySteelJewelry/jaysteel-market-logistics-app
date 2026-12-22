import { audit, hashPassword, sha256 } from "@/lib/auth";
import { first, now, run, transaction } from "@/lib/db";
import {
  fail,
  getIp,
  isSameOrigin,
  json,
  passwordProblem,
  rateLimit,
  readJson,
  str,
} from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const ip = getIp(request);
  const limit = await rateLimit(`reset:${ip}`, 10, 900);
  if (!limit.ok) return fail("Too many attempts. Try again later.", 429);

  const body = await readJson(request);
  const token = str(body.token, 200);
  const password = body.password;
  if (!token) return fail("This reset link is invalid or has expired.", 400);
  const problem = passwordProblem(password);
  if (problem) return fail(problem);

  const reset = await first<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM password_resets
      WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`,
    [sha256(token), now()],
  );
  if (!reset) return fail("This reset link is invalid or has expired.", 400);

  const { hash, salt } = await hashPassword(password as string);
  await transaction(async () => {
    await run("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?", [
      hash,
      salt,
      reset.user_id,
    ]);
    await run("UPDATE password_resets SET used_at = ? WHERE id = ?", [now(), reset.id]);
    // A reset invalidates every existing session for that account.
    await run("DELETE FROM sessions WHERE user_id = ?", [reset.user_id]);
  });

  const membership = await first<{ workspace_id: string }>(
    "SELECT workspace_id FROM memberships WHERE user_id = ? ORDER BY created_at ASC LIMIT 1",
    [reset.user_id],
  );
  if (membership) {
    await audit(membership.workspace_id, reset.user_id, "auth.password_reset", `Completed from ${ip}`);
  }

  return json({ ok: true, redirect: "/login?reset=1" });
}
