# VendorScout — autonomous vendor-market intelligence for Georgia & Florida

A full-stack, multi-tenant SaaS that keeps a live watch grid over all **159 Georgia**
and **67 Florida** counties, screens vendor-market days, and files vendor applications
from a completed vendor profile.

The app lives in `web/`; the original static market planner at the repository root is
untouched.

## What is actually automated

| Stage | What runs | Source of truth |
|---|---|---|
| Scout | Agent cells pull public organizer calendars: CampusLabs/RSS feeds, Localist event APIs, JSON-LD, vendor portals, municipal sitemaps, plus optional web search | `sources` table (80 calendar feeds + 11 vendor portals + 13 municipal sitemaps) |
| Screen | Each lead is re-opened and matched against the organizer page; only matches become **verified** | `verified`, `verified_at` |
| Enrich | Fees, deadlines, registration links and contact emails are extracted and attached | lead fields |
| File | One tap builds a packet from the vendor profile, emails it when a provider + organizer email exist, otherwise leaves it `ready` for your mail app or the organizer's portal | `applications` |
| Schedule | In-app autopilot runs a sweep after a dashboard load when due, **and/or** an external scheduler calls `POST /api/cron/scan` | `runs`, `settings.autopilot` |

There are three sources of leads:

1. **Registry crawl (default, no keys).** Reads the public calendars in the source
   registry. Deterministic extraction, no per-page API cost.
2. **Vendor portals (default, no keys).** Sources with `kind: "vendor"` are organizer or
   producer pages that *list vendor calls*. The crawler follows their application links one
   hop, prefers the newest season (highest year, then highest application id), and keeps a
   call only when the page carries an event date or an application deadline. Hubs, add-on
   forms and marketing pages are rejected.
3. **County web search (optional).** Set `SERPER_API_KEY` and
   the fleet also runs county-by-county searches. Free HTML search endpoints are
   deliberately not used: from datacenter IPs they return bot-check pages or unrelated
   results, which would poison the feed.

A sweep spends its budget in fixed shares: 4 registry sources, 2 vendor portals and up to 3
municipal sitemaps. The share keeps a noisy channel from starving a productive one.

### Measured discovery yield

Discovery is measured, not assumed. Registry feeds and vendor portals are counted as
separate channels, store: every run writes `feedLeads`, `vendorSources`, `vendorLeads`,
`searchLeads`, `vendorLinksSeen`, `sitemapSources`, `sitemapDocs`, `sitemapPages`,
`sitemapLeads`, `parkedSources`, `retrials`, `cacheHits` to `runs.stats_json`, plus
`rejections` (a count per screening reason). The **Discovery yield** page (`/app/yield`) scores all four channels,
charts the last 20 sweeps, the source leaderboard, and why candidates were rejected. Runs
recorded before the split report one `feedLeads` figure and are attributed to the registry.

**Municipal sitemaps: 0 leads from 109 opened pages.** A November 2026 run of 16 sweeps
across 13 municipal sitemaps opened 109 pages (55 sitemaps parsed) and kept 0 leads; 100
screened candidates failed the vendor-intent gate. The channel is now on probation: a sitemap source that produces no lead
across three sweeps is parked automatically (`active = 0`, `last_status = 'challenged'`),
and all 13 were parked. Set `active = 1` to give a source another three-sweep trial.

Sitemap indexes are handled properly: nested indexes are walked two levels, children with
event-bearing names are ranked first, the child window rotates across sweeps, relative
`<loc>` values resolve against the child sitemap that contains them, and a blind index of
hundreds of identically named children (Gwinnett publishes 1,358) is skipped instead of
burning the page budget.

Dead sources are parked on the same rule at every layer: sitemaps get three sweeps,
registry feeds and vendor portals six, and a source with zero lifetime leads in that
workspace is switched off (`active = 0`, `last_status = 'challenged'`). A sweep cut short by
the time budget is not counted as a trial, and a source that produced a lead is never
parked.

