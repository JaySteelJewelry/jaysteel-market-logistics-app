import { audit, destroySession, getAuth } from "@/lib/auth";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const auth = await getAuth();
  if (auth) await audit(auth.workspace.id, auth.user.id, "auth.logout", "Session ended");
  await destroySession();
  return json({ ok: true, redirect: "/" });
}
