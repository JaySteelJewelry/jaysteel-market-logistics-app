# Epics

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-12

One epic is one outcome the owner can see. Each epic says why, what is in it, and how we know it is done. Sizes: S (an hour), M (a day), L (a week or more).

## E1 — Trustworthy leads feed

**Why:** The Find screen is only useful if the facts are real. A wrong fee or a dead link costs a trip.

**In:** source tiers, the vet pass, freshness rules, source health rows, parser fixtures, duplicate ids.

**Done when:** every lead has a source URL; every `verified` item has `verifiedAt`; stale items show as needs review; a dead source is visible in `sources[]`; fixtures cover each parser kind.

**Size:** L. **Gate:** no approval for code; approval to push.

## E2 — Florida and Georgia coverage

**Why:** The owner sells across both states, from Jacksonville to Savannah and Atlanta.

**In:** campus sources, city and county sources, marketplace sources, search queries per region, county registry.

**Done when:** each state has campus, city, county, and search coverage; the count per state is visible; a missing region is a known gap, not a silent one.

**Size:** M per region. **Gate:** owner picks the regions to add.

## E3 — Market planner that never misses a fee or a deadline

**Why:** A missed `payBy` date can lose a booth.

**In:** fees due, pay-by reminders, apply-by deadlines, to-do counts, the Today screen.

**Done when:** every market with a `payBy` and `paid: false` shows in the money-due line and the to-do list; a deadline within 7 days is flagged; the count is correct after a data edit.

**Size:** M. **Gate:** none for code.

## E4 — Phone-first and offline

**Why:** The owner uses the app at the booth, often with weak signal.

**In:** PWA shell, service worker, version bumps, tap targets, text size, reduce motion, light and dark theme.

**Done when:** the app installs, opens offline, keeps the last good data, and passes the a11y checks in the test suite.

**Size:** M. **Gate:** none for code.

## E5 — Money and inventory on the device

**Why:** The owner needs the fee, the sales tally, and the stock position in one place.

**In:** sales and expense tally per market, CSV export, backup and restore, product list, booth allocation notes.

**Done when:** the tally exports as CSV that opens in a spreadsheet; backup and restore round-trips; no money data leaves the device.

**Size:** M. **Gate:** owner confirms the fields.

## E6 — Discord operations card

**Why:** One card the owner reads each morning beats a dashboard nobody opens.

**In:** the daily card, the change trigger, the message id file, the new-lead posts.

**Done when:** the card posts once and edits in place; a change to `events.json` refreshes it; the webhook lives only in a repo secret.

**Size:** S. **Gate:** approval to post to a new channel.

## E7 — Governance that a new agent can follow

**Why:** More than one agent will touch this repo. Rules in one place stop drift.

**In:** `agents/master_prompt.md`, `docs/*`, `governance/*`, `backlog/*`.

**Done when:** the documents match the real stack; every high-risk action has a gate; a new agent can read them and start without a question.

**Size:** S. **Gate:** owner approves policy text.

## E8 — Portable MarketDesk

**Why:** A clean, MIT-licensed version that anyone can host, and that the owner can point at the same feeds.

**In:** the separate app in `marketdesk/`, its own tests, data copy tool.

**Done when:** `marketdesk` runs from any static host, reads `events.json` and `opportunities.json`, and keeps its own state under `md.` keys.

**Size:** M. **Gate:** none for code; approval to publish.

## E9 — Research and product notes

**Why:** The owner wants market research and product ideas without exposing them publicly.

**In:** the encrypted HQ files, and the screens that use them.

**Done when:** the data stays encrypted; no agent reads or decrypts it; the app handles a locked state cleanly.

**Size:** S. **Gate:** owner handles the passphrase. Agents never touch it.

## Backlog rules

- A new idea goes to `backlog/tasks.md` first. It does not go into code.
- An epic with no owner value is dropped, not postponed.
- An epic that needs a server, a database, or a paid service is blocked until the owner writes a decision.
