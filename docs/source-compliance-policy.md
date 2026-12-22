# Source compliance policy

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-22

## Why this policy exists

The app is public and the owner acts on its data. A lead from a weak source can cost a fee, a trip, or a booking. This policy says which sources may put data into the feed, and which may not.

## Tiers

### Tier 1 — Official

The organizer's own channel. Trust 95–100.

Examples that the scanner already uses:

- City and county sites (`*.gov`, CivicPlus calendars, tribe events)
- University and college calendars (Localist API, CampusLabs Engage RSS)
- Official fairgrounds, chambers, convention centers, downtown authorities
- The organizer's own event or vendor page
- Official park and recreation pages

Use: may publish alone. Still needs a page read for the fact fields.

### Tier 2 — Recognized platforms

A platform that hosts organizer pages. Trust 80–94.

Examples that the scanner already uses:

- VendorsMap city pages
- AllEvents public pages (JSON-LD)
- A newsroom page that states the event facts

Use: needs one other independent source, or a read of the organizer's own page, before a fact is published.

### Tier 3 — Community

Word of mouth, or a page that a person made. Trust 50–79.

Examples:

- Facebook events, community calendars, business calendars
- A flyer photo, a screenshot, a social post
- A search result snippet

Use: never enough alone. Needs 2 independent sources or a Tier 1 page read. The record must show `verified: false` until then.

### Blocked

Trust 0. No data enters the feed.

- Anonymous forums and message boards
- Content farms and "best markets in…" listicles with no organizer
- AI-generated directories
- Unknown aggregators with no original page
- How-to and definition pages ("what is a craft fair")
- Video, image and pin sites with no event page
- Pages outside the accepted top-level domains

The scanner enforces part of this today: it drops the hosts `youtube`, `pinterest`, `instagram`, `tiktok`, `wikihow`, `twitch`, `reddit`, `quora`, `facebook.com/share`, `britannica`, keeps only `com/org/gov/edu/net/us/co/io`, and drops titles with "what is", "definition", "meaning", "types of", "vs.".

## Publication rule

A record may show a fact only if one of these is true:

1. The fact comes from a Tier 1 page, read on the date in `verifiedAt`.
2. The fact comes from two independent sources, and both URLs are in the record.

A record that fails the rule stays `verified: false`. The app must show it as a lead, not as a fact.

## Evidence fields

Every item in the feed keeps:

| Field | Meaning |
|---|---|
| `url` | The page the lead came from. Required. |
| `source` | The source name from `SOURCES`. |
| `firstSeen` | When the scanner first saw it. |
| `origin` | Which page first pointed at it, if not the source itself. |
| `feed` | The feed kind: `localist`, `engage`, `civic`, `tribe`, `rss`, `jsonld`, `allevents`, `palmcoast`, `search`, `vetted`. |
| `verified`, `verifiedAt` | Set only by the vet pass, after a real page read. |

A record with no `url` is invalid. Do not add one by hand.

## Source registry

`SOURCES` at the top of `scripts/opportunities.py` is the registry. One line per source, with kind, URL, type, city, county, state.

Rules:

- Add a source only with its real URL and its owner (city, county, campus, platform).
- Every source must be a public page. No login, no paywall, no CAPTCHA bypass.
- Respect the site: the scanner sends one identifiable user agent string with a contact URL. Do not raise request volume to hide the client.
- A source that blocks the scanner gets a note in `sources[]`. Do not work around a block.
- Remove a source that moves, dies, or stops showing real vendor events.

## Failures are data

Each run writes one row per source: `ok`, `items`, `lastOk`, `stale`, `error`, `note`. A failed source is reported, not hidden. The app shows the source list, so the owner can see what returned data on the last scan.

## Gate

A source change is a code change. It needs the CI run to pass, and it needs owner approval to push. No agent may add a source that the owner did not ask for, unless it fixes a broken Tier 1 source and the agent says so in the report.
