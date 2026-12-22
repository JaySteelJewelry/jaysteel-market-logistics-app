import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import crypto from "node:crypto";
import { all, first, now, run } from "./db";
import type { AuthContext, Plan } from "./types";
import { seedWorkspace } from "./seed";

export const SESSION_COOKIE = "vs_session";
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 210_000;

const enc = new TextEncoder();

function b64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

async function derive(password: string, saltB64: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const salt = new Uint8Array(Buffer.from(saltB64, "base64url"));
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: PBKDF2_ITERATIONS,
    },
    key,
    256,
  );
  return b64(new Uint8Array(bits));
}

export async function hashPassword(password: string) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  return { hash: await derive(password, salt), salt };
}

export async function verifyPassword(
  password: string,
  salt: string,
  hash: string,
): Promise<boolean> {
  const candidate = await derive(password, salt);
  const a = Buffer.from(candidate);
  const b = Buffer.from(hash);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(12).toString("hex")}`;
}

export function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "workspace"
  );
}

/**
 * The client IP used by rate limits, sessions and audit rows. A hosting proxy
 * header is trusted when named in TRUSTED_IP_HEADER (for example
 * `cf-connecting-ip` on Cloudflare, `x-real-ip` behind nginx/Caddy, or
 * `x-vercel-forwarded-for` on Vercel). Without it, the last hop of
 * X-Forwarded-For is used: that is the address the nearest proxy saw, not the
 * first entry a client can make up.
 */
export function clientIp(h: { get(name: string): string | null }): string {
  const trusted = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase();
  if (trusted) {
    const value = h.get(trusted)?.split(",")[0]?.trim();
    if (value) return value;
  }
  const hops = h
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return hops && hops.length > 0 ? hops[hops.length - 1] : "local";
}

export async function clientInfo() {
  const h = await headers();
  return { ip: clientIp(h), userAgent: h.get("user-agent") ?? "" };
}

export async function createSession(
  userId: string,
  workspaceId: string,
): Promise<{ token: string; expires: Date }> {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const { ip, userAgent } = await clientInfo();
  await run(
    `INSERT INTO sessions (id, user_id, workspace_id, token_hash, created_at, expires_at, user_agent, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      randomId("ses"),
      userId,
      workspaceId,
      sha256(token),
      now(),
      expires.toISOString(),
      userAgent.slice(0, 250),
      ip,
    ],
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
  return { token, expires };
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await run("DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
  }
  jar.delete(SESSION_COOKIE);
}

type SessionRow = {
  session_id: string;
  user_id: string;
  email: string;
  name: string;
  created_at: string;
  workspace_id: string;
  workspace_name: string;
  slug: string;
  plan: Plan;
  workspace_created_at: string;
  role: "owner" | "admin" | "member";
};

export async function getAuth(): Promise<AuthContext | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await first<SessionRow>(
    `SELECT s.id AS session_id, u.id AS user_id, u.email, u.name, u.created_at,
            w.id AS workspace_id, w.name AS workspace_name, w.slug, w.plan,
            w.created_at AS workspace_created_at, m.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspaces w ON w.id = s.workspace_id
       JOIN memberships m ON m.workspace_id = w.id AND m.user_id = u.id
      WHERE s.token_hash = ? AND s.expires_at > ?`,
    [sha256(token), now()],
  );
  if (!row) return null;
  return {
    sessionId: row.session_id,
    role: row.role,
    user: {
      id: row.user_id,
      email: row.email,
      name: row.name,
      createdAt: row.created_at,
    },
    workspace: {
      id: row.workspace_id,
      name: row.workspace_name,
      slug: row.slug,
      plan: row.plan,
      createdAt: row.workspace_created_at,
    },
  };
}

export async function requireAuth(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  return auth;
}

/** Route-handler guard: returns either auth context or a 401 response. */
export async function apiAuth(): Promise<AuthContext | null> {
  return getAuth();
}

export async function findUserByEmail(email: string) {
  return first<{
    id: string;
    email: string;
    name: string;
    password_hash: string;
    password_salt: string;
  }>("SELECT * FROM users WHERE email = ?", [email.toLowerCase()]);
}

