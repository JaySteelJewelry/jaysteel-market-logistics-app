# Tasks

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-22

Size: S (an hour), M (a day), L (a week or more). Gate: what the owner must approve before it lands. Check: the command or step that proves it.

## Ready

| ID | Epic | Task | Size | Gate | Check |
|---|---|---|---|---|---|
| T4 | E2 | Add campus sources for Georgia technical colleges | S | owner picks sources (see proposal below) | Scanner run, `sources[]` rows |
| T5 | E2 | Add county sources for southeast Georgia | S | owner picks sources (see proposal below) | Scanner run, `sources[]` rows |

## Source proposals for owner approval (T4, T5)

Proposed 2026-12-22. Each feed was checked on 2026-12-22. The owner picks the IDs to add. No proposed source goes into `SOURCES` until the owner says yes.

### T4 — campus sources for Georgia technical colleges

| ID | College | City, county | Kind | Source URL | Check on 2026-12-22 |
|---|---|---|---|---|---|
| 4a | Southeastern Technical College | Vidalia, Toombs | `tribe` | `https://www.southeasterntech.edu` | REST feed returns 19 events (campus dates, tests); 0 vendor or market titles now |
| 4b | North Georgia Technical College | Clarkesville, Habersham | `tribe` | `https://northgatech.edu` | REST feed returns 50 events on the first page (college dates); 0 vendor or market titles now |

Gaps: Savannah Technical College (Savannah, Chatham), Coastal Pines Technical College (Waycross, Ware), and Ogeechee Technical College (Statesboro, Bulloch) publish HTML calendars only. Research found no feed that the scanner can read for them. Oconee Fall Line Technical College has an iCal feed (30 events) but the scanner has no iCal parser. Atlanta Technical College's REST feed returns 0 events.

### T5 — county sources for southeast Georgia

| ID | County | Seat | Kind | Source URL | Check on 2026-12-22 |
|---|---|---|---|---|---|
| 5a | Bulloch County | Statesboro | `tribe` | `https://bullochcounty.net` | REST feed returns 9 events (meetings, closures); 1 kept now |
| 5b | Tattnall County | Reidsville | `rss` | `https://tattnallcountyga.com/rss/events.cfm` | Events RSS returns 2 items; `pubDate` is the event date |
| 5c | Camden County | Woodbine | `civic` | `https://camdencountyga.gov` | Research found the CivicPlus all-calendar RSS live; timed out from this VM |
| 5d | Charlton County | Folkston | `civic` | `https://charltoncountyga.us` | Research found the CivicPlus all-calendar RSS live; timed out from this VM |
| 5e | Lowndes County | Valdosta | `civic` | `https://lowndescounty.com` | Research found the CivicPlus all-calendar RSS live; timed out from this VM |
| 5f | Candler County | Metter | `civic` | `https://candlerco-ga.gov` | Research found the CivicPlus all-calendar RSS live; timed out from this VM |

Gaps: Chatham County's feed lists meetings only. Effingham, Liberty, and McIntosh have CivicPlus feed URLs but returned no items or did not answer. Research found no working event feed for Bryan, Wayne, Glynn (feed 404), Ware, Pierce, Appling, Bacon, Brantley, Clinch, Coffee, Atkinson, Berrien, Lanier, or Echols.

## Blocked on an owner decision

| ID | Task | Blocked on |
|---|---|---|
| B1 | Login and roles for the HQ screens | A written decision. The repo has no auth service today. |
| B2 | A server-side store for leads history | A written decision. The repo has no database today. |
| B3 | Email or SMS send from the app | A written decision. Today the app composes a draft and the human sends it. |
| B4 | Multi-user sync | A written decision, plus a privacy policy. |
| B5 | Any paid API or paid host | Cost, in writing, with a monthly cap. |
| B6 | Auto-submit an application | Never without a human. Can be replaced by a better draft and a one-tap handoff. |

## Done, keep working

T1, T2, T3, T6, T7, T9, and T10 closed on 2026-12-22 after the push to PR #2. T8 closed on the owner's field confirmation. T11 was requested and closed on 2026-12-22.

| Item | Proof |
|---|---|
| Static PWA with offline shell | `sw.js` + install on a phone |
| Market list with status, fees, pay-by | `data/events.json` + schema |
| Leads scanner across FL and GA | `scripts/opportunities.py` + `sources[]` |
| Vet pass fills registration link, fee, deadline, contact | `vet_parse` + fixtures |
| Discord card, once, edited in place | `data/discord.json` |
| CI: tests, syntax, schema, ICS, scanner tests | `.github/workflows/ci.yml` |
| Portable MarketDesk app | `marketdesk/` |
| T1: scanner fixture per parser kind | `python3 scripts/test_scan.py` — 23 tests OK |
| T2: Sources screen shows stale sources and the last good read date | `app.js` `srcRow`; browser check 2026-12-22: Stale badge, last good read date, "1 stale" count |
| T3: verified leads older than 14 days show Needs review | `app.js` `vState`; browser check 2026-12-22: Needs review badge and note, no "Invalid Date" |
| T6: pay-by inside 7 days flagged on Today | `app.js` `viewToday`; browser check 2026-12-22 with a test `payBy` 2026-12-24: "Due in 3 days" pill and "1 due soon" |
| T7: lead apply-by deadlines in the To-Do count | `app.js` `systemTasks`; browser check 2026-12-22: badge 3, "3 open", 3 lead deadline rows |
| T8: money CSV columns confirmed and stable | Owner confirmed the 7 columns 2026-12-22; export check 2026-12-22: header `market,date,type,amount,method,note,time`, 2 test rows, quoted note OK. A spreadsheet app was not opened in the VM. |
| T9: Discord card message id linked in the docs | [`data/discord.json`](../data/discord.json) exists and is linked from README, `docs/architecture.md`, and `docs/database-schema.md` |
| T10: docs kept in step with code changes | Docs and acceptance criteria in each task commit; `cf51cd2` syncs feed kinds and deadline shape |
| T11: `verified: true` needs `verifiedAt` in schema, CI, seed and feed | Seed rows set to `verified: false` (476 rows, no read date); `data/opportunities.schema.json` `if/then` rule; CI validates feed, seed, and vetted items; `node --test test/site.test.mjs` (14 pass); `python3 scripts/test_scan.py` (23 OK); scanner regenerated `data/opportunities.json` at 2026-12-22T20:05Z (0 rows with verified but no date) |

## How to take a task

1. Read `agents/master_prompt.md`, then `agents.md` and `AGENTS.md`.
2. Pick one row that is not blocked.
3. Check the "Gate" column. If it needs the owner, ask first, then stop.
4. Make the smallest change. Keep the conventions in the file you touch.
5. Run the check in the row, plus the tests if code changed.
6. Report: files, check result, what you could not check, rollback step.

## Rules

- T10: when a code change alters behavior or the UI, update the docs and acceptance criteria in the same commit.
- One task, one commit, one clear message.
- Do not bundle a refactor with a fix.
- Do not add a dependency.
- Do not change a schema without the data and the test in the same commit.
- Do not close a task because a check "should" pass. Run it.
