#!/usr/bin/env node
/**
 * End-to-end smoke test for the Postgres path.
 *
 * Starts the built app (`next start`) against the Postgres database named in
 * DATABASE_URL and checks schema bootstrap, seeding, sessions, reads, writes,
 * API keys, cron alerts and a server restart. The database must be throwaway:
 * the script expects an empty database and never deletes data. CI supplies a
 * fresh postgres:17 service container.
 *
 * Usage: DATABASE_URL=postgres://... npm run test:postgres
 * Run `npm run build` first.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL?.trim();
if (!DATABASE_URL || !/^postgres(ql)?:\/\//i.test(DATABASE_URL)) {
  console.error("pg-smoke: set DATABASE_URL to a throwaway Postgres database.");
  process.exit(1);
}

const ROOT = process.cwd();
const STANDALONE = path.join(ROOT, ".next", "standalone");
const CRON_SECRET = "pg-smoke-cron-secret";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let passed = 0;

function show(value) {
  let text;
  try {
    text = typeof value === "string" ? value : JSON.stringify(value);
  } catch {
    text = String(value);
  }
  text = (text ?? "").replace(/\s+/g, " ").slice(0, 400);
  return text || "(empty)";
}

function check(condition, message, detail) {
  if (condition) {
    passed += 1;
    console.log(`ok ${passed} - ${message}`);
    return;
  }
  throw new Error(`${message}${detail === undefined ? "" : `\n  got: ${show(detail)}`}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

function startServer(port) {
  const env = { ...process.env };
  // Only Postgres may be used: strip anything that could select Turso, a local
  // file, external mail/search or a proxy IP header.
  for (const key of [
    "TURSO_DATABASE_URL",
    "TURSO_AUTH_TOKEN",
    "VENDORSCOUT_DB",
    "SERPER_API_KEY",
    "RESEND_API_KEY",
    "VENDORSCOUT_FROM_EMAIL",
    "TRUSTED_IP_HEADER",
    "ALLOWED_DEV_ORIGINS",
  ]) {
    delete env[key];
  }
  Object.assign(env, {
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL,
    APP_URL: `http://127.0.0.1:${port}`,
    CRON_SECRET,
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
  });
  const child = spawn(process.execPath, [path.join(STANDALONE, "server.js")], {
    cwd: STANDALONE,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const logs = [];
  const collect = (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line.trim()) logs.push(line);
    }
    if (logs.length > 80) logs.splice(0, logs.length - 80);
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  const exited = new Promise((resolve) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
  return { child, logs, exited };
}

async function waitForHealth(base, server, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "no response";
  while (Date.now() < deadline) {
    if (server.child.exitCode !== null) {
      throw new Error(
        `next start exited with code ${server.child.exitCode}\n${server.logs.join("\n")}`,
      );
    }
    try {
      const res = await fetch(`${base}/api/health`, {
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      const text = await res.text();
      if (res.status === 200) return { status: res.status, text, json: JSON.parse(text) };
      lastError = `HTTP ${res.status}: ${show(text)}`;
      // A 503 from /api/health is a real database failure, not startup noise.
      if (res.status === 503) break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await sleep(250);
  }
  throw new Error(`server was not healthy in ${timeoutMs}ms (${lastError})\n${server.logs.join("\n")}`);
}

async function stopServer(server) {
  if (server.child.exitCode !== null) return;
  server.child.kill("SIGTERM");
  await Promise.race([server.exited, sleep(5_000)]);
  if (server.child.exitCode === null) {
    server.child.kill("SIGKILL");
    await Promise.race([server.exited, sleep(3_000)]);
  }
}

function makeRequest(base) {
  return async function request(method, route, options = {}) {
    const headers = { ...(options.headers ?? {}) };
    if (options.body !== undefined) headers["content-type"] = "application/json";
    if (options.cookie) headers.cookie = options.cookie;
    if (options.origin) headers.origin = base;
    const res = await fetch(base + route, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(120_000),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    const setCookies =
      typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    return { status: res.status, headers: res.headers, text, json, setCookies };
  };
}

function sessionCookie(res) {
  const raw = res.setCookies.find((value) => value.startsWith("vs_session="));
  return raw ? raw.split(";")[0] : null;
}

function prepareStandalone() {
  if (!fs.existsSync(path.join(STANDALONE, "server.js"))) {
    throw new Error("No standalone build found in web/.next/standalone. Run `npm run build` first.");
  }
  // The standalone server does not copy public files or client assets on its
  // own; mirror what the Dockerfile does in its runner stage.
  const assets = [
    [path.join(ROOT, "public"), path.join(STANDALONE, "public")],
    [path.join(ROOT, ".next", "static"), path.join(STANDALONE, ".next", "static")],
  ];
  for (const [from, to] of assets) {
    if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true, force: true });
  }
}

async function main() {
  prepareStandalone();

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const request = makeRequest(base);

  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  const row = async (sql, params = []) => (await db.query(sql, params)).rows[0] ?? null;

  let server = startServer(port);
  try {
    // --- Cold start: schema, seed and dialect translation -----------------
    const health0 = await waitForHealth(base, server);
    check(health0.json?.ok === true, "health reports ok on a fresh database", health0.json);
    check(health0.json?.database === "postgres", "health uses the Postgres driver", health0.json);
    check(health0.json?.counties === 226, "seeded 226 counties", health0.json?.counties);
    check(
      typeof health0.json?.sources === "number" && health0.json.sources >= 100,
      "seeded the source registry",
      health0.json?.sources,
    );
    check(health0.json?.workspaces === 0, "fresh database starts with no workspaces", health0.json?.workspaces);
    check(
      typeof health0.json?.seededAt === "string" && health0.json.seededAt.length > 0,
      "county seed marker is stored",
      health0.json?.seededAt,
    );
    const sourceCount0 = health0.json.sources;

    const countyCount = Number((await row("SELECT COUNT(*) AS n FROM counties"))?.n);
    check(countyCount === 226, "counties table holds the seed rows", countyCount);

    const epochColumns = (
      await db.query(
        `SELECT table_name, column_name, data_type
           FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND ((table_name = 'rate_limits' AND column_name = 'window_start')
              OR (table_name = 'host_backoff' AND column_name = 'until'))
          ORDER BY table_name`,
      )
    ).rows;
    check(
      epochColumns.length === 2 && epochColumns.every((col) => col.data_type === "bigint"),
      "epoch millisecond columns are BIGINT",
      epochColumns,
    );

    // --- Demo login seeds a full workspace in one transaction -------------
    const demo = await request("POST", "/api/auth/demo", { body: {}, origin: true });
    check(demo.status === 200 && demo.json?.ok === true, "demo login succeeds", demo.text);
    const cookie1 = sessionCookie(demo);
    check(Boolean(cookie1), "demo login sets a session cookie", demo.setCookies);

    const users = Number((await row("SELECT COUNT(*) AS n FROM users"))?.n);
    const workspaces = Number((await row("SELECT COUNT(*) AS n FROM workspaces"))?.n);
    const opportunities = Number((await row("SELECT COUNT(*) AS n FROM opportunities"))?.n);
    const agents = Number((await row("SELECT COUNT(*) AS n FROM agents"))?.n);
    const coverage = Number((await row("SELECT COUNT(*) AS n FROM county_coverage"))?.n);
    const applications = Number((await row("SELECT COUNT(*) AS n FROM applications"))?.n);
    check(users === 1 && workspaces === 1, "demo user and workspace persisted", { users, workspaces });
    check(opportunities > 1000, "demo seeded the opportunity catalog", opportunities);
    check(agents === 9, "demo seeded 9 agents", agents);
    check(coverage === 226, "demo seeded county coverage", coverage);
    check(applications === 3, "demo seeded 3 sample applications", applications);
    const workspaceId = (await row("SELECT id FROM workspaces LIMIT 1"))?.id;

    const health1 = await request("GET", "/api/health");
    check(health1.json?.workspaces === 1, "health reflects one workspace", health1.json?.workspaces);

    // --- Authenticated pages and reads ------------------------------------
    for (const route of [
      "/app",
      "/app/opportunities",
      "/app/counties",
      "/app/agents",
      "/app/applications",
      "/app/yield",
      "/app/settings",
    ]) {
      const res = await request("GET", route, { cookie: cookie1 });
      check(res.status === 200, `GET ${route} renders with the session (${res.status})`, res.text.slice(0, 200));
    }

    const market = await request("GET", "/api/opportunities?q=market&perPage=5", { cookie: cookie1 });
    check(market.status === 200 && market.json?.ok === true, "GET /api/opportunities?q=market works", market.text);
    check(
      Array.isArray(market.json?.rows) && market.json.rows.length > 0 && market.json.rows.length <= 5,
      "opportunity search returns a bounded page",
      market.json?.rows?.length,
    );
    check(market.json?.total > 0, "opportunity search finds seeded rows", market.json?.total);
    const marketUpper = await request("GET", "/api/opportunities?q=MARKET&perPage=5", { cookie: cookie1 });
    check(
      marketUpper.json?.total === market.json?.total,
      "opportunity search is case-insensitive (LIKE to ILIKE)",
      { lower: market.json?.total, upper: marketUpper.json?.total },
    );

    const apps = await request("GET", "/api/applications", { cookie: cookie1 });
    check(
      apps.status === 200 && Array.isArray(apps.json?.applications) && apps.json.applications.length === 3,
      "GET /api/applications returns seeded applications",
      apps.text,
    );

    const team = await request("GET", "/api/team", { cookie: cookie1 });
    check(
      team.status === 200 && team.json?.members?.length === 1 && team.json?.invites?.length === 0,
      "GET /api/team returns the owner",
      team.text,
    );

    const security = await request("GET", "/api/security", { cookie: cookie1 });
    check(
      security.status === 200 &&
        Array.isArray(security.json?.sessions) &&
        security.json.sessions.length >= 1 &&
        Boolean(security.json?.currentId),
      "GET /api/security finds the session in Postgres",
      security.text,
    );
    const sessionId1 = security.json?.currentId;

    // --- Writes: settings, vendor profile, API key, invite, lead, source ---
    const wsPatch = await request("PATCH", "/api/settings", {
      cookie: cookie1,
      origin: true,
      body: { section: "workspace", name: "CI Smoke Studio", timezone: "America/Chicago" },
    });
    check(wsPatch.status === 200 && wsPatch.json?.ok === true, "PATCH workspace settings", wsPatch.text);
    const wsRow = await row(
      "SELECT w.name, s.data_json FROM workspaces w JOIN settings s ON s.workspace_id = w.id",
    );
    const wsData = JSON.parse(wsRow?.data_json ?? "{}");
    check(
      wsRow?.name === "CI Smoke Studio" && wsData.timezone === "America/Chicago",
      "workspace name and settings JSON persisted",
      wsRow,
    );
    check(
      wsData.autopilot?.cadence === "daily" && wsData.alerts?.enabled === true && Array.isArray(wsData.scan?.states),
      "workspace update keeps the other settings keys",
      wsData,
    );

    const auto = await request("PATCH", "/api/settings", {
      cookie: cookie1,
      origin: true,
      body: { section: "autopilot", autopilot: { enabled: false, cadence: "weekly", minRelevance: 42 } },
    });
    check(auto.status === 200 && auto.json?.ok === true, "PATCH autopilot settings", auto.text);
    const autoData = JSON.parse((await row("SELECT data_json FROM settings LIMIT 1"))?.data_json ?? "{}");
    check(
      autoData.autopilot?.enabled === false &&
        autoData.autopilot?.cadence === "weekly" &&
        autoData.autopilot?.minRelevance === 42,
      "autopilot settings persisted",
      autoData.autopilot,
    );
    check(
      autoData.alerts?.enabled === true &&
        autoData.alerts?.daysBefore === 7 &&
        Array.isArray(autoData.scan?.states) &&
        autoData.scan.states.includes("GA"),
      "autopilot update preserves unrelated settings keys",
      autoData,
    );

    const vendor = await request("PATCH", "/api/settings", {
      cookie: cookie1,
      origin: true,
      body: { section: "vendor", businessName: "CI Smoke Studio", pitch: "Smoke test pitch" },
    });
    check(vendor.status === 200 && vendor.json?.ok === true, "PATCH vendor profile", vendor.text);
    const profile = JSON.parse((await row("SELECT data_json FROM vendor_profiles LIMIT 1"))?.data_json ?? "{}");
    check(
      profile.businessName === "CI Smoke Studio" && profile.pitch === "Smoke test pitch" && profile.city === "Atlanta",
      "vendor profile merge persisted",
      { businessName: profile.businessName, pitch: profile.pitch, city: profile.city },
    );

    const keyRes = await request("POST", "/api/keys", {
      cookie: cookie1,
      origin: true,
      body: { name: "CI smoke key" },
    });
    check(
      keyRes.status === 200 && typeof keyRes.json?.token === "string" && keyRes.json.token.startsWith("vs_live_"),
      "create API key",
      keyRes.text,
    );
    const token = keyRes.json.token;
    const v1 = await request("GET", "/api/v1/opportunities?q=market&perPage=5", {
      headers: { authorization: `Bearer ${token}` },
    });
    check(
      v1.status === 200 &&
        v1.json?.ok === true &&
        Array.isArray(v1.json?.data) &&
        v1.json.data.length > 0 &&
        v1.json.data.length <= 5 &&
        v1.json.meta?.total > 0,
      "public API returns rows with the API key",
      v1.text,
    );
    const limitRow = await row("SELECT key, count, window_start FROM rate_limits WHERE key LIKE 'v1:%'");
    check(Boolean(limitRow), "public API writes a rate-limit row");
    check(
      Number(limitRow.window_start) > 1_000_000_000_000,
      "rate-limit window_start holds a 64-bit epoch value",
      limitRow.window_start,
    );
    check(Number(limitRow.count) >= 1, "rate-limit count incremented", limitRow.count);
    const keyRow = await row("SELECT last_used_at, revoked_at FROM api_keys LIMIT 1");
    check(
      keyRow?.last_used_at !== null && keyRow?.revoked_at === null,
      "API key records last use",
      keyRow,
    );

    const revoke = await request("DELETE", `/api/keys?id=${encodeURIComponent(keyRes.json.id)}`, {
      cookie: cookie1,
      origin: true,
    });
    check(revoke.status === 200 && revoke.json?.ok === true, "revoke API key", revoke.text);
    const revoked = await request("GET", "/api/v1/opportunities?perPage=1", {
      headers: { authorization: `Bearer ${token}` },
    });
    check(revoked.status === 401, "revoked API key is rejected", revoked.status);

    const invite = await request("POST", "/api/team", {
      cookie: cookie1,
      origin: true,
      body: { email: "smoke@example.com", role: "member" },
    });
    check(invite.status === 200 && invite.json?.invited === true, "invite a teammate", invite.text);
    const team2 = await request("GET", "/api/team", { cookie: cookie1 });
    check(
      team2.json?.invites?.length === 1 && team2.json.invites[0].email === "smoke@example.com",
      "team invite persisted",
      team2.json?.invites,
    );

    const oppList = await request("GET", "/api/opportunities?perPage=1", { cookie: cookie1 });
    const oppId = oppList.json?.rows?.[0]?.id;
    check(Boolean(oppId), "opportunity list returns an id", oppList.text);
    const action = await request("PATCH", "/api/opportunities", {
      cookie: cookie1,
      origin: true,
      body: { id: oppId, action: "save", notes: "ci smoke note" },
    });
    check(action.status === 200 && action.json?.ok === true, "save an opportunity with a note", action.text);
    const oppRow = await row("SELECT saved, notes FROM opportunities WHERE id = $1", [oppId]);
    check(
      Number(oppRow?.saved) === 1 && oppRow?.notes === "ci smoke note",
      "opportunity action and note persisted",
      oppRow,
    );

    const source1 = await row("SELECT id FROM sources ORDER BY id LIMIT 1");
    const stamp = new Date().toISOString();
    await db.query(
      `INSERT INTO source_overrides (workspace_id, source_id, active, checks, items_found, last_status, updated_at)
       VALUES ($1, $2, 0, 6, 0, 'challenged', $3)
       ON CONFLICT (workspace_id, source_id) DO UPDATE SET active = 0, checks = 6, last_status = 'challenged'`,
      [workspaceId, source1.id, stamp],
    );
    const retrial = await request("POST", "/api/sources/retrial", {
      cookie: cookie1,
      origin: true,
      body: { sourceId: source1.id },
    });
    check(retrial.status === 200 && retrial.json?.ok === true, "re-trial one parked source", retrial.text);
    const override1 = await row(
      "SELECT active, checks, last_status FROM source_overrides WHERE workspace_id = $1 AND source_id = $2",
      [workspaceId, source1.id],
    );
    check(
      Number(override1?.active) === 1 && Number(override1?.checks) === 0 && override1?.last_status === "retrial",
      "source override updated by the app",
      override1,
    );

    const source2 = await row("SELECT id FROM sources WHERE id != $1 ORDER BY id LIMIT 1", [source1.id]);
    await db.query(
      `INSERT INTO source_overrides (workspace_id, source_id, active, checks, items_found, last_status, updated_at)
       VALUES ($1, $2, 0, 6, 0, 'challenged', $3)
       ON CONFLICT (workspace_id, source_id) DO UPDATE SET active = 0, checks = 6, last_status = 'challenged'`,
      [workspaceId, source2.id, stamp],
    );
    const resetAll = await request("POST", "/api/sources/retrial", {
      cookie: cookie1,
      origin: true,
      body: { all: true },
    });
    check(
      resetAll.status === 200 && resetAll.json?.reset >= 1,
      "re-trial all parked sources",
      resetAll.text,
    );
    const override2 = await row(
      "SELECT active, checks, last_status FROM source_overrides WHERE workspace_id = $1 AND source_id = $2",
      [workspaceId, source2.id],
    );
    check(
      Number(override2?.active) === 1 && Number(override2?.checks) === 0 && override2?.last_status === "reset",
      "reset-all clears the park in Postgres",
      override2,
    );

    const cronBad = await request("POST", "/api/cron/alerts", { body: {} });
    check(cronBad.status === 401, "cron alerts requires the secret", cronBad.status);
    const cron = await request("POST", "/api/cron/alerts", {
      body: {},
      headers: { "x-cron-secret": CRON_SECRET },
    });
    check(
      cron.status === 200 &&
        cron.json?.ok === true &&
        Array.isArray(cron.json?.results) &&
        cron.json.results.length === 1,
      "cron alerts scans the workspace",
      cron.text,
    );

    // --- Restart: a second server process reads the same Postgres store ---
    await stopServer(server);
    server = startServer(port);
    const health2 = await waitForHealth(base, server);
    check(
      health2.json?.database === "postgres" && health2.json?.counties === 226,
      "restart: bootstrap is idempotent",
      health2.json,
    );
    check(health2.json?.workspaces === 1, "restart: workspace still present", health2.json?.workspaces);
    check(
      health2.json?.sources === sourceCount0,
      "restart: sources are not duplicated",
      { before: sourceCount0, after: health2.json?.sources },
    );
    check(
      health2.json?.seededAt === health0.json?.seededAt,
      "restart: seed marker is unchanged",
      { before: health0.json?.seededAt, after: health2.json?.seededAt },
    );

    const appAfter = await request("GET", "/app", { cookie: cookie1 });
    check(appAfter.status === 200, "restart: existing session cookie still authenticates", appAfter.status);
    const securityAfter = await request("GET", "/api/security", { cookie: cookie1 });
    check(
      securityAfter.status === 200 && securityAfter.json?.currentId === sessionId1,
      "restart: session row is the same in Postgres",
      { before: sessionId1, after: securityAfter.json?.currentId },
    );

    const demo2 = await request("POST", "/api/auth/demo", { body: {}, origin: true });
    check(demo2.status === 200 && demo2.json?.ok === true, "restart: demo login succeeds again", demo2.text);
    const cookie2 = sessionCookie(demo2);
    check(Boolean(cookie2) && cookie2 !== cookie1, "restart: demo login issues a new session", demo2.setCookies);
    const health3 = await request("GET", "/api/health");
    check(health3.json?.workspaces === 1, "restart: demo login reuses the workspace", health3.json?.workspaces);
    const users2 = Number((await row("SELECT COUNT(*) AS n FROM users"))?.n);
    check(users2 === 1, "restart: demo user is not duplicated", users2);
    const app2 = await request("GET", "/app", { cookie: cookie2 });
    check(app2.status === 200, "restart: new session works", app2.status);

    console.log(`pg-smoke: ${passed} checks passed against Postgres`);
  } catch (err) {
    console.error(`pg-smoke: FAILED - ${err instanceof Error ? err.message : String(err)}`);
    if (server.logs.length > 0) {
      console.error("--- server log (last lines) ---");
      console.error(server.logs.join("\n"));
    }
    process.exitCode = 1;
  } finally {
    await stopServer(server);
    await db.end().catch(() => undefined);
  }
}

await main();
