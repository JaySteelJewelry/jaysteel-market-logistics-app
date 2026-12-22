import { audit, createSession, registerUser } from "@/lib/auth";
import {
  fail,
  getIp,
  isSameOrigin,
  json,
  passwordProblem,
  rateLimit,
  readJson,
  str,
  validEmail,
} from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const ip = getIp(request);
  const limit = await rateLimit(`signup:${ip}`, 5, 3600);
  if (!limit.ok) return fail("Too many sign-ups from this address. Try again later.", 429);

  const body = await readJson(request);
  const email = str(body.email, 254).toLowerCase();
  const name = str(body.name, 80);
  const businessName = str(body.businessName, 80);
  const state = body.state === "FL" ? "FL" : "GA";
  const password = body.password;

  if (!validEmail(email)) return fail("Enter a valid email address.");
  if (name.length < 2) return fail("Enter your name.");
  if (businessName.length < 2) return fail("Enter your business name.");
  const problem = passwordProblem(password);
  if (problem) return fail(problem);

  try {
    const { userId, workspaceId } = await registerUser({
      email,
      name,
      password: password as string,
      businessName,
      state,
    });
    await createSession(userId, workspaceId);
    await audit(workspaceId, userId, "account.created", `${email} · ${state}`);
    return json({ ok: true, redirect: "/app" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not create the account.";
    if (/already exists/i.test(message)) return fail(message, 409);
    console.error("signup error", err);
    return fail("Could not create the account. Try again.", 500);
  }
}
