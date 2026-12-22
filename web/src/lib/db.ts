import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { createClient, type Client, type Transaction } from "@libsql/client";
import { Pool, types as pgTypes, type PoolClient } from "pg";
import counties from "@/data/counties.json";
import sources from "@/data/sources.json";

export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

type Statement = { sql: string; args: SqlValue[] };
type ExecResult = { rows: Record<string, unknown>[]; rowsAffected: number };
/** A pool, client, transaction or local client can run a statement. */
type Executor = { execute(input: Statement | string): Promise<ExecResult> };

let _client: Client | null = null;
let _pg: Pool | null = null;
let _ready: Promise<void> | null = null;

/**
 * Writes issued inside `transaction()` must land on that transaction's
 * connection, so the helpers consult this instead of the shared client.
 */
const activeTransaction = new AsyncLocalStorage<Executor>();

/**
 * Postgres when DATABASE_URL is set (serverless hosts share no disk), Turso
 * when TURSO_DATABASE_URL is set, otherwise a local SQLite file. The file URL
 * keeps `npm run dev` and the tests working with no credentials.
 */
function usingPostgres(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function databaseUrl(): string {
  const remote = process.env.TURSO_DATABASE_URL?.trim();
  if (remote) return remote;
  const file =
    process.env.VENDORSCOUT_DB ??
    path.join(process.cwd(), ".data", "vendorscout.db");
  return file.startsWith("file:") ? file : `file:${path.resolve(file)}`;
}

function isLocal(url: string): boolean {
  return url.startsWith("file:");
}

function open(): Client {
  if (_client) return _client;
  const url = databaseUrl();
  if (isLocal(url)) {
    fs.mkdirSync(path.dirname(url.slice("file:".length)), { recursive: true });
  }
  _client = createClient({
    url,
    authToken: isLocal(url)
      ? undefined
      : process.env.TURSO_AUTH_TOKEN?.trim() || undefined,
  });
  return _client;
}

async function libsqlExecute(
  exec: Client | Transaction,
  input: Statement | string,
): Promise<ExecResult> {
  const stmt = typeof input === "string" ? { sql: input, args: [] } : input;
  const result = await exec.execute({ sql: stmt.sql, args: stmt.args });
  // libSQL rows carry extra types (bigint, ArrayBuffer); React server→client
  // serialization requires plain objects.
  return {
    rows: result.rows.map((row) => ({ ...row })),
    rowsAffected: Number(result.rowsAffected ?? 0),
  };
}

/**
 * SQLite dialect helpers translated for Postgres, so every query keeps one
 * spelling for the local file, Turso and Postgres.
 */
function pgSql(sql: string): string {
  const pragma = /^\s*PRAGMA\s+table_info\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)\s*;?\s*$/i.exec(sql);
  if (pragma) {
    return `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = '${pragma[1]}'`;
  }
  let text = sql;
  // SQLite ignores a row on every uniqueness clash; ON CONFLICT DO NOTHING is
  // the Postgres equivalent.
  if (/\bINSERT\s+OR\s+IGNORE\s+INTO\b/i.test(text)) {
    text = text.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/i, "INSERT INTO");
    if (!/\bON\s+CONFLICT\b/i.test(text)) {
      text = `${text.replace(/;\s*$/, "")} ON CONFLICT DO NOTHING`;
    }
  }
  // SQLite LIKE folds ASCII case; ILIKE does the same on Postgres.
  text = text.replace(/\bLIKE\b/gi, "ILIKE");
  // SQLite spells "no limit" as LIMIT -1; Postgres uses LIMIT ALL.
  text = text.replace(/\bLIMIT\s+-1\b/gi, "LIMIT ALL");
  return numberPlaceholders(text);
}

