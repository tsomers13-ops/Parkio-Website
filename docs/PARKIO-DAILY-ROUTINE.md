# Parkio Daily from the morning routine (no API cost)

The goal: Parkio Daily costs nothing per day on the Anthropic API. The
issue is written and fact-checked by Tom's scheduled Claude routine,
which runs on his Claude plan, and the existing GitHub workflow only
packages and publishes it.

## How a day runs

1. **5:45 AM ET, the routine.** It researches the last 24 hours of
   Disney parks news, writes the issue in the site's JSON format (below),
   fact-checks every date, price, opening, closing and ride status against
   Disney's own pages in the same run, and pushes one file to a `claude/`
   branch:
   `drafts/parkio-daily/parkio-daily-YYYY-MM-DD.json`.
   It never pushes to `main`, never opens a pull request and never merges.
2. **6:45 AM ET, the workflow** (`parkio-daily.yml`, dispatched by the
   scheduler Worker as today).
   - *Fetch today's routine draft* looks at the `claude/` branches, takes
     the newest commit that has today's file, and copies only that file to
     the runner's temp folder. Nothing else from the branch is used. If no
     branch has it, the step reads it straight from Google Drive (below).
   - *Build* (`build.mjs`) checks the draft strictly: today's slug and
     date, at least 3 stories, at least one in `bignews`, an https source
     on every story, valid insight categories. A good draft skips the RSS
     fetches and the Claude call. YouTube's top 10 is still ranked here
     (YouTube Data API, free quota) and each video gets a plain one-line
     summary. The same `buildPost` repairs as the API path run on it.
   - *Fact-check* (`verify.mjs`, API) is skipped for a routine draft.
   - *Commit* and *Publish* are unchanged: the commit is still made by
     `parkio-daily-bot` with only the two allowlisted files, so
     `composeValidatedHistory.mjs` accepts it exactly as before.
3. Buttondown picks the issue up from `/feed.xml` as today.

## The switch: `PARKIO_DAILY_API_FALLBACK`

A repository variable (Settings, Secrets and variables, Actions,
Variables).

| Value | No usable draft that morning |
| --- | --- |
| unset or `on` | The old API writer and fact-check run, as today. |
| `off` | The run stops at Build with a clear error. No issue that day, and no API call. |

With a good draft, the value doesn't matter: the draft is used.

A run before 6:40 AM ET with no draft writes nothing and publishes
nothing, whatever the setting: the routine may simply not have run yet.
The 6:45 AM run then writes the day. This guards against GitHub's backup
cron (`0 11 * * *`), which often fires hours late; on Dec 2, 2026 it fired
at 3:30 AM ET and the API writer published before the routine ran.

## Draft format

The same JSON the API writer returns (see `buildPrompt` in `build.mjs`).
Required: `title`, `slug` (`parkio-daily-YYYY-MM-DD`), `date`
(`YYYY-MM-DD`), `teaser` (160 characters or fewer), and `sections` with
`breaking` (0 to 2), `bignews` (1 to 3), `topstories` (2 to 5), `icymi`
(0 to 3) and `spotlight` (exactly 1). Each story:

```json
{
  "title": "…",
  "body": "2 to 4 sentences.",
  "parkSlug": "magic-kingdom",
  "source": { "label": "Disney Parks Blog", "url": "https://…" },
  "parkioInsight": { "category": "timing-advantage", "text": "…" }
}
```

`parkSlug` is optional and one of `magic-kingdom`, `epcot`,
`hollywood-studios`, `animal-kingdom`, `disneyland`,
`california-adventure`. `parkioInsight.category` is one of
`crowd-impact`, `timing-advantage`, `opportunity`, `avoid-risk`; ICYMI
stories have none. Leave out `videos` and `rightNow` (the workflow adds
the videos). An optional `meta.factCheck` string records what was
checked; it is kept on the post.

## Reading the draft from Google Drive (since Dec 2026)

Routine sessions can't push to this repository, so the routine uploads
the draft to the Drive folder **Parkio Daily drafts** as
`parkio-daily-YYYY-MM-DD.json` instead. Until Dec 3, 2026 another Claude
session copied it onto a `claude/` branch before 6:45; that hand-off
failed on Dec 3 and the API writer published instead.

Now the workflow reads Drive itself (`scripts/parkio-daily/fetchDriveDraft.mjs`):
it signs in as a read-only service account, searches that one folder for
today's file name (newest upload wins), downloads it, and hands it to
`build.mjs`, which checks it exactly like a branch draft. It never writes
to Drive and never fails the run; any problem is logged and the day falls
through to the `PARKIO_DAILY_API_FALLBACK` rules. A branch draft, if one
exists, still wins, so a draft pushed by hand overrides Drive.

One-time setup (free):

1. In Google Cloud (any project, Drive API enabled), create a service
   account with no roles and add a JSON key.
2. Share the **Parkio Daily drafts** folder with the service account's
   email as **Viewer**. The folder stays private.
3. Add the key's full JSON as the repository secret
   `PARKIO_DAILY_DRIVE_SA_JSON`.
4. Optional: repository variable `PARKIO_DAILY_DRIVE_FOLDER_ID` if the
   folder ever moves (the workflow has the current ID as its default).

Without the secret the Drive step is skipped and nothing else changes.

## What the routine needs

- The `tsomers13-ops/Parkio-Website` repository attached to the routine,
  so its session can push a `claude/` branch. The Claude GitHub App is
  already installed on `tsomers13-ops`.
- Its prompt changed to write the JSON above to the drafts path and push
  it, instead of the Google Doc. Finish well before 6:45 AM ET.

## Remaining costs

- Anthropic API: $0 once `PARKIO_DAILY_API_FALLBACK` is `off`.
- GitHub Actions: free (public repository).
- YouTube Data API: free quota; one run uses about 300 of 10,000 daily
  units.
- Claude routine: Tom's existing Claude plan, no per-call charge.
- Buttondown and Cloudflare: whatever plan each account is on; this
  change doesn't add to either.

## Switch-over order

1. Merge this change. Nothing changes yet: with no draft on a
   `claude/` branch, every run uses the API writer as before.
2. Attach the repository to the routine and update its prompt.
3. The next morning is the test: the routine pushes its draft at 5:45,
   and the 6:45 run should log `Writer: routine draft` and publish it.
   Check the site and the feed. If the draft is missing or refused, the
   API writer still publishes that day, so nothing is lost.
4. After one good published issue from a draft, set
   `PARKIO_DAILY_API_FALLBACK` to `off`.
5. After a week with no API calls, remove the `ANTHROPIC_API_KEY`
   repository secret, so nothing can call the API by accident.
