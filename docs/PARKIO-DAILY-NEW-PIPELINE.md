# Parkio Daily — new pipeline

Status: design, plus the repo-side gate in this pull request. **Not cut over.** Merging does not publish an issue, does not change `parkio-daily.yml`'s `0 11 * * *` schedule, does not change the scheduler worker, and does not set or rotate any secret or repository variable.

The first new send waits for Tom's yes, after the old generators are off. Until then the live send is the existing one: Claude inside `build.mjs`, committed by `parkio-daily-bot`, deployed by `parkio-daily-publish.yml`, emailed by Buttondown from the site RSS.

## Target

1. Before 7:00 AM ET, Claude (outside this repo) saves a Google Doc titled `Parkio Daily YYYY-MM-DD` in the Drive folder **Parkio Daily drafts**. The first observed write was 2026-11-28 at 6:25 AM ET. The folder is not shared today.
2. A Grok bot fact-checks every story against official or primary sources. A sentence it cannot confirm is removed. A story whose core it cannot confirm is removed. It keeps a log entry per story with the source URL and `pass` or `cut`.
3. Around 7:30 AM ET the checked copy is turned into the Daily JSON this site already renders, committed, and published to parkio.info. Buttondown emails from `https://parkio.info/feed.xml`. That is the only send.
4. If the doc never arrives, or fewer than **4** stories pass, nothing publishes.

## Threshold: 4 passing stories

Drafts are written as 10 numbered stories. The old writer target is 6–10, and the old hold (in shadow today) stops an issue when 3 or more items are cut (`docs/PARKIO-DAILY-ACCURACY.md`, `scripts/parkio-daily/verify.mjs` lines 23–24). Three remaining stories is already the size that rule treats as too damaged to send.

Four is the floor for the new path:

- A quiet day can honestly confirm four official stories. Requiring six would skip those days or push the checker to keep thin ones. The accuracy change stopped telling the writer to fill.
- Three or fewer is a stub. Buttondown would still email it, because any new feed item sends.
- Zero is the missing-doc case. The 7:30 job finds no `daily-checked/YYYY-MM-DD` branch and exits before a commit. That is the same outcome as being under the floor: no file, no deploy, no email.

The lede has to pass as well, on a source URL that also belongs to one of those passing stories. The lede becomes the RSS description, so an unsourced lede would be the email preview.

## 1. Inventory

Every path below can create a Daily, publish one, or is close enough that cutover has to account for it. Line numbers are on `main` at the time of this plan. Off-repo behavior is from the 2026-11-28 read-only notes (scheduler runs, the late cron, the Drive draft, Buttondown). Where a live system was not confirmed, it says so.

### Creates and can publish — still live

