import { count, first } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  try {
    const counties = await count("SELECT COUNT(*) AS n FROM counties");
    const sources = await count("SELECT COUNT(*) AS n FROM sources");
    const workspaces = await count("SELECT COUNT(*) AS n FROM workspaces");
    const marker = await first<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'seed:counties'",
    );
    return json({
      ok: true,
      service: "vendorscout",
      version: "1.0.0",
      database: process.env.DATABASE_URL?.trim() ? "postgres" : "sqlite",
      counties,
      sources,
      workspaces,
      seededAt: marker?.value ?? null,
      latencyMs: Date.now() - started,
      time: new Date().toISOString(),
    });
  } catch (err) {
    console.error("health error", err);
    return json({ ok: false, service: "vendorscout", error: "database unavailable" }, 503);
  }
}
