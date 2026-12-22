# Data model and schema

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-22

## Read this first

**There is no database.** The name of this file comes from the planning documents. The real system has three stores. Do not describe them as PostgreSQL, Supabase, or pgvector. Do not add a database to this repo without a written owner decision.

## The three stores

| Store | What it holds | Who writes | Durability |
|---|---|---|---|
| Repository JSON (`data/*.json`) | Markets, leads, map pins, seeds | Owner (markets), scanner (leads), agents (with approval) | Permanent. Git history is the record. |
| Browser `localStorage` | Private per-device planner state | The app, on that device | Lost if the user clears site data. Backup lives under Money → Back up my data. |
| Git history | Every change, with author, time, and message | Everyone | Permanent audit log |

## Store 1 — Repository JSON

### `data/events.json` — markets

Top level: `{ business?, updated?, timezone, links?, statusLegend?, events[], openApplications[] }`.

`events[]` — one object per market:

| Field | Type | Rule |
|---|---|---|
| `id` | string | Required. Stable. Usually `<series>-<YYYY-MM-DD>`. |
| `name` | string | Required. The organizer's name for the event. |
| `status` | enum | Required. `approved`, `agreement`, `pending`, `tentative`, `booked`, `conditional`, `declined`. |
| `date` | date | Required. `YYYY-MM-DD`, America/New_York. |
| `endDate` | date | Last day of a multi-day event. |
| `series` | string | Groups repeating markets. |
| `kind` | string | `market`, `campus`, `festival`. |
| `start`, `end` | `HH:MM` | 24-hour local time. |
| `venue`, `address` | string | `address` must match the key in `assets/geo.json` for a map pin. |
| `fee` | number or string | Vendor fee. `null` when not known. Text is allowed (`"$45"`, `"Free"`). |
| `feeNote` | string | For example "includes table". |
| `paid` | boolean | True when the fee is paid. |
| `payBy` | date | Payment deadline. |
| `payHow` | string | Portal, check, card, in person. |
| `setup` | string | Load-in window. |
| `headsUp` | string | Clash, parking, weather rule. |
| `nextStep` | string | The next action. |
| `approval` | string | Who said yes, and how. |
| `notes` | string | Free text. |
| `link` | URI | The organizer page. |
| `contact` | object | `{ name?, email?, phone? }`, published by the organizer only. |

Status meaning is fixed:

| Status | Meaning |
|---|---|
| `approved` | The organizer accepted the application. |
| `agreement` | An agreement was sent. Waiting for sign or return. |
| `pending` | Applied. Waiting for an answer. |
| `tentative`, `conditional` | Not final. |
| `booked` | On the calendar. Confirmed or a known recurring market. |
| `declined` | Not going. The app hides it. So must an agent. |

Derived terms, used by the app:

- Upcoming: `(endDate or date) >= today` and status is not `declined`.
- Confirmed: `approved`, `agreement`, or `booked`.
- Waiting: `pending`, `tentative`, or `conditional`.
- Fees due: `payBy` set, `paid` false, status `approved`, `agreement`, or `conditional`.

`openApplications[]`: `{ name (required), status?, when?, address?, fee?, nextStep? }`.

### `data/opportunities.json` — leads feed

Top level: `{ updated, refresh?, coverage?, sources[], items[], ongoing[], newThisRun?, vettedThisRun? }`.

`sources[]` — one row per source per run: `{ source, ok, type?, state?, county?, url?, stale?, items?, lastOk?, error?, note? }`.

`items[]` and `ongoing[]` — one object per lead:

