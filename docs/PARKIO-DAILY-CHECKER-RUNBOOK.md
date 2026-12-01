# Parkio Daily checker runbook

This is the morning procedure for the scheduled Grok routine on the Parkio (marketing) Chief of Staff bot. It reads the Claude Google Doc, fact-checks it, and pushes one branch. It does not publish and it does not email.

The rules below are what `scripts/parkio-daily/ingestCheckedDaily.mjs` and `.github/workflows/parkio-daily-checked.yml` enforce on this branch. The repo does not read Drive.

On any failure, push nothing. Do not push a partial file or a file that has not passed the validator. Report the reason to the Parkio Engineering Chief of Staff.

## Clock, America/New_York

| What | Time | Who |
| --- | --- | --- |
| Claude Drive doc exists | **by 6:10 AM ET** | Claude. Tom moves that task so it starts earlier than 6:10. Starting at 6:10 is too late. |
| Checker starts | **about 6:10 AM ET** | This bot, once the doc is there. |
| Branch pushed | **by 6:45 AM ET** | This bot. |
| Publish window | **6:50 AM ET through 6:59:59 AM ET** | The site workflow. This bot does not publish. |

`DOC_DEADLINE_ET` in `ingestCheckedDaily.mjs` is `{ hour: 6, minute: 10 }`. `BRANCH_ARRIVAL_ET` is `{ hour: 6, minute: 45 }`. `PUBLISH_ET` is `{ hour: 6, minute: 50 }` and `PUBLISH_GRACE_MINUTES` is `10`. `assertPublishWindow` allows a clock minute from 6:50 inclusive up to, and not including, 7:00. That is 6:50:00 through 6:59:59. The function compares minutes, not seconds.

The only Drive doc observed so far was created at 6:25:22 AM ET on 2026-11-28. That is a historical time. It is not the deadline.

## What this bot does

1. Read the Google Doc titled `Parkio Daily YYYY-MM-DD` in the Drive folder **Parkio Daily drafts**. `YYYY-MM-DD` is today's date in `America/New_York`.
2. Fact-check every sentence against an official, primary, or allowed fan-site source.
3. Write the two files below in the Nov 20 shape. The title is `Parkio Daily for Month D, YYYY`. Tips and ride picks may be opinion. Labeling is done by the site, not by words you add.
4. Run the validator. If it exits non-zero, stop.
5. Make one commit on `daily-checked/YYYY-MM-DD`, based on `origin/main`, and push it by 6:45 AM ET.

A sentence that cannot be confirmed is cut from the copy and listed in `sentencesCut`. A story whose core cannot be confirmed is omitted from the markdown and logged with `verdict: "cut"`.

## Files

Both paths are relative to the repo root. `YYYY-MM-DD` is the Eastern issue date.

| File | Path |
| --- | --- |
| Checked copy | `content/daily-checked/parkio-daily-YYYY-MM-DD.md` |
| Fact-check log | `content/daily-checked/parkio-daily-YYYY-MM-DD.factcheck.json` |

The tip commit's diff against its parent may contain only those two paths. `assertCheckedCommit` compares the sorted `git diff --name-only` of `REV^..REV` with exactly those two names.

## Checked copy

Reference issue: `parkio-daily-2026-11-20`, file `content/guide/daily/parkio-daily-2026-11-20.json`, added in commit `ec854b802da85d03a4583b62ffb320bde23c1840`. Live page: `https://parkio.info/guide/parkio-daily-2026-11-20/`.

The first non-empty line is the title. It must match:

```text
Parkio Daily for Month D, YYYY
```

`Month` is the English month name. `D` has no leading zero. There is no weekday in the title. `Parkio Daily, Weekday, Month D, YYYY`, `Parkio Daily for Weekday, Month D, YYYY`, and `Parkio Daily: some headline` all fail. February 31 fails.

The page prints `Daily briefing` and then the weekday date, for example `Friday, November 20, 2026`, from the issue date. Do not write that line. The page ends with the existing `Parkio for iPhone` footer. Do not write that either. Do not mention Parkio, a download, the App Store, or the bare words `the app` anywhere in the checked copy. A named Disney app is allowed, for example `My Disney Experience app` or `Disneyland app`.

