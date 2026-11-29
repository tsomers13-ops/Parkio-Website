# Parkio Daily — cutover

This is the runbook for the evening before the first morning on the new path. It is not a go-ahead. PR #57 stays a draft until Tom says to merge it. Nothing in that pull request turns on a schedule, sets `PARKIO_DAILY_NEW_PIPELINE`, or deploys the scheduler.

Do this work the evening after a normal Daily has already gone out, and finish before midnight ET. Do not touch triggers between 6:00 AM and 7:30 AM ET. If the evening slips past midnight, stop and wait for the next evening.

**Safe first morning:** the morning after that evening. Call it morning M. Morning M is the first day the new path publishes, and the old path does not. There is no morning when both are armed, and no morning when neither is.

Readers get one email per guid. The old 6:45 AM path and the new 6:50 AM path would both use `parkio-daily-YYYY-MM-DD`, so the danger is the old path writing the Claude issue first. Turning the old triggers off before arming 6:50, in one evening, is what prevents that.

## Clock

Publish is **6:50 AM ET** all year. Two UTC crons, and only the one that is 6:50 in `America/New_York` is allowed to write:

| Local time | EDT cron (UTC−4) | EST cron (UTC−5) |
| --- | --- | --- |
| 6:50 AM publish | `50 10 * * *` | `50 11 * * *` |
| 7:15 AM health check | `15 11 * * *` | `15 12 * * *` |

6:50 AM happens once each day. Spring-forward skips 2:00 AM, and fall-back repeats 1:00 AM, so neither transition hits 6:50. The guard is `assertPublishWindow` in `scripts/parkio-daily/ingestCheckedDaily.mjs`: `--write` succeeds only from 6:50 AM ET up to, and not including, 7:00 AM ET on the issue date. A dispatch at 10:50 UTC in November is 5:50 AM EST and is refused. A dispatch at 11:50 UTC in July is 7:50 AM EDT and is refused. The workflow must not pass `--now`.

Three deadlines:

| What | Time | Who enforces it |
| --- | --- | --- |
| Drive doc exists | **6:10 AM ET** | The Claude task. The repo does not read Drive. The checker starts at about 6:10. |
| Checker finished, and `daily-checked/YYYY-MM-DD` pushed | **6:45 AM ET** | `--write` refuses a `checkedAt` or a commit after 6:45 AM ET. A missing branch fails the check job, which is the alert, and writes nothing. |
| Health check | **7:15 AM ET** | The scheduler dispatches `parkio-daily-health-check.yml`. It does not publish. |

**Timing flag.** The standing instruction was that the doc lands "before 7 AM". 7:00 AM is after a 6:50 AM publish, so a doc that arrives at 6:55 misses the issue. The only doc observed was created at **6:25:22 AM ET on 2026-11-28**. Tom set the Claude doc deadline at **6:10 AM ET**. The checker starts at about 6:10. The checked-branch push deadline stays **6:45 AM ET**, and publish stays **6:50 through 6:59:59**. If a later doc regularly misses 6:10, the whole clock has to move together. Do not publish at 6:50 and keep a 7:00 doc deadline.

## Sunday Nov 29 evening, then morning M (Monday Nov 30)

Nov 29 is not part of this evening. Tom chose to send that issue late Sunday afternoon, in a separate production release the Engineering Chief of Staff is planning. There is no Nov 29 removal pull request. That afternoon release happens before the steps below. Tonight does not delete `content/guide/daily/parkio-daily-2026-11-29.json`.

**Every merge, every `production-release-*` tag, and every production-gate approval is Tom's own yes.** An agent does not merge, tag, or approve the gate.

The ruleset and the checker App still come first (steps 1 and 2 below). After those, tonight's order is:

1. Tom merges PR #57.
2. Tom merges the pull request that removes the `0 11 * * *` cron from `parkio-daily.yml`.
3. Tom merges PR #58.
4. Someone with Tom's yes pushes a `production-release-*` tag of that `main`, and **Tom approves the `production` gate**.
5. Tom deploys the `parkio-daily-scheduler` Worker from that same `main`.
6. Tom sets the repository variable `PARKIO_DAILY_NEW_PIPELINE` to `enabled`.

The checker App values are not GitHub repository secrets. Tom enters `PARKIO_CHECKER_APP_KEY_B64`, `PARKIO_CHECKER_APP_ID`, and `PARKIO_CHECKER_APP_INSTALLATION_ID` on the marketing Chief of Staff bot's secret form. Only the key is a secret. The two IDs are not.