| Field | Type | Notes |
|---|---|---|
| `id` | string | Required. Stable across runs. |
| `title` | string | Required. As the source wrote it. |
| `date`, `end_date` | date or null | From the page or feed only. |
| `time` | string or null | As shown. |
| `location`, `city`, `county`, `state` | string | `state` is `FL`, `GA`, or null. CI enforces this. |
| `type` | string | `market`, `college`, `city`, `county`, `festival`, `tabling`, … |
| `source`, `feed`, `url` | string | Provenance. `url` is required. |
| `origin` | string or null | Page that pointed at it, if different. |
| `firstSeen` | string | UTC time of first sighting. |
| `vendorMatch` | boolean | Passed the vendor-fit filter. |
| `fee` | string, number, or null | From the vet pass. |
| `deadline` | date, text, or null | Apply-by date. Usually `YYYY-MM-DD` from the vet pass; a hand-vetted row can keep the organizer's words (for example `Rolling`). The app reads a date from the text when one is present. |
| `registration_url` | string or null | The organizer's application link. |
| `email`, `phone` | string or null | Published by the organizer only. |
| `verified`, `verifiedAt` | boolean, string | Set together by the vet pass. `verifiedAt` is a UTC timestamp or a `YYYY-MM-DD` date. The schema and CI reject `verified: true` without a non-empty `verifiedAt`. The app shows a `verifiedAt` older than 14 days as Needs review. |
| `score`, `scoreWhy` | integer, string | Estimated. `scoreWhy` names the facts used. |
| `notes` | string or null | Must say "estimated", "needs review", or "unverified" when that is the case. |

### Other data files

| File | Shape |
|---|---|
| `data/opportunities_seed.json` | Ongoing or annual leads. Same item shape. |
| `data/opportunities_vetted.json` | Leads checked by hand. Same item shape. Read by the `vetted` source. |
| `data/markets.ics` | iCalendar. Made from `events.json`. Declined markets left out. |
| `assets/geo.json` | `{ places: { "<exact address>": [lat, lng] } }`, optional third value `1` = approximate. |
| [`data/discord.json`](../data/discord.json) | The Discord card channel id and message id, so the next run edits the same card. A Discord message link also needs the server id, which is not stored in this repo. |
| `data/ga_guide.json` | Georgia reference data. |
| `data/products.enc.json`, `data/research.enc.json` | Encrypted HQ data. Never open, never parse, never decrypt. |

## Store 2 — Device state

| Prefix | App | Holds |
|---|---|---|
| `jsj.` | Main planner (`app.js`) | Checklists, sales and expense tally, vendor profile, applied marks, saved and hidden leads, theme, text size, motion, diagnostics (last 20 errors). |
| `md.` | MarketDesk (`marketdesk/app.js`) | The same kinds of state for the portable app. |

Rules:

- These keys never hold a secret or a home address.
- The app must survive a missing or corrupt value. Read with a default.
- A new feature must not depend on another device having the same state.
- No sync across devices. The backup and restore path is under Money.

### Money CSV export

`toCSV` in `app.js` writes one row per tally entry. The columns, in order:

| Column | Value |
|---|---|
| `market` | Event name. |
| `date` | Event date (`YYYY-MM-DD`). |
| `type` | `sale` or `expense`. |
| `amount` | Two decimals. Negative for an expense (for example `-30.00`). |
| `method` | As entered (Card, Cash, Cash App / Zelle, Other). |
| `note` | As entered. Quoted when it has a comma or a quote. |
| `time` | UTC ISO timestamp of the entry. |

The owner confirmed these 7 columns on 2026-12-22. Keep them stable. A change to the columns needs the owner's yes.

## Store 3 — Git history

Every change is a commit. The message says why, and names the approval when one was needed. Do not rewrite history.

## Validation

CI runs on every push and PR:

1. Every `data/*.json` parses.
2. `data/events.json` validates against `data/events.schema.json`.
3. `data/opportunities.json` validates against `data/opportunities.schema.json`.
4. Every item in `data/opportunities_seed.json` and `data/opportunities_vetted.json` validates against the `opportunity` definition in `data/opportunities.schema.json` (so `verified: true` needs `verifiedAt`).
5. `state` is `FL`, `GA`, or null in `items`, `ongoing`, `sources`.
6. `data/markets.ics` starts with `BEGIN:VCALENDAR` and has matched `VEVENT` pairs.

A schema change is a code change: schema plus data plus test, in one commit, with owner approval.

## If a server database is ever approved

Write a decision record first. Keep the JSON files as the export and backup format. Give each table a migration from these fields. Do not migrate until the app can read both. This file becomes the source of truth for that migration.