An optional next line is the email subject:

```text
Email headline: Holiday hours and the festival
```

The RSS `<title>`, which Buttondown uses as the subject and the H1, becomes `Parkio Daily: ` plus that line. If the line already starts with `Parkio Daily:`, it is used as written. If the line is omitted, the title is `Parkio Daily: ` plus the lead story headline (the first Breaking news story, else the first Big news story, else the first Top story). Today's generator stores that string in `post.title`. It is not the lead story: the Nov 28 email title is `Parkio Daily: EPCOT Holidays Kick Off, Avengers Campus Adds Heroes`, and the first story is `EPCOT Festival of the Holidays runs through December 30`. The guide page H1 stays `Parkio Daily for Month D, YYYY`.

Then one teaser paragraph. A wrapped paragraph is fine. A second paragraph fails.

Then these sections, in this order. Top stories and ICYMI may be omitted. The others are required.

1. `## Best rides right now` with exactly three picks: `- Ride name | park code | one-line reason`. Park codes are `MK`, `EP`, `HS`, `AK`, `DL`, and `DCA`.
2. `## Breaking news`
3. `## Big news`
4. `## Top stories` (optional)
5. `## ICYMI` (optional)
6. `## Spotlight`

A copy that has only Big news, Top stories, and ICYMI fails. Numbered stories fail.

Each story starts with `### headline`, then the body, then the lines below. Headlines are unique. Breaking news, Big news, Top stories, and Spotlight each need:

```text
What this means for your day: the tip
Category: Opportunity
Park: EP
Source: Disney Parks Blog https://disneyparksblog.com/example
```

`Park:` is optional. Use it when the story is about one park. Category is `Avoid / Risk`, `Timing Advantage`, `Opportunity`, or `Crowd Impact`. ICYMI has a body and a `Source:` line and no `What this means for your day` line.

`Source:` is a label plus an `http` or `https` URL, or a URL alone. A markdown link `[label](url)` is accepted. Angle brackets around the URL are stripped. `www.` and a trailing slash do not make two URLs different. A URL with a username or password is rejected. Drive backslash escapes (`\#\#`, `https\://`) are accepted.

The guide page shows `Source: Label ↗` because the Nov 20 page does. The RSS item does not include the source line.

The teaser is the RSS description, truncated at 220 characters. Story bodies are stored on the Daily JSON and shown on the guide page. They are not copied into the RSS item. The email item is the teaser, then Best rides right now when the copy has ride picks, then up to four stories from Breaking news, Big news, and Top stories. Each ride line is the constant `RSS_PICK_LABEL` in `lib/guideDaily.ts` (`Our pick:`) plus the ride name and the one-line reason, in the same list the Nov 27 production item uses. A story about one theme park gets that park's `See live waits →` link. A story with no park gets no waits link, and it does not fall through to `/wait-times-today`. Then `Read the full briefing on Parkio Daily →`, the crowd-patterns line, and the production footer `Parkio Daily — fresh every morning at 6 AM ET.` Buttondown adds `PARKIO DAILY · MONTH D, YYYY` itself. That line is not in the feed.

The Nov 20 page also has a Most watched videos block. Those videos are in the old JSON from a YouTube fetch. This bot does not write videos.

### Advice labels

Tom, 3:53 PM ET: "Allow opinion-style tips and ride picks as clearly labeled advice; fact-check only the factual claims."

The site adds the labels. You do not type them. On the guide page, each ride pick is labeled `Our pick` and each tip is labeled `Parkio tip`, under `What this means for your day` and the category chip. In the RSS item the tip label is the constant `RSS_TIP_LABEL` in `lib/guideDaily.ts`. It is `What to do (Parkio tip):`. The ride label is `RSS_PICK_LABEL` on the next line. It is `Our pick:`. Change either string to relabel the email.

A tip or a ride reason may be opinion. Opinion needs no source. A factual claim inside a tip or a ride reason must appear in the confirmed copy:

- A tip is checked against that story's headline, body, and source label.
- A ride reason is checked against every story's headline, body, and source label.

