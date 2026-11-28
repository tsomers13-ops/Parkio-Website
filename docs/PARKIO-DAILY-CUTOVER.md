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
| Drive doc exists | **6:25 AM ET** | The Claude task. The repo does not read Drive. |
| Checker finished, and `daily-checked/YYYY-MM-DD` pushed | **6:45 AM ET** | `--write` refuses a `checkedAt` or a commit after 6:45 AM ET. A missing branch fails the check job, which is the alert, and writes nothing. |
| Health check | **7:15 AM ET** | The scheduler dispatches `parkio-daily-health-check.yml`. It does not publish. |

**Timing flag.** The standing instruction was that the doc lands "before 7 AM". 7:00 AM is after a 6:50 AM publish, so a doc that arrives at 6:55 misses the issue. The only doc observed was created at **6:25:22 AM ET on 2026-11-28**. That fits a 6:25 deadline, a 6:45 checker deadline, and a 6:50 publish. Move the Claude task from "before 7 AM" to "by 6:25 AM ET". If a later doc regularly misses 6:25, the whole clock has to move together. Do not publish at 6:50 and keep a 7:00 doc deadline.

## Prerequisite, before the evening

**only Tom does.** Merge PR #57 to `main` on a day that is not morning M, after that day's Daily has already published. The new workflows are `workflow_dispatch` only, so the merge does not send.

Rollback: revert the merge. The old cron and the old scheduler are still the senders until the evening steps below.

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
| Restrict updates | Enabled |
| Parkio Daily Checker app | Not on the bypass list. |

Do not add the checker app. `parkio-daily-bot` is a commit author, not a pusher. The push is the Actions token, which is why 15368 is the bypass.

Rollback: open the ruleset and set Enforcement status to Disabled, or delete it. `main` goes back to accepting any push, which is how it is today (`protected: false`, ruleset list empty as of 2026-11-28).

### 2. Checker app, after the ruleset is Active

**only Tom does.** No key is pasted into chat, a pull request, or the repo. The private key goes into the Parkio Engineering Chief of Staff bot's secret form, which already has Drive access. There is no new Drive share.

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
8. On the app page, **Generate a private key**. A `.pem` downloads. Do not open it into chat. In the Chief of Staff bot's secret form, store the app id and that key under the bot's own GitHub credential fields. Close the file.
9. **Install App** → **Only select repositories** → **Parkio-Website** → Install.
10. Confirm `protect-main` is Active and this app is not on its bypass list before the bot's first push.

The bot pushes `daily-checked/YYYY-MM-DD` as `parkio-daily-check <parkio-daily-check@users.noreply.github.com>`, and that commit may contain only the two checked-copy files.

Rollback: uninstall the app and delete the key from the bot's secret form. Branches it already pushed stay until someone deletes them. They are not merged.

### 3. Remove the 6:45 and 7:15 crons and point the scheduler at 6:50

**only Tom does.** The Worker `parkio-daily-scheduler` is deployed by hand with wrangler. No workflow deploys it. The git copy was last changed at `9f96f1ad` on 2026-10-12, and those commits said it was not deployed yet. It has been firing since at least 2026-11-19, so the deployed script may not match git. Read the live triggers in the dashboard before editing. This pull request does not change the worker files and does not deploy.

The dispatch body in git (`workers/parkio-daily-scheduler/src/githubDispatch.ts`) posts `{ ref }` and no inputs. A 6:50 dispatch of `parkio-daily-checked.yml` with that body leaves `publish` false and **sends nothing**. The same deploy that changes the crons has to ship a body of:

```json
{ "ref": "main", "inputs": { "publish": true } }
```

for the Daily workflow only. The health-check dispatch stays `{ "ref": "main" }` with no inputs. That code change is not in PR #57. Land it and deploy it in this same step, or morning M misses.

Do the cron swap and the body change in **one** deploy. Do not leave 6:45 in place while adding 6:50.

**Dashboard.** Cloudflare dashboard → Workers & Pages → `parkio-daily-scheduler` → Settings → Triggers → Cron Triggers.

Remove:

- `45 10 * * *`
- `45 11 * * *`
- `15 11 * * *`
- `15 12 * * *`

Add:

- `50 10 * * *` and `50 11 * * *` (6:50 AM ET)
- `15 11 * * *` and `15 12 * * *` (7:15 AM ET health check)

Set the Worker variables in the same place (Settings → Variables):

| Variable | Value |
| --- | --- |
| `GITHUB_WORKFLOW_FILE` | `parkio-daily-checked.yml` |
| `TARGET_HOUR_ET` | `6` |
| `TARGET_MINUTE_ET` | `50` |
| `HEALTH_CHECK_WORKFLOW_FILE` | `parkio-daily-health-check.yml` |
| `HEALTH_CHECK_HOUR_ET` | `7` |
| `HEALTH_CHECK_MINUTE_ET` | `15` |

The code still has to ignore the cron that is not 6:50 local. The git worker does that with `isTargetEasternMinute`. If the deployed script is older and only compares the vars above, set the vars as in the table and keep both crons. Confirm the next morning that exactly one Daily run starts, at 6:50 AM ET.

**Wrangler, from a checkout of the commit you intend to deploy** (not from an unknown live script):

```bash
cd workers/parkio-daily-scheduler
npx wrangler deployments list --config wrangler.jsonc
npx wrangler deploy --config wrangler.jsonc --dry-run
npx wrangler deploy --config wrangler.jsonc
```

`deployments list` is the read of what is live. `deploy` is the change. Do not run it from this pull request's agent. The dry-run does not publish. The real deploy does.

Rollback: deploy the previous script again (`wrangler rollback` or deploy the previous version from `wrangler deployments list`) so the crons are `45 10`, `45 11`, `15 11`, `15 12` and `GITHUB_WORKFLOW_FILE` is `parkio-daily.yml`. Do that before 6:00 AM ET or the morning already in progress is whatever fired first. If the new path already published today, do not turn the old generator back on until tomorrow.

### 4. Remove `0 11 * * *` from `parkio-daily.yml`

**agent/CoS runs** the pull request. **only Tom does** the merge.

Delete the `schedule:` block at `.github/workflows/parkio-daily.yml` lines 15–19 (`cron: "0 11 * * *"`). Leave `workflow_dispatch` so the old path can be run by hand for a rollback. Do not dispatch it on morning M.

After the merge, GitHub → Actions → Parkio Daily → cancel any queued or in-progress run. A cron that already slipped, like the 3:59 PM ET run on Nov 24, can still start if it was queued.

Rollback: put the `schedule:` block back and merge that. The next 11:00 UTC queue returns. If morning M's new issue already published, wait until the next day before restoring it.

### 5. Set `PARKIO_DAILY_NEW_PIPELINE`

**only Tom does.** After steps 3 and 4, and before 6:00 AM ET on morning M.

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

## Evening-before check

**agent/CoS runs.** After step 1's merge of PR #57, and again on the evening of M−1 after the ruleset exists.

GitHub → Actions → **Parkio Daily checked copy validate** → Run workflow, branch `main`. Leave the date blank. It checks the fixture, the four-story rule, and the feed guid, link, and pubDate. It fetches `daily-checked/<tomorrow>` if that branch exists and checks it. It does not write and does not deploy. A red run is the alert.

This workflow is `workflow_dispatch` only in PR #57. Do not add a cron to it in the cutover PR that removes `0 11 * * *`. A cron can be added later, still with no write step.

## Morning M

Nobody dispatches `parkio-daily.yml`. The scheduler fires `parkio-daily-checked.yml` at 6:50 AM ET with `publish` true. The health check fires at 7:15 AM ET. One guid, `https://parkio.info/guide/parkio-daily-<morning M's date>`, pubDate anchored at 10:00 UTC.

No `production-release-*` tag from this evening until that issue is live or the day is an intentional skip. A tag deploys every Daily file in the commit and can add yesterday to the feed.

If the branch is missing at 6:50, or fewer than four official or primary stories pass, the job fails, nothing is written, and nothing is emailed. That is a missed day, not a double send. Fix the doc deadline or the checker and try the next morning. Do not run the old generator the same day.
