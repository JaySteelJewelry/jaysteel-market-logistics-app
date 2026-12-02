import { createSession, ensureDemoAccount } from "@/lib/auth";
import { fail, getIp, isSameOrigin, json, rateLimit } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const ip = getIp(request);
  const limit = await rateLimit(`demo:${ip}`, 20, 3600);
  if (!limit.ok) return fail("Demo sessions are rate limited. Sign up for a workspace instead.", 429);

  try {
    const { userId, workspaceId } = await ensureDemoAccount();
    await createSession(userId, workspaceId);
    return json({ ok: true, redirect: "/app" });
  } catch (err) {
    console.error("demo error", err);
    return fail("Could not open the demo workspace.", 500);
  }
}