| Path | Where | What it does |
| --- | --- | --- |
| Scheduler dispatch at 6:45 AM ET | Repo source: `workers/parkio-daily-scheduler/wrangler.jsonc` lines 19–20 (`45 10 * * *`, `45 11 * * *`) and lines 55–60 (`GITHUB_WORKFLOW_FILE` `parkio-daily.yml`, `TARGET_HOUR_ET` 6, `TARGET_MINUTE_ET` 45). `src/index.ts` lines 33–39, 63–64, and 143–150. `src/githubDispatch.ts` lines 52–65 posts `workflow_dispatch` with `{ ref }` only. | **Running outside the repo.** Nov 24 run 45387174880 started 6:46 AM ET as `workflow_dispatch` by the scheduler. Nov 15 run 43710478153 ran 6:45–6:51 AM ET. This is the external 6:45 AM generation. Stopping it means a worker deploy, not an edit to this file alone. |
| GitHub cron `0 11 * * *` | `.github/workflows/parkio-daily.yml` lines 15–19 | Same generate-and-publish workflow. 11:00 UTC is 6:00 AM EST / 7:00 AM EDT, and it fires late: **3:59 PM ET on Nov 24**. This pull request does not change this cron. |
| Manual `workflow_dispatch` of `parkio-daily.yml` | `.github/workflows/parkio-daily.yml` line 23 | Same path. Nov 22 run 45025886020 was Tom, 8:08 AM ET. |
| Generation | `scripts/parkio-daily/build.mjs` lines 141–176 (skip if today's JSON already exists) and line 264 (write `content/guide/daily/{slug}.json`). Called from `parkio-daily.yml` lines 78–82. | One Claude call. This is a second Claude, separate from the 6:25 AM Google Doc. |
| In-repo fact-check, not blocking | `scripts/parkio-daily/verify.mjs` lines 23–30 and 541–545. `parkio-daily.yml` lines 96–110 sets `PARKIO_FACTCHECK_MODE: shadow`. Enforce would rewrite the file at line 630 and can exit 1. | Shadow reports only. It does not stop today's send. |
| Social draft | `scripts/parkio-daily/social.mjs` lines 292–321, called from `parkio-daily.yml` lines 112–116. | Not a publisher. The file it writes is on the publish allowlist, so it rides the commit. |
| Commit to `main` | `parkio-daily.yml` lines 118–163. Author `parkio-daily-bot`. If nothing new was generated, lines 125–142 still offer the existing commit to publish. | A `GITHUB_TOKEN` push does not start other workflows (`parkio-daily.yml` lines 167–174). |
| Publish | `parkio-daily.yml` lines 190–234 call `.github/workflows/parkio-daily-publish.yml`. That file is `workflow_call` only (lines 27–28), `environment: daily-publish` (line 153), allowlist check at line 270, production deploy at lines 497–532. | No human approval. The environment is restricted to `main`. Buttondown is not called here. The new Worker deploy refreshes `/feed.xml`, and Buttondown polls that. |

### Can publish, does not generate

| Path | Where | What it does |
| --- | --- | --- |
| Tagged production release | `.github/workflows/workers-production.yml` lines 36–38 (`production-release-*`), line 52 (`workflow_dispatch`), lines 39–51 (`workflow_call`). Nothing in `.github/workflows` calls it today. The comment at lines 8–12 is stale. `docs/PRODUCTION-DEPLOYMENT-PLAN.md` lines 827–838 shows the old call and is not what `parkio-daily.yml` does. | Deploys the whole tree of the tagged commit, including Daily JSON already on that commit. The feed then includes today and yesterday (`app/feed.xml/route.ts` lines 33–42 and 220–226). A tag can add a feed item Buttondown has not sent. It does not write a new issue. Standing rule: no tag between 6:30 and 7:30 AM ET. |
| Buttondown RSS | Not in the repo. `docs/AUTOMATION.md` lines 359–369. Feed: `app/feed.xml/route.ts` lines 147–206. | The only email. One observed send: Nov 13 at 7:20 AM ET. Poll interval is unconfirmed. Dedup is by guid. |
| Health check | `.github/workflows/parkio-daily-health-check.yml` lines 28–29 (`workflow_dispatch` only) and lines 60–82. Scheduler crons `15 11 * * *` and `15 12 * * *` (`wrangler.jsonc` lines 19–20, target 7:15 at lines 59–60). | Does not create or publish. Fails if today's article is not live. Observed Nov 22 at 7:15 AM ET (run 45018895404). A 7:15 check against a 7:30 publish would false-alarm. |

### Repo artifacts that are not a confirmed live send

| Path | Where | What it does |
| --- | --- | --- |
| n8n export | `n8n/parkio-daily.json` lines 6–24 (cron `0 6 * * *`, note says 6:00 AM Eastern). Lines 417 and 454–498 PUT `content/guide/daily/{slug}.json` to `main` through the GitHub contents API. `docs/AUTOMATION.md` lines 12–16 and 546–551 still name `https://parkio.app.n8n.cloud/workflow/XWPcRzW8r2chhoRt`. | **No live n8n job was confirmed** on 2026-11-28. Treat the file as a rollback artifact until Tom confirms the Active toggle is off. There is no `repository_dispatch` and no webhook in this repo. |
| Preview workflow | `.github/workflows/workers-preview.yml` lines 13–17. Lines 5–6 still say parkio.info is served by Cloudflare Pages. | Preview worker only. The Oct 2 / Oct 6 note in `parkio-daily.yml` lines 167–174 is the evidence that a push to `main` by itself does not refresh the public site. Confirm Pages is not still auto-deploying `main` before cutover, because that comment and the RCA disagree. |
| Parkio Research | Not in the repo. Weekday cron `0 7 * * 1-5`, about 7:00 AM ET. | Research brief to Chief of Staff. It does not commit, dispatch, or email. Do not turn it off for this cutover. |
| PR #52 | Branch `cursor/daily-factcheck-gate-3c3f`, not on `main`. | Not a live path. See section 2d. |

### Feed identity (do not change)

`app/feed.xml/route.ts` line 148 sets the link to `https://parkio.info/guide/${post.slug}`. Lines 198–206 set `<guid>` to that same URL with `isPermaLink="true"`, and `<pubDate>` to `` `${post.date}T10:00:00Z` ``. The 7:30 publish must keep producing `slug` `parkio-daily-YYYY-MM-DD` and `date` `YYYY-MM-DD`. It must not add a second pubDate. Buttondown's one-send-per-issue rule depends on that guid staying stable if the same day is deployed twice.

## 2. Design

### (a) Who fact-checks

**The Grok bot, outside this repo, fact-checks. It commits the checked copy and the log. It does not publish.**

The repo then refuses a copy whose log is missing, whose stories lack a source URL, whose passing URLs are not official or primary, or whose passing count is under 4. Code in `scripts/parkio-daily/ingestCheckedDaily.mjs` decides. The bot does not get a vote at deploy time.

| Option | Why it is or isn't the recommendation |
| --- | --- |
| **Grok bot commits the checked markdown and the log to `daily-checked/YYYY-MM-DD`.** The 7:30 workflow on `main` validates that commit and writes the JSON. | **Recommended.** The bot never holds Cloudflare credentials and never calls `parkio-daily-publish.yml`. A bad log cannot ship, because the validator runs in Actions on `main` before the publish commit exists. The branch is not merged, so a mistaken extra file on it never lands on `main`. |
| Bot writes the Daily JSON to `main` as `parkio-daily-bot`. | The allowlist would treat that commit as authorized. The log would not be enforced by a separate step. A checker bug would be indistinguishable from the old generator. |
| Bot commits the checked files straight to `main`. | Those paths fail `validatePublishCandidate.mjs` (wrong paths, and the checker identity is not `parkio-daily-bot`), so something on `main` would still have to make a second commit. Giving the bot push access to `main` also lets it change workflows. The date branch avoids that if `main` blocks the app. |
| A GitHub Action reads Drive and fact-checks. | Puts a Drive credential and a model key next to the publish job. The fact-check is the bot's job, outside this repo. |
| Tom merges a pull request each morning. | Misses 7:30. |
| Reuse PR #52's `factcheck.mjs` as the checker. | It gates the old Claude JSON. It does not read the Google Doc. See 2d. |

### (b) How the checked copy reaches the repo, and what publishes it

**Publish runs at about 7:30 AM ET, by dispatching the new workflow on `main`. It does not run on push.**

Checker commit:

- Branch: `daily-checked/YYYY-MM-DD` (example `daily-checked/2026-11-28`).
- Author: `parkio-daily-check <parkio-daily-check@users.noreply.github.com>`.
- Parent: any commit, usually `main` at the time the bot branched. The workflow does not merge the branch.
- The tip commit's diff against its parent may contain only:
  - `content/daily-checked/parkio-daily-YYYY-MM-DD.md`
  - `content/daily-checked/parkio-daily-YYYY-MM-DD.factcheck.json`

Publish commit, made by `.github/workflows/parkio-daily-checked.yml` only when the gates in section "This pull request" are all open:

- Branch: `main`.
- Author: `parkio-daily-bot <parkio-daily-bot@users.noreply.github.com>`, the identity `validatePublishCandidate.mjs` lines 32–34 and 54–61 already require.
- Message: `Parkio Daily — YYYY-MM-DD` with the em dash. `parkio-daily-publish.yml` lines 111–114 read the date from that message.
- Paths, and no others (`validatePublishCandidate.mjs` lines 37–48):
  - `content/guide/daily/parkio-daily-YYYY-MM-DD.json`
  - `content/social/parkio-daily-YYYY-MM-DD.md` (from the existing `social.mjs`; a social failure still allows the JSON-only commit, which the allowlist already accepts)

The checked-copy paths are not on that allowlist. A checker commit cannot be the SHA that `parkio-daily-publish.yml` deploys. The new workflow checks the candidate with `validatePublishCandidate.mjs` before it pushes.

`daily-publish` is restricted to `main`. The publish job is the existing `workflow_call` into `parkio-daily-publish.yml`, whose job sets `environment: daily-publish` (line 153). The caller therefore has to be a run whose ref is `main`. The new workflow's commit job requires `github.ref == 'refs/heads/main'`. A dispatch from another branch can validate and then skips the commit, so it never enters the environment. A push of `daily-checked/YYYY-MM-DD` does not run this workflow: there is no `push` trigger.

Why a clock, not a push of the checked file:

- The cutoff is a time. No branch at 7:30 means skip, including a doc that shows up at 7:45. A push trigger would publish whenever the bot finished.
- Claude's doc landed at 6:25 AM. The check needs the time between that and 7:30. Publishing on the bot's push could send at 6:40, before the draft is finished, or at 4:00 PM.
- The 11:00 UTC cron has already fired at 3:59 PM. A push trigger living next to that cron is how a day gets two runs. This workflow has neither a push trigger nor a cron.
- `githubDispatch.ts` line 64 sends `{ ref }` and no inputs. Pointing the current scheduler at the new workflow would still not publish: `publish` defaults to false, and the enable variable is unset.

The 7:30 schedule is **not** in this pull request. Cutover adds it on the scheduler (two UTC crons, same pattern as 6:45): `30 11 * * *` is 7:30 AM EDT, `30 12 * * *` is 7:30 AM EST. Do not add a GitHub `schedule:` on the new workflow. The 11:00 UTC cron is the unreliable clock this design is leaving.

### (c) Access

No new secret is added to GitHub Actions or to the `daily-publish` environment by this pull request. Names below are placeholders for credentials that live with the bot or, later, in the scheduler. They must not be pasted into the repo, into logs, or into a pull request.

| Piece | Access | Placeholder | Not granted |
| --- | --- | --- | --- |
| Claude, writing the Doc | Already writing into Tom's Drive. Folder is unshared (`shared: false`). No repo change. | none in this repo | Repo write, Cloudflare |
| Grok checker, Drive | Read the **Parkio Daily drafts** folder. Scope `https://www.googleapis.com/auth/drive.readonly`. Tom shares the folder with the checker's Google identity. The doc exports as Markdown; the parser accepts that export. | `PARKIO_DAILY_DRIVE_READER` in the bot host | Drive write, Gmail, any other folder |
| Grok checker, GitHub | **GitHub App** on `tsomers13-ops/Parkio-Website` only. Contents: Read and write, so it can push `daily-checked/YYYY-MM-DD`. Metadata: Read. | `PARKIO_DAILY_CHECK_APP_ID`, `PARKIO_DAILY_CHECK_APP_PRIVATE_KEY` in the bot host | Actions, Administration, Secrets, Workflows, Pull requests. No Cloudflare token. No bypass to push `main` (confirm the ruleset; see open questions). |
| Fine-grained PAT, only if an App is impossible | Contents: Read and write on this one repo. No account permissions. Short expiry. A user token is the worse option. | `PARKIO_DAILY_CHECK_PAT` | Everything else |
| New workflow | `GITHUB_TOKEN` contents: read on the check job, contents: write on the commit and publish jobs. Publish forwards the three secrets `parkio-daily-publish.yml` already declares: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `NEXT_PUBLIC_CARTO_API_KEY`. They resolve from `daily-publish` when that job runs. | existing names, unchanged | `ANTHROPIC_API_KEY`, `YOUTUBE_API_KEY`, Drive |
| Scheduler, at cutover | Same token it has now: Actions Read and write on this repo, so it can dispatch a workflow. `workers/parkio-daily-scheduler/README.md` lines 89–94. The dispatch body has to gain `inputs.publish=true`. That is a later change. | existing `GITHUB_DISPATCH_TOKEN` on the worker | Contents, secrets, Cloudflare on the production worker |

### (d) PR #52

**Replace it. Do not merge it, and do not fold the ledger into this gate.**

PR #52 (`cursor/daily-factcheck-gate-3c3f`, head `76b3adeebab7d056939bda7b1ad29f6f1f679643`, draft, not on `main`) adds `scripts/parkio-daily/factcheck.mjs`, `pageDate.mjs`, `releaseInputs.mjs`, and `data/parkio-daily/{factcheck-config,facts,attraction-status}.json`. `factcheck.mjs` runs inside the **old** build job, after `build.mjs` has written today's JSON and before social and commit. It does not run in `parkio-daily-publish.yml`. Every check blocks; there is no warn mode. `factcheck-config.json` keeps date checks in `report` until a planned flip to `block` on 2026-12-09. Unverifiable findings (403, timeout, no date) do not hold the issue. New facts arrive by a pull request Tom merges.

That is a gate on the Claude-in-repo JSON, against a ledger and against live fetches from Actions. The new fact-check is the Grok bot, against the Google Doc, before any JSON exists. Folding #52 in would run a second rule set on copy that was already cut: report-only dates until December 9, fan-site facts worded as "reported", and a hold that does not match the 4-story floor. The two gates would disagree.

What this plan keeps from that work is the weekday lesson. The Nov 25 issue shipped the wrong weekday. `ingestCheckedDaily.mjs` refuses a title whose weekday does not match the calendar date. It does not import the facts ledger, the attraction-status file, or `factcheck.mjs`.

Close #52 without merging at cutover, when the old build job is no longer the sender. Leave it open until then so the shadow comparison on `main` is undisturbed.

### (e) Cutover and rollback

Readers get two issues in a day if two different dates become newly eligible in the feed window (today and yesterday), or if two pipelines write two slugs. They do not get two emails for one slug as long as guid, link, and pubDate stay on `parkio-daily-YYYY-MM-DD` and `date` at 10:00 UTC. Both pipelines would share that slug. The failure mode to prevent is the old path writing a Claude issue at 6:45 (or at 3:59 PM) and the new path either overwriting it after the email went out, or skipping while the Claude issue is the one that sent. This pull request's writer refuses to overwrite an existing Daily JSON or social file.

**Order. Old paths off before the first new send.** Do this the evening before, not at 7:25 AM. None of it is in this pull request.

1. Confirm the n8n workflow `XWPcRzW8r2chhoRt` Active toggle is off. Unconfirmed, so look. Do not re-import `n8n/parkio-daily.json`.
2. Confirm a push to `main` does not itself deploy parkio.info (Pages comment versus the Oct RCA). If Pages is still connected, disconnect it or this cutover is not one send.
3. Stop the **deployed** scheduler's 6:45 AM dispatch and its 7:15 AM health-check dispatch. Editing `wrangler.jsonc` in git does nothing until that worker is deployed. Confirm with the next morning's tick, or by a tail, that `parkio-daily.yml` was not dispatched.
4. Remove the `schedule:` block (`0 11 * * *`) from `parkio-daily.yml` in a cutover pull request and merge it to `main`. GitHub only schedules the default branch. Then cancel any queued or in-progress "Parkio Daily" run, so a cron that already slipped (the 3:59 PM case) cannot still start.
5. Leave `workflow_dispatch` on `parkio-daily.yml` for rollback. Do not dispatch it on a cutover morning.
6. No `production-release-*` tag from that evening until the new issue is either live or the day is an intentional skip. A tag deploys every Daily JSON in the commit. The feed will email today and yesterday if those items were not already live. The standing 6:30–7:30 AM ban is not enough on cutover day, because a tag at 9:00 AM can still add a second date.
7. Only then set the repository variable `PARKIO_DAILY_NEW_PIPELINE` to `enabled`.
8. First send: dispatch **Parkio Daily checked copy** on `main` with `publish` true, for that day's date, once the checker's branch exists. Watch one issue, one guid, one Buttondown mail.
9. After that send looks right, deploy the scheduler onto the new workflow at 7:30 ET (`30 11 * * *` and `30 12 * * *`), with the dispatch body setting `publish` to true, and move the health check to 8:00 ET (`0 12 * * *` and `0 13 * * *`). The current dispatch body cannot set the input. Until that deploy, the variable alone does not create a schedule.

Parkio Research (`0 7 * * 1-5`) stays as it is.

**Rollback**

- Set `PARKIO_DAILY_NEW_PIPELINE` to anything other than `enabled`, or delete it. The commit job will not run.
- Do not dispatch the new workflow with `publish` true.
- Put the `0 11 * * *` cron back on `parkio-daily.yml` and redeploy the scheduler at 6:45 / 7:15, pointing `GITHUB_WORKFLOW_FILE` at `parkio-daily.yml` again.
- If today's issue already went out, do not run the old generator the same day. The file exists, so the old job would try to publish that same guid. Resume the old path the next morning.
- This workflow has no cron. Rollback of the trigger is "stop dispatching it" plus restoring the old triggers. Reverting this pull request is not required to stop a send.

## 3. Checked-copy format and validation

The checked copy is the Drive draft **after** cuts, not a new frontmatter schema. Drive's Markdown export is accepted: backslash-escaped periods and colons (`1\.`, `https\://`) and trailing double-spaces. A cleaned copy is accepted too.

```
Parkio Daily, Saturday, November 28, 2026

Jollywood Nights and the EPCOT festival lead a holiday Saturday.

1. Today's Walt Disney World hours
Magic Kingdom is open 9 AM to 11 PM, EPCOT 9 AM to 9 PM, Disney's Hollywood Studios 9 AM to 7 PM, and Disney's Animal Kingdom 8 AM to 6 PM.
Source: https://www.themeparks.wiki

2. EPCOT Festival of the Holidays
The festival is open at EPCOT through December 30.
Source: https://disneyparksblog.com/disney-experiences/festival-of-the-holidays/
```

Rules for the markdown:

- First non-empty line is `Parkio Daily, Weekday, Month D, YYYY`. The weekday must be the real weekday of that calendar date. February 31 fails. The date must equal the branch date.
- One unnumbered lede. It must not contain a line that starts a numbered story.
- Stories numbered `1..N` with no gaps. After a cut, renumber. A hole is a refusal.
- Each story is a headline line, one or more body lines, and a final `Source:` URL. Empty body or missing Source fails.
- Cut stories are absent. They live only in the log.

The log is `content/daily-checked/parkio-daily-YYYY-MM-DD.factcheck.json` on the same commit:

```json
{
  "date": "2026-11-28",
  "draftTitle": "Parkio Daily 2026-11-28",
  "checkedAt": "2026-11-28T12:10:00-05:00",
  "checker": "grok",
  "lede": {
    "verdict": "pass",
    "sourceUrl": "https://disneyparksblog.com/disney-experiences/festival-of-the-holidays/",
    "sentencesCut": [],
    "note": "The lede only names the festival story, which passed."
  },
  "stories": [
    {
      "headline": "Today's Walt Disney World hours",
      "verdict": "pass",
      "sourceUrl": "https://www.themeparks.wiki",
      "sentencesCut": ["Early Entry starts 30 minutes before opening."],
      "note": "Hours match ThemeParks.wiki. The Early Entry sentence was not on that page, so it was cut."
    },
    {
      "headline": "Unconfirmed parade rumor",
      "verdict": "cut",
      "sourceUrl": "https://www.laughingplace.com/w/news/unconfirmed-parade/",
      "sentencesCut": [],
      "note": "The core claim is not on an official or primary page."
    }
  ]
}
```

Validation (`scripts/parkio-daily/ingestCheckedDaily.mjs`), all required, or the process exits 1 and writes nothing:

| Rule | Refusal |
| --- | --- |
| Log file or markdown missing, or the branch missing | Yes. This is the missing-doc case. |
| Log is not JSON, `checker` is not `grok`, `draftTitle` is not `Parkio Daily YYYY-MM-DD` | Yes |
| `checkedAt` is not on the issue date in America/New_York | Yes |
| Title date, log date, and `--date` disagree | Yes |
| Any log entry (lede, pass, or cut) lacks an http(s) source URL or a note | Yes |
| A `pass` URL's host is not official or primary | Yes. The story is not quietly downgraded. |
| Lede verdict is not `pass`, or its URL is not also a passing story's URL | Yes |
| A passing headline is missing from the copy, or a copy headline has no passing log entry | Yes |
| A `cut` headline is still in the copy | Yes |
| A `sentencesCut` string is still in the lede or any surviving story | Yes |
| Passing stories &lt; 4 | Yes |
| `content/guide/daily/parkio-daily-YYYY-MM-DD.json` or the social file already exists | Yes. No overwrite, so a day the old path already wrote is not replaced after the email. |

Official or primary hosts (the host itself or a subdomain): `disneyparksblog.com`, `disney.go.com`, `disneyexperiences.com`, `thewaltdisneycompany.com`, `d23.com`, `news.disney.com`, `disneyworld.com`, `disneyland.com`, `disneyparks.com`, `themeparks.wiki`.

`themeparks.wiki` is included because the current checker uses it for hours and schedules, and the Nov 28 draft cites it for park hours. Fan sites are not on the list, including Laughing Place, WDWNT, AllEars, Disney Food Blog, Disney Tourist Blog, and Inside the Magic. A cut may cite the fan URL that failed. A pass may not.

`www` and a trailing slash do not make two URLs different. Userinfo in the URL is rejected.

The JSON handed to the site is the existing DailyPost shape: the Drive title line as `title`, `slug` `parkio-daily-YYYY-MM-DD`, `date`, the lede as `teaser` (truncated at 220 characters, same cap as `build.mjs`), first surviving story in `bignews`, the rest in `topstories`, `source` copied from the passing URL. No `rightNow` block. No invented "what this means" line. `meta.pipeline` is `checked-draft`. `meta.generatedAt` is `checkedAt`, not the deploy clock, so a re-run does not churn the file. `social.mjs` then builds the social draft from that JSON. Guid, link, and pubDate stay on the slug and the date, as in the feed route. This script does not edit `app/feed.xml/route.ts`.

## This pull request

`.github/workflows/parkio-daily-checked.yml` is `workflow_dispatch` only (lines 18–19). There is no `schedule` and no `push`.

The commit job runs only when all three are true (lines 86–89), and the step repeats the check before it writes:

- `github.ref == 'refs/heads/main'`
- input `publish` is `true` (default `false`, line 24)
- repository variable `PARKIO_DAILY_NEW_PIPELINE` is `enabled`

That variable is not created here. A merge, and a casual dispatch, validate at most. They do not commit and they do not call `parkio-daily-publish.yml`.

`parkio-daily.yml` line 19 is still `cron: "0 11 * * *"`. The scheduler files are untouched, so the deployed 6:45 AM dispatch keeps running after this merges. That is deliberate.

## Open questions for Tom

1. Share **Parkio Daily drafts** with the checker's Google identity. It is unshared today. Which identity?
2. Does `main` block a GitHub App from pushing, while still letting GitHub Actions push? The checker should not be able to push `main`.
3. Is n8n workflow `XWPcRzW8r2chhoRt` actually off?
4. Who can deploy `parkio-daily-scheduler`, and is that the worker that fired the Nov 24 6:46 AM dispatch? Cutover has to change the deployed crons, not only the git file.
5. Is Cloudflare Pages still building `main`? `workers-preview.yml` lines 5–6 say yes. The Daily RCA says a push alone does not refresh parkio.info.
6. Buttondown: the one observed send was 7:20 AM ET on Nov 13, and the poll interval is unknown. A 7:30 publish misses a 7:20 poll and waits for the next one. Is 7:30 still the right clock?
7. Is the host list right, in particular `themeparks.wiki` for hours, and the exclusion of Disney Food Blog and the other fan sites? Today's live Nov 28 issue cites Disney Food Blog. Under this rule that story does not pass unless an official page confirms it.
8. First send: one manual dispatch with `publish` true, then the scheduler deploy the next day? That is the order in section 2e unless you want the scheduler armed the same night.
9. Close PR #52 without merging once the old build job is no longer the sender?
