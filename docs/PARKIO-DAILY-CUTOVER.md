# Parkio Daily — cutover

This is the runbook for Sunday Nov 29, 2026 (evening, ET). The first new-pipeline send is **Monday Nov 30 at 6:50 AM ET**. That morning is EST, so the publish cron that fires is `50 11 * * *`. PR #57 stays a draft until Tom says to merge it. Nothing in that pull request turns on a schedule, sets `PARKIO_DAILY_NEW_PIPELINE`, or deploys the scheduler.

Finish the evening before midnight ET. Do not touch triggers between 6:00 AM and 7:30 AM ET. If the evening slips past midnight, stop and wait for the next evening.

**Safe first morning:** Monday Nov 30. Morning M is the first day the new path publishes, and the old path does not. There is no morning when both are armed, and no morning when neither is.

Readers get one email per guid. The old path and the new 6:50 AM path would both use `parkio-daily-YYYY-MM-DD`, so the danger is two writers for the same day. Turning the old schedule off before arming 6:50, in one evening, is what prevents that.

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

## Sunday Nov 29, then Monday Nov 30

Nov 29 did not publish Sunday morning. Tom decided to drop that issue. There is no afternoon release and no afternoon tag. The two Nov 29 files come off `main` before tonight's only release tag.

**Every merge, every `production-release-*` tag push, and every production-gate approval is Tom's own yes.** An agent does not merge, tag, or approve the gate. #56 stays unmerged. #2 and #11 stay unmerged tonight.

Order:

