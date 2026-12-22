# Data quality policy

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-22

## Rule zero

No invented data. Not an event, not a contact, not a date, not a fee, not a deadline, not an attendance figure, not a revenue figure, not an eligibility rule. If the platform does not know, it says so.

## Certainty classes

Every fact is in one class. The class must be visible in the data or in the UI.

| Class | Meaning | How it is marked |
|---|---|---|
| Verified | Read from the organizer's own page on a known date. | `verified: true` + `verifiedAt` |
| Needs review | Plausible, but one weak source, or older than 14 days, or two fields disagree. | `verified: false`, note in `notes`, or the app shows Needs review for a `verifiedAt` older than 14 days |
| Estimated | A computed number, not a stated fact. | Text label in `scoreWhy`, `notes`, or the UI |
| Unverified | No page read. | `verified: false` or the field is absent |

Never show an estimate as a fact. Example: "expected sales $400" is estimated. "$45 booth fee" from the organizer page is verified.

## Required fields

Each lead in `data/opportunities.json`:

| Field | Required | Rule |
|---|---|---|
| `id` | yes | Stable. Same event keeps the same id across runs. |
| `title` | yes | As the source wrote it. No rewriting of the event name. |
| `url` | yes | The real page. No home page in place of an event page. |
| `source`, `feed`, `firstSeen` | yes | Provenance. |
| `state` | yes | `FL`, `GA`, or null. No other value (CI checks this). |
| `date`, `time`, `city` | if known | Must come from the page or the feed, never from a guess. |
| `fee`, `deadline`, `registration_url`, `email`, `phone` | if found | Only from the vet pass. Quote the shape the page used. |
| `verified`, `verifiedAt` | if read | Both, or neither. |
| `score`, `scoreWhy` | optional | Score is an estimate. `scoreWhy` must name the facts used. |

Each market in `data/events.json`:

`id`, `name`, `status`, `date` are required. `status` must be one of: `approved`, `agreement`, `pending`, `tentative`, `booked`, `conditional`, `declined`. Dates are `YYYY-MM-DD`. Times are `HH:MM`, 24-hour, `America/New_York`.

A market with no organizer yes is not `approved`. The word `approved` means the organizer said yes. It does not mean "I sent it".

## Verification method

Only one method counts as verified: the vet pass opened the record's own page and extracted the fact. The code sets `verified: true` and `verifiedAt` in the same step.

These do not count:

- A search result snippet
- A title match
- A repeated field from another source
- An agent's opinion
- A calendar that lists the event but not the vendor rules

## Freshness

| Item | Rule |
|---|---|
| Verified lead | Stale after 14 days. Re-vet, or show as needs review. The app marks it Needs review (with the last read date) instead of Verified. |
| Failed source | Last good read shown for 3 days, with `stale: true`. Then drop it. The Sources screen marks it Stale and shows the last good read date. |
| Feed | Rebuilt every 6 hours. |
| Market fee or deadline | Re-check when the organizer page changes, and before the `payBy` date. |

## Duplicates

- One event, one `id`. `id` is made from the source and the event, so a re-scan does not create a second record.
- If two sources give the same event, keep one record and list both URLs in `notes`.
- A market in `events.json` and a lead in `opportunities.json` may be the same event. That is correct. The lead stays a lead.
- Decline to merge two records when the dates or the venues disagree. Mark both for review.

## Quality gates

| Gate | Where | Blocks |
|---|---|---|
| JSON parses | CI | push |
| Schema valid (`events`, `opportunities`; feed, seed, and vetted items) | CI | push |
| `verified: true` has a non-empty `verifiedAt` | CI (schema) | push |
| State is `FL`, `GA`, or null | CI | push |
| `markets.ics` well-formed and VEVENT pairs match | CI | push |
| Scanner parsers pass their fixtures | CI | push |
| No secret in a data file | review + CI diff check | push |
| Source URL present on every lead | review | merge to the feed |
| Owner approval | person | publish |

## Quarantine

A record that fails a gate is set aside, not fixed with a guess.

1. Keep the record with `verified: false` and a `notes` line that says what failed.
2. If the record cannot be shown safely, remove it from the feed and keep the source row so the failure is visible.
3. Report the count and the cause to the owner.

## Correction

When the owner reports a wrong fact:

1. Find the source that produced it.
2. Fix the parser or the record. Do not patch the display.
3. Add a fixture to `scripts/test_scan.py` that would have caught it.
4. Run the checks. Report the cause, not only the fix.

## Prohibited

- Filling a missing field with a plausible value
- Copying a fee from a different year or a different event
- Writing a contact email that the page did not show
- Marking a record verified to clear a warning
- Deleting a record to make a check pass
- Presenting a forecast, a score, or an attendance estimate as a fact
