import { audit, createSession, findUserByEmail, verifyPassword } from "@/lib/auth";
import { fail, getIp, isSameOrigin, json, rateLimit, readJson, str, validEmail } from "@/lib/http";
import { first, now, run } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const body = await readJson(request);
  const email = str(body.email, 254).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!validEmail(email) || !password) return fail("Enter your email and password.");

  const ip = getIp(request);
  const limit = await rateLimit(`login:${ip}:${email}`, 10, 900);
  if (!limit.ok) {
    return fail(`Too many attempts. Try again in ${Math.ceil(limit.retryAfter / 60)} minutes.`, 429);
  }

  const user = await findUserByEmail(email);
  if (!user || !(await verifyPassword(password, user.password_salt, user.password_hash))) {
    return fail("Email or password is incorrect.", 401);
  }
  const membership = await first<{ workspace_id: string }>(
    "SELECT workspace_id FROM memberships WHERE user_id = ? ORDER BY created_at ASC LIMIT 1",
    [user.id],
  );
  if (!membership) return fail("This account has no workspace.", 403);

  await createSession(user.id, membership.workspace_id);
  await run("UPDATE users SET last_login_at = ? WHERE id = ?", [now(), user.id]);
  await audit(membership.workspace_id, user.id, "auth.login", `Signed in from ${ip}`);
  return json({ ok: true, redirect: "/app" });
}