/** libSQL uses `?`; Postgres uses `$1`, `$2`, ... in order. */
function numberPlaceholders(sql: string): string {
  let out = "";
  let n = 0;
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      out += ch;
      if (ch === quote) {
        if (sql[i + 1] === quote) out += sql[++i];
        else quote = null;
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else if (ch === "?") {
      n += 1;
      out += `$${n}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function pool(): Pool {
  if (_pg) return _pg;
  // COUNT(*) and SUM() return bigint (OID 20); numeric (OID 1700) covers
  // round(). The app treats both as plain numbers, as SQLite returns them.
  pgTypes.setTypeParser(20, (value: string) => Number(value));
  pgTypes.setTypeParser(1700, (value: string) => Number(value));
  _pg = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  return _pg;
}

async function pgExecute(
  exec: Pool | PoolClient,
  input: Statement | string,
): Promise<ExecResult> {
  const stmt = typeof input === "string" ? { sql: input, args: [] } : input;
  const result = await exec.query(pgSql(stmt.sql), stmt.args as unknown[]);
  return {
    rows: result.rows as Record<string, unknown>[],
    rowsAffected: Number(result.rowCount ?? 0),
  };
}

function rawExecutor(): Executor {
  if (usingPostgres()) {
    const p = pool();
    return { execute: (input) => pgExecute(p, input) };
  }
  const client = open();
  return { execute: (input) => libsqlExecute(client, input) };
}

async function pgBatch(stmts: Statement[]): Promise<void> {
  if (stmts.length === 0) return;
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    for (const stmt of stmts) await pgExecute(client, stmt);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_login_at TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'scout',
  timezone TEXT NOT NULL DEFAULT 'America/New_York',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT,
  ip TEXT
);
CREATE TABLE IF NOT EXISTS counties (
  fips TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  population INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS county_coverage (
  workspace_id TEXT NOT NULL,
  county_fips TEXT NOT NULL,
  last_scanned_at TEXT,
  sources_checked INTEGER NOT NULL DEFAULT 0,
  found INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, county_fips)
);
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  kind TEXT NOT NULL,
  state TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT,
  last_status TEXT,
  items_found INTEGER NOT NULL DEFAULT 0,
  checks INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  title TEXT NOT NULL,
  org TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  county TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  time TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'market',
  type TEXT NOT NULL DEFAULT 'market',
  fee TEXT NOT NULL DEFAULT '',
  deadline TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  registration_url TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'scan',
  verified INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT,
  relevance INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT 'new',
  notes TEXT NOT NULL DEFAULT '',
  agent_id TEXT,
  discovered_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  saved INTEGER NOT NULL DEFAULT 0,
  applied_at TEXT,
  dedupe_key TEXT NOT NULL,
  UNIQUE (workspace_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS idx_opp_ws_date ON opportunities (workspace_id, event_date);
CREATE INDEX IF NOT EXISTS idx_opp_ws_county ON opportunities (workspace_id, state, county);
CREATE INDEX IF NOT EXISTS idx_opp_ws_status ON opportunities (workspace_id, status);
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  state TEXT NOT NULL,
  region TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle',
  cadence TEXT NOT NULL DEFAULT 'daily',
  last_run_at TEXT,
  counties_json TEXT NOT NULL DEFAULT '[]',
  stats_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  trigger TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'running',
  started_at TEXT NOT NULL,
  finished_at TEXT,
  stats_json TEXT NOT NULL DEFAULT '{}',
  log_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_runs_ws ON runs (workspace_id, started_at);
CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ready',
  channel TEXT NOT NULL DEFAULT 'email',
  recipient TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  fee TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vendor_profiles (
  workspace_id TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  workspace_id TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  accepted_at TEXT
);
CREATE TABLE IF NOT EXISTS audit (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_ws ON audit (workspace_id, created_at);
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  -- epoch milliseconds, so 64-bit on Postgres
  window_start BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets (user_id);
CREATE TABLE IF NOT EXISTS source_links (
  source_id TEXT NOT NULL,
  url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT '',
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (source_id, url)
);
CREATE INDEX IF NOT EXISTS idx_source_links_seen ON source_links (last_seen_at);
CREATE TABLE IF NOT EXISTS page_cache (
  url TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  -- '' = good read; otherwise why it failed: missing, blocked or transient.
  failure TEXT NOT NULL DEFAULT '',
  -- Seconds the host asked us to wait before retrying; 0 when it did not say.
  retry_after INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_page_cache_fetched ON page_cache (fetched_at);
-- A bot wall or a rate limit is a property of the host, so one refusal stops
-- every link on it until the deadline. Rows expire by until and are one per
-- host, so the table needs no prune pass.
CREATE TABLE IF NOT EXISTS host_backoff (
  host TEXT PRIMARY KEY,
  until BIGINT NOT NULL,
  failure TEXT NOT NULL,
  retry_after INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS source_overrides (
  workspace_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  active INTEGER,
  checks INTEGER,
  items_found INTEGER,
  last_status TEXT,
  last_checked_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, source_id)
);
CREATE TABLE IF NOT EXISTS deadline_alerts (
  workspace_id TEXT NOT NULL,
  opportunity_id TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, opportunity_id)
);
`;

function inferSourceState(name: string, url: string): string | null {
  const blob = `${name} ${url}`.toLowerCase();
  if (/(florida|\bfl\b|miami|tampa|orlando|jacksonville|gainesville|sarasota|clearwater|st\.? pete|lauderdale|broward|palm beach|ucf|fau|fiu|unf|fscj|stetson|ufl)/.test(blob)) {
    return "FL";
  }
  if (/(georgia|\bga\b|atlanta|savannah|augusta|athens|macon|dekalb|gwinnett|fulton|columbia county|uga|georgia tech|kennesaw|emory)/.test(blob)) {
    return "GA";
  }
  return null;
}

async function bootstrap(): Promise<void> {
  if (usingPostgres()) {
    await pool().query(SCHEMA);
  } else {
    const client = open();
    // Remote libSQL owns its journal and locking settings; these only apply to
    // the local file.
    if (isLocal(databaseUrl())) {
      await client.executeMultiple(
        "PRAGMA journal_mode = WAL;\nPRAGMA busy_timeout = 5000;\nPRAGMA foreign_keys = ON;",
      );
    }
    await client.executeMultiple(SCHEMA);
  }
  const db = rawExecutor();
  const batch = (stmts: Statement[]): Promise<void> =>
    usingPostgres()
      ? pgBatch(stmts)
      : open().batch(stmts, "write").then(() => undefined);

  // Existing databases predate newer columns, so add them in place.
  const sourceColumns = new Set(
    (await db.execute("PRAGMA table_info(sources)")).rows.map((c) =>
      String(c.name),
    ),
  );
  if (!sourceColumns.has("checks")) {
    await db.execute(
      "ALTER TABLE sources ADD COLUMN checks INTEGER NOT NULL DEFAULT 0",
    );
  }

  const pageColumns = new Set(
    (await db.execute("PRAGMA table_info(page_cache)")).rows.map((c) =>
      String(c.name),
    ),
  );
  if (!pageColumns.has("failure")) {
    await db.execute(
      "ALTER TABLE page_cache ADD COLUMN failure TEXT NOT NULL DEFAULT ''",
    );
    // Rows from the one-hour era do not record a cause; keep their old window.
    if (pageColumns.has("failed")) {
      await db.execute(
        "UPDATE page_cache SET failure = 'transient' WHERE failed = 1",
      );
    }
  }
  if (!pageColumns.has("retry_after")) {
    await db.execute(
      "ALTER TABLE page_cache ADD COLUMN retry_after INTEGER NOT NULL DEFAULT 0",
    );
  }

  // Parks and probation counters are per workspace now. Clear the legacy global
  // parks once, or every workspace would inherit one tenant's dead sources.
  const parksMigrated = await db.execute({
    sql: "SELECT value FROM meta WHERE key = ?",
    args: ["migrate:workspace-parks"],
  });
  if (parksMigrated.rows.length === 0) {
    await db.execute(
      "UPDATE sources SET active = 1, checks = 0, last_status = NULL WHERE active = 0 OR last_status IN ('challenged', 'retrial')",
    );
    await db.execute({
      sql: "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      args: ["migrate:workspace-parks", new Date().toISOString()],
    });
  }

  // Probation counters are per workspace too. The registry keeps neutral
  // defaults, or a fresh tenant would inherit another tenant's lead history and
  // never park a source that had already paid off somewhere else.
  const countersMigrated = await db.execute({
    sql: "SELECT value FROM meta WHERE key = ?",
    args: ["migrate:workspace-counters"],
  });
  if (countersMigrated.rows.length === 0) {
    await db.execute(
      "UPDATE sources SET active = 1, checks = 0, items_found = 0, last_status = NULL, last_checked_at = NULL",
    );
    await db.execute({
      sql: "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      args: ["migrate:workspace-counters", new Date().toISOString()],
    });
  }

  const seeded = await db.execute({
    sql: "SELECT value FROM meta WHERE key = ?",
    args: ["seed:counties"],
  });
  if (seeded.rows.length === 0) {
    // One batch is one round trip; against Turso the per-row loop would be a
    // round trip per county.
    await batch(
      counties.map((c) => ({
        sql: "INSERT OR IGNORE INTO counties (fips, state, name, lat, lng, population) VALUES (?, ?, ?, ?, ?, ?)",
        args: [c.fips, c.state, c.name, c.lat, c.lng, c.population ?? 0],
      })),
    );
    await db.execute({
      sql: "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      args: ["seed:counties", new Date().toISOString()],
    });
  }

  // Sources are upserted by URL on every boot so new registries reach existing
  // DBs. Reading their state once keeps that to two round trips, not one per
  // source.
  const existingStates = new Map<string, string | null>();
  for (const row of (await db.execute("SELECT url, state FROM sources")).rows) {
    existingStates.set(
      String(row.url),
      row.state === null ? null : String(row.state),
    );
  }

  const writes: Statement[] = [];
  for (const raw of sources) {
    const s = raw as { name: string; url: string; kind?: string; state?: string };
    const state = s.state ?? inferSourceState(s.name, s.url);
    const existing = existingStates.get(s.url);
    if (existingStates.has(s.url)) {
      if (!existing && state) {
        writes.push({
          sql: "UPDATE sources SET state = ? WHERE url = ? AND state IS NULL",
          args: [state, s.url],
        });
      }
      continue;
    }
    writes.push({
      sql: "INSERT OR IGNORE INTO sources (id, name, url, kind, state) VALUES (?, ?, ?, ?, ?)",
      args: [
        `src_${crypto.createHash("sha1").update(s.url).digest("hex").slice(0, 12)}`,
        s.name,
        s.url,
        s.kind || "web",
        state,
      ],
    });
  }
  if (writes.length > 0) await batch(writes);
}


export function ready(): Promise<void> {
  if (!_ready) {
    _ready = bootstrap().catch((err) => {
      _ready = null;
      throw err;
    });
  }
  return _ready;
}

async function executor(): Promise<Executor> {
  await ready();
  return activeTransaction.getStore() ?? rawExecutor();
}

export async function all<T = Row>(
  sql: string,
  params: SqlValue[] = [],
): Promise<T[]> {
  const db = await executor();
  const result = await db.execute({ sql, args: params });
  return result.rows as unknown as T[];
}

export async function first<T = Row>(
  sql: string,
  params: SqlValue[] = [],
): Promise<T | null> {
  const db = await executor();
  const result = await db.execute({ sql, args: params });
  const row = result.rows[0];
  return row ? (row as unknown as T) : null;
}

export async function run(
  sql: string,
  params: SqlValue[] = [],
): Promise<{ changes: number }> {
  const db = await executor();
  const result = await db.execute({ sql, args: params });
  return { changes: result.rowsAffected };
}

export async function count(
  sql: string,
  params: SqlValue[] = [],
): Promise<number> {
  const row = await first<{ n: number }>(sql, params);
  return Number(row?.n ?? 0);
}

/** Run a set of statements atomically. */
export async function transaction<T>(fn: () => Promise<T>): Promise<T> {
  // A nested call joins the open transaction: a second write transaction would
  // deadlock against the first.
  if (activeTransaction.getStore()) return fn();

  await ready();
  if (usingPostgres()) {
    const client = await pool().connect();
    try {
      await client.query("BEGIN");
      const db: Executor = { execute: (input) => pgExecute(client, input) };
      const result = await activeTransaction.run(db, fn);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }
  const tx = await open().transaction("write");
  try {
    const db: Executor = { execute: (input) => libsqlExecute(tx, input) };
    const result = await activeTransaction.run(db, fn);
    await tx.commit();
    return result;
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    tx.close();
  }
}

/** Drop vendor-portal link verdicts older than the window that uses them. */
export async function pruneSeenLinks(days: number): Promise<number> {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const res = await run("DELETE FROM source_links WHERE last_seen_at < ?", [cutoff]);
  return res.changes;
}

/**
 * Drop cached pages older than `ttlHours`, then the oldest rows above the row
 * cap, so the shared page cache cannot grow without bound. Callers pass the
 * longest window a row can be under, or one could be pruned before its TTL.
 */
export async function prunePageCache(ttlHours: number, maxRows = 1000): Promise<number> {
  const cutoff = new Date(Date.now() - ttlHours * 3_600_000).toISOString();
  const expired = await run("DELETE FROM page_cache WHERE fetched_at < ?", [cutoff]);
  const overflow = await run(
    `DELETE FROM page_cache WHERE url IN (
       SELECT url FROM page_cache ORDER BY fetched_at DESC LIMIT -1 OFFSET ?
     )`,
    [maxRows],
  );
  return expired.changes + overflow.changes;
}

export const now = () => new Date().toISOString();