Parks, probation counters and re-trials are **per workspace** (`source_overrides`): the
shared `sources` table is only the registry, so one tenant's dry run cannot switch a source
off for anyone else, and a new workspace always starts with every source in rotation and a
zeroed counter. A source is only parked when *this* workspace has had no lead from it, so a
source that paid off for another tenant does not stay on probation here forever. Historical
totals remain in each run's `stats_json`.

Re-trial: a parked source is reactivated automatically after a 14-day cooldown, one at a
time, with its `checks` counter reset so it gets a fresh probation window. If it stays dry
it parks again and the cooldown restarts. The **Discovery yield** page lists every parked
source with a **Re-trial** button, plus **Re-trial all** to clear every park in the
workspace at once. Admins can call the same actions directly: `POST /api/sources/retrial`
with `{ "sourceId": "src_…" }` for one source or `{ "all": true }` for all of them
(same-origin, admin-only, rate-limited, audited as `source.retrial` / `source.parks_reset`).

Vendor-portal links are cached in `source_links` for 30 days with the verdict that was
reached (`passed`, `undated`, `no-vendor-intent`, `unreachable`), so rejected pages are not
re-fetched on every sweep and each sweep reaches further down the portal's call list. Rows
older than the TTL are deleted by the scheduled `POST /api/cron/scan` pass, which reports
the number pruned as `prunedLinks`.

Page bodies are shared across tenants in `page_cache`: every discovery read (feeds, portal
calls, sitemap leaves and event pages, search hits) goes through a URL-keyed cache with a
6-hour TTL. The verification pass deliberately bypasses the cache and fetches from the
network, so a lead is never marked verified from the same copy that produced it. That fresh
read is not written back, so a verification fetch cannot replace the shared copy. A page one
workspace reads is free for any other workspace inside that window.

Failed reads are cached too, each for a window that matches why it failed: a 404, 410 or a
non-HTML document (`missing`) for a day, a 401/403/451 or a bot wall (`blocked`) for six hours,
and a timeout, 429 or 5xx (`transient`) for one. They are stored with no body and that
`failure` kind, so the next sweep skips a URL that just failed instead of fetching it again.
A 429 or 503 that carries `Retry-After` is not fetched again before the deadline the host
named, up to a day, however short that kind's own window is. Every kind is a ceiling, not a
promise: a page is retried once its window ends.
A 200 that is really a Cloudflare/PerimeterX interstitial is stored as `blocked`, never as a
good page, so it cannot hide the URL from every tenant for a day or reach the lead gates.
Windows are short on purpose — a page that comes back should be picked up the same day.
A real wall belongs to the host, not to the one URL that happened to hit it: a challenge marker or
`cf-mitigated: challenge`, or a 429/5xx that names `Retry-After`, also puts the whole host behind
that deadline in `host_backoff`, so a challenged portal costs one fetch per window instead of one
per link, however many links the sweep had queued. Everything narrower stays per-URL: a 404, a
timeout, or a single 401/403/451 on one gated page says nothing about its neighbours. That table holds one row per host, is consulted by deadline and
needs no prune pass; a body already in `page_cache` is still served while its host is backed off.
Successful reads are stored only under 512 KB. Reads are counted honestly: `pagesFetched` is
network traffic, `cacheHits` is pages served from the table, and `deadSkips` is dead URLs not
re-fetched because their failure, or their host's, was on record, counted per kind (`missing`,
`blocked`, `transient`) so the sweep log shows whether a dry run was dead links or bot walls.
`pagesFetched` and `cacheHits` are totalled on the **Discovery yield** page, which also shows the
dead-skip counts by kind. The scheduled pass prunes pages past the
longest window (24 hours, Retry-After included) and caps the table at 1,000 rows
(`prunedPages`).

**Vendor portals: 8 leads from 11 portals.** Across sweeps 9–16 the vendor channel kept 8
real calls (Splash Festivals, The Maker Porch, Gwinnett County Fair, Florida Art & Craft
Expo). The gates rejected 50 candidate pages over the same span: 22 without a date or
deadline and 28 without vendor intent, which is what removed the hub, add-on form and
marketing pages the looser gate had let through. Vendor portals are the best free yield
lever; `SERPER_API_KEY` county search remains the volume lever.