`unsourcedFactualTokens` in `scripts/parkio-daily/ingestCheckedDaily.mjs` flags a token it does not find there, and the error names the token and why. The tokens it knows are dollar amounts, clock times with or without am/pm (`9 AM`, `7:30`, `7:30 PM`), a month followed by a day (`November 30`, `Nov 30`, `Sept 2`), a capitalized month after a number (`2 May`), numeric dates (`11/30`, `11/30/2026`), years, weekdays, `today`, `tomorrow`, `tonight`, `this weekend`, closure and opening status (`closed`, `closes`, `closing`, `closure`, `reopen`, `reopens`, `reopening`, `shutdown`, `shut down`, `opens`, `will close`, `close for`, `opening weekend`, `opening day`, `grand opening`), `refurbishment`, `refurb`, `down for`, and wait figures (`45 minutes`, `45 min`, `2 hours`, `2 hrs`, `wait 40`).

Limits: a synonym does not count (`shut down` does not cover `closed`). Bare `open` is not flagged. `may` and `march` are not flagged unless a day number follows. `close` is not flagged in `close by`. `opening` is not flagged in `opening act`. Ride names are not flagged. Advice with none of those tokens is not flagged. The URL path is not a confirmed fact. `today` is treated as present if the story already contains `Today's`. The checker does not decide whether an opinion is good advice. These checks run only on the new checked copy. Stored Daily JSON is not re-validated.

There is no strict/permissive switch. Those checks always run.

### Minimal valid copy

This is the committed fixture `fixtures/parkio-daily-checked/sample.md`. It is a format example. It is not a new issue to publish.

```markdown
Parkio Daily for November 28, 2026

Email headline: Holiday hours and the festival

Jollywood Nights and the EPCOT festival lead a holiday Saturday.

## Best rides right now

- Space Mountain | MK | A strong choice while the park is still filling in.
- Remy's Ratatouille Adventure | EP | Worth a look if you are already in this part of the park.
- Slinky Dog Dash | HS | A good fit once you are over this way.

## Breaking news

### Today's Walt Disney World hours
Magic Kingdom is open 9 AM to 11 PM, EPCOT 9 AM to 9 PM, Disney's Hollywood Studios 9 AM to 7 PM, and Disney's Animal Kingdom 8 AM to 6 PM.
What this means for your day: Worth a look if this is on your list.
Category: Opportunity
Source: https://www.themeparks.wiki

## Big news

### EPCOT Festival of the Holidays
The festival is open at EPCOT through December 30.
What this means for your day: The festival is open at EPCOT through December 30.
Category: Opportunity
Source: https://disneyparksblog.com/disney-experiences/festival-of-the-holidays/

### Bucky Barnes and Yelena Belova
Bucky Barnes and Yelena Belova meet guests at Avengers Campus.
What this means for your day: Worth a look if this is on your list.
Category: Opportunity
Source: https://disneyparksblog.com/disney-experiences/avengers-doomsday-at-disney-parks/

## Spotlight

### Jollywood Nights tickets
Jollywood Nights returns to Disney's Hollywood Studios.
What this means for your day: Worth a look if this is on your list.
Category: Opportunity
Source: https://disneyworld.disney.go.com/entertainment/hollywood-studios/jollywood-nights/
```

## Fact-check log

Path: `content/daily-checked/parkio-daily-YYYY-MM-DD.factcheck.json`. One JSON object.

| Field | Required | Rule |
| --- | --- | --- |
| `date` | yes | `YYYY-MM-DD`, equal to the issue date and to the title date. |
| `draftTitle` | yes | Exactly `Parkio Daily YYYY-MM-DD`. Not the long date title. |
| `checkedAt` | yes | An instant whose `America/New_York` calendar date is the issue date. `--write` also requires it at or before 6:45 AM ET. Set it to the time the check finished. |
| `checker` | yes | Exactly `grok`. |
| `lede` | yes | Object. `verdict` must be `pass`. |
| `lede.sourceUrl` | yes | `http` or `https`. Tier must be official or primary. It must equal the `Source:` URL of a story that passed and is still in the copy. |
| `lede.sourceTier` | yes | `official` or `primary`, and it must match the URL. |
| `lede.sentencesCut` | yes | Array of strings. Empty is allowed. Each string must be absent from the lede and from every surviving story. |
| `lede.note` | yes | Non-empty string. |
| `stories` | yes | Array. Each entry is an object. Headlines are unique after whitespace collapse. |

