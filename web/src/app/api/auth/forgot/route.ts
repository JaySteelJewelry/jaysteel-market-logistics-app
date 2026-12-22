import crypto from "node:crypto";
import { findUserByEmail, randomId, sha256 } from "@/lib/auth";
import { first, now, run } from "@/lib/db";
import { getIp, isSameOrigin, json, rateLimit, readJson, str, validEmail } from "@/lib/http";
import { mailConfigured, sendEmail } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GENERIC = {
  ok: true,
  message: "If that address has an account, a reset link is on its way.",
};

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "Cross-origin request refused." }, 403);
  const ip = getIp(request);
  const limit = await rateLimit(`forgot:${ip}`, 5, 3600);
  if (!limit.ok) {
    return json({ error: "Too many reset requests. Try again later." }, 429);
  }

  const body = await readJson(request);
  const email = str(body.email, 254).toLowerCase();
  if (!validEmail(email)) return json(GENERIC);

  const user = await findUserByEmail(email);
  if (!user) return json(GENERIC);
  const flag = await first<{ is_demo: number }>("SELECT is_demo FROM users WHERE id = ?", [user.id]);
  if (flag?.is_demo) return json(GENERIC);

  const token = crypto.randomBytes(32).toString("base64url");
  await run("DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL", [user.id]);
  await run(
    `INSERT INTO password_resets (id, user_id, token_hash, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [
      randomId("rst"),
      user.id,
      sha256(token),
      now(),
      new Date(Date.now() + 3_600_000).toISOString(),
    ],
  );

  const origin = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  const resetUrl = `${origin}/reset?token=${encodeURIComponent(token)}`;
  let emailed = false;
  if (mailConfigured()) {
    const sent = await sendEmail({
      to: email,
      subject: "Reset your VendorScout password",
      body: [
        "Someone asked to reset the password for this VendorScout account.",
        "",
        `Open this link within 60 minutes: ${resetUrl}`,
        "",
        "If this was not you, ignore this email — your current password still works.",
      ].join("\n"),
    });
    emailed = sent.sent;
  }

  // With no mail provider configured, development answers with the link so the
  // flow can be exercised. Production never does this.
  const devResetUrl = !emailed && process.env.NODE_ENV !== "production" ? resetUrl : undefined;
  return json({ ...GENERIC, devResetUrl });
}
