# Parkio Daily — new pipeline

Status: design, plus the repo-side gate in this pull request. **Not cut over.** Merging does not publish an issue, does not change `parkio-daily.yml`'s `0 11 * * *` schedule, does not change the scheduler worker, and does not set or rotate any secret or repository variable.

The first new send waits for Tom's yes, after the old generators are off. Until then the live send is the existing one: Claude inside `build.mjs`, committed by `parkio-daily-bot`, deployed by `parkio-daily-publish.yml`, emailed by Buttondown from the site RSS.

## Target

1. By **6:10 AM ET**, Claude (outside this repo) saves a Google Doc titled `Parkio Daily YYYY-MM-DD` in the Drive folder **Parkio Daily drafts**. Tom set that deadline. The only observed write was 2026-11-28 at 6:25 AM ET, which is a historical time, not the deadline. A standing note that the doc lands "before 7 AM" is later than the 6:50 publish. See the timing flag in `docs/PARKIO-DAILY-CUTOVER.md`.
2. A scheduled Grok routine on the Parkio (marketing) Chief of Staff bot fact-checks every story. It starts at about 6:10 AM ET, reads that Drive doc, and pushes `daily-checked/YYYY-MM-DD` by 6:45 AM ET. This repo does not create a Drive share. A sentence it cannot confirm is removed. A story whose core it cannot confirm is removed. It keeps a log entry per story with the source URL, the tier (`official`, `primary`, or `secondary`), and `pass` or `cut`. The procedure is `docs/PARKIO-DAILY-CHECKER-RUNBOOK.md`. Failures are reported to the Parkio Engineering Chief of Staff. The bot pushes nothing when a check fails.
3. At **6:50 AM ET** the checked copy is turned into the Daily JSON this site already renders, committed, and published to parkio.info. Buttondown emails from `https://parkio.info/feed.xml`. That is the only send.
4. If the branch is missing at 6:50, or fewer than **4** official or primary stories pass, nothing publishes.

## Threshold: 4 passing stories

The Drive doc may still arrive as about 10 numbered stories. The checked copy the bot commits is the Nov 20 shape in the runbook, not that numbered list. The old writer target is 6–10, and the old hold (in shadow today) stops an issue when 3 or more items are cut (`docs/PARKIO-DAILY-ACCURACY.md`, `scripts/parkio-daily/verify.mjs` lines 23–24). Three remaining stories is already the size that rule treats as too damaged to send.

Four is the floor for the new path:

- A quiet day can honestly confirm four official stories. Requiring six would skip those days or push the checker to keep thin ones. The accuracy change stopped telling the writer to fill.
- Three or fewer is a stub. Buttondown would still email it, because any new feed item sends.
- Zero is the missing-doc case. The 6:50 job finds no `daily-checked/YYYY-MM-DD` branch and exits before a commit. That is the same outcome as being under the floor: no file, no deploy, no email.

**Fan-site rules, kept.** Tom kept them as they are. A fan-site URL may pass only when the story text labels it as reporting (`reports`, `reported`, or `according to`). An unlabeled fan-site claim fails the issue. Those passes do **not** count toward the 4. The lead is the first Breaking news story (else the first Big news story, else the first Top story). It may not be secondary-only. The lede's source has to be official or primary. Both switches stay `SECONDARY_COUNTS_TOWARD_MINIMUM = false` and `LEAD_MAY_BE_SECONDARY = false` in `ingestCheckedDaily.mjs`.

The lede has to pass as well, on a source URL that also belongs to one of the passing stories. The lede is the RSS description.

## 1. Inventory

Every path below can create a Daily, publish one, or is close enough that cutover has to account for it. Line numbers are on `main` at the time of this plan. Off-repo behavior is from the 2026-11-28 read-only notes (scheduler runs, the late cron, the Drive draft, Buttondown). Where a live system was not confirmed, it says so.

### Creates and can publish — still live

