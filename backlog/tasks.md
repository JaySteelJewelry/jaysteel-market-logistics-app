# Tasks

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-22

Size: S (an hour), M (a day), L (a week or more). Gate: what the owner must approve before it lands. Check: the command or step that proves it.

## Ready

| ID | Epic | Task | Size | Gate | Check |
|---|---|---|---|---|---|
| T1 | E1 | Add a fixture per parser kind (`localist`, `engage`, `civic`, `rss`, `jsonld`, `search`) to `scripts/test_scan.py` | M | push | `python3 scripts/test_scan.py` |
| T2 | E1 | Show `stale: true` sources in the app's Sources screen with the last good read date | S | push | Visual read on the Find screen |
| T3 | E1 | Mark a verified lead as needs review in the UI after 14 days | S | push | Feed with an old `verifiedAt` |
| T4 | E2 | Add campus sources for Georgia technical colleges | S | owner picks sources | Scanner run, `sources[]` rows |
| T5 | E2 | Add county sources for southeast Georgia | S | owner picks sources | Scanner run, `sources[]` rows |
| T6 | E3 | Flag a market with a `payBy` inside 7 days in the Today screen | S | push | Set a test `payBy` date |
| T7 | E3 | Show apply-by deadlines from leads in the To-Do count | S | push | Feed with a near deadline |
| T8 | E5 | Confirm the money CSV columns with the owner, then keep them stable | S | owner confirms fields | Export and open in a sheet |
| T9 | E6 | Add a link to the Discord card message id in the docs | S | push | `data/discord.json` exists |
| T10 | E7 | Keep these docs in step with a code change (same commit) | S | push | Diff review |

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

| Item | Proof |
|---|---|
| Static PWA with offline shell | `sw.js` + install on a phone |
| Market list with status, fees, pay-by | `data/events.json` + schema |
| Leads scanner across FL and GA | `scripts/opportunities.py` + `sources[]` |
| Vet pass fills registration link, fee, deadline, contact | `vet_parse` + fixtures |
| Discord card, once, edited in place | `data/discord.json` |
| CI: tests, syntax, schema, ICS, scanner tests | `.github/workflows/ci.yml` |
| Portable MarketDesk app | `marketdesk/` |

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