export async function registerUser(input: {
  email: string;
  name: string;
  password: string;
  businessName: string;
  state: "GA" | "FL";
}): Promise<{ userId: string; workspaceId: string }> {
  const email = input.email.trim().toLowerCase();
  const existing = await findUserByEmail(email);
  if (existing) throw new Error("An account with that email already exists.");

  const id = randomId("usr");
  const { hash, salt } = await hashPassword(input.password);
  const createdAt = now();
  await run(
    `INSERT INTO users (id, email, name, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [id, email, input.name.trim().slice(0, 80), hash, salt, createdAt],
  );

  // A pending invite wins: join that workspace instead of creating a new one.
  const invite = await first<{ id: string; workspace_id: string; role: string }>(
    "SELECT id, workspace_id, role FROM invites WHERE email = ? AND accepted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    [email],
  );
  if (invite) {
    await run(
      "INSERT OR IGNORE INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
      [invite.workspace_id, id, invite.role, createdAt],
    );
    await run("UPDATE invites SET accepted_at = ? WHERE id = ?", [createdAt, invite.id]);
    return { userId: id, workspaceId: invite.workspace_id };
  }

  const workspaceId = randomId("ws");
  const base = slugify(input.businessName || input.name);
  let slug = base;
  for (let i = 0; i < 50; i++) {
    const clash = await first("SELECT id FROM workspaces WHERE slug = ?", [slug]);
    if (!clash) break;
    slug = `${base}-${i + 2}`;
  }
  await run(
    `INSERT INTO workspaces (id, name, slug, owner_id, plan, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [
      workspaceId,
      (input.businessName || `${input.name}'s workspace`).slice(0, 80),
      slug,
      id,
      "scout",
      createdAt,
    ],
  );
  await run(
    `INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)`,
    [workspaceId, id, createdAt],
  );
  await seedWorkspace(workspaceId, {
    businessName: input.businessName,
    contactName: input.name,
    email,
    state: input.state,
    demo: false,
  });
  return { userId: id, workspaceId };
}

export async function audit(
  workspaceId: string,
  userId: string | null,
  action: string,
  detail = "",
) {
  let ip = "local";
  try {
    ip = (await clientInfo()).ip;
  } catch {
    /* outside a request scope */
  }
  await run(
    `INSERT INTO audit (id, workspace_id, user_id, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [randomId("aud"), workspaceId, userId, action, detail.slice(0, 500), ip, now()],
  );
}

export async function ensureDemoAccount(): Promise<{
  userId: string;
  workspaceId: string;
}> {
  const email = "demo@vendorscout.app";
  const existing = await findUserByEmail(email);
  if (existing) {
    const ws = await first<{ workspace_id: string }>(
      "SELECT workspace_id FROM memberships WHERE user_id = ? LIMIT 1",
      [existing.id],
    );
    if (ws) return { userId: existing.id, workspaceId: ws.workspace_id };
  }
  const { hash, salt } = await hashPassword(crypto.randomBytes(24).toString("hex"));
  const userId = randomId("usr");
  const workspaceId = randomId("ws");
  const createdAt = now();
  await run(
    `INSERT INTO users (id, email, name, password_hash, password_salt, created_at, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
    [userId, email, "Demo Operator", hash, salt, createdAt],
  );
  await run(
    `INSERT INTO workspaces (id, name, slug, owner_id, plan, created_at) VALUES (?, ?, ?, ?, 'pro', ?)`,
    [workspaceId, "Cedar & Stone Studio", "cedar-stone-demo", userId, createdAt],
  );
  await run(
    `INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)`,
    [workspaceId, userId, createdAt],
  );
  await seedWorkspace(workspaceId, {
    businessName: "Cedar & Stone Studio",
    contactName: "Demo Operator",
    email,
    state: "GA",
    demo: true,
  });
  return { userId, workspaceId };
}

export async function listSessions(userId: string) {
  return all<{
    id: string;
    created_at: string;
    expires_at: string;
    user_agent: string | null;
    ip: string | null;
  }>(
    "SELECT id, created_at, expires_at, user_agent, ip FROM sessions WHERE user_id = ? ORDER BY created_at DESC",
    [userId],
  );
}