Each story entry:

| Field | Required | Rule |
| --- | --- | --- |
| `headline` | yes | Exact headline from the copy, for a pass. A cut headline must not appear in the copy. |
| `verdict` | yes | `pass` or `cut`. |
| `sourceUrl` | yes | `http` or `https`. For a pass, the canonical URL must equal the copy's `Source:` line. |
| `sourceTier` | yes | `official`, `primary`, or `secondary`, and it must be the tier of that URL. |
| `sentencesCut` | yes | Array of strings. Each must be absent from the surviving lede and stories. |
| `note` | yes | Non-empty string. |

The tip and the ride reason live in the markdown. The log has no separate tip field. `headline` is the story's `###` line.

### Source tiers

The host, or a subdomain of it, after `www.` is removed:

| Tier | Hosts |
| --- | --- |
| `official` | `disneyparksblog.com`, `disney.go.com`, `disneyexperiences.com`, `thewaltdisneycompany.com`, `d23.com`, `news.disney.com`, `disneyworld.com`, `disneyland.com`, `disneyparks.com` |
| `primary` | `themeparks.wiki` |
| `secondary` | `wdwnt.com`, `allears.net`, `disneyfoodblog.com`, `disneytouristblog.com`, `laughingplace.com`, `insidethemagic.net`, `blogmickey.com` |

Any other host fails. `sourceTier` that does not match the URL fails.

### Fan sites

`SECONDARY_COUNTS_TOWARD_MINIMUM` is `false`. `LEAD_MAY_BE_SECONDARY` is `false`. Tom kept both.

A secondary pass is allowed only when the story headline plus body matches `/\b(reports?|reported|according to)\b/i`. An unlabeled fan-site claim fails the whole issue. Secondary passes do not count toward the minimum. The lead is the first Breaking news story, or the first Big news story if Breaking news is empty, or the first Top story if both are empty. Its source must be official or primary. The lede source must be official or primary.

The minimum is `MIN_PASSING_STORIES`, which is **4**. Those four must be official or primary, present in the copy, and `verdict: "pass"`. Fewer than four fails. A cut story that is still in the copy fails. A passing log headline that is missing from the copy fails. A copy story with no passing log entry fails.

### Minimal valid log

This matches the copy above. It is the committed fixture `fixtures/parkio-daily-checked/sample.factcheck.json`.

```json
{
  "date": "2026-11-28",
  "draftTitle": "Parkio Daily 2026-11-28",
  "checkedAt": "2026-11-28T06:30:00-05:00",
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
      "sentencesCut": [],
      "note": "Hours match ThemeParks.wiki."
    },
    {
      "headline": "EPCOT Festival of the Holidays",
      "verdict": "pass",
      "sourceUrl": "https://disneyparksblog.com/disney-experiences/festival-of-the-holidays/",
      "sourceTier": "official",
      "sentencesCut": [],
      "note": "Confirmed on the Disney Parks Blog."
    },
    {
      "headline": "Bucky Barnes and Yelena Belova",
      "verdict": "pass",
      "sourceUrl": "https://disneyparksblog.com/disney-experiences/avengers-doomsday-at-disney-parks/",
      "sourceTier": "official",
      "sentencesCut": [],
      "note": "Confirmed on the Disney Parks Blog."
    },
    {
      "headline": "Jollywood Nights tickets",
      "verdict": "pass",
      "sourceUrl": "https://disneyworld.disney.go.com/entertainment/hollywood-studios/jollywood-nights/",
      "sourceTier": "official",
      "sentencesCut": [],
      "note": "Confirmed on Disney World's page."
    }
  ]
}
```

A cut entry uses the same fields with `"verdict": "cut"`. Its headline must not be a heading in the markdown, and its `sentencesCut` strings must not remain in the surviving text. Zero cut entries is valid, as in the example.

`checkedAt` of `2026-11-28T06:30:00-05:00` is 6:30 AM ET, which is before 6:45. Use the real finish time. Do not copy 6:30 if the check finished at a different minute.

## Branch

