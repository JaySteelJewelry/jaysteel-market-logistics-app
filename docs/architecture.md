# Architecture

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-22

## Purpose

One phone-first app for a jewelry vendor. It holds the market calendar, the money due, the leads feed, the map, and the daily Discord card. It costs nothing to run.

## Shape of the system

```text
Public calendars, city/county sites, campus calendars,
marketplaces, web search
                │
                ▼
scripts/opportunities.py        (Python 3.11, stdlib only)
  ├─ parse each source          → items[]
  ├─ filter (vendor fit, state)
  ├─ vet: read the organizer page → date, registration_url, fee,
  │                                deadline, email, phone, verified
  └─ write data/opportunities.json
                │
                ▼
GitHub Actions (every 6 hours, or manual)
  ├─ commit data/opportunities.json
  └─ post new finds to Discord #market-log
                │
                ▼
GitHub Pages (static) ──► app in the phone browser
  ├─ data/events.json      the market list (the source of truth)
  ├─ data/opportunities.json  the leads feed
  ├─ assets/geo.json       map pins
  └─ localStorage          private per-device state
                │
                ▼
Discord Logistics card (daily 7 AM, or on change to events.json)
```

## Parts

| Part | Files | Notes |
|---|---|---|
| Shell | `index.html`, `styles.css`, `app.js` | No build step. Assets are versioned with `?v=`. |
| Offline | `sw.js`, `manifest.json` | Cache-first shell. JSON and ICS are network-first with cache fallback. |
| Markets | `data/events.json` | Hand-edited by the owner. Schema: `data/events.schema.json`. |
| Calendar feed | `data/markets.ics` | Same markets as iCalendar. Declined markets are left out. |
| Leads | `data/opportunities.json` | Made by the scanner. Schema: `data/opportunities.schema.json`. |
| Seeds and vetting | `data/opportunities_seed.json`, `data/opportunities_vetted.json` | Long-running leads, and leads checked by hand. |
| Map pins | `assets/geo.json` | Key is the exact `address` string from `events.json`. |
| Scanner | `scripts/opportunities.py` | Standard library only. Each source is wrapped, so one broken site cannot stop a run. |
| Discord | `scripts/discord-logistics.mjs` | Webhook URL lives in a repo secret only. The card's channel and message id are in [`data/discord.json`](../data/discord.json). |
| Tests | `test/site.test.mjs`, `scripts/test_scan.py` | Shell and asset checks, security and a11y basics, scanner parsers. |
| CI | `.github/workflows/ci.yml` | Tests, JS syntax, JSON parse, schema validation, ICS shape, scanner tests. |

## Data flow rules

1. `data/events.json` is the only file the owner edits by hand for markets. The app reads it. The Discord card reads it. The ICS feed copies it.
2. `data/opportunities.json` is made by the scanner. Agents do not hand-write it.
3. A lead becomes a market in one step: the owner adds an event to `events.json` after a yes from the organizer. The lead is not auto-promoted.
4. The app never writes to the repository. It has no write API. All device changes stay in `localStorage` under the `jsj.` prefix.
5. A push to `main` is a deploy. Pages serves the new files in about a minute.

## Freshness

- The scanner runs every 6 hours. It is not live.
- A source that fails one run keeps its last good read for 3 days, and is marked `stale: true` with `lastOk`. The Sources screen shows it with a Stale badge and the last good read date.
- A verified lead goes stale after 14 days with no new page read. The app shows it as Needs review, not Verified.
- The app caches the shell. A version bump (`?v=` plus the SW cache name) is needed for installed phones to get new code.

## Security shape

- The repository is public except for secrets. Secrets are GitHub repo secrets: `DISCORD_WEBHOOK_URL`, `DISCORD_OPPORTUNITIES_WEBHOOK_URL`, optional `SEARCH_API_KEY` and `SEARCH_ENGINE`.
- CI runs with `contents: read`. Only the two data workflows have `contents: write`.
- HQ screens sit behind a password gate. Encrypted HQ files (`data/products.enc.json`, `data/research.enc.json`) are never opened or parsed by an agent.

## What this repo is not

There is no server, no database, no login service, no queue, no LLM runtime, and no paid API. Plans that name Next.js, FastAPI, PostgreSQL, pgvector, Supabase Auth, LangGraph, Temporal, or Vercel do not describe this repository. If the owner ever approves such a system, it must come as a new written decision, and it must not break the free, static app.

## Limits that follow from the shape

| Limit | Effect |
|---|---|
| No database | No server-side query, no cross-device sync, no multi-user roles. |
| No server | No email send, no form submit, no webhook from the app. |
| Public JSON | Nothing private may go into `data/`. |
| Static host | No secret may reach the browser. |
| Scheduled scanner | Freshness is measured in hours, not seconds. |

An agent must state these limits when a request assumes a server feature.
