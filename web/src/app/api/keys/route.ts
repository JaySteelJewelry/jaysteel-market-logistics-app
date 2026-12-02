import crypto from "node:crypto";
import { apiAuth, audit, randomId, sha256 } from "@/lib/auth";
import { count, now, run } from "@/lib/db";
import { getApiKeys } from "@/lib/data";
import { fail, isSameOrigin, json, readJson, str } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  return json({ ok: true, keys: await getApiKeys(auth.workspace.id) });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  if (auth.role === "member") return fail("Only admins can create API keys.", 403);

  const body = await readJson(request);
  const name = str(body.name, 60);
  if (name.length < 2) return fail("Give the key a name.");

  const existing = await count(
    "SELECT COUNT(*) AS n FROM api_keys WHERE workspace_id = ? AND revoked_at IS NULL",
    [auth.workspace.id],
  );
  if (existing >= 10) return fail("Revoke an older key before creating another (limit 10).");

  const token = `vs_live_${crypto.randomBytes(24).toString("hex")}`;
  const id = randomId("key");
  await run(
    "INSERT INTO api_keys (id, workspace_id, name, prefix, hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [id, auth.workspace.id, name, token.slice(0, 16), sha256(token), now()],
  );
  await audit(auth.workspace.id, auth.user.id, "api_key.created", name);
  return json({ ok: true, token, id, name });
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const auth = await apiAuth();
  if (!auth) return fail("Sign in first.", 401);
  if (auth.role === "member") return fail("Only admins can revoke API keys.", 403);
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const result = await run(
    "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL",
    [now(), id, auth.workspace.id],
  );
  if (!result.changes) return fail("Key not found.", 404);
  await audit(auth.workspace.id, auth.user.id, "api_key.revoked", id);
  return json({ ok: true });
}