| Rule | Value |
| --- | --- |
| Name | `daily-checked/YYYY-MM-DD`, Eastern issue date. |
| Base | `origin/main`, fetched that morning. The tip commit must have a parent. `readCheckedCommit` rejects a commit with no parent. |
| Commits | One commit on top of that base. The tip diff against its parent is only the two files above. |
| Author | `parkio-daily-check <parkio-daily-check@users.noreply.github.com>`. `CHECKER_AUTHOR_NAME` and `CHECKER_AUTHOR_EMAIL`. The author name and email are checked. The committer name is not. |
| Committer time | `git show -s --format=%cI` must fall on the issue date in `America/New_York` and at or before 6:45 AM ET. `--write` enforces this. Do not backdate the commit. Create it when the check is finished, and push it by 6:45. |
| Force-push | Do not force-push. Nothing in the validator or the workflow authorizes a force-push. If the remote branch already exists, leave it and report that. |
| `main` | Never push `main`. The GitHub App is not on the `protect-main` bypass list. |

The publish commit on `main` is a different identity, `parkio-daily-bot`. This bot does not use that identity and does not make that commit.

Do this before any `git` command. `PARKIO_ISSUE_DATE` must match `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`, must be a real calendar date, and must equal today's date in `America/New_York`. Otherwise exit non-zero and push nothing.

The shell keeps `PARKIO_CHECKER_APP_KEY_B64` only so the later token step can read it. Every `git` command is run with the key removed. Both of these lines are required around git:

```bash
unset PARKIO_CHECKER_APP_KEY_B64
env -u PARKIO_CHECKER_APP_KEY_B64 git status
```

`unset` is for a shell that will not mint another token. `env -u` is what the commands below use, so the shell can still mint the token afterwards. Also unset any decoded PEM variable, named `PARKIO_CHECKER_APP_PEM` here, before git.

```bash
set -euo pipefail
tmp=$(mktemp -d)
askpass=
cleanup() {
  rm -rf "$tmp"
  if [ -n "${askpass}" ] && [ -f "$askpass" ]; then rm -f "$askpass"; fi
}
trap cleanup EXIT

date="${PARKIO_ISSUE_DATE:-}"
if ! [[ "$date" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  echo "issue date: fail"
  exit 1
fi
canonical=$(TZ=UTC date -d "$date" +%F 2>/dev/null || true)
if [ "$canonical" != "$date" ]; then
  echo "issue date: fail"
  exit 1
fi
today=$(TZ=America/New_York date +%F)
if [ "$date" != "$today" ]; then
  echo "issue date: fail"
  exit 1
fi
echo "issue date: pass"

unset PARKIO_CHECKER_APP_PEM
env -u PARKIO_CHECKER_APP_KEY_B64 git fetch origin main
env -u PARKIO_CHECKER_APP_KEY_B64 git checkout -B "daily-checked/${date}" origin/main
# write the two files, then:
env -u PARKIO_CHECKER_APP_KEY_B64 git add -- \
  "content/daily-checked/parkio-daily-${date}.md" \
  "content/daily-checked/parkio-daily-${date}.factcheck.json"
env -u PARKIO_CHECKER_APP_KEY_B64 \
  GIT_AUTHOR_NAME=parkio-daily-check \
  GIT_AUTHOR_EMAIL=parkio-daily-check@users.noreply.github.com \
  GIT_COMMITTER_NAME=parkio-daily-check \
  GIT_COMMITTER_EMAIL=parkio-daily-check@users.noreply.github.com \
  git commit -m "Check Parkio Daily ${date}"
```

`date -d` is GNU date. A value such as `2026-02-31` normalizes to a different day, so the comparison rejects it. No git command runs before `issue date: pass`.

## Validate before pushing

From the repo root, before the commit:

```bash
node scripts/parkio-daily/ingestCheckedDaily.mjs --check --date "$DATE" \
  --markdown "content/daily-checked/parkio-daily-${DATE}.md" \
  --log "content/daily-checked/parkio-daily-${DATE}.factcheck.json"
```

After the commit, this also checks the author and that the tip diff is only the two files:

```bash
node scripts/parkio-daily/ingestCheckedDaily.mjs --check --date "$DATE" \
  --read-from-commit HEAD
```