The Claude Drive doc must **exist by 6:10 AM ET**. The task has to start earlier than 6:10. The only observed doc was created at 6:25:22 AM ET, which is after the deadline. Starting the task at 6:10 is too late.

Merging #57 does not send and does not change what parkio.info serves. `parkio-daily-publish.yml` builds the Worker from the last **approved** production release plus the Daily JSON overlay. It never builds raw `main`. The live approved baseline is `efb9abb` (`production-release-20261125-1`). `composeValidatedHistory.mjs` refuses `7327e8b` (the #59 merge) because that commit is on the first-parent chain after `efb9abb`, it is authored by `tsomers13-ops`, and its diff touches `content/guide/daily/parkio-daily-2026-11-28.json` and non-Daily files (`scripts/parkio-daily/build.mjs` and tests). Monday's 6:50 publish fails the same way, and the email would still render on the old route, unless tonight's approved release moves the baseline past `7327e8b` and onto a commit that contains this feed route.

The new route, once that release is what production is running, labels tips `What to do (Parkio tip):` and ride picks `Our pick:`. A story with no `parkSlug`, including the Nov 28 Blizzard Beach story, gets no `See live waits →` link. The footer stays `Parkio Daily — fresh every morning at 6 AM ET.` That names 6 AM, which is the wrong send time after 6:50, and it stays until Tom decides. The release re-renders today and yesterday with that template.

Rollback of the #57 merge: revert it before the release tag. After the tag is approved, reverting the route also needs another release tag. The old cron and the old scheduler stay the senders until the scheduler deploy in step 5 of the list above.

## Evening of M−1, in this order

### 1. Ruleset on `main`

**only Tom does.**

GitHub → **Parkio-Website** → **Settings** → **Rules** → **Rulesets** → **New ruleset** → **New branch ruleset**.

| Field | Value |
| --- | --- |
| Ruleset name | `protect-main` |
| Enforcement status | Active |
| Bypass list | GitHub Actions, bypass mode **Always**. This is the GitHub Actions integration, actor id **15368**. |
| Bypass list | `tsomers13-ops`, bypass mode **Always**. |
| Target branches | Include default branch (`main`). No other include. |
| Restrict updates | Enabled. API type `update`. |
| Restrict deletions | Enabled. API type `deletion`. |
| Block force pushes | Enabled. API type `non_fast_forward`. |
| Parkio Daily Checker app | Not on the bypass list. |

Do not add the checker app. `parkio-daily-bot` is a commit author, not a pusher. The push is the Actions token, which is why 15368 is the bypass.

**Check this before step 2.** Open GitHub → **Parkio-Website** → **Settings** → **Rules** → **Rulesets**, or call `GET https://api.github.com/repos/tsomers13-ops/Parkio-Website/rulesets`. Confirm a ruleset named `protect-main`, Enforcement **Active**, whose target is the default branch `main`. It must enable all three branch rules: **Restrict updates** (`update`), **Restrict deletions** (`deletion`), and **Block force pushes** (`non_fast_forward`). The bypass list stays GitHub Actions (actor id **15368**) and `tsomers13-ops`, both **Always**. QA on 2026-11-28 found `main` unprotected (`protected: false`) and the ruleset list empty. Do not create the GitHub App, and do not store `PARKIO_CHECKER_APP_KEY_B64`, until this check passes. `GET /repos/tsomers13-ops/Parkio-Website/rules/branches/main` should then be HTTP 200 and a non-empty array whose `type` values include `update`, `deletion`, and `non_fast_forward`.

Rollback: open the ruleset and set Enforcement status to Disabled, or delete it. `main` goes back to accepting any push, which is how it is today (`protected: false`, ruleset list empty as of 2026-11-28).

### 2. Checker app, after the ruleset is Active

**only Tom does.** No key is pasted into chat, a pull request, or the repo. The checker is a scheduled routine on the Parkio (marketing) Chief of Staff bot. The App private key is one line of base64-encoded PEM in that bot's own secret store, `PARKIO_CHECKER_APP_KEY_B64`. The bot sets that variable. How to make the line, and how the bot decodes it, are in `docs/PARKIO-DAILY-CHECKER-RUNBOOK.md`. This repo does not create a Drive share.

Compare:

| Option | What it can push | Why it is or isn't the pick |
| --- | --- | --- |
| Fine-grained PAT on Tom's user, this repo, Contents read and write | `main` and every other branch, because Tom is on the bypass list | Wider than the bot needs. Expires. Tied to Tom's login. |
| GitHub App on this repo only, Contents read and write, Metadata read, and not on the `protect-main` bypass list | `daily-checked/*` and any other unprotected branch. Not `main`, once step 1 is Active. | **This is the pick.** The permission set cannot be narrowed to one branch inside the app itself. The ruleset is what keeps it off `main`. |

Clicks:

1. GitHub → profile photo → **Settings** → **Developer settings** → **GitHub Apps** → **New GitHub App**.
2. GitHub App name: `Parkio Daily Checker`.
3. Homepage URL: `https://parkio.info`.
4. Uncheck **Webhook** → Active.
5. Repository permissions: **Contents** = Read and write. Leave **Metadata** at Read. Every other permission stays **No access**.
6. Where can this GitHub App be installed: **Only on this account**.
7. **Create GitHub App**.
8. On the app page, **Generate a private key**. A `.pem` downloads. Do not open it into chat. On Linux, `base64 -w0 key.pem`. On macOS, `base64 -i key.pem | tr -d '\n'`. Paste that single line only into the marketing Chief of Staff bot's secret form as `PARKIO_CHECKER_APP_KEY_B64`. Put the App ID and the installation ID, which are not secrets, in `PARKIO_CHECKER_APP_ID` and `PARKIO_CHECKER_APP_INSTALLATION_ID` on that same bot. Close the `.pem`.
9. **Install App** → **Only select repositories** → **Parkio-Website** → Install.
10. Confirm `protect-main` is Active and this app is not on its bypass list before the bot's first push.

The marketing Chief of Staff bot reads the Claude doc at about 6:10 AM ET and pushes `daily-checked/YYYY-MM-DD` by 6:45 AM ET as `parkio-daily-check <parkio-daily-check@users.noreply.github.com>`. That commit may contain only the two checked-copy files. The procedure is `docs/PARKIO-DAILY-CHECKER-RUNBOOK.md`.

Rollback: uninstall the app and delete the key from the bot's secret form. Branches it already pushed stay until someone deletes them. They are not merged.

### 3. Merge PR #58, then the site release, then Tom deploys the scheduler

**only Tom does** the merge, the production-gate approval, and the scheduler deploy. **agent/CoS** does not deploy and does not approve the gate.

