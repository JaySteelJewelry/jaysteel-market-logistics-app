# Rollback policy

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-12

## Goal

Get back to the last known-good state fast, then find the cause. A rollback is not a failure. A slow rollback is.

## Triggers

Roll back when any of these is true after a deploy:

| Trigger | Example |
|---|---|
| The page does not load | Blank screen, 404 on `index.html` |
| A main screen throws | Console error on Today, Markets, Find, Map, Money, Settings |
| The data is wrong | A fee, date, or status that the owner did not approve |
| A schema check fails on live data | `opportunities.json` or `events.json` invalid |
| The scanner writes bad records | Empty titles, wrong state, invented fee |
| A secret leaks | A webhook or key in a file, a log, or a page |
| A workflow misfires | The Discord card posts a wrong card, or posts many times |
| Private data appears | A home address, a card number, an unlocked HQ file |

## Rollback steps

### 1. Freeze

- Tell the owner: what broke, when, and what you are doing.
- Stop new pushes to `main`.
- Pause the scheduled workflows if they keep writing bad data: Actions → the workflow → Disable.

### 2. Revert

Use a revert commit. Do not force push and do not rewrite history.

```bash
git revert --no-edit <bad-commit>
git push origin main        # owner approves this push
```

If more than one commit is bad, revert them newest first, or revert to the last good commit in one go:

```bash
git revert --no-edit <oldest-bad>^..<newest-bad>
```

### 3. Data recovery

| File | Recovery |
|---|---|
| `data/events.json` | Revert the commit. The owner's last approved list comes back. |
| `data/opportunities.json` | Run the scanner again (Actions → Refresh vendor opportunities). If the parser is at fault, revert the parser first, then re-run. |
| `data/markets.ics` | Rebuild from `events.json`. |
| `data/discord.json` | Revert. The next run edits the same card, or posts a new one if the id is gone. |
| Device state | Owner restores from Money → Back up my data. Local state is not in git. |

### 4. Verify

- The live page loads.
- The changed screen works, on a phone width and a desktop width.
- CI is green on the revert commit.
- The data validates against both schemas.
- The Discord card shows the right content, once.

### 5. Record

Write a short incident note in the chat, and in the commit message of the fix:

- What broke, and when it went live
- Who or what noticed
- The trigger that matched
- The revert commit
- The root cause
- The fix, and the test or check that would catch it next time
- What the owner must redo by hand (a booking, a message, a payment)

Write a file only if the owner asks for one.

## What not to do

- Do not force push, reset `main`, or delete a commit. The history is the audit log.
- Do not delete a bad record to hide the cause. Revert, then fix.
- Do not rotate or delete a secret alone. Tell the owner; they rotate it.
- Do not redeploy the same broken change to "try again".
- Do not blame a source for a parser bug.

## Prevention

A rollback is cheap when:

- Changes are small and single-purpose.
- Every schema change lands with its data and its test.
- The scanner has a fixture per parser.
- The version bump happens with the asset change.
- The owner approves gated actions before the push, not after.

## Test the path

Once a quarter, or after a big change, prove the path on a work branch: revert a harmless commit, push, confirm the live page, then restore. Report the result. A rollback that was never tried is a plan, not a control.
