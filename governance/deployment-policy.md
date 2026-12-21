# Deployment policy

Owner: Jay Steel JEWELRY · Status: active · Updated: 2026-12-12

## What a deploy is here

This is a static site on GitHub Pages. A push or merge to `main` is a deploy. Pages serves the new files in about a minute. Installed phones pick up new code only when the version strings change.

There is no staging server. The work branch and the local static server are the test.

## Environments

| Environment | What it is | How to reach it |
|---|---|---|
| Local | `python3 -m http.server 8080` in the repo root | A browser on the same machine |
| Branch | A work branch, with CI on the pull request | CI logs |
| Production | `main`, served by GitHub Pages | The live URL |

## Before a deploy

All of these must be true. The agent reports each one with its result.

1. Scope is small and matches the task.
2. `node --test test/site.test.mjs` passes.
3. `python3 scripts/test_scan.py` passes, when the scanner changed.
4. Every `data/*.json` parses, and both schemas validate.
5. `data/markets.ics` is well-formed.
6. Every JS file passes `node --check`.
7. A JS or CSS change bumped `?v=` in `index.html` and in `sw.js` (`SHELL` and `CACHE`). Run `node scripts/bump-version.mjs`.
8. The diff has no secret, no key, no password, no card number, no home address.
9. The diff has no invented fact and no unlabelled estimate.
10. The rollback step is written (see `governance/rollback-policy.md`).
11. The owner approved the push, when the change is on the gated list in `governance/approval-policy.md`.

If any item fails, stop. Do not deploy around a check.

## Data changes

`data/events.json` is the owner's file. An agent edits it only with a clear yes, and only the named market.

- A market is `approved` only after the organizer said yes.
- `fee`, `payBy`, `payHow`, `contact`, `booth` come from the organizer, not from a guess.
- Do not reorder or reformat the whole file. Change the one block.
- The Discord card refreshes on the push. Expect a card edit.

`data/opportunities.json` is written by the scanner. Do not hand-edit it. If a bad record is live, fix the source or the parser, or remove the record and say why.

## Deploy steps

1. Push the work branch.
2. Wait for CI on the pull request. Green means go.
3. Ask for the owner's yes, if the change is gated.
4. Merge to `main`, or push the approved change to `main`.
5. Watch the Pages build.
6. Open the live page. Check the changed screen, the console, and the offline cache.
7. Report the live result.

An agent does not merge or push to `main` on its own.

## Secrets

- Secrets are GitHub repo secrets. Never in a file, a diff, a log, or a message.
- A new secret is added by the owner in the repo settings. The agent says the name, never a value.
- Removing or rotating a secret is an owner action.

## Versioning

The app has no release number. The service worker cache name is the version. Bump it whenever `app.js`, `styles.css`, or another shell asset changes, or installed phones keep the old copy.

## After the deploy

- If the live page is correct, say so with the screen you checked.
- If it is not, roll back first, then diagnose. See `governance/rollback-policy.md`.
- Record the change in the commit message, with the approval.

## Not allowed

- Force push to `main`
- Rewriting a pushed commit
- Editing a workflow to gain permission
- Deploying with a failing check
- Deploying on a vague yes
- Deploying on a Friday night with no one to watch the page