Both must exit 0. `--check` does not apply the 6:45 clock. `--write` does, and this bot must not run `--write`. Do not pass `--now`. A non-zero exit means push nothing.

## GitHub App token and push

The bot sets these. Tom fills them after he creates the `Parkio Daily Checker` app. He enters all three on the marketing Chief of Staff bot's secret form. They are not GitHub repository secrets. Only the key is a secret. The numeric IDs do not exist until that app exists.

| Name | Secret | Where it comes from |
| --- | --- | --- |
| `PARKIO_CHECKER_APP_ID` | no | The number on the GitHub App page. |
| `PARKIO_CHECKER_APP_INSTALLATION_ID` | no | The number in the installation URL after **Install App** on **Parkio-Website** only. |
| `PARKIO_CHECKER_APP_KEY_B64` | yes | One line of base64, the PEM private key. The bot's own secret store. |

Tom makes the key line from the downloaded `.pem` and pastes it only into that secret form. On Linux: `base64 -w0 key.pem`. On macOS: `base64 -i key.pem | tr -d '\n'`. He does not paste it into chat, a pull request, a commit, or a log. He closes the `.pem`.

The bot decodes the key in memory:

```javascript
const pem = Buffer.from(process.env.PARKIO_CHECKER_APP_KEY_B64, "base64").toString("utf8");
```

Do not `console.log` that string. If a tool cannot take the PEM string and a file is unavoidable, write it to a `mkdtemp` file with mode `0600`, delete that directory on `exit` and on signals, and never `cat` or `echo` the file.

Run the token step only after the local commit and both `--check` commands have exited 0. The shell wrapper uses `set -euo pipefail` and the same cleanup trap. It checks `PARKIO_ISSUE_DATE` again before Node starts, so a bad date never reaches git.

```bash
set -euo pipefail
tmp=$(mktemp -d)
askpass=
cleanup() {
  rm -rf "$tmp"
  if [ -n "${askpass}" ] && [ -f "$askpass" ]; then rm -f "$askpass"; fi
  unset PARKIO_CHECKER_APP_KEY_B64
  unset PARKIO_CHECKER_APP_PEM
}
trap cleanup EXIT

date="${PARKIO_ISSUE_DATE:-}"
if ! [[ "$date" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  echo "issue date: fail"
  exit 1
fi
canonical=$(TZ=UTC date -d "$date" +%F 2>/dev/null || true)
if [ "$canonical" != "$date" ]; then
  echo "issue date: fail"
  exit 1
fi
today=$(TZ=America/New_York date +%F)
if [ "$date" != "$today" ]; then
  echo "issue date: fail"
  exit 1
fi
echo "issue date: pass"

# Hard gate is inside this script: rules/branches/main must include
# update, deletion, and non_fast_forward. Otherwise it exits non-zero
# and does not push.
node --input-type=module push-checked.mjs
```

`push-checked.mjs` is the step below. It is not committed to this repo. The EXIT trap unsets `PARKIO_CHECKER_APP_KEY_B64` and `PARKIO_CHECKER_APP_PEM` even when Node fails under `set -euo pipefail`. The shell form of the git removal, already used on every git command above, is:

```bash
unset PARKIO_CHECKER_APP_KEY_B64
env -u PARKIO_CHECKER_APP_KEY_B64 git push
```

Inside Node, the same removal is `delete process.env.PARKIO_CHECKER_APP_KEY_B64` plus clearing the PEM variable, and the git child gets `gitEnv` only: `PATH`, `HOME`, `GIT_ASKPASS`, `GIT_TERMINAL_PROMPT`, and `PARKIO_GH_TOKEN`.

The hard gate is `GET https://api.github.com/repos/tsomers13-ops/Parkio-Website/rules/branches/main`. Metadata read is enough. The response must be HTTP 200 and a non-empty JSON array whose rule `type` values include all three of `update`, `deletion`, and `non_fast_forward`. Those are **Restrict updates**, **Restrict deletions**, and **Block force pushes**, the three branch rules `docs/PARKIO-DAILY-CUTOVER.md` step 1 enables. An empty array, a non-array, a non-200 status, or any of those three types missing is a failure: exit non-zero, push nothing, and report that to the Parkio Engineering Chief of Staff. Print `rules gate: pass HTTP 200` or `rules gate: fail HTTP <status>`. Invalid or empty JSON prints exactly `rules gate: fail` and exits 1. Do not print the token or the response body.