1. Tom rejects the waiting #59 release, run [46176243816](https://github.com/tsomers13-ops/Parkio-Website/actions/runs/46176243816), before any tag.
2. Tonight, after the go/no-go: the `protect-main` ruleset, then the checker App.
3. Tom merges [PR #60](https://github.com/tsomers13-ops/Parkio-Website/pull/60) (cron removal, head `0dade41`).
4. Tom merges [PR #62](https://github.com/tsomers13-ops/Parkio-Website/pull/62) (Nov 29 removal, head `ab39928`).
5. Tom merges [PR #57](https://github.com/tsomers13-ops/Parkio-Website/pull/57).
6. Tom merges [PR #58](https://github.com/tsomers13-ops/Parkio-Website/pull/58) (head `f280423`). The scheduler freeze starts here.
7. Someone with Tom's yes pushes `production-release-20261129-1` of that `main`, and **Tom approves the `production` gate**. That name is unused. It is tonight's only tag.
8. Tom deploys the `parkio-daily-scheduler` Worker from that same `main`.
9. Tom sets the repository variable `PARKIO_DAILY_NEW_PIPELINE` to `enabled`.
10. Tom closes [PR #52](https://github.com/tsomers13-ops/Parkio-Website/pull/52) unmerged.
11. Tom moves the Claude task so the doc exists by 6:10 AM ET.

The checker App values are not GitHub repository secrets. Tom enters `PARKIO_CHECKER_APP_KEY_B64`, `PARKIO_CHECKER_APP_ID`, and `PARKIO_CHECKER_APP_INSTALLATION_ID` on the marketing Chief of Staff bot's secret form. Only the key is a secret. The two IDs are not.

The Claude Drive doc must **exist by 6:10 AM ET**. The task has to start earlier than 6:10. The only observed doc was created at 6:25:22 AM ET, which is after the deadline. Starting the task at 6:10 is too late.

Merging #57 does not send and does not change what parkio.info serves. `parkio-daily-publish.yml` builds the Worker from the last **approved** production release plus the Daily JSON overlay. It never builds raw `main`. `resolveApprovedBaseline.mjs` reads the `workers/tag` annotation on the Worker version serving 100% of traffic. The live baseline at the time of this runbook is `efb9abb` (`production-release-20261125-1`). `composeValidatedHistory.mjs` walks the first-parent chain from that baseline to the candidate. It skips commits that do not touch a Daily path, which is how the merges of #60, #57, and #58 are skipped once they are behind the approved baseline. A Daily-path commit must be `parkio-daily-bot` and allowlist-only, or `tsomers13-ops <tsomers13@gmail.com>` touching only Daily paths. `7327e8b` (the #59 merge) fails both rules: it is authored by `tsomers13-ops` and its diff touches `content/guide/daily/parkio-daily-2026-11-28.json` plus non-Daily files (`scripts/parkio-daily/build.mjs` and tests). That is why Sunday morning's publish failed at Compose. Monday's 6:50 publish fails the same way, and the email would still render on the old route, unless an approved release moves the baseline past `7327e8b` and onto a commit that contains this feed route. Tonight that release is `production-release-20261129-1`.

The walk is first-parent commits strictly after the baseline. The Nov 29 removal commit lands before that tag, so Monday's walk never sees it. A commit authored exactly `tsomers13-ops <tsomers13@gmail.com>` that touches only Daily files passes the history walk. Mixed Daily-plus-app commits fail. Cursor or agent-authored Daily commits fail. Treat every non-bot Daily-path commit after `production-release-20261129-1` as forbidden anyway. #56 stays unmerged for that reason.

Monday 6:50 fails if any of these is true:

- `production-release-20261129-1` is not approved and serving
- the site is rolled back to `efb9abb`
- any non-bot Daily-path commit lands on `main` after that tag (`content/guide/daily/*` or `content/social/*`)

The new route, once that tag is what production is running, labels tips `What to do (Parkio tip):` and ride picks `Our pick:`. A story with no `parkSlug`, including the Nov 28 Blizzard Beach story, gets no `See live waits →` link. The footer stays `Parkio Daily — fresh every morning at 6 AM ET.` That names 6 AM, which is the wrong send time after 6:50, and it stays until Tom decides. The feed window is today and yesterday at build time. With the Nov 29 files gone, Sunday night's feed is Nov 28 only, and Monday's feed is the new Nov 30 item only.

The old cron and the old scheduler stay the senders until the scheduler deploy in step 9.

## Reject run 46176243816, before any tag

**only Tom does.** Do not approve it. Approving ships #59 alone (`7327e8b`), on the old route.

Actions → that run → **Review deployments** → tick `production` → **Reject**.

Verify: the run is `completed`, and the conclusion is not `success`.

## Go / no-go

**G1, hard.** Check it before tonight's step 1, and again after `production-release-20261129-1` is serving.

https://buttondown.com/somers/rss has no Nov 29 item, both before the release and after it. The two Nov 29 files are absent from `main` at the tag SHA.

**If a Nov 29 item is already on that feed, stop.** Tonight's tag must not be the thing that puts `parkio-daily-2026-11-29` in `/feed.xml`.

Everything else must be yes before the evening proceeds:

1. QA has signed off on the exact #60, #62, #57, and #58 SHAs being merged.
2. Run 46176243816 is not `waiting`.
3. `GET /repos/tsomers13-ops/Parkio-Website/rules/branches/main` returns 200 with `update`, `deletion`, and `non_fast_forward`.
4. The checker App is installed on this repo only and is not on the bypass list. The CoS has confirmed the three values are stored.
5. Before Monday, `production-release-20261129-1` is approved, deployed, and serving. The active `parkio` version carries that tag's SHA, and feed.xml shows the new template with no Nov 29 item.
6. The scheduler deploy output shows exactly `50 10`, `50 11`, `15 11`, `15 12`, with `GITHUB_WORKFLOW_FILE=parkio-daily-checked.yml`.
7. `parkio-daily.yml` on `main` has no `schedule:` block.
8. No non-bot Daily-path commit is on `main` after the tag SHA.
9. It is before midnight ET.

**NO-GO:** stop, and leave the old path in place. After this tag is approved, the old 6:45 path can publish again, because the baseline is past `7327e8b`. If the scheduler is already on 6:50 (step 9) but the variable is not set, Monday is a deliberate skip.

## Tonight, in this order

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

**Check this before step 3.** Open GitHub → **Parkio-Website** → **Settings** → **Rules** → **Rulesets**, or call `GET https://api.github.com/repos/tsomers13-ops/Parkio-Website/rulesets`. Confirm a ruleset named `protect-main`, Enforcement **Active**, whose target is the default branch `main`. It must enable all three branch rules: **Restrict updates** (`update`), **Restrict deletions** (`deletion`), and **Block force pushes** (`non_fast_forward`). The bypass list stays GitHub Actions (actor id **15368**) and `tsomers13-ops`, both **Always**. QA on 2026-11-28 found `main` unprotected (`protected: false`) and the ruleset list empty. Do not create the GitHub App, and do not store `PARKIO_CHECKER_APP_KEY_B64`, until this check passes. `GET /repos/tsomers13-ops/Parkio-Website/rules/branches/main` should then be HTTP 200 and a non-empty array whose `type` values include `update`, `deletion`, and `non_fast_forward`.

```bash
curl -s -w '\nHTTP %{http_code}\n' https://api.github.com/repos/tsomers13-ops/Parkio-Website/rules/branches/main
```

Rollback: open the ruleset and set Enforcement status to Disabled, or delete it. `main` goes back to accepting any push, which is how it is today (`protected: false`, ruleset list empty as of 2026-11-28). Without GitHub Actions on the bypass list, Daily pushes fail. That is a missed day, not a double send.

### 2. Rules gate check

**agent, read-only.** This is the same call as step 1. Expect `rules gate: pass HTTP 200`. If it fails, stop before step 3.

### 3. Checker app, after the ruleset is Active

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

The marketing Chief of Staff bot reads the Claude doc at about 6:10 AM ET and pushes `daily-checked/YYYY-MM-DD` by 6:45 AM ET as `parkio-daily-check <parkio-daily-check@users.noreply.github.com>`. That commit may contain only the two checked-copy files. The procedure is `docs/PARKIO-DAILY-CHECKER-RUNBOOK.md`. The CoS creates that 6:10 routine after step 10, not before.

Verify: the repo's Settings → GitHub Apps lists the App, with access to this repo only. The CoS confirms the three names are present.

Rollback: uninstall the app and delete the key from the bot's secret form. Branches it already pushed stay until someone deletes them. They are not merged. The ruleset is what keeps the App off `main`.

### 4. Merge PR #60, cron removal

**only Tom does** the merge. [PR #60](https://github.com/tsomers13-ops/Parkio-Website/pull/60) at head `0dade41` deletes the `schedule:` block from `.github/workflows/parkio-daily.yml` (the `cron: "0 11 * * *"` lines). This is the first merge. The Nov 29 removal, #57, and #58 come after it.

Leave `workflow_dispatch` so the old path can be run by hand for a rollback. Do not dispatch it on morning M.

That cron is written as 11:00 UTC, which is 6:00 AM EST / 7:00 AM EDT. The runs on Nov 24–27 started around **3 PM ET** (3:59 PM on Nov 24). It is an afternoon fallback, not a morning send.

After the merge, confirm:

```bash
git show origin/main:.github/workflows/parkio-daily.yml | grep -n 'schedule\|cron:'
```

That returns only comments, with no `schedule:` key. Then GitHub → Actions → Parkio Daily → cancel any queued or in-progress run. A run that already slipped into the afternoon can still start if it was queued.

Without this merge, tomorrow's old run could generate a Nov 30 if the new path misses.

Rollback: put the `schedule:` block back and merge that. A restored cron is nominally 6:00 AM EST. The next queue is the afternoon fallback, not a 6 AM send. If morning M's new issue already published, wait until the next day before restoring it.

### 5. Remove the Nov 29 issue

**only Tom does** the merge. [PR #62](https://github.com/tsomers13-ops/Parkio-Website/pull/62) at head `ab39928` deletes these two files:

- `content/guide/daily/parkio-daily-2026-11-29.json`
- `content/social/parkio-daily-2026-11-29.md`

Merge it after #60 and before #57. There is no afternoon release, so this is the only way those files leave the tree that tonight's tag deploys.

Verify: both paths are absent from `origin/main`. https://buttondown.com/somers/rss still has no Nov 29 item.

The removal commit lands before `production-release-20261129-1`. Monday's publish walks only first-parent commits strictly after that tag, so it never sees this commit. Do not land the removal after the tag.

Rollback: revert #62 before the tag.

### 6. Merge PR #57

**only Tom does.** Merge this after #60 and after the Nov 29 removal. **Create a merge commit.** A squash is also safe, because both land before the tag. Confirm the head is the QA-signed SHA.

Verify: the merge changes no `content/` paths. Actions lists **Parkio Daily checked copy** and **Parkio Daily checked copy validate**.

Rollback: revert the merge before step 8. After the tag is serving, reverting the route also needs another release tag. Nothing in this merge is live until step 8.

### 7. Merge PR #58

**only Tom does.** [PR #58](https://github.com/tsomers13-ops/Parkio-Website/pull/58) at head `f280423` is the scheduler change. It is not in PR #57. Merge it only after #60, the Nov 29 removal, and #57 are on `main`.

**Freeze.** Do not redeploy `parkio-daily-scheduler` between this merge and step 9. A deploy in that gap switches the live worker to 6:50 before the rest of this evening is done. If #58 is merged earlier in the day, the freeze starts at that merge and ends at step 9. Do not edit crons in the Cloudflare dashboard instead of deploying. Dashboard-only variable edits leave the old script in place, and that script does not dispatch the 6:50 crons and does not send `publish`.

Verify: `origin/main:workers/parkio-daily-scheduler/wrangler.jsonc` has crons `50 10`, `50 11`, `15 11`, `15 12` and `GITHUB_WORKFLOW_FILE` `parkio-daily-checked.yml`.

As of head `f280423`, #58 sends this body for the Daily workflow. `publish` is the string `"true"`, which is what `parkio-daily-checked.yml` accepts.

```json
{ "ref": "main", "inputs": { "publish": "true" } }
```

The health-check dispatch stays `{ "ref": "main" }` with no inputs.

Rollback: revert before step 9.

### 7b. Validate run

**agent, with Tom's yes.** After #57 is on `main`. GitHub → Actions → **Parkio Daily checked copy validate** → Run workflow on `main`. Leave the date blank. It checks the fixture, the four-story rule, and the feed guid, link, and pubDate. It fetches `daily-checked/<tomorrow>` if that branch exists and checks it. It does not write and does not deploy. A red run is a NO-GO. A green run lands no commit.

Before the #57 merge, the same workflow can be run from this pull request's branch. It does not publish.

This workflow is `workflow_dispatch` only in PR #57. Do not add a cron to it. A cron can be added later, still with no write step.

### 8. Tag `production-release-20261129-1`

**Check G1 first.** No Parkio Daily run is in progress. Run 46176243816 has been rejected. The name `production-release-20261129-1` is unused. This is the only tag tonight. There is no afternoon tag.

This deploys `main` after steps 4, 5, 6, and 7. The baseline moves to that SHA, and the new route goes live (tip label, `Our pick:`, no waits link on a story with no `parkSlug`). The Nov 29 removal is already on this commit, so the walk that starts after this tag never includes it. This tag is what moves the baseline past `7327e8b`. Until it is serving, Monday's compose stays blocked.

The tag push is someone with Tom's yes, or Tom. **only Tom does** the gate approval.

```bash
git fetch origin && git tag production-release-20261129-1 origin/main && git push origin production-release-20261129-1
```

Then: Actions → Workers Production → that run → **Review deployments** → `production` → **Approve and deploy**.

Verify:

- The run is `success`.
- In the Cloudflare dashboard, the active `parkio` version shows `sha:<tag SHA>`. This is the baseline Monday uses.
- The feed has Nov 28 only. Nov 29 is not an item. The Nov 28 guid, title, and pubDate are unchanged. The body shows `What to do (Parkio tip):`, and the Blizzard Beach story has no waits link.
- https://buttondown.com/somers/rss has no Nov 29 item, and no new email arrives from this deploy.
- The deployed tree does not contain `content/guide/daily/parkio-daily-2026-11-29.json`.

Do not cut another tag after this one until morning M's issue is live or the day is an intentional skip, and never between 6:30 and 7:30 AM ET. A tag deploys the whole tree. After this tag, no non-bot Daily-path commit may land. The footer still says 6 AM ET.

Rollback before approval: delete the tag, with Tom's yes, with `git push origin :refs/tags/production-release-20261129-1`. After it is serving, do not roll `parkio` back to `sha:efb9abb`. That puts `7327e8b` back in the history walk and Monday's compose fails again. There is no earlier Nov 29 release to roll back to.

### 9. Deploy the scheduler Worker

**only Tom does.** After the `production-release-20261129-1` gate has succeeded. **agent/CoS** does not deploy. Node 22. Wrangler 4.149.0 is the lockfile version. The worker is deployed by hand. No workflow deploys it.

The copy on `main` before #58 was last touched at `9f96f1ad` (2026-10-12) and may not match what is live. Read `npx wrangler deployments list` before the deploy. The dispatch PAT may have expired. If it has, Monday has no run, and the 7:15 check also fails.

```bash
git fetch origin && git worktree add --detach /tmp/sched-cutover origin/main
cd /tmp/sched-cutover/workers/parkio-daily-scheduler && npm ci
npx --no-install wrangler whoami
npx --no-install wrangler deployments list --config wrangler.jsonc
npx --no-install wrangler deploy --config wrangler.jsonc --dry-run
npx --no-install wrangler deploy --config wrangler.jsonc
```

The dry-run does not publish. The real deploy does. Do not run it from this pull request's agent. Confirm the crons from the `schedule:` lines in that `wrangler deploy` output, or from Cloudflare dashboard → **Workers & Pages** → **parkio-daily-scheduler** → **Settings** → **Triggers**. That Triggers page is read-only and is for viewing only. The crons should be exactly `50 10`, `50 11`, `15 11`, and `15 12`. `wrangler versions view <id>` shows `GITHUB_WORKFLOW_FILE=parkio-daily-checked.yml` and `TARGET_MINUTE_ET=50`. `wrangler secret list` still shows `GITHUB_DISPATCH_TOKEN`. Wrangler 4.149.0's `wrangler versions view` does not print crons. Use it only for vars.

Rollback: `wrangler rollback` does **not** restore cron triggers. Do not edit triggers in the dashboard as a substitute. Deploy the pre-#58 worker from `ec854b802da85d03a4583b62ffb320bde23c1840`. Do this outside 6:00–7:30 AM ET. Expected after rollback: crons `45 10`, `45 11`, `15 11`, `15 12`, and `GITHUB_WORKFLOW_FILE` `parkio-daily.yml`.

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

Confirm the crons from the `schedule:` lines in that `wrangler deploy` output, or from Cloudflare dashboard → **Workers & Pages** → **parkio-daily-scheduler** → **Settings** → **Triggers**. That Triggers page is read-only and is for viewing only. Do not edit triggers there.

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

### 10. Set `PARKIO_DAILY_NEW_PIPELINE`

**only Tom does.** After `production-release-20261129-1` is approved and after Tom's scheduler deploy, and before 6:00 AM ET on Monday. #60 and the Nov 29 removal are already on `main` by then.

GitHub → **Parkio-Website** → **Settings** → **Secrets and variables** → **Actions** → **Variables** → **New repository variable**.

| Field | Value |
| --- | --- |
| Name | `PARKIO_DAILY_NEW_PIPELINE` |
| Value | `enabled` |

This does not publish by itself. The new workflow has no schedule. It publishes only when the scheduler (or a person) dispatches it on `main` with `publish` true, inside the 6:50–7:00 AM ET window. This arms Monday.

Rollback: set the value to `off`, or delete the variable. The next dispatch will not write.

### 11. Close PR #52 unmerged

**only Tom does.** After step 10, the same evening. Open https://github.com/tsomers13-ops/Parkio-Website/pull/52 and close it. Do not merge it.

Verify: `state: closed`, `merged: false`.

Rollback: reopen the pull request. It is not on `main`, so reopening it does not change the morning send.

### 12. Move the Claude doc task

**only Tom does.** On this cutover evening, move his Claude Drive-doc task so the doc **exists by 6:10 AM ET**. The task has to start earlier than 6:10 (for example about 5:45). Starting it at 6:10 is too late: the only observed doc was created at 6:25:22 AM ET. The marketing Chief of Staff fact-check starts at about 6:10, after the doc is already there. The push deadline stays 6:45. Publish stays 6:50 through 6:59:59.

Rollback: move the Claude task back. This repo does not read Drive, so reverting the task does not change git.

### 13. CoS checker routine

**agent, after step 10.** A 6:10 AM ET routine that pushes only `daily-checked/2026-11-30` by 6:45. It never pushes `main`. The procedure is `docs/PARKIO-DAILY-CHECKER-RUNBOOK.md`.

Rollback: pause the routine.

### 14. Final evening check

**agent, read-only, before midnight.**

- G1 still holds: https://buttondown.com/somers/rss has no Nov 29 item. The two Nov 29 files are absent at the `production-release-20261129-1` SHA.
- The rules gate passes.
- The serving `parkio` SHA is that tag's SHA.
- Nothing non-bot touched `content/` on `main` after the tag.
- No `schedule:` remains in `parkio-daily.yml`.
- #56 is unmerged. #2 and #11 are unmerged.
- The scheduler shows its four crons.

### n8n

**No step.** Tom has confirmed the n8n Parkio Daily workflow is off. Do not re-import `n8n/parkio-daily.json`.

## Monday Nov 30

6:50 AM EST is 11:50 UTC, the `50 11 * * *` cron. The `50 10 * * *` cron at 5:50 AM EST no-ops.

Nobody dispatches `parkio-daily.yml`. The scheduler fires `parkio-daily-checked.yml` at 6:50 AM ET with `publish` true. The health check fires at 7:15 AM ET. One new guid, `https://parkio.info/guide/parkio-daily-2026-11-30`, pubDate `Mon, 30 Nov 2026 10:00:00 GMT`.

| Time | Check | Expected |
| --- | --- | --- |
| by 6:10 | The Claude doc exists | Doc present. No doc means no branch, and the 6:50 check fails "No checked copy". |
| 6:10–6:45 | `daily-checked/2026-11-30` | 200, one `parkio-daily-check` commit, two files. |
| 6:50–6:52 | Parkio Daily checked copy | One `workflow_dispatch` run on `main`. No run means a scheduler or PAT problem. |
| 6:50–6:52 | Parkio Daily (old) | No run. Any run means an old trigger is armed. Cancel it. |
| about 6:52 | `main` | A `parkio-daily-bot` commit, "Parkio Daily — 2026-11-30", Daily files only. |
| 6:53–6:58 | Publish Daily content | Success. The log names the approved baseline as the `production-release-20261129-1` SHA. |
| about 6:58 | https://parkio.info/feed.xml | One new item, Nov 30. Title `Parkio Daily: ` plus the email headline, with `What to do (Parkio tip):` and `Our pick:` rides if the issue has any. Guid `https://parkio.info/guide/parkio-daily-2026-11-30`. No Nov 29 item. |
| about 6:58 | `/guide/parkio-daily-2026-11-30` | 200, the Nov 20 page layout. |
| 7:15–7:17 | Health check | Success. A failure sends GitHub's failure email to Tom. |
| 7:00–8:10 | Buttondown RSS and inbox | Exactly one new email, Nov 30. No Nov 29 item. |

The publish log naming `efb9abb` is a failed morning: compose did not build on `production-release-20261129-1`. A title of `Parkio Daily for November 30, 2026` is the old route.

If the branch is missing at 6:50, or fewer than four official or primary stories pass, the job fails, nothing is written, and nothing is emailed. That is a missed day, not a double send. **Do not run the old generator the same day.** No trigger changes between 6:00 and 7:30 AM. Fix the doc deadline or the checker and try the next morning.
