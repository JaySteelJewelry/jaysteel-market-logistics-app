import "server-only";
import { all, count, first } from "./db";
import { DEFAULT_SETTINGS } from "./defaults";
import { PAGE_FAILURES, type PageFailure } from "./page-windows";
import { workspaceSources } from "./sources";
import type {
  Agent,
  Application,
  Opportunity,
  ScanRun,
  VendorProfile,
  WorkspaceSettings,
} from "./types";

const TODAY = () => new Date().toISOString().slice(0, 10);

export interface OpportunityFilters {
  q?: string;
  state?: string;
  county?: string;
  category?: string;
  status?: string;
  verified?: string;
  window?: string;
  sort?: string;
  saved?: string;
  page?: number;
  perPage?: number;
}

export async function listOpportunities(
  workspaceId: string,
  filters: OpportunityFilters,
) {
  const where: string[] = ["workspace_id = ?"];
  const params: (string | number)[] = [workspaceId];
  if (filters.q) {
    where.push("(title LIKE ? OR org LIKE ? OR city LIKE ? OR county LIKE ? OR notes LIKE ?)");
    const q = `%${filters.q}%`;
    params.push(q, q, q, q, q);
  }
  if (filters.state === "GA" || filters.state === "FL") {
    where.push("state = ?");
    params.push(filters.state);
  }
  if (filters.county) {
    where.push("county = ?");
    params.push(filters.county);
  }
  if (filters.category && filters.category !== "all") {
    where.push("category = ?");
    params.push(filters.category);
  }
  if (filters.status && filters.status !== "all") {
    where.push("status = ?");
    params.push(filters.status);
  }
  if (filters.verified === "1") where.push("verified = 1");
  if (filters.saved === "1") where.push("saved = 1");
  if (filters.window && filters.window !== "all") {
    const days = Number(filters.window);
    if (Number.isFinite(days)) {
      const end = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
      where.push("(event_date = '' OR (event_date >= ? AND event_date <= ?))");
      params.push(TODAY(), end);
    }
  }
  const order =
    filters.sort === "relevance"
      ? "relevance DESC, event_date ASC"
      : filters.sort === "fee"
        ? "fee ASC, relevance DESC"
        : filters.sort === "discovered"
          ? "discovered_at DESC"
          : "CASE WHEN event_date = '' THEN 1 ELSE 0 END, event_date ASC, relevance DESC";
  const perPage = Math.min(100, filters.perPage ?? 25);
  const page = Math.max(1, filters.page ?? 1);
  const total = await count(
    `SELECT COUNT(*) AS n FROM opportunities WHERE ${where.join(" AND ")}`,
    params,
  );
  const rows = await all<Opportunity>(
    `SELECT * FROM opportunities WHERE ${where.join(" AND ")}
     ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, perPage, (page - 1) * perPage],
  );
  return { rows, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)) };
}

export async function getOpportunity(workspaceId: string, id: string) {
  return first<Opportunity>(
    "SELECT * FROM opportunities WHERE workspace_id = ? AND id = ?",
    [workspaceId, id],
  );
}

export async function getOpportunityFacets(workspaceId: string) {
  const categories = await all<{ category: string; n: number }>(
    `SELECT category, COUNT(*) AS n FROM opportunities WHERE workspace_id = ?
      GROUP BY category ORDER BY n DESC LIMIT 12`,
    [workspaceId],
  );
  const counties = await all<{ state: string; county: string; n: number }>(
    `SELECT state, county, COUNT(*) AS n FROM opportunities
      WHERE workspace_id = ? AND county != '' GROUP BY state, county
      ORDER BY n DESC LIMIT 200`,
    [workspaceId],
  );
  return { categories, counties };
}

export async function getCounties(
  workspaceId: string,
  state?: string,
) {
  const rows = await all<{
    fips: string;
    state: string;
    name: string;
    lat: number;
    lng: number;
    population: number;
    leads: number;
    verified: number;
    last_scanned_at: string | null;
    applied: number;
  }>(
    `SELECT c.fips, c.state, c.name, c.lat, c.lng, c.population,
            COALESCE(o.leads, 0) AS leads,
            COALESCE(o.verified, 0) AS verified,
            COALESCE(o.applied, 0) AS applied,
            cc.last_scanned_at
       FROM counties c
       LEFT JOIN (
         SELECT state, county, COUNT(*) AS leads,
                SUM(verified) AS verified, SUM(CASE WHEN applied_at IS NOT NULL THEN 1 ELSE 0 END) AS applied
           FROM opportunities WHERE workspace_id = ? GROUP BY state, county
       ) o ON o.state = c.state AND o.county = c.name
       LEFT JOIN county_coverage cc ON cc.workspace_id = ? AND cc.county_fips = c.fips
      ${state && state !== "all" ? "WHERE c.state = ?" : ""}
      ORDER BY c.state, c.name`,
    state && state !== "all"
      ? [workspaceId, workspaceId, state]
      : [workspaceId, workspaceId],
  );
  return rows;
}

export async function getAgents(workspaceId: string) {
  return all<Agent & { last_status: string | null; last_stats: string | null }>(
    `SELECT a.*, r.status AS last_status, r.stats_json AS last_stats
       FROM agents a
       LEFT JOIN runs r ON r.id = (
         SELECT id FROM runs WHERE agent_id = a.id ORDER BY started_at DESC LIMIT 1
       )
      WHERE a.workspace_id = ?
      ORDER BY CASE a.role WHEN 'scout' THEN 0 WHEN 'screener' THEN 1 WHEN 'enricher' THEN 2 ELSE 3 END, a.name`,
    [workspaceId],
  );
}

export async function getRuns(workspaceId: string, limit = 12) {
  return all<ScanRun & { agent_name: string }>(
    `SELECT r.*, COALESCE(a.name, 'Fleet') AS agent_name FROM runs r
       LEFT JOIN agents a ON a.id = r.agent_id
      WHERE r.workspace_id = ? ORDER BY r.started_at DESC LIMIT ?`,
    [workspaceId, limit],
  );
}

export async function getApplications(workspaceId: string) {
  return all<Application & { event_title: string; event_date: string; event_city: string; event_state: string; event_county: string; registration_url: string; verified: number; url: string }>(
    `SELECT ap.*, COALESCE(e.title, 'Untitled opportunity') AS event_title,
            COALESCE(e.event_date, '') AS event_date,
            COALESCE(e.city, '') AS event_city,
            COALESCE(e.state, '') AS event_state,
            COALESCE(e.county, '') AS event_county,
            COALESCE(e.registration_url, '') AS registration_url,
            COALESCE(e.url, '') AS url,
            COALESCE(e.verified, 0) AS verified
       FROM applications ap
       LEFT JOIN opportunities e ON e.id = ap.event_id AND e.workspace_id = ap.workspace_id
      WHERE ap.workspace_id = ?
      ORDER BY ap.created_at DESC`,
    [workspaceId],
  );
}

export async function getVendorProfile(
  workspaceId: string,
): Promise<VendorProfile | null> {
  const row = await first<{ data_json: string }>(
    "SELECT data_json FROM vendor_profiles WHERE workspace_id = ?",
    [workspaceId],
  );
  if (!row) return null;
  try {
    return JSON.parse(row.data_json) as VendorProfile;
  } catch {
    return null;
  }
}

export async function getSettings(
  workspaceId: string,
): Promise<WorkspaceSettings | null> {
  const row = await first<{ data_json: string }>(
    "SELECT data_json FROM settings WHERE workspace_id = ?",
    [workspaceId],
  );
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.data_json) as Partial<WorkspaceSettings>;
    return {
      autopilot: { ...DEFAULT_SETTINGS.autopilot, ...parsed.autopilot },
      alerts: { ...DEFAULT_SETTINGS.alerts, ...parsed.alerts },
      scan: {
        states:
          Array.isArray(parsed.scan?.states) && parsed.scan.states.length
            ? parsed.scan.states
            : DEFAULT_SETTINGS.scan.states,
      },
    };
  } catch {
    return null;
  }
}

export async function getAuditLog(workspaceId: string, limit = 40) {
  return all<{ id: string; action: string; detail: string; created_at: string; ip: string | null; user_name: string | null }>(
    `SELECT a.id, a.action, a.detail, a.created_at, a.ip, u.name AS user_name
       FROM audit a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.workspace_id = ? ORDER BY a.created_at DESC LIMIT ?`,
    [workspaceId, limit],
  );
}

export async function getMembers(workspaceId: string) {
  return all<{ id: string; name: string; email: string; role: string; joined: string }>(
    `SELECT u.id, u.name, u.email, m.role, m.created_at AS joined
       FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = ? ORDER BY m.created_at ASC`,
    [workspaceId],
  );
}

export async function getApiKeys(workspaceId: string) {
  return all<{ id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null }>(
    "SELECT id, name, prefix, created_at, last_used_at, revoked_at FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC",
    [workspaceId],
  );
}

export interface DashboardData {
  totals: {
    leads: number;
    newLeads: number;
    verified: number;
    countiesWithLeads: number;
    applications: number;
    submitted: number;
    saved: number;
    deadlines: number;
  };
  pipeline: { status: string; n: number }[];
  coverage: { state: string; counties: number; leads: number; scanned: number }[];
  series: { day: string; n: number }[];
  upcoming: Opportunity[];
  recent: Opportunity[];
  deadlines: Opportunity[];
  applications: (Application & { event_title: string; event_date: string; event_city: string })[];
  topCounties: { state: string; county: string; n: number }[];
  lastRun: (ScanRun & { agent_name: string }) | null;
}

export async function getDashboard(workspaceId: string): Promise<DashboardData> {
  const totals = {
    leads: await count("SELECT COUNT(*) AS n FROM opportunities WHERE workspace_id = ?", [workspaceId]),
    newLeads: await count(
      "SELECT COUNT(*) AS n FROM opportunities WHERE workspace_id = ? AND status = 'new'",
      [workspaceId],
    ),
    verified: await count(
      "SELECT COUNT(*) AS n FROM opportunities WHERE workspace_id = ? AND verified = 1",
      [workspaceId],
    ),
    countiesWithLeads: await count(
      "SELECT COUNT(DISTINCT state || ':' || county) AS n FROM opportunities WHERE workspace_id = ? AND county != ''",
      [workspaceId],
    ),
    applications: await count("SELECT COUNT(*) AS n FROM applications WHERE workspace_id = ?", [workspaceId]),
    submitted: await count(
      "SELECT COUNT(*) AS n FROM applications WHERE workspace_id = ? AND status IN ('submitted','accepted','paid')",
      [workspaceId],
    ),
    saved: await count(
      "SELECT COUNT(*) AS n FROM opportunities WHERE workspace_id = ? AND saved = 1",
      [workspaceId],
    ),
    deadlines: await count(
      `SELECT COUNT(*) AS n FROM opportunities WHERE workspace_id = ?
        AND deadline >= ? AND deadline <= ?`,
      [workspaceId, TODAY(), new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)],
    ),
  };

  const pipeline = await all<{ status: string; n: number }>(
    "SELECT status, COUNT(*) AS n FROM opportunities WHERE workspace_id = ? GROUP BY status",
    [workspaceId],
  );

  const coverage = await all<{ state: string; counties: number; leads: number; scanned: number }>(
    `SELECT c.state,
            COUNT(*) AS counties,
            SUM(CASE WHEN COALESCE(o.leads,0) > 0 THEN 1 ELSE 0 END) AS leads,
            SUM(CASE WHEN cc.last_scanned_at IS NOT NULL THEN 1 ELSE 0 END) AS scanned
       FROM counties c
       LEFT JOIN (
         SELECT state, county, COUNT(*) AS leads FROM opportunities WHERE workspace_id = ? GROUP BY state, county
       ) o ON o.state = c.state AND o.county = c.name
       LEFT JOIN county_coverage cc ON cc.workspace_id = ? AND cc.county_fips = c.fips
      GROUP BY c.state ORDER BY c.state`,
    [workspaceId, workspaceId],
  );

  const series = await all<{ day: string; n: number }>(
    `SELECT substr(discovered_at, 1, 10) AS day, COUNT(*) AS n
       FROM opportunities WHERE workspace_id = ? AND discovered_at >= ?
      GROUP BY day ORDER BY day`,
    [workspaceId, new Date(Date.now() - 9 * 86_400_000).toISOString()],
  );

  const upcoming = await all<Opportunity>(
    `SELECT * FROM opportunities WHERE workspace_id = ? AND event_date >= ? AND status != 'skipped'
      ORDER BY event_date ASC, relevance DESC LIMIT 6`,
    [workspaceId, TODAY()],
  );
  const recent = await all<Opportunity>(
    `SELECT * FROM opportunities WHERE workspace_id = ?
      ORDER BY discovered_at DESC, relevance DESC LIMIT 7`,
    [workspaceId],
  );
  const deadlines = await all<Opportunity>(
    `SELECT * FROM opportunities WHERE workspace_id = ? AND deadline >= ? AND deadline <= ?
      ORDER BY deadline ASC LIMIT 5`,
    [workspaceId, TODAY(), new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10)],
  );
  const applications = await all<Application & { event_title: string; event_date: string; event_city: string }>(
    `SELECT ap.*, COALESCE(e.title,'Untitled') AS event_title, COALESCE(e.event_date,'') AS event_date,
            COALESCE(e.city,'') AS event_city
       FROM applications ap LEFT JOIN opportunities e ON e.id = ap.event_id AND e.workspace_id = ap.workspace_id
      WHERE ap.workspace_id = ? ORDER BY ap.created_at DESC LIMIT 5`,
    [workspaceId],
  );
  const topCounties = await all<{ state: string; county: string; n: number }>(
    `SELECT state, county, COUNT(*) AS n FROM opportunities
      WHERE workspace_id = ? AND county != '' GROUP BY state, county ORDER BY n DESC LIMIT 6`,
    [workspaceId],
  );
  const lastRun = await first<ScanRun & { agent_name: string }>(
    `SELECT r.*, COALESCE(a.name,'Fleet') AS agent_name FROM runs r
       LEFT JOIN agents a ON a.id = r.agent_id
      WHERE r.workspace_id = ? ORDER BY r.started_at DESC LIMIT 1`,
    [workspaceId],
  );

  return { totals, pipeline, coverage, series, upcoming, recent, deadlines, applications, topCounties, lastRun };
}

export interface DiscoveryYield {
  channels: { channel: string; unit: string; units: number; leads: number }[];
  totals: {
    runs: number;
    pages: number;
    cacheHits: number;
    leads: number;
    verified: number;
    sitemapPages: number;
    sitemapLeads: number;
    sitemapDocs: number;
    vendorLeads: number;
    retrials: number;
    parked: number;
    activeSources: number;
  };
  runs: {
    id: string;
    started_at: string;
    status: string;
    agent_name: string;
    pages: number;
    discovered: number;
    feed: number;
    search: number;
    vendor: number;
    sitemap: number;
    skipped: number;
    durationMs: number;
  }[];
  sources: {
    id: string;
    name: string;
    kind: string;
    state: string | null;
    active: number;
    last_status: string | null;
    last_checked_at: string | null;
    items_found: number;
    checks: number;
  }[];
  /** Sources switched off by probation, ready for a manual re-trial. */
  parkedSources: {
    id: string;
    name: string;
    kind: string;
    state: string | null;
    checks: number;
    items_found: number;
    last_checked_at: string | null;
  }[];
  rejections: { reason: string; n: number }[];
  /** Dead URLs not re-fetched, by the kind of failure that was on record. */
  deadSkips: { kind: PageFailure; n: number }[];
}

/**
 * Yield per discovery channel plus the reasons candidates were screened out.
 * Old runs predate the per-channel counters, so their feed leads are derived
 * from the total minus the channels that do report.
 */
export async function getDiscoveryYield(workspaceId: string): Promise<DiscoveryYield> {
  const [runRows, sourceRows] = await Promise.all([
    all<ScanRun & { agent_name: string }>(
      `SELECT r.*, COALESCE(a.name, 'Fleet') AS agent_name FROM runs r
         LEFT JOIN agents a ON a.id = r.agent_id
        WHERE r.workspace_id = ? ORDER BY r.started_at DESC LIMIT 20`,
      [workspaceId],
    ),
    workspaceSources(workspaceId).then((rows) =>
      rows.map((source) => ({
        id: source.id,
        name: source.name,
        kind: source.kind,
        state: source.state,
        active: source.active,
        last_status: source.last_status,
        last_checked_at: source.last_checked_at,
        items_found: source.items_found,
        checks: source.checks,
      })),
    ),
  ]);

  const rejectionTotals = new Map<string, number>();
  const skipTotals = { missing: 0, blocked: 0, transient: 0 };
  const totals = {
    runs: runRows.length,
    pages: 0,
    cacheHits: 0,
    leads: 0,
    verified: 0,
    sitemapPages: 0,
    sitemapLeads: 0,
    sitemapDocs: 0,
    vendorLeads: 0,
    retrials: 0,
    parked: sourceRows.filter((s) => !s.active).length,
    activeSources: sourceRows.filter((s) => s.active).length,
  };
  let feedUnits = 0;
  let searchUnits = 0;
  let vendorUnits = 0;
  let sitemapUnits = 0;
  let feedLeads = 0;
  let searchLeads = 0;
  let vendorLeads = 0;

  const runs = runRows.map((row) => {
    let stats: Record<string, unknown> = {};
    try {
      stats = JSON.parse(row.stats_json || "{}") as Record<string, unknown>;
    } catch {
      stats = {};
    }
    const num = (key: string) => {
      const value = Number(stats[key]);
      return Number.isFinite(value) ? value : 0;
    };
    const discovered = num("discovered");
    const sitemap = num("sitemapLeads");
    const search = num("searchLeads");
    // Runs recorded before the vendor channel was split report one combined
    // feed figure, so the leftover is attributed to the registry.
    const split = "vendorLeads" in stats;
    const vendor = split ? num("vendorLeads") : 0;
    const feed = split
      ? num("feedLeads")
      : num("feedLeads") || Math.max(0, discovered - sitemap - search - vendor);

    totals.pages += num("pagesFetched");
    totals.cacheHits += num("cacheHits");
    totals.leads += discovered;
    totals.verified += num("verified");
    totals.sitemapPages += num("sitemapPages");
    totals.sitemapLeads += sitemap;
    totals.sitemapDocs += num("sitemapDocs");
    totals.vendorLeads += vendor;
    totals.retrials += num("retrials");
    const vendorSourcesChecked = num("vendorSources");
    feedUnits += Math.max(0, num("sourcesChecked") - vendorSourcesChecked);
    vendorUnits += vendorSourcesChecked;
    searchUnits += num("countiesScanned");
    sitemapUnits += num("sitemapPages");
    feedLeads += feed;
    searchLeads += search;
    vendorLeads += vendor;

    // Runs from before the kind split hold a bare number, which is not attributed.
    const skips = stats.deadSkips;
    if (skips && typeof skips === "object") {
      for (const kind of PAGE_FAILURES) {
        const n = Number((skips as Record<string, unknown>)[kind]);
        if (Number.isFinite(n) && n > 0) skipTotals[kind] += n;
      }
    }

    const reasons = stats.rejections;
    if (reasons && typeof reasons === "object") {
      for (const [reason, count] of Object.entries(reasons as Record<string, unknown>)) {
        const n = Number(count);
        if (!Number.isFinite(n) || n <= 0) continue;
        rejectionTotals.set(reason, (rejectionTotals.get(reason) ?? 0) + n);
      }
    }

    return {
      id: row.id,
      started_at: row.started_at,
      status: row.status,
      agent_name: row.agent_name,
      pages: num("pagesFetched"),
      discovered,
      feed,
      search,
      vendor,
      sitemap,
      skipped: num("skipped"),
      durationMs: num("durationMs"),
    };
  });

  return {
    channels: [
      { channel: "Registry feeds", unit: "sources", units: feedUnits, leads: feedLeads },
      { channel: "Vendor portals", unit: "portals", units: vendorUnits, leads: vendorLeads },
      { channel: "County web search", unit: "counties", units: searchUnits, leads: searchLeads },
      { channel: "City sitemaps", unit: "pages", units: sitemapUnits, leads: totals.sitemapLeads },
    ],
    totals,
    runs,
    sources: sourceRows,
    parkedSources: sourceRows.filter((source) => !source.active),
    rejections: [...rejectionTotals.entries()]
      .map(([reason, n]) => ({ reason, n }))
      .sort((a, b) => b.n - a.n),
    deadSkips: PAGE_FAILURES.map((kind) => ({
      kind,
      n: skipTotals[kind],
    })),
  };
}

export async function getUsage(workspaceId: string) {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const scans = await count(
    "SELECT COUNT(*) AS n FROM runs WHERE workspace_id = ? AND started_at >= ?",
    [workspaceId, monthStart.toISOString()],
  );
  const seats = await count(
    "SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ?",
    [workspaceId],
  );
  return { scans, seats };
}