True automated *submission* is deliberately limited. The app sends an application email
when you configure `RESEND_API_KEY`, an organizer email exists, and the workspace is not
the demo. It never pays a vendor fee, signs an agreement, or bypasses an organizer's
portal or captcha. The last human confirmation stays with you, and every packet is saved
before anything leaves the workspace.

## Stack

- **Next.js 16** App Router, React 19, TypeScript strict
- **Tailwind CSS 4** design system (`src/app/globals.css`)
- **Database** — Postgres through `pg` when `DATABASE_URL` is set (Neon, or any
  Postgres), Turso (libSQL) through `@libsql/client` when `TURSO_DATABASE_URL` is set,
  or a local SQLite file by default; schema and seed are created on first request, no
  migration service required
- **Web Crypto** PBKDF2 password hashing, hashed session tokens, hashed API keys
- No ORM, no external auth, no third-party data API required to boot

## Quick start

```bash
cd web
cp .env.example .env.local    # optional for local work
npm install
npm run dev                   # http://localhost:3000
```

Then open the app and choose **Explore the live demo** — no credentials needed. The demo
workspace is seeded with 1,361 opportunities, 9 agents, 3 sample applications, and a
complete vendor profile. It never contacts an organizer.

Create your own workspace with **Start free**: the county grid, agents and catalog are
provisioned immediately, and 226 county records are loaded from FIPS data.

### Checks

```bash
npx tsc --noEmit      # types
npm run build         # production build (also type-checks)
npm run lint          # eslint
```

`npm run test:postgres` runs the built app against a throwaway Postgres database
(`DATABASE_URL=postgres://… npm run test:postgres`, after `npm run build`). CI runs it on
every `web/` change against a fresh `postgres:17` service container, so the Postgres path
is checked end to end.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | for Postgres | Postgres connection URI (for example Neon). Wins over Turso and the local file |
| `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` | for Turso | Hosted libSQL database; used when `DATABASE_URL` is unset |
| `VENDORSCOUT_DB` | no | SQLite path (default `./.data/vendorscout.db`) |
| `CRON_SECRET` | for scheduling | Authorises `POST /api/cron/scan` and `POST /api/cron/alerts` |
| `APP_URL` | optional | Public origin used in reset and deadline-alert links (falls back to the request origin) |
| `TRUSTED_IP_HEADER` | optional | Header the hosting proxy sets with the real client IP for rate limits and audit logs (for example `cf-connecting-ip` on Cloudflare, `x-real-ip` behind nginx/Caddy, or `x-vercel-forwarded-for` on Vercel). Unset: the last hop of `X-Forwarded-For` is used. |
| `SERPER_API_KEY` | optional | County web search via Serper (Google) |
| `RESEND_API_KEY` + `VENDORSCOUT_FROM_EMAIL` | optional | Server-side application email |
| `ALLOWED_DEV_ORIGINS` | dev only | Comma-separated extra dev hostnames |

Never commit real values. `.env*` is ignored; `.env.example` is the template.

## Scheduled autonomy

The in-app scheduler fires a sweep after a dashboard request when the workspace's
cadence has elapsed. For reliable, unattended operation, call the endpoint from any
scheduler and keep the app closed:

```bash
curl -X POST https://your-domain/api/cron/scan \
  -H "x-cron-secret: $CRON_SECRET"

curl -X POST https://your-domain/api/cron/alerts \
  -H "x-cron-secret: $CRON_SECRET"
```

The scan endpoint prunes expired `source_links` and `page_cache` rows, sweeps up to three
due workspaces per call, respects each workspace's cadence and sweep budget, records a `run`, and writes the
audit log. The alert endpoint
emails each workspace owner one digest of deadlines inside its alert window and records
every opportunity it reported, so the same deadline is never sent twice. Both require
Resend to be configured; without it the endpoints report what they would have sent. A GitHub Actions
workflow is included at `.github/workflows/vendorscout-cron.yml` (set repo secrets
`VENDORSCOUT_APP_URL` and `CRON_SECRET`).

## Deployment

### Docker (recommended for a persistent SQLite database)