[PR #58](https://github.com/tsomers13-ops/Parkio-Website/pull/58) is the scheduler change. It is not in PR #57. Merge it only after PR #57 and the cron-removal pull request are on `main`. Do not edit crons in the Cloudflare dashboard instead of deploying. Dashboard-only variable edits leave the old script in place, and that script does not dispatch the 6:50 crons and does not send `publish`.

After #58 is on `main`, push a `production-release-*` tag of that `main` and stop. Tom approves it at the `production` environment gate. That is the deploy that moves the approved baseline and puts this feed route on parkio.info. The scheduler `wrangler deploy` below is a different Worker. It comes after that gate succeeds.

**Freeze.** Do not redeploy `parkio-daily-scheduler` between the merge of #58 and this evening's deploy. A deploy in that gap switches the live worker to 6:50 before the rest of this evening is done. If #58 is merged earlier in the day, the freeze starts at that merge and ends at this deploy.

As of head `f280423`, #58 sends this body for the Daily workflow. `publish` is the string `"true"`, which is what `parkio-daily-checked.yml` accepts. Deploy the commit that is on `main` after #58 merges.

```json
{ "ref": "main", "inputs": { "publish": "true" } }
```

The health-check dispatch stays `{ "ref": "main" }` with no inputs.

The worker is deployed by hand. No workflow deploys it. The copy on `main` before #58 was last touched at `9f96f1ad` (2026-10-12) and may not match what is live. Read `npx wrangler deployments list` before the deploy. Then, from a checkout of the merged #58 commit:

```bash
cd workers/parkio-daily-scheduler
npx wrangler deploy --config wrangler.jsonc --dry-run
npx wrangler deploy --config wrangler.jsonc
```

The dry-run does not publish. The real deploy does. Do not run it from this pull request's agent. Confirm the crons from the `schedule:` lines in that `wrangler deploy` output, or from Cloudflare dashboard → **Workers & Pages** → **parkio-daily-scheduler** → **Settings** → **Triggers**. That Triggers page is read-only and is for viewing only. The crons should be `50 10`, `50 11`, `15 11`, and `15 12`. `GITHUB_WORKFLOW_FILE` should be `parkio-daily-checked.yml`. Wrangler 4.149.0's `wrangler versions view` does not print crons. Use it only for vars.

Rollback: `wrangler rollback` does **not** restore cron triggers. Do not edit triggers in the dashboard as a substitute. Deploy the pre-#58 worker from `main` at `ec854b802da85d03a4583b62ffb320bde23c1840`. The #58 pull request body gives this form. Do this outside 6:00–7:30 AM ET, and before 6:00 AM ET, or the next day if the new path already published today.

```bash
git checkout ec854b802da85d03a4583b62ffb320bde23c1840 -- workers/parkio-daily-scheduler
cd workers/parkio-daily-scheduler
npm ci
npx --no-install wrangler deploy --config wrangler.jsonc --name parkio-daily-scheduler
```

`git checkout <sha> -- <dir>` updates files that exist at that commit and leaves files #58 added that were not in the tree at `ec854b8`. Diff of #58 head `f280423` against `ec854b802da85d03a4583b62ffb320bde23c1840`, added files only:

- `workers/parkio-daily-scheduler/src/schedule.ts`
- `workers/parkio-daily-scheduler/test/scheduleGuard.test.ts`

No other path under `workers/parkio-daily-scheduler` was added.

Wrangler's entry is `main`: `src/index.ts` (`wrangler.jsonc` on both commits). After the checkout, that file is the `ec854b8` copy. It imports `./easternTime`, `./githubDispatch`, and `./dispatchGuard`. It does not import `./schedule`. Wrangler bundles the module graph from that entry, so the leftover `src/schedule.ts` is not in the script. `test/scheduleGuard.test.ts` is a vitest file and is not imported by `src/index.ts`. Neither leftover changes this deploy's script, crons, or vars.

Do not deploy from a tree that still has them. The safest method is a clean worktree of `ec854b8`, so the directory Wrangler reads matches that commit and the two extra files are not there:

```bash
git worktree add --detach /tmp/parkio-scheduler-rollback ec854b802da85d03a4583b62ffb320bde23c1840
cd /tmp/parkio-scheduler-rollback/workers/parkio-daily-scheduler
npm ci
npx --no-install wrangler deploy --config wrangler.jsonc --name parkio-daily-scheduler
```

If the path checkout was already run in the main working tree, delete the leftovers from the repository root before deploy instead of deploying beside them. `rm -f` does not stage them:

```bash
rm -f workers/parkio-daily-scheduler/src/schedule.ts workers/parkio-daily-scheduler/test/scheduleGuard.test.ts
```

Do not `git add` that deletion. Prefer the clean worktree.

Confirm the crons from the `schedule:` lines in that `wrangler deploy` output, or from Cloudflare dashboard → **Workers & Pages** → **parkio-daily-scheduler** → **Settings** → **Triggers**. That Triggers page is read-only and is for viewing only. Do not edit triggers there. Wrangler 4.149.0's `wrangler versions view` does not print crons. Use it only for the vars, after `npx --no-install wrangler versions list` and `npx --no-install wrangler versions view <version-id>` with the same `--config` and `--name`.

Crons, and no others: `45 10 * * *`, `45 11 * * *`, `15 11 * * *`, `15 12 * * *`.

Vars from `wrangler versions view`:

- `GITHUB_WORKFLOW_FILE` = `parkio-daily.yml`
- `TARGET_HOUR_ET` = `6`
- `TARGET_MINUTE_ET` = `45`
- `HEALTH_CHECK_WORKFLOW_FILE` = `parkio-daily-health-check.yml`
- `HEALTH_CHECK_HOUR_ET` = `7`
- `HEALTH_CHECK_MINUTE_ET` = `15`
- `GITHUB_REF` = `main`

If any of those are missing, stop and report. Do not repair them with a dashboard edit.

### 4. Remove `0 11 * * *` from `parkio-daily.yml`

**agent/CoS runs** the pull request. **only Tom does** the merge. Merge this after PR #57 and before PR #58. The order at the top of this evening is the one to follow.

Delete the `schedule:` block at `.github/workflows/parkio-daily.yml` lines 15–19 (`cron: "0 11 * * *"`). Leave `workflow_dispatch` so the old path can be run by hand for a rollback. Do not dispatch it on morning M.

That cron is written as 11:00 UTC, which is 6:00 AM EST / 7:00 AM EDT. The runs on Nov 24–27 started around **3 PM ET** (3:59 PM on Nov 24). It is an afternoon fallback, not a morning send.

After the merge, GitHub → Actions → Parkio Daily → cancel any queued or in-progress run. A run that already slipped into the afternoon can still start if it was queued.

Rollback: put the `schedule:` block back and merge that. The next queue is the afternoon fallback, not a 6 AM send. If morning M's new issue already published, wait until the next day before restoring it.

### 5. Set `PARKIO_DAILY_NEW_PIPELINE`

**only Tom does.** After the production release is approved and after Tom's scheduler deploy, and before 6:00 AM ET on morning M. The cron-removal merge is already on `main` by then.

GitHub → **Parkio-Website** → **Settings** → **Secrets and variables** → **Actions** → **Variables** → **New repository variable**.

| Field | Value |
| --- | --- |
| Name | `PARKIO_DAILY_NEW_PIPELINE` |
| Value | `enabled` |

This does not publish by itself. The new workflow has no schedule. It publishes only when the scheduler (or a person) dispatches it on `main` with `publish` true, inside the 6:50–7:00 AM ET window.

Rollback: set the value to `off`, or delete the variable. The next dispatch will not write.

### 6. Close PR #52 unmerged

**only Tom does.** After step 5, the same evening. Open https://github.com/tsomers13-ops/Parkio-Website/pull/52 and close it. Do not merge it.

Rollback: reopen the pull request. It is not on `main`, so reopening it does not change the morning send.

### 7. n8n

**No step.** Tom has confirmed the n8n Parkio Daily workflow is off. Do not re-import `n8n/parkio-daily.json`.

### 8. Move the Claude doc task to 6:10 AM ET

**only Tom does.** On this cutover evening, move his Claude Drive-doc task so the doc **exists by 6:10 AM ET**. The task has to start earlier than 6:10. Starting it at 6:10 is too late: the only observed doc was created at 6:25:22 AM ET. The marketing Chief of Staff fact-check starts at about 6:10, after the doc is already there. The push deadline stays 6:45. Publish stays 6:50 through 6:59:59.

Rollback: move the Claude task back. This repo does not read Drive, so reverting the task does not change git.

## Evening-before check

**agent/CoS runs.** On the cutover evening, after PR #57 is on `main`. Before that merge, run the same workflow from this pull request's branch. It does not publish.

GitHub → Actions → **Parkio Daily checked copy validate** → Run workflow. Before the merge, pick this pull request's branch. After the merge, pick `main`. Leave the date blank. It checks the fixture, the four-story rule, and the feed guid, link, and pubDate. It fetches `daily-checked/<tomorrow>` if that branch exists and checks it. It does not write and does not deploy. A red run is the alert.

This workflow is `workflow_dispatch` only in PR #57. Do not add a cron to it in the cutover PR that removes `0 11 * * *`. A cron can be added later, still with no write step.

## Morning M

Nobody dispatches `parkio-daily.yml`. The scheduler fires `parkio-daily-checked.yml` at 6:50 AM ET with `publish` true. The health check fires at 7:15 AM ET. One guid, `https://parkio.info/guide/parkio-daily-<morning M's date>`, pubDate anchored at 10:00 UTC.

Tonight's `production-release-*` tag is required. It is the approved baseline Monday's publish builds on, and it is what puts `What to do (Parkio tip):` and `Our pick:` on parkio.info. Do not cut another tag after that one until morning M's issue is live or the day is an intentional skip, and never between 6:30 and 7:30 AM ET. A tag deploys the whole tree. The Nov 29 file stays on `main` (Tom is sending it Sunday afternoon, before this evening). On Monday the feed window is today and yesterday, so Nov 29 is yesterday and Nov 30 is the new item. Nov 29 keeps the guid `https://parkio.info/guide/parkio-daily-2026-11-29`. The footer still says 6 AM ET.

If the branch is missing at 6:50, or fewer than four official or primary stories pass, the job fails, nothing is written, and nothing is emailed. That is a missed day, not a double send. Fix the doc deadline or the checker and try the next morning. Do not run the old generator the same day.
