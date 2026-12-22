import "server-only";
import { NextResponse } from "next/server";
import { first, now, run } from "./db";
import { clientIp, sha256 } from "./auth";

export function json<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error: message, ...extra }, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function getIp(request: Request): string {
  return clientIp(request.headers);
}

/** Reject cross-site state-changing requests. Same-origin browser calls always pass. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // non-browser client (curl, cron)
  const host = request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ ok: boolean; remaining: number; retryAfter: number }> {
  const nowMs = Date.now();
  const windowMs = windowSeconds * 1000;
  // One statement starts the window, resets it when it has elapsed, or bumps
  // the count, so two requests arriving together cannot both read a stale count.
  const row = await first<{ count: number; window_start: number }>(
    `INSERT INTO rate_limits (key, count, window_start)
     VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN ? - rate_limits.window_start > ? THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN ? - rate_limits.window_start > ? THEN ? ELSE rate_limits.window_start END
     RETURNING count, window_start`,
    [key, nowMs, nowMs, windowMs, nowMs, windowMs, nowMs],
  );
  const count = Number(row?.count ?? 1);
  const windowStart = Number(row?.window_start ?? nowMs);
  if (count > limit) {
    return {
      ok: false,
      remaining: 0,
      retryAfter: Math.max(1, Math.ceil((windowStart + windowMs - nowMs) / 1000)),
    };
  }
  return { ok: true, remaining: limit - count, retryAfter: 0 };
}

export function validEmail(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)
  );
}

export function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string") return "Password is required.";
  if (password.length < 10) return "Use at least 10 characters.";
  if (password.length > 200) return "Password is too long.";
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "Include at least one letter and one number.";
  }
  return null;
}

export function str(value: unknown, max = 300): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return data as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

/** Bearer API-key authentication for the public API. */
export async function apiKeyAuth(
  request: Request,
): Promise<{ workspaceId: string; keyId: string } | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token.startsWith("vs_live_")) return null;
  const hash = sha256(token);
  const row = await first<{ id: string; workspace_id: string }>(
    "SELECT id, workspace_id FROM api_keys WHERE hash = ? AND revoked_at IS NULL",
    [hash],
  );
  if (!row) return null;
  await run("UPDATE api_keys SET last_used_at = ? WHERE id = ?", [now(), row.id]);
  return { workspaceId: row.workspace_id, keyId: row.id };
}

export function csvEscape(value: unknown): string {
  const s = String(value ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