```bash
cd web
docker compose up -d --build
```

The image is a multi-stage Next.js standalone build running Node 24. The database lives
on the `vendorscout-data` volume at `/data/vendorscout.db`. Put it behind a TLS proxy
(Caddy, nginx, Fly, Render, Railway, a VPS) and set `CRON_SECRET`.

### Node

```bash
npm ci && npm run build && npm run start
```

Requires Node 22.5+ (Node 24 recommended). Mount a persistent disk for `VENDORSCOUT_DB`.

### Vercel / Cloudflare Workers

The application is portable, but their runtimes do not provide a persistent local
filesystem, so a local SQLite file cannot be the production store there. Point the app at
a hosted database instead:

Production deploys from `main` run in `.github/workflows/vendorscout-deploy.yml`, which
uses the Vercel CLI and does not need a Git connection in Vercel. Add a repository secret
named `VERCEL_TOKEN` (a Vercel access token for the team that owns the project, limited
to the `vendorscout` project) to enable the workflow. The Vercel team and project IDs are
public identifiers stored in the workflow.

- **Postgres (Vercel, Node hosts):** set `DATABASE_URL` to a Postgres connection URI
  (Neon, Supabase, or any Postgres). `src/lib/db.ts` uses `pg` whenever `DATABASE_URL`
  is set and translates the SQLite-flavoured statements for Postgres. On Vercel, also
  set `TRUSTED_IP_HEADER` (for example `x-vercel-forwarded-for`).
- **Turso (libSQL):** set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. `src/lib/db.ts`
  chooses Turso when `TURSO_DATABASE_URL` is set and `DATABASE_URL` is not.
- **Cloudflare Workers/Sites:** need D1 or another driver behind the same helper
  interface; the current `src/lib/db.ts` uses `node:fs`, `node:path`, and `node:crypto`,
  which do not run in Workers.

Static hosting (GitHub Pages, GitLab Pages) cannot run this app: it needs a server for
auth, the agents, and the database.

## Data model

`users`, `workspaces`, `memberships`, `sessions`, `counties`, `county_coverage`,
`sources`, `source_overrides`, `source_links`, `opportunities`, `agents`, `runs`,
`applications`, `vendor_profiles`, `settings`, `api_keys`, `invites`, `audit`,
`rate_limits`, `password_resets`, `deadline_alerts`.

Everything tenant-scoped is queried by `workspace_id` taken from the session, never from
client input. Signup seeds the workspace's catalog and county coverage in one transaction.

## Security

- PBKDF2-SHA256 (210k iterations) passwords; constant-time comparison
- 256-bit session tokens, SHA-256 hashed at rest, `httpOnly` + `SameSite=Lax` cookies,
  `Secure` in production, 30-day expiry, per-device revocation
- CSRF protection on every state-changing route via same-origin checks
- Rate limits on signup, login, demo, sweeps, applications, password changes, and the
  public API
- API keys (`vs_live_…`) are shown once and stored as SHA-256 hashes
- Every mutation writes to the workspace audit log with actor and IP
- Server-side scouting blocks loopback/private hosts and non-HTTP protocols, and never
  touches authenticated or social-media content
- Security headers (`nosniff`, referrer policy, HSTS, permissions policy)

## Public API

Create a key under **Settings → API**, then:

```bash
curl "https://your-domain/api/v1/opportunities?state=GA&perPage=50" \
  -H "Authorization: Bearer vs_live_…"
```

Read-only, 120 requests/minute, scoped to the workspace that owns the key.
`GET /api/health` is public and returns aggregate counts only.

## Seed data

The catalog starts from the legacy scanner's 1,265-lead Georgia/Florida feed (cleaned,
de-duplicated, Bing redirect URLs decoded) plus 140 curated recurring markets and
festivals. Leads are clearly labelled **verified** or **unverified**; unverified entries
must be confirmed with the organizer. Dates and fees change — treat them as leads, not
contracts.

`scripts/build-platform-seed.py` regenerates `src/data/counties.json`,
`src/data/opportunities.json`, and `src/data/sources.json` from the GeoJSON county map
and the legacy feed.