`GET /repos/tsomers13-ops/Parkio-Website/rulesets` is optional. It confirms a ruleset named `protect-main` with `enforcement` `active`. The App may not be allowed to call it. A 401, 403, or 404 prints `rulesets: skip HTTP <status>` and does not decide the push. The branch-rules call is the hard gate.

The snippet signs a JWT with `RS256`, `iat` 60 seconds in the past, and `exp` 9 minutes ahead (under the 10-minute maximum). It POSTs `https://api.github.com/app/installations/{id}/access_tokens`. It pushes over HTTPS. The token is the password handed to Git by `GIT_ASKPASS`. The username is `x-access-token`. The remote URL is `https://github.com/tsomers13-ops/Parkio-Website.git` with no token in it. `credential.helper` is empty so Git does not write the token into `.git/config`. The askpass directory is removed on exit. The snippet prints only pass/fail and an HTTP status. It does not print the key, the JWT, or the token.

```javascript
import { createSign } from "node:crypto";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "parkio-askpass-"));
const cleanup = () => rmSync(dir, { recursive: true, force: true });
process.on("exit", cleanup);
process.on("SIGINT", () => { cleanup(); process.exit(1); });
process.on("SIGTERM", () => { cleanup(); process.exit(1); });

const date = process.env.PARKIO_ISSUE_DATE ?? "";
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
const y = parts ? Number(parts[1]) : 0;
const m = parts ? Number(parts[2]) : 0;
const d = parts ? Number(parts[3]) : 0;
const utc = new Date(Date.UTC(y, m - 1, d));
const real = !!parts
  && utc.getUTCFullYear() === y
  && utc.getUTCMonth() === m - 1
  && utc.getUTCDate() === d;
if (!real || date !== today) {
  console.log("issue date: fail");
  process.exit(1);
}
console.log("issue date: pass");

const appId = process.env.PARKIO_CHECKER_APP_ID;
const installationId = process.env.PARKIO_CHECKER_APP_INSTALLATION_ID;
let pem = Buffer.from(process.env.PARKIO_CHECKER_APP_KEY_B64 ?? "", "base64").toString("utf8");
const now = Math.floor(Date.now() / 1000);
const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const payload = Buffer.from(JSON.stringify({
  iat: now - 60,
  exp: now + 9 * 60,
  iss: appId,
})).toString("base64url");
const unsigned = `${header}.${payload}`;
const signer = createSign("RSA-SHA256");
signer.update(unsigned);
signer.end();
const jwt = `${unsigned}.${signer.sign(pem).toString("base64url")}`;
pem = "";
delete process.env.PARKIO_CHECKER_APP_KEY_B64;

const headers = {
  Authorization: `Bearer ${jwt}`,
  Accept: "application/vnd.github+json",
  "User-Agent": "parkio-daily-check",
  "X-GitHub-Api-Version": "2022-11-28",
};
const tokenRes = await fetch(
  `https://api.github.com/app/installations/${installationId}/access_tokens`,
  { method: "POST", headers },
);
if (!tokenRes.ok) {
  console.log(`installation token: fail HTTP ${tokenRes.status}`);
  process.exit(1);
}
const token = (await tokenRes.json()).token;

const rulesRes = await fetch(
  "https://api.github.com/repos/tsomers13-ops/Parkio-Website/rules/branches/main",
  { headers: { ...headers, Authorization: `Bearer ${token}` } },
);
if (!rulesRes.ok) {
  console.log(`rules gate: fail HTTP ${rulesRes.status}`);
  process.exit(1);
}
let rules;
try {
  rules = JSON.parse(await rulesRes.text());
} catch {
  console.log("rules gate: fail");
  process.exit(1);
}
const required = ["update", "deletion", "non_fast_forward"];
const types = new Set(Array.isArray(rules) ? rules.map((rule) => rule && rule.type) : []);
const rulesOk = Array.isArray(rules)
  && rules.length > 0
  && required.every((type) => types.has(type));
