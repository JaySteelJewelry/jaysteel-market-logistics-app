# Acceptance criteria

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-22

## How to read this

Each criterion is pass or fail. Each one names the check. If a criterion cannot be checked in this repo, it says why. No criterion asks for a server or a paid service.

## A. The app works

| # | Criterion | Check |
|---|---|---|
| A1 | The site loads on a phone and on desktop, with no console error on first load. | Open the live page or a local static server. |
| A2 | The bottom dock opens every main screen: Today, Markets, Find, Map, More. | Tap each. |
| A3 | The shell works offline after one visit. | DevTools → offline → reload. |
| A4 | An install adds to the home screen and opens without a browser bar. | Add to Home Screen on iOS or Android. |
| A5 | Asset versions match between `index.html` and `sw.js` `SHELL`. | `node --test test/site.test.mjs` |
| A6 | A JS or CSS change bumps the versions and the SW cache name. | `node scripts/bump-version.mjs`, then diff. |
| A7 | A market with `payBy` inside 7 days is flagged on Today. | Set a test `payBy` date within 7 days and open Today. |
| A8 | Apply-by deadlines from leads inside 14 days show in the To-Do list and count. | Open To-Do with a lead deadline inside 14 days. |

## B. Tests and CI

| # | Criterion | Check |
|---|---|---|
| B1 | The site test suite passes. | `node --test test/site.test.mjs` |
| B2 | Every JS file parses. | CI step "JS syntax check" |
| B3 | Every `data/*.json` parses. | CI step "Data + schema validation" |
| B4 | `events.json` and `opportunities.json` are valid against their schemas, and seed and vetted lead items are valid against the lead schema. | Same step |
| B5 | `markets.ics` is well-formed with matched VEVENT pairs. | Same step |
| B6 | Scanner parser tests pass. | `python3 scripts/test_scan.py` |
| B7 | A pull request that fails any check cannot merge. | Branch protection on `main` |

## C. Data quality

| # | Criterion | Check |
|---|---|---|
| C1 | Every lead has a `url`. | Schema + review |
| C2 | Every `state` is `FL`, `GA`, or null. | CI |
| C3 | `verified: true` appears only with `verifiedAt`. | CI schema check: `opportunities.schema.json` requires a non-empty `verifiedAt` when `verified` is true, on the feed, seed, and vetted items. |
| C4 | A verified lead older than 14 days is re-checked or downgraded. The app shows it as Needs review, not Verified. | Feed with an old `verifiedAt`; `main()` re-vet filter |
| C5 | A failed source shows `ok: false`; with a last good read inside 3 days it shows `stale: true` with `lastOk`. A stale row shows as Stale with its last good read date in the Sources screen. | `sources[]` rows in the feed; Sources screen |
| C6 | No fee or deadline is present without a page read. | Spot-check 3 random `verified` items against their `url`. |
| C7 | No invented attendance or revenue figure exists in the data or the UI. | Search the repo for the words; read any hit. |
| C8 | Every estimate is labelled "estimated" in `scoreWhy`, `notes`, or the screen. | UI review |

## D. Coverage

| # | Criterion | Check |
|---|---|---|
| D1 | Florida and Georgia are both covered. | `state` counts in the feed |
| D2 | College and university sources are present for both states. | `SOURCES` rows of kind `localist` or `engage` |
| D3 | City and county sources are present for both states. | `SOURCES` rows of kind `civic`, `tribe`, `rss`, `palmcoast` |
| D4 | At least one marketplace source and one web search path work with no paid key. | Run the scanner with no `SEARCH_API_KEY`; check `sources[]` |
| D5 | A source that moves or dies is visible in `sources[]`, not silent. | Compare `ok` counts after a run |

## E. Security

| # | Criterion | Check |
|---|---|---|
| E1 | No secret is in the repo. | Search the diff for `key`, `token`, `secret`, `webhook` values; check that only names appear. |
| E2 | Workflows keep the smallest permission set. | Read `.github/workflows/*.yml` |
| E3 | CI has `contents: read`. | Same |
| E4 | Feed text is escaped before `innerHTML`. | Read the render path; search for `esc(`. |
| E5 | New-tab links have `rel="noopener"`. | Test covers it; read `test/site.test.mjs`. |
| E6 | HQ encrypted files are not read. | No code path opens them. |
| E7 | The app has no write API and no upload path. | Read `app.js` fetch calls. |

## F. Operations

| # | Criterion | Check |
|---|---|---|
| F1 | The scanner runs every 6 hours and on demand. | `.github/workflows/opportunities.yml` |
| F2 | The Discord card posts daily and on a change to `events.json`. | `.github/workflows/discord-logistics.yml` |
| F3 | A run never fails because one source fails. | Each source is wrapped; read `run()`. |
| F4 | The feed shows when it last updated. | `updated` field + the Sources screen |
| F5 | A rollback path exists for any change. | `governance/rollback-policy.md` |
| F6 | The owner can back up and restore device data. | Money → Back up my data / Restore |
| F7 | The money CSV export has the 7 confirmed columns (`market, date, type, amount, method, note, time`), one row per entry. | Money → Export; open the file in a sheet. |

## G. Governance

| # | Criterion | Check |
|---|---|---|
| G1 | Every high-risk action has an approval gate. | `governance/approval-policy.md` |
| G2 | No agent can approve its own record. | Written rule + commit message record |
| G3 | A deploy has a pre-flight checklist and a rollback step. | `governance/deployment-policy.md` |
| G4 | A publication is a single path: verified, reviewed, approved, committed. | `agents/master_prompt.md`, `docs/data-quality-policy.md` |
| G5 | The documentation names the real stack. | `docs/architecture.md` |

## H. Out of scope in this repo

These are not acceptance criteria here, because the repo has no server, no database, and no paid service. Each one needs a written owner decision before it can become a task:

- Login and roles (Supabase Auth or other)
- A PostgreSQL or pgvector store
- A workflow engine (Temporal)
- An agent runtime (LangGraph)
- Server-side email or SMS send
- Multi-user sync
- Paid APIs or paid hosting

## Definition of done for a change

1. The change is small and in scope.
2. The checks pass, with the exact command and result in the report.
3. The data policy holds: no invented fact, no unlabelled estimate.
4. The rollback step is written.
5. The owner approved anything on the high-risk list.
