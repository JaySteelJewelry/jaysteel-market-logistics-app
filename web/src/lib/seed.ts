import "server-only";
import crypto from "node:crypto";
import { all, first, now, run, transaction } from "./db";
import opportunitiesData from "@/data/opportunities.json";
import { DEFAULT_SETTINGS } from "./defaults";
import { dedupeKey } from "./dedupe";

export interface SeedOptions {
  businessName: string;
  contactName: string;
  email: string;
  state: "GA" | "FL";
  demo: boolean;
}

export interface SeedOpportunity {
  title: string;
  org: string;
  state: string;
  city: string;
  county: string;
  date: string;
  endDate: string;
  time: string;
  location: string;
  category: string;
  type: string;
  fee: string;
  deadline: string;
  url: string;
  registrationUrl: string;
  email: string;
  source: string;
  sourceType: string;
  verified: boolean;
  notes: string;
}

const OPPORTUNITIES = opportunitiesData as SeedOpportunity[];

const REGION_DEFS = [
  {
    key: "ga-metro",
    name: "GA Metro cell",
    state: "GA" as const,
    region: "Atlanta metro",
    match: (c: { lat: number; lng: number }) =>
      Math.abs(c.lat - 33.749) < 0.9 && Math.abs(c.lng + 84.388) < 1.0,
  },
  {
    key: "ga-north",
    name: "GA North cell",
    state: "GA" as const,
    region: "North Georgia",
    match: (c: { lat: number }) => c.lat >= 33.95,
  },
  {
    key: "ga-south",
    name: "GA South cell",
    state: "GA" as const,
    region: "South & coastal Georgia",
    match: () => true,
  },
  {
    key: "fl-north",
    name: "FL North cell",
    state: "FL" as const,
    region: "North Florida",
    match: (c: { lat: number }) => c.lat >= 29.4,
  },
  {
    key: "fl-central",
    name: "FL Central cell",
    state: "FL" as const,
    region: "Central Florida",
    match: (c: { lat: number }) => c.lat >= 27.2 && c.lat < 29.4,
  },
  {
    key: "fl-south",
    name: "FL South cell",
    state: "FL" as const,
    region: "South Florida",
    match: (c: { lat: number }) => c.lat < 27.2,
  },
];

export function regionForCounty(
  state: string,
  lat: number,
  lng: number,
): string {
  const cells = REGION_DEFS.filter((r) => r.state === state);
  for (const cell of cells) {
    if (cell.match({ lat, lng })) return cell.key;
  }
  return cells[cells.length - 1]?.key ?? "ga-south";
}

function relevanceFor(o: SeedOpportunity, index: number): number {
  let score = 52;
  if (o.verified) score += 16;
  if (o.sourceType === "curated") score += 20;
  if (o.registrationUrl) score += 8;
  if (o.email) score += 5;
  if (o.fee) score += 4;
  if (o.date) score += 5;
  if (o.deadline) score += 4;
  if (!o.url) score -= 12;
  if (/vendor|market|festival|craft|art/i.test(o.title)) score += 6;
  score += index % 7;
  return Math.max(20, Math.min(98, score));
}