console.log(`rules gate: ${rulesOk ? "pass" : "fail"} HTTP ${rulesRes.status}`);
if (!rulesOk) process.exit(1);

const setsRes = await fetch(
  "https://api.github.com/repos/tsomers13-ops/Parkio-Website/rulesets",
  { headers: { ...headers, Authorization: `Bearer ${token}` } },
);
if (!setsRes.ok) {
  console.log(`rulesets: skip HTTP ${setsRes.status}`);
} else {
  const sets = await setsRes.json();
  const active = Array.isArray(sets) && sets.some((set) =>
    set && set.name === "protect-main" && set.enforcement === "active");
  console.log(`rulesets: ${active ? "pass" : "fail"} HTTP ${setsRes.status}`);
}

const askpass = path.join(dir, "askpass");
writeFileSync(askpass, `#!/bin/sh
case "$1" in
  *[Uu]sername*) printf '%s\\n' x-access-token ;;
  *) printf '%s\\n' "$PARKIO_GH_TOKEN" ;;
esac
`);
chmodSync(askpass, 0o700);
const gitEnv = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  GIT_ASKPASS: askpass,
  GIT_TERMINAL_PROMPT: "0",
  PARKIO_GH_TOKEN: token,
};
const push = spawnSync(
  "git",
  [
    "-c", "credential.helper=",
    "push",
    "https://github.com/tsomers13-ops/Parkio-Website.git",
    `HEAD:daily-checked/${date}`,
  ],
  { env: gitEnv, stdio: ["ignore", "inherit", "inherit"] },
);
process.exit(push.status ?? 1);
```

Do not add `--force`. `gitEnv` has no `PARKIO_CHECKER_APP_KEY_B64` and no PEM. Do not write the token or the key into the remote URL, a log, or a commit.

## If something fails

Push nothing. Do not push a half-written markdown, a log that failed validation, or a commit that `--read-from-commit HEAD` rejected. Report the reason to the Parkio Engineering Chief of Staff.

| Failure | What to do |
| --- | --- |
| Doc missing at about 6:10 | Wait only inside the window you still have before 6:45. If it is still missing, push nothing and report that the doc was missing. |
| Validator exits non-zero | Push nothing. Report the validator's `::error::` lines. |
| `PARKIO_ISSUE_DATE` is missing, not `YYYY-MM-DD`, not a real calendar date, or not today in `America/New_York` | Push nothing. The date check exits before git. |
| Token request fails, the rules gate is missing `update`, `deletion`, or `non_fast_forward`, or `git push` exits non-zero | Push nothing further. Report `rules gate: fail` and the HTTP status, or the git exit code. Do not print the token or the key. |
| The clock is past 6:45 | Push nothing. A commit whose committer time is after 6:45 is refused by `--write`. |

When `daily-checked/YYYY-MM-DD` is missing, `.github/workflows/parkio-daily-checked.yml` runs `git fetch` for that ref. The fetch failure prints `No checked copy for ${date} (branch daily-checked/${date} is missing). Nothing will publish.` and the check job exits 1. The commit job `needs` the check job, so it does not run. `ingestCheckedDaily.mjs --write` is not called. No `content/guide/daily/parkio-daily-YYYY-MM-DD.json` is written, `social.mjs` is not run, and `parkio-daily-publish.yml` is not called. The feed gains no item. Buttondown has nothing new to send.

The same outcome holds when the branch exists but validation fails: the check job exits 1, and nothing is written. When the branch exists but the committer time or `checkedAt` is after 6:45, `--check` can still pass, because `--check` does not apply that clock, and `--write` then refuses. Nothing is written in that case either. Do not rely on that. Do not push after 6:45.

## Never

- Push `main`, or any branch other than `daily-checked/YYYY-MM-DD`.
- Force-push.
- Edit a workflow, `wrangler` config, or any file outside the two checked-copy paths in that commit.
- Put a token, a private key, or `PARKIO_CHECKER_APP_KEY_B64` in the repo, a log, chat, or `.git/config`.
- Run `--write`, dispatch `parkio-daily-checked.yml`, dispatch `parkio-daily.yml`, or run `parkio-daily-publish.yml`.
- Send email, including by creating a feed item. This bot does not write the Daily JSON.