| Path | Where | What it does |
| --- | --- | --- |
| Scheduler dispatch at 6:45 AM ET | Repo source: `workers/parkio-daily-scheduler/wrangler.jsonc` lines 19–20 (`45 10 * * *`, `45 11 * * *`) and lines 55–60 (`GITHUB_WORKFLOW_FILE` `parkio-daily.yml`, `TARGET_HOUR_ET` 6, `TARGET_MINUTE_ET` 45). `src/index.ts` lines 33–39, 63–64, and 143–150. `src/githubDispatch.ts` lines 52–65 posts `workflow_dispatch` with `{ ref }` only. | **Running outside the repo.** Nov 24 run 45387174880 started 6:46 AM ET as `workflow_dispatch` by the scheduler. Nov 15 run 43710478153 ran 6:45–6:51 AM ET. This is the external 6:45 AM generation. Stopping it means a worker deploy, not an edit to this file alone. |
| GitHub cron `0 11 * * *` | `.github/workflows/parkio-daily.yml` lines 15–19 | Same generate-and-publish workflow. The cron is written as 11:00 UTC (6:00 AM EST / 7:00 AM EDT), but the runs on Nov 24–27 actually started around **3 PM ET**. Treat it as an afternoon fallback, not a morning send. This pull request does not change this cron. |
| Manual `workflow_dispatch` of `parkio-daily.yml` | `.github/workflows/parkio-daily.yml` line 23 | Same path. Nov 22 run 45025886020 was Tom, 8:08 AM ET. |
| Generation | `scripts/parkio-daily/build.mjs` lines 141–176 (skip if today's JSON already exists) and line 264 (write `content/guide/daily/{slug}.json`). Called from `parkio-daily.yml` lines 78–82. | One Claude call. This is a second Claude, separate from the 6:10 AM Google Doc. |
| In-repo fact-check, not blocking | `scripts/parkio-daily/verify.mjs` lines 23–30 and 541–545. `parkio-daily.yml` lines 96–110 sets `PARKIO_FACTCHECK_MODE: shadow`. Enforce would rewrite the file at line 630 and can exit 1. | Shadow reports only. It does not stop today's send. |
| Social draft | `scripts/parkio-daily/social.mjs` lines 292–321, called from `parkio-daily.yml` lines 112–116. | Not a publisher. The file it writes is on the publish allowlist, so it rides the commit. |
| Commit to `main` | `parkio-daily.yml` lines 118–163. Author `parkio-daily-bot`. If nothing new was generated, lines 125–142 still offer the existing commit to publish. | A `GITHUB_TOKEN` push does not start other workflows (`parkio-daily.yml` lines 167–174). |
| Publish | `parkio-daily.yml` lines 190–234 call `.github/workflows/parkio-daily-publish.yml`. That file is `workflow_call` only (lines 27–28), `environment: daily-publish` (line 153), allowlist check at line 270, production deploy at lines 497–532. | No human approval. The environment is restricted to `main`. Buttondown is not called here. The new Worker deploy refreshes `/feed.xml`, and Buttondown polls that. |

### Can publish, does not generate

| Path | Where | What it does |
| --- | --- | --- |
| Tagged production release | `.github/workflows/workers-production.yml` lines 36–38 (`production-release-*`), line 52 (`workflow_dispatch`), lines 39–51 (`workflow_call`). Nothing in `.github/workflows` calls it today. The comment at lines 8–12 is stale. `docs/PRODUCTION-DEPLOYMENT-PLAN.md` lines 827–838 shows the old call and is not what `parkio-daily.yml` does. | Deploys the whole tree of the tagged commit, including Daily JSON already on that commit. The feed then includes today and yesterday (`app/feed.xml/route.ts` lines 33–42 and 220–226). A tag can add a feed item Buttondown has not sent. It does not write a new issue. Standing rule: no tag between 6:30 and 7:30 AM ET. |
| Buttondown RSS | Not in the repo. `docs/AUTOMATION.md` lines 359–369. Feed: `app/feed.xml/route.ts` lines 147–206. | The only email. One observed send: Nov 13 at 7:20 AM ET. Poll interval is unconfirmed. Dedup is by guid. |
| Health check | `.github/workflows/parkio-daily-health-check.yml` lines 28–29 (`workflow_dispatch` only) and lines 60–82. Scheduler crons `15 11 * * *` and `15 12 * * *` (`wrangler.jsonc` lines 19–20, target 7:15 at lines 59–60). | Does not create or publish. Fails if today's article is not live. Observed Nov 22 at 7:15 AM ET (run 45018895404). The new clock keeps 7:15, which is 25 minutes after a 6:50 publish. |

### Repo artifacts that are not a confirmed live send

| Path | Where | What it does |
| --- | --- | --- |
| n8n export | `n8n/parkio-daily.json` lines 6–24 (cron `0 6 * * *`, note says 6:00 AM Eastern). Lines 417 and 454–498 PUT `content/guide/daily/{slug}.json` to `main` through the GitHub contents API. `docs/AUTOMATION.md` lines 12–16 and 546–551 still name `https://parkio.app.n8n.cloud/workflow/XWPcRzW8r2chhoRt`. | **No live n8n job was confirmed** on 2026-11-28. Treat the file as a rollback artifact until Tom confirms the Active toggle is off. There is no `repository_dispatch` and no webhook in this repo. |
| Preview workflow | `.github/workflows/workers-preview.yml` lines 13–17. Lines 5–6 still say parkio.info is served by Cloudflare Pages. | Preview worker only. The Oct 2 / Oct 6 note in `parkio-daily.yml` lines 167–174 is the evidence that a push to `main` by itself does not refresh the public site. Confirm Pages is not still auto-deploying `main` before cutover, because that comment and the RCA disagree. |
| Parkio Research | Not in the repo. Weekday cron `0 7 * * 1-5`, about 7:00 AM ET. | Research brief to Chief of Staff. It does not commit, dispatch, or email. Do not turn it off for this cutover. |
| PR #52 | Branch `cursor/daily-factcheck-gate-3c3f`, not on `main`. | Not a live path. See section 2d. |

### Feed identity (do not change)

`app/feed.xml/route.ts` line 148 sets the link to `https://parkio.info/guide/${post.slug}`. Lines 198–206 set `<guid>` to that same URL with `isPermaLink="true"`, and `<pubDate>` to `` `${post.date}T10:00:00Z` ``. The 6:50 publish must keep producing `slug` `parkio-daily-YYYY-MM-DD` and `date` `YYYY-MM-DD`. It must not add a second pubDate. Buttondown's one-send-per-issue rule depends on that guid staying stable if the same day is deployed twice.

## 2. Design

### (a) Who fact-checks

**The Grok bot, outside this repo, fact-checks. It commits the checked copy and the log. It does not publish.**

The repo then refuses a copy whose log is missing, whose stories lack a source URL, whose passing URLs are not official or primary, or whose passing count is under 4. Code in `scripts/parkio-daily/ingestCheckedDaily.mjs` decides. The bot does not get a vote at deploy time.

| Option | Why it is or isn't the recommendation |
| --- | --- |
| **The marketing Chief of Staff bot commits the checked markdown and the log to `daily-checked/YYYY-MM-DD`.** The 6:50 AM workflow on `main` validates that commit and writes the JSON. | **This is the checker.** The bot never holds Cloudflare credentials and never calls `parkio-daily-publish.yml`. A bad log cannot ship, because the validator runs in Actions on `main` before the publish commit exists. The branch is not merged, so a mistaken extra file on it never lands on `main`. |
| Bot writes the Daily JSON to `main` as `parkio-daily-bot`. | The allowlist would treat that commit as authorized. The log would not be enforced by a separate step. A checker bug would be indistinguishable from the old generator. |
| Bot commits the checked files straight to `main`. | Those paths fail `validatePublishCandidate.mjs` (wrong paths, and the checker identity is not `parkio-daily-bot`), so something on `main` would still have to make a second commit. Giving the bot push access to `main` also lets it change workflows. The date branch avoids that if `main` blocks the app. |
| A GitHub Action reads Drive and fact-checks. | Puts a Drive credential and a model key next to the publish job. The fact-check is the bot's job, outside this repo. |
| Tom merges a pull request each morning. | Misses 6:50. |
| Reuse PR #52's `factcheck.mjs` as the checker. | It gates the old Claude JSON. It does not read the Google Doc. See 2d. |

### (b) How the checked copy reaches the repo, and what publishes it

**Publish runs at 6:50 AM ET, by dispatching the new workflow on `main`. It does not run on push.** The two UTC crons and the Eastern guard are in `docs/PARKIO-DAILY-CUTOVER.md`. This pull request does not add them to a workflow file.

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

- The cutoff is a time. No branch by 6:45 AM ET means the 6:50 job fails and writes nothing, including a doc that shows up at 6:55. A push trigger would publish whenever the bot finished.
- The only observed doc was created at 6:25 AM ET. That is a historical time. The deadline is 6:10, the checker starts at about 6:10, and the push is due by 6:45. Publishing on the bot's push could send before that push deadline or at 4:00 PM. `--write` only succeeds from 6:50 AM ET up to 7:00 AM ET.
- The `0 11 * * *` cron is an afternoon fallback: the Nov 24–27 runs started around 3 PM ET, including 3:59 PM on Nov 24, not at 6:00 AM. A push trigger living next to that cron is how a day gets two runs. This workflow has neither a push trigger nor a cron.
- On `main` today, `githubDispatch.ts` sends `{ ref }` and no inputs. [PR #58](https://github.com/tsomers13-ops/Parkio-Website/pull/58) changes that body to `{ "ref": "main", "inputs": { "publish": "true" } }`. The value is the string `"true"`, not a JSON boolean. The workflow accepts both: `format('{0}', inputs.publish) == 'true'`. A boolean `true` and the string `"true"` pass. `false`, `"false"`, and a missing input do not. The shell step still requires the exact string `true`.

The 6:50 schedule is **not** in this pull request. Cutover adds it on the scheduler. Do not add a GitHub `schedule:` on the new workflow. The 11:00 UTC cron is the unreliable clock this design is leaving.

### (c) Access

No new secret is added to GitHub Actions or to the `daily-publish` environment by this pull request. Names below are placeholders for credentials that live with the bot or, later, in the scheduler. They must not be pasted into the repo, into logs, or into a pull request.

| Piece | Access | Placeholder | Not granted |
| --- | --- | --- | --- |
| Claude, writing the Doc | Already writing into Tom's Drive. Folder is unshared (`shared: false`). No repo change. | none in this repo | Repo write, Cloudflare |
| Checker, Drive | The Parkio (marketing) Chief of Staff bot reads the Claude doc. This repo does not create a Drive share and does not store a Drive secret. | none | Drive write |
| Checker, GitHub | **GitHub App** on this repo only. Contents: Read and write. Metadata: Read. After the `protect-main` ruleset in the cutover doc, the app is not on the bypass list, so it cannot push `main`. A fine-grained PAT on Tom's user is wider, because Tom is on that bypass list and the PAT could push `main`. The private key is `PARKIO_CHECKER_APP_KEY_B64` in the marketing bot's secret store. The App ID and installation ID are `PARKIO_CHECKER_APP_ID` and `PARKIO_CHECKER_APP_INSTALLATION_ID` on that bot. They are not secrets and are not assigned until Tom creates the app. | Those three names, set on the bot. Never into chat or the repo. | Actions, Administration, Secrets, Workflows, Pull requests, Cloudflare |
| New workflow | `GITHUB_TOKEN` contents: read on the check job, contents: write on the commit and publish jobs. Publish forwards the three secrets `parkio-daily-publish.yml` already declares: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `NEXT_PUBLIC_CARTO_API_KEY`. They resolve from `daily-publish` when that job runs. | existing names, unchanged | `ANTHROPIC_API_KEY`, `YOUTUBE_API_KEY`, Drive |
| Scheduler, at cutover | Same token it has now: Actions Read and write on this repo. [PR #58](https://github.com/tsomers13-ops/Parkio-Website/pull/58) sends `inputs.publish` as the string `"true"`. Do not redeploy the scheduler between merging #58 and the cutover evening. | existing `GITHUB_DISPATCH_TOKEN` on the worker | Contents, secrets, Cloudflare on the production worker |

### (d) PR #52

**Replace it. Do not merge it, and do not fold the ledger into this gate.**

PR #52 (`cursor/daily-factcheck-gate-3c3f`, head `76b3adeebab7d056939bda7b1ad29f6f1f679643`, draft, not on `main`) adds `scripts/parkio-daily/factcheck.mjs`, `pageDate.mjs`, `releaseInputs.mjs`, and `data/parkio-daily/{factcheck-config,facts,attraction-status}.json`. `factcheck.mjs` runs inside the **old** build job, after `build.mjs` has written today's JSON and before social and commit. It does not run in `parkio-daily-publish.yml`. Every check blocks; there is no warn mode. `factcheck-config.json` keeps date checks in `report` until a planned flip to `block` on 2026-12-09. Unverifiable findings (403, timeout, no date) do not hold the issue. New facts arrive by a pull request Tom merges.

That is a gate on the Claude-in-repo JSON, against a ledger and against live fetches from Actions. The new fact-check is the Grok bot, against the Google Doc, before any JSON exists. Folding #52 in would run a second rule set on copy that was already cut: report-only dates until December 9, fan-site facts worded as "reported", and a hold that does not match the 4-story floor. The two gates would disagree.

What this plan keeps from that work is the weekday lesson. The Nov 25 issue shipped the wrong weekday. `ingestCheckedDaily.mjs` refuses a title whose weekday does not match the calendar date. It does not import the facts ledger, the attraction-status file, or `factcheck.mjs`.

Close #52 without merging at cutover, when the old build job is no longer the sender. Leave it open until then so the shadow comparison on `main` is undisturbed.

### (e) Cutover and rollback

Readers get two issues in a day if two different dates become newly eligible in the feed window (today and yesterday), or if two pipelines write two slugs. They do not get two emails for one slug as long as guid, link, and pubDate stay on `parkio-daily-YYYY-MM-DD` and `date` at 10:00 UTC. Both pipelines would share that slug. The failure mode to prevent is the old path writing a Claude issue at 6:45 (or at 3:59 PM) and the new path either overwriting it after the email went out, or skipping while the Claude issue is the one that sent. This pull request's writer refuses to overwrite an existing Daily JSON or social file.

The ordered steps, who clicks, and the rollback for each one are in `docs/PARKIO-DAILY-CUTOVER.md`. Tom's answers are recorded there: publish at 6:50 AM ET with no supervised first send, n8n is already off, and PR #52 is closed unmerged at cutover. None of those steps are in this pull request.

Parkio Research (`0 7 * * 1-5`) stays as it is.

**Rollback**

- Set `PARKIO_DAILY_NEW_PIPELINE` to anything other than `enabled`, or delete it. The commit job will not run.
- Do not dispatch the new workflow with `publish` true.
- Put the `0 11 * * *` cron back on `parkio-daily.yml`. That schedule has been starting around 3 PM ET, so it is an afternoon fallback, not a 6 AM send. Redeploy the scheduler at 6:45 / 7:15 from commit `ec854b8`, pointing `GITHUB_WORKFLOW_FILE` at `parkio-daily.yml`. `wrangler rollback` does not restore crons.
- If today's issue already went out, do not run the old generator the same day. The file exists, so the old job would try to publish that same guid. Resume the old path the next morning.
- This workflow has no cron. Rollback of the trigger is "stop dispatching it" plus restoring the old triggers. Reverting this pull request is not required to stop a send.

## 3. Checked-copy format and validation

The checked copy is the Nov 20 shape, after cuts. The full rules and the example are in `docs/PARKIO-DAILY-CHECKER-RUNBOOK.md`. Drive's Markdown export is accepted: backslash-escaped hashes and colons (`\#\#`, `https\://`) and trailing double-spaces. A cleaned copy is accepted too.

The title is `Parkio Daily for Month D, YYYY`, with no weekday. Then one teaser paragraph. Then `## Best rides right now` (exactly three picks), `## Breaking news`, `## Big news`, optional `## Top stories`, optional `## ICYMI`, and `## Spotlight`. Breaking news, Big news, Top stories, and Spotlight stories have a `###` headline, a body, `What this means for your day`, a category, and a `Source:` line. ICYMI has no tip. A comma date title, a weekday in the title, a `Parkio Daily:` headline, numbered stories, and a Big news / Top stories / ICYMI copy with no rides, Breaking news, or Spotlight all fail.

Tips and ride reasons may be opinion. The page labels ride picks `Our pick` and tips `Parkio tip`. The email uses `Our pick:` and `What to do (Parkio tip):`. A date, price, clock time, closure or opening word, or wait-time number inside a tip or ride reason must appear in the confirmed story text. App-feature words (`Parkio`, `the app`, `download`) fail in the checked copy. The `Parkio for iPhone` footer is the page template. Cut stories are absent from the markdown and live only in the log.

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
    "sourceTier": "official",
    "sentencesCut": [],
    "note": "The lede only names the festival story, which passed."
  },
  "stories": [
    {
      "headline": "Today's Walt Disney World hours",
      "verdict": "pass",
      "sourceUrl": "https://www.themeparks.wiki",
      "sourceTier": "primary",
      "sentencesCut": ["Early Entry starts 30 minutes before opening."],
      "note": "Hours match ThemeParks.wiki. The Early Entry sentence was not on that page, so it was cut."
    },
    {
      "headline": "Unconfirmed parade rumor",
      "verdict": "cut",
      "sourceUrl": "https://www.laughingplace.com/w/news/unconfirmed-parade/",
      "sourceTier": "secondary",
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
| A `pass` or `cut` entry has no `sourceTier`, or the tier does not match the URL | Yes |
| A secondary `pass` whose text does not say `reports`, `reported`, or `according to` | Yes. The claim is unlabeled. |
| The lead story, or the lede, is secondary-only | Yes. `LEAD_MAY_BE_SECONDARY` stays false. |
| Lede verdict is not `pass`, or its URL is not also a passing story's URL | Yes |
| A passing headline is missing from the copy, or a copy headline has no passing log entry | Yes |
| A `cut` headline is still in the copy | Yes |
| A `sentencesCut` string is still in the lede or any surviving story | Yes |
| Official or primary passes &lt; 4 | Yes. Labeled secondary stories do not count. `SECONDARY_COUNTS_TOWARD_MINIMUM` stays false. |
| `--write` outside 6:50–7:00 AM ET, or a checker timestamp or commit after 6:45 AM ET | Yes. `--check` does not apply this clock, so the evening validate job can run at night. |
| `content/guide/daily/parkio-daily-YYYY-MM-DD.json` or the social file already exists | Yes. No overwrite, so a day the old path already wrote is not replaced after the email. |

Official or primary hosts (the host itself or a subdomain): `disneyparksblog.com`, `disney.go.com`, `disneyexperiences.com`, `thewaltdisneycompany.com`, `d23.com`, `news.disney.com`, `disneyworld.com`, `disneyland.com`, `disneyparks.com`, `themeparks.wiki`.

`themeparks.wiki` is `primary` (hours and schedules). Disney hosts above are `official`. Fan sites are `secondary`: `wdwnt.com`, `allears.net`, `disneyfoodblog.com`, `disneytouristblog.com`, `laughingplace.com`, `insidethemagic.net`, `blogmickey.com`. A secondary pass has to be labeled in the story text. Anything else fails.

`www` and a trailing slash do not make two URLs different. Userinfo in the URL is rejected.

The JSON handed to the site is the existing DailyPost shape: the title as `title`, `slug` `parkio-daily-YYYY-MM-DD`, `date`, the teaser (truncated at 220 characters, same cap as `build.mjs`), `rightNow` with the three picks, and the stories in their sections with `source` and `parkioInsight`. `meta.pipeline` is `checked-draft`. `meta.generatedAt` is `checkedAt`, not the deploy clock, so a re-run does not churn the file. `social.mjs` then builds the social draft from that JSON. Guid, link, and pubDate stay on the slug and the date, as in the feed route.

## Email parity

The guide H1 is `post.title` (`Parkio Daily for Month D, YYYY`). The RSS `<title>` is `post.emailTitle` (`Parkio Daily: …`), which is what Buttondown uses as the subject. The tip label in the item is `What to do (Parkio tip):` (`RSS_TIP_LABEL`). The page still says `Our pick` and `Parkio tip`. Ride picks, when the issue has them, use the Nov 27 production list and are labeled `Our pick:` (`RSS_PICK_LABEL`). A story about one theme park gets that park's waits link. A story with no park gets no waits link. The item footer and the channel description stay `6 AM ET`, the production strings. `pubDate` stays `date` at 10:00 UTC so the guid does not move.

Tom's 3:46 PM ET decision is to match the Nov 20 issue. The 3:53 PM ET decision allows opinion-style tips and ride picks when they are labeled, and fact-checks only the factual claims inside them.

## This pull request

`.github/workflows/parkio-daily-checked.yml` is `workflow_dispatch` only. There is no `schedule` and no `push`. `--write` refuses anything outside 6:50–7:00 AM ET, and the workflow does not pass a fake clock. `.github/workflows/parkio-daily-checked-validate.yml` is the evening-before check: `workflow_dispatch` only, no deploy.

The commit job runs only when all three are true (lines 86–89), and the step repeats the check before it writes:

- `github.ref == 'refs/heads/main'`
- input `publish` is `true` (default `false`, line 24)
- repository variable `PARKIO_DAILY_NEW_PIPELINE` is `enabled`

That variable is not created here. A merge, and a casual dispatch, validate at most. They do not commit and they do not call `parkio-daily-publish.yml`.

`parkio-daily.yml` line 19 is still `cron: "0 11 * * *"`. The scheduler files are untouched, so the deployed 6:45 AM dispatch keeps running after this merges. That is deliberate.

## Tom's answers, recorded here

These are design answers. They are not a go-ahead to cut over.

1. Publish at 6:50 AM ET. The crons and the guard are in `docs/PARKIO-DAILY-CUTOVER.md`.
2. Fan sites stay as they are. A fan site may pass when the copy labels it as secondary reporting. Unlabeled fan-site claims fail. Secondary stories do not count toward the 4, and the lead may not be secondary-only. `SECONDARY_COUNTS_TOWARD_MINIMUM` and `LEAD_MAY_BE_SECONDARY` stay false.
3. The checker is a scheduled Grok routine on the Parkio (marketing) Chief of Staff bot. It reads the Drive doc at about 6:10 AM ET and pushes `daily-checked/YYYY-MM-DD` by 6:45 AM ET. The GitHub App key stays in that bot's secret store. Failures go to the Parkio Engineering Chief of Staff, and the bot pushes nothing.
4. The n8n Parkio Daily workflow is off. No cutover step.
5. No supervised first send. The evening before arms the 6:50 schedule. The evening validate workflow is dispatch-only and does not deploy.
6. Close PR #52 unmerged at cutover. This pull request does not close it.
7. Match the Nov 20 issue: title `Parkio Daily for Month D, YYYY`, three Best rides right now picks, Breaking news, Big news, and Spotlight, with `What this means for your day` on those stories. Tips and ride picks may be opinion and are labeled `Our pick` and `Parkio tip`. Factual claims inside them must be in the confirmed copy.
8. The Drive doc is due by 6:10 AM ET. The checker starts at about 6:10.
9. Checker GitHub access is a GitHub App limited to this repository.

Still open, and not blocking the design: Buttondown's poll interval was observed once at 7:20 AM ET on Nov 13. A 6:50 publish is before that observation. Whether Pages' production branch is still connected is answered from GitHub checks in the 2026-11-28 read-only note: pushes to `main` did not get a Pages check, and the live site is the OpenNext Worker.