export async function seedWorkspace(
  workspaceId: string,
  opts: SeedOptions,
): Promise<void> {
  const existing = await first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM opportunities WHERE workspace_id = ?",
    [workspaceId],
  );
  if (Number(existing?.n ?? 0) > 0) return;

  const createdAt = now();
  const counties = all<{ fips: string; state: string; name: string; lat: number; lng: number }>(
    "SELECT fips, state, name, lat, lng FROM counties",
  );
  const countyRows = await counties;
  const byStateName = new Map<string, (typeof countyRows)[number]>();
  for (const c of countyRows) byStateName.set(`${c.state}:${c.name.toLowerCase()}`, c);

  const regionCounties = new Map<string, string[]>();
  for (const c of countyRows) {
    const key = regionForCounty(c.state, c.lat, c.lng);
    const list = regionCounties.get(key) ?? [];
    list.push(c.name);
    regionCounties.set(key, list);
  }

  await transaction(async () => {
    await run(
      `INSERT INTO county_coverage (workspace_id, county_fips)
       SELECT ?, fips FROM counties WHERE true
       ON CONFLICT(workspace_id, county_fips) DO NOTHING`,
      [workspaceId],
    );

    for (const cell of REGION_DEFS) {
      const list = regionCounties.get(cell.key) ?? [];
      await run(
        `INSERT INTO agents (id, workspace_id, name, role, state, region, status, cadence, last_run_at, counties_json, stats_json, created_at)
         VALUES (?, ?, ?, 'scout', ?, ?, 'idle', 'daily', ?, ?, ?, ?)`,
        [
          `agt_${workspaceId}_${cell.key}`,
          workspaceId,
          cell.name,
          cell.state,
          cell.region,
          createdAt,
          JSON.stringify(list.slice(0, 80)),
          JSON.stringify({ found: 0, verified: 0, runs: 0 }),
          createdAt,
        ],
      );
    }
    const specialists = [
      ["screener", "Screening desk", "GA+FL", "Verification & dedupe", "Cross-checks every lead against the organizer page before it reaches your feed."],
      ["enricher", "Enrichment desk", "GA+FL", "Fees, deadlines & contacts", "Extracts fees, application deadlines, registration links and contact emails."],
      ["applications", "Applications desk", "GA+FL", "Packet assembly & submission", "Builds application packets from your vendor profile and files them on your signal."],
    ] as const;
    for (const [role, name, state, region, note] of specialists) {
      await run(
        `INSERT INTO agents (id, workspace_id, name, role, state, region, status, cadence, last_run_at, counties_json, stats_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'idle', 'on-demand', ?, '[]', ?, ?)`,
        [
          `agt_${workspaceId}_${role}`,
          workspaceId,
          name,
          role,
          state,
          region,
          createdAt,
          JSON.stringify({ found: 0, verified: 0, runs: 0, note }),
          createdAt,
        ],
      );
    }

    const insert = `INSERT OR IGNORE INTO opportunities
      (id, workspace_id, title, org, state, city, county, event_date, end_date, time, location, category, type, fee, deadline, url, registration_url, email, source, source_type, verified, verified_at, relevance, status, notes, agent_id, discovered_at, updated_at, saved, applied_at, dedupe_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const seen = new Set<string>();
    let i = 0;
    for (const o of OPPORTUNITIES) {
      const state = o.state === "FL" ? "FL" : "GA";
      const county = byStateName.get(`${state}:${o.county.toLowerCase()}`);
      const key = dedupeKey(o.title, o.city, o.date);
      if (seen.has(key)) continue;
      seen.add(key);
      const score = relevanceFor(o, i);
      const discovered = opts.demo
        ? new Date(Date.now() - (i % 40) * 8.2 * 3600_000).toISOString()
        : createdAt;
      const status =
        opts.demo && i % 17 === 0 ? "reviewing" : "new";
      await run(insert, [
        `opp_${workspaceId.slice(3, 11)}_${key}`,
        workspaceId,
        o.title,
        o.org,
        state,
        o.city,
        county?.name ?? o.county,
        o.date,
        o.endDate,
        o.time,
        o.location,
        o.category,
        o.type,
        o.fee,
        o.deadline,
        o.url,
        o.registrationUrl,
        o.email,
        o.source,
        o.sourceType,
        o.verified ? 1 : 0,
        o.verified ? discovered : null,
        score,
        status,
        o.notes,
        county ? `agt_${workspaceId}_${regionForCounty(state, county.lat, county.lng)}` : null,
        discovered,
        discovered,
        opts.demo && i % 23 === 0 ? 1 : 0,
        null,
        key,
      ]);
      i++;
    }

    await run(
      `INSERT INTO settings (workspace_id, data_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      [workspaceId, JSON.stringify(DEFAULT_SETTINGS), createdAt],
    );

    const profile = {
      businessName: opts.businessName,
      contactName: opts.contactName,
      email: opts.email,
      phone: opts.demo ? "(404) 555-0148" : "",
      website: opts.demo ? "https://cedarandstone.example" : "",
      address: "",
      city: opts.demo ? "Atlanta" : "",
      state: opts.state,
      category: opts.demo ? "Handmade home goods & jewelry" : "",
      products: opts.demo
        ? "Hand-thrown ceramics, walnut serving boards, brass + stone jewelry. Price points $18-$240."
        : "",
      booth: opts.demo ? "10x10 tent, 2 tables, needs 1 outlet" : "",
      power: opts.demo,
      insurance: opts.demo ? "General liability $1M/$2M — certificate available on request" : "",
      license: opts.demo ? "GA sales tax certificate on file" : "",
      ein: "",
      pitch: opts.demo
        ? "A small-batch Athens studio making functional ceramics and hand-finished jewelry. We draw a steady crowd of gift buyers and have sold at 30+ Georgia markets."
        : "",
      priorMarkets: opts.demo
        ? "Grant Park Farmers Market, Inman Park Festival, Marietta Square, Athens Farmers Market"
        : "",
      social: opts.demo ? "@cedarandstone" : "",
    };
    await run(
      `INSERT INTO vendor_profiles (workspace_id, data_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      [workspaceId, JSON.stringify(profile), createdAt],
    );

    const stats = {
      counties: countyRows.length,
      seeded: seen.size,
      verified: OPPORTUNITIES.filter((o) => o.verified).length,
    };
    const baselineId = `run_${workspaceId.slice(3, 10)}_baseline`;
    const log = [
      { t: createdAt, level: "info", agent: "Orchestrator", message: "Fleet provisioned for Georgia + Florida coverage." },
      { t: createdAt, level: "info", agent: "GA Metro cell", message: "Loaded 159 Georgia counties into the watch grid." },
      { t: createdAt, level: "info", agent: "FL North cell", message: "Loaded 67 Florida counties into the watch grid." },
      { t: createdAt, level: "info", agent: "Screening desk", message: `Ingested ${seen.size} leads from the legacy scanner and curated market graph.` },
      { t: createdAt, level: "success", agent: "Enrichment desk", message: `Marked ${stats.verified} leads verified against organizer sources.` },
      { t: createdAt, level: "info", agent: "Applications desk", message: "Vendor profile template ready — complete it to unlock one-tap applications." },
    ];
    await run(
      `INSERT INTO runs (id, workspace_id, agent_id, trigger, status, started_at, finished_at, stats_json, log_json)
       VALUES (?, ?, ?, 'bootstrap', 'completed', ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, finished_at = excluded.finished_at,
         stats_json = excluded.stats_json, log_json = excluded.log_json`,
      [
        baselineId,
        workspaceId,
        `agt_${workspaceId}_screener`,
        createdAt,
        createdAt,
        JSON.stringify(stats),
        JSON.stringify(log),
      ],
    );

    if (opts.demo) {
      const picks = await all<{ id: string; title: string; fee: string; email: string; url: string; registration_url: string }>(
        `SELECT id, title, fee, email, url, registration_url FROM opportunities
          WHERE workspace_id = ? AND status IN ('new','reviewing') ORDER BY relevance DESC LIMIT 3`,
        [workspaceId],
      );
      const rows = [
        ["submitted", "email", "2 days ago", picks[0]],
        ["ready", "portal", "Today", picks[1]],
        ["accepted", "email", "6 days ago", picks[2]],
      ] as const;
      for (const [status, channel, , pick] of rows) {
        if (!pick) continue;
        const created = new Date(Date.now() - 6 * 86_400_000).toISOString();
        await run(
          `INSERT INTO applications (id, workspace_id, event_id, status, channel, recipient, subject, body, fee, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `app_${crypto.randomBytes(8).toString("hex")}`,
            workspaceId,
            pick.id,
            status,
            channel,
            pick.email || "",
            `Vendor application — ${opts.businessName} — ${pick.title}`,
            `Hello,\n\nI'd like to apply as a vendor for ${pick.title}.`,
            pick.fee,
            created,
            created,
          ],
        );
        await run(
          `UPDATE opportunities SET status = 'applied', applied_at = ? WHERE id = ? AND workspace_id = ?`,
          [created, pick.id, workspaceId],
        );
      }
      await run(
        `UPDATE county_coverage SET last_scanned_at = ?, sources_checked = 4, found = 3, verified = 1
          WHERE workspace_id = ? AND county_fips IN ('13121','13089','12031','12086','12057','12103','13135','13051')`,
        [new Date(Date.now() - 6 * 3600_000).toISOString(), workspaceId],
      );
    }
  });
}
