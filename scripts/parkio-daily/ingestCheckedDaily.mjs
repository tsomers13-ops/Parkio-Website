#!/usr/bin/env node
/**
 * ingestCheckedDaily.mjs — validate a fact-checked Parkio Daily and, only
 * when asked, write the DailyPost JSON the site and RSS already consume.
 *
 * Input is the Nov 20 Daily shape documented in
 * docs/PARKIO-DAILY-CHECKER-RUNBOOK.md (title "Parkio Daily for Month D,
 * YYYY", one teaser, three Best rides right now picks, Breaking news,
 * Big news, and Spotlight) plus a sibling fact-check log.
 * This script does not read Drive, does not call a model, does not
 * commit, and does not deploy.
 *
 * The feed identity is not decided here. app/feed.xml/route.ts builds
 * link and guid from the slug, and pubDate from `date` at 10:00 UTC.
 * buildDailyPost() sets those two fields and nothing else the feed uses
 * for identity. Do not add a second pubDate.
 *
 * Usage:
 *   node scripts/parkio-daily/ingestCheckedDaily.mjs --check --date YYYY-MM-DD \
 *     --read-from-commit origin/daily-checked/YYYY-MM-DD
 *   node scripts/parkio-daily/ingestCheckedDaily.mjs --write --date YYYY-MM-DD \
 *     --read-from-commit origin/daily-checked/YYYY-MM-DD
 *   node scripts/parkio-daily/ingestCheckedDaily.mjs --check --date YYYY-MM-DD \
 *     --markdown path.md --log path.json --root .
 */

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Fewest official or primary stories that still count as a Daily. See the plan. */
export const MIN_PASSING_STORIES = 4;

/**
 * Conservative defaults, pending Tom's confirmation.
 * Secondary-only stories may be published when the copy labels them as
 * reporting, and they do not fill the four-story floor. The first story
 * (the lead) has to be official or primary.
 */
export const SECONDARY_COUNTS_TOWARD_MINIMUM = false;
export const LEAD_MAY_BE_SECONDARY = false;

/** Drive doc must exist by this time. The repo does not read Drive. */
export const DOC_DEADLINE_ET = { hour: 6, minute: 10 };
/** Checker must finish, and the branch must be pushed, by this time. */
export const BRANCH_ARRIVAL_ET = { hour: 6, minute: 45 };
/** Scheduler fires here. --write allows this minute through the one below. */
export const PUBLISH_ET = { hour: 6, minute: 50 };
/** Minutes after 6:50 during which a slightly late dispatch may still write. */
export const PUBLISH_GRACE_MINUTES = 10;
/** Confirm the article is live. Does not publish. */
export const HEALTH_CHECK_ET = { hour: 7, minute: 15 };

export const CHECKER_AUTHOR_NAME = "parkio-daily-check";
export const CHECKER_AUTHOR_EMAIL = "parkio-daily-check@users.noreply.github.com";

export const FEED_SITE = "https://parkio.info";

/** Disney's own sites. Subdomains count (`disneyworld.disney.go.com`). */
export const OFFICIAL_SUFFIXES = [
  "disneyparksblog.com",
  "disney.go.com",
  "disneyexperiences.com",
  "thewaltdisneycompany.com",
  "d23.com",
  "news.disney.com",
  "disneyworld.com",
  "disneyland.com",
  "disneyparks.com",
];

/** Hours and schedules. Not a fan blog, and not Disney's own copy. */
export const PRIMARY_SUFFIXES = ["themeparks.wiki"];

/**
 * Fan sites. A pass is allowed only when the story text labels the claim
 * as secondary reporting. An unlabeled claim fails.
 */
export const SECONDARY_SUFFIXES = [
  "wdwnt.com",
  "allears.net",
  "disneyfoodblog.com",
  "disneytouristblog.com",
  "laughingplace.com",
  "insidethemagic.net",
  "blogmickey.com",
];

export const OFFICIAL_OR_PRIMARY_SUFFIXES = [...OFFICIAL_SUFFIXES, ...PRIMARY_SUFFIXES];

/** "WDWNT reports", "reported by Laughing Place", "according to". */
export const SECONDARY_ATTRIBUTION = /\b(reports?|reported|according to)\b/i;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_INDEX = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};
const MONTH_NAME =
  "January|February|March|April|May|June|July|August|September|October|November|December";
const WEEKDAY_NAME = "Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday";
const TITLE_RE = new RegExp(`^Parkio Daily for (${MONTH_NAME}) ([1-9]|[12]\\d|3[01]), (\\d{4})$`);
const OLD_COMMA_TITLE_RE = /^Parkio Daily,/;
const OLD_WEEKDAY_TITLE_RE = new RegExp(`^Parkio Daily for (${WEEKDAY_NAME}),`);
const OLD_COLON_TITLE_RE = /^Parkio Daily:/;
const OLD_COMMA_MESSAGE =
  'old format: the title is a date line ("Parkio Daily, Weekday, Month D, YYYY") with no Nov 20 structure and no "What this means for your day" line. The title must be "Parkio Daily for Month D, YYYY".';
const OLD_WEEKDAY_MESSAGE =
  'old format: the title is "Parkio Daily for Weekday, Month D, YYYY". The Nov 20 title has no weekday, for example "Parkio Daily for November 20, 2026".';
const OLD_COLON_MESSAGE =
  'old format: a "Parkio Daily:" headline is not the Nov 20 title. Use "Parkio Daily for Month D, YYYY".';
const OLD_NUMBERED_MESSAGE =
  'old format: numbered stories have no section headings and no "What this means for your day" line. Use Best rides right now, Breaking news, Big news, and Spotlight.';
const OLD_LAYOUT_MESSAGE =
  'old format: this is the Big news / Top stories / ICYMI layout. The Nov 20 issue also requires Best rides right now (exactly 3 picks), Breaking news, and Spotlight, and each of those stories needs a "What this means for your day" line.';

const CANONICAL_SECTIONS = [
  ["rightNow", "Best rides right now"],
  ["breaking", "Breaking news"],
  ["bignews", "Big news"],
  ["topstories", "Top stories"],
  ["icymi", "ICYMI"],
  ["spotlight", "Spotlight"],
];
const REQUIRED_SECTIONS = ["rightNow", "breaking", "bignews", "spotlight"];
const INSIGHT_SECTIONS = new Set(["breaking", "bignews", "topstories", "spotlight"]);
const INSIGHT_CATEGORIES = new Map([
  ["crowd-impact", "crowd-impact"],
  ["crowd impact", "crowd-impact"],
  ["timing-advantage", "timing-advantage"],
  ["timing advantage", "timing-advantage"],
  ["opportunity", "opportunity"],
  ["avoid-risk", "avoid-risk"],
  ["avoid / risk", "avoid-risk"],
  ["avoid/risk", "avoid-risk"],
]);
const PARK_CODE_TO_SLUG = {
  mk: "magic-kingdom",
  ep: "epcot",
  hs: "hollywood-studios",
  ak: "animal-kingdom",
  dl: "disneyland",
  dca: "california-adventure",
  "magic-kingdom": "magic-kingdom",
  epcot: "epcot",
  "hollywood-studios": "hollywood-studios",
  "animal-kingdom": "animal-kingdom",
  disneyland: "disneyland",
  "california-adventure": "california-adventure",
};
const APP_FEATURE_RE = /\b(?:parkio|the app|download|app store|in-app|in app)\b/i;
const ABBREV_MONTH = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec";
const FACTUAL_TOKEN_SOURCES = [
  { why: "price", re: /\$\s?\d[\d,]*(?:\.\d+)?/gi },
  { why: "clock time", re: /\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/gi },
  { why: "clock time", re: /\b\d{1,2}:\d{2}\b/g },
  { why: "date", re: new RegExp(`\\b(?:${MONTH_NAME})\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,\\s*\\d{4})?\\b`, "gi") },
  { why: "date", re: new RegExp(`\\b\\d{1,2}\\s+(?:${MONTH_NAME})\\b`, "g") },
  { why: "abbreviated date", re: new RegExp(`\\b(?:${ABBREV_MONTH})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,\\s*\\d{2,4})?\\b`, "gi") },
  { why: "numeric date", re: /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g },
  { why: "year", re: /\b(?:19|20)\d{2}\b/g },
  { why: "weekday", re: new RegExp(`\\b(?:${WEEKDAY_NAME})\\b`, "gi") },
  { why: "relative day", re: /\b(?:today|tomorrow|tonight)\b/gi },
  { why: "relative day", re: /\bthis weekend\b/gi },
  { why: "closure or opening", re: /\b(?:closed|closes|closing|closure|reopens?|reopening|shutdown|shut down|opens)\b/gi },
  { why: "closure or opening", re: /\bwill close\b/gi },
  { why: "closure or opening", re: /\bclose\s+(?:for|on|early|until|at)\b/gi },
  { why: "closure or opening", re: /\b(?:grand opening|opening day|opening weekend|opening date|opening night|now opening)\b/gi },
  { why: "refurbishment", re: /\brefurb(?:ishment)?\b/gi },
  { why: "refurbishment", re: /\bdown for\b/gi },
  { why: "wait time", re: /\b\d+\s*(?:-|\s)?(?:minute|min)s?\b/gi },
  { why: "wait time", re: /\b\d+\s*(?:-|\s)?(?:hours?|hrs?)\b/gi },
  { why: "wait time", re: /\bwaits?\s+(?:of\s+|around\s+|about\s+)?\d+\b/gi },
];

const PARK_PATTERNS = [
  ["magic-kingdom", /\bmagic kingdom\b/i],
  ["epcot", /\bepcot\b/i],
  ["hollywood-studios", /\bhollywood studios\b/i],
  ["animal-kingdom", /\banimal kingdom\b/i],
  ["california-adventure", /\b(?:disney )?california adventure\b/i],
  ["disneyland", /\bdisneyland\b/i],
];

export function checkedMarkdownRel(date) {
  return `content/daily-checked/parkio-daily-${date}.md`;
}

export function checkedLogRel(date) {
  return `content/daily-checked/parkio-daily-${date}.factcheck.json`;
}

export function guideJsonRel(date) {
  return `content/guide/daily/parkio-daily-${date}.json`;
}

export function socialRel(date) {
  return `content/social/parkio-daily-${date}.md`;
}

export function collapseWs(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/** Undo the backslash escapes in a Drive Markdown export (`1\.`, `https\://`). */
export function normalizeDriveMarkdown(raw) {
  return String(raw ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\]^_`{|}~])/g, "$1")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "");
}

export function isoDateFromParts(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Real calendar date, or null. Rejects 2026-02-31 and 2026-13-01. */
export function parseIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const iso = isoDateFromParts(year, month, day);
  return iso === value ? iso : null;
}

export function weekdayForIssueDate(iso) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
  });
}

export function etCalendarDate(instant) {
  const d = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function todayEt(now = new Date()) {
  return etCalendarDate(now);
}

/**
 * Link, guid, and the pubDate anchor. Copied from app/feed.xml/route.ts
 * (the `url` const and the `T10:00:00Z` pubDate). Identity is the slug
 * and the issue date, not the clock time of the 7:30 publish.
 */
export function feedIdentity(post) {
  const url = `${FEED_SITE}/guide/${post.slug}`;
  return {
    link: url,
    guid: url,
    guidIsPermaLink: true,
    pubDate: new Date(`${post.date}T10:00:00Z`).toUTCString(),
  };
}

export function canonicalSourceUrl(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  if (!host) return null;
  const pathName = url.pathname.replace(/\/+$/, "");
  return `${url.protocol}//${host}${pathName}${url.search}`;
}

function hostMatches(host, suffixes) {
  return suffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

/** @returns {"official"|"primary"|"secondary"|null} */
export function sourceTierForUrl(raw) {
  const canonical = canonicalSourceUrl(raw);
  if (!canonical) return null;
  const host = new URL(canonical).hostname;
  if (hostMatches(host, OFFICIAL_SUFFIXES)) return "official";
  if (hostMatches(host, PRIMARY_SUFFIXES)) return "primary";
  if (hostMatches(host, SECONDARY_SUFFIXES)) return "secondary";
  return null;
}

export function isOfficialOrPrimaryUrl(raw) {
  const tier = sourceTierForUrl(raw);
  return tier === "official" || tier === "primary";
}

export function hasSecondaryAttribution(text) {
  return SECONDARY_ATTRIBUTION.test(String(text ?? ""));
}

export function countsTowardMinimum(tier) {
  if (tier === "official" || tier === "primary") return true;
  if (tier === "secondary") return SECONDARY_COUNTS_TOWARD_MINIMUM;
  return false;
}

export function etParts(instant) {
  const date = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(date.getTime())) return null;
  const bag = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)) {
    bag[part.type] = part.value;
  }
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    date: `${bag.year}-${bag.month}-${bag.day}`,
    minutes: hour * 60 + Number(bag.minute),
  };
}

function clockMinutes(clock) {
  return clock.hour * 60 + clock.minute;
}

function formatClock(clock) {
  const hour = clock.hour % 12 || 12;
  const suffix = clock.hour < 12 ? "AM" : "PM";
  return `${hour}:${String(clock.minute).padStart(2, "0")} ${suffix} ET`;
}

/** Checker finish and branch push both have to land by 6:45 AM ET that day. */
export function assertArrivedByDeadline(instant, issueDate, what) {
  const parts = etParts(instant);
  if (!parts || parts.date !== issueDate) {
    return { ok: false, problems: [`${what} must fall on ${issueDate} in America/New_York`] };
  }
  if (parts.minutes > clockMinutes(BRANCH_ARRIVAL_ET)) {
    return {
      ok: false,
      problems: [`${what} is after ${formatClock(BRANCH_ARRIVAL_ET)}; refusing to publish`],
    };
  }
  return { ok: true, problems: [] };
}

/**
 * --write is allowed from 6:50 AM ET up to, and not including, 7:00 AM ET
 * on the issue date. One of the two UTC crons (10:50 UTC in EDT, 11:50 UTC
 * in EST) is that local minute. The other is not, and the zone guard is
 * this function. Outside the window the job fails and writes nothing.
 */
export function assertPublishWindow(now, issueDate) {
  const parts = etParts(now);
  if (!parts) return { ok: false, problems: ["publish clock is not a valid time"] };
  if (parts.date !== issueDate) {
    return {
      ok: false,
      problems: [`publish window is ${formatClock(PUBLISH_ET)} on ${issueDate}; the clock is on ${parts.date}`],
    };
  }
  const start = clockMinutes(PUBLISH_ET);
  const end = start + PUBLISH_GRACE_MINUTES;
  if (parts.minutes < start || parts.minutes >= end) {
    return {
      ok: false,
      problems: [
        `publish window is ${formatClock(PUBLISH_ET)} through 7:00 AM ET; refusing to publish outside it`,
      ],
    };
  }
  return { ok: true, problems: [] };
}

export function sourceLabel(raw) {
  const canonical = canonicalSourceUrl(raw);
  if (!canonical) return "";
  const host = new URL(canonical).hostname;
  if (host === "disneyparksblog.com" || host.endsWith(".disneyparksblog.com")) return "Disney Parks Blog";
  if (host === "themeparks.wiki" || host.endsWith(".themeparks.wiki")) return "ThemeParks.wiki";
  if (host.endsWith("disneyexperiences.com")) return "Disney Experiences";
  if (host.endsWith("thewaltdisneycompany.com")) return "The Walt Disney Company";
  if (host === "d23.com" || host.endsWith(".d23.com")) return "D23";
  if (host.endsWith("disney.go.com") || host.endsWith("disneyworld.com") || host.endsWith("disneyland.com") || host === "news.disney.com") {
    return "Disney";
  }
  return host;
}

function parseTitle(line) {
  const match = TITLE_RE.exec(line);
  if (!match) return null;
  const monthName = match[1];
  const day = Number(match[2]);
  const year = Number(match[3]);
  const month = MONTH_INDEX[monthName.toLowerCase()];
  const date = isoDateFromParts(year, month, day);
  if (!date) return { invalidCalendar: true, monthName, day, year };
  return { monthName, day, year, date };
}

function parseSourceLine(line) {
  const match = /^Source:\s+(\S.*?)\s*$/.exec(line);
  if (!match) return null;
  let raw = match[1].trim();
  let label = "";
  const linked = /^\[([^\]]*)\]\(([^)]+)\)$/.exec(raw);
  if (linked) {
    label = linked[1].trim();
    raw = linked[2].trim();
  }
  raw = raw.replace(/^<|>$/g, "");
  const urlMatch = /https?:\/\/\S+/.exec(raw);
  if (!urlMatch) return { url: raw, label };
  const url = urlMatch[0].replace(/[)>.,]+$/, "");
  if (!label) label = raw.slice(0, urlMatch.index).trim();
  return { url, label };
}

function parkSlugFromToken(token) {
  if (!token) return undefined;
  return PARK_CODE_TO_SLUG[token.trim().toLowerCase()] ?? null;
}

function appFeatureMention(text) {
  const match = APP_FEATURE_RE.exec(String(text ?? ""));
  return match ? match[0] : null;
}

function factualTokens(text) {
  const found = [];
  const seen = new Set();
  for (const { why, re } of FACTUAL_TOKEN_SOURCES) {
    const hits = String(text ?? "").match(new RegExp(re.source, re.flags)) || [];
    for (const hit of hits) {
      const key = hit.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ token: hit, why });
    }
  }
  return found;
}

function appFeatureProblem(where, word) {
  const named = /\bthe app\b/i.test(word)
    ? ` Name the Disney app instead, for example "My Disney Experience app" or "Disneyland app".`
    : "";
  return `${where} mentions an app feature (${JSON.stringify(word)}).${named} The Parkio for iPhone footer is template text and is not written in the checked copy.`;
}

/**
 * Dates, prices, clock times, closure words, and wait-time numbers in
 * advice must appear in the confirmed text. Opinion with none of those
 * tokens is allowed. This does not judge whether the opinion is good.
 *
 * @param {string} advice
 * @param {string} confirmed
 */
export function unsourcedFactualTokens(advice, confirmed) {
  const hay = String(confirmed ?? "").toLowerCase();
  return factualTokens(advice).filter((hit) => !hay.includes(hit.token.toLowerCase()));
}

/**
 * @typedef {object} CheckedStory
 * @property {number} n
 * @property {string} section
 * @property {string} headline
 * @property {string} body
 * @property {string|null} sourceUrl
 * @property {string} sourceLabel
 * @property {string} whatThisMeans
 * @property {string} category
 * @property {string|undefined} parkSlug
 *
 * @typedef {object} CheckedRide
 * @property {string} name
 * @property {string} parkSlug
 * @property {string} note
 *
 * @typedef {object} CheckedDraft
 * @property {string} titleLine
 * @property {string} monthName
 * @property {number} day
 * @property {number} year
 * @property {string} date
 * @property {string} lede
 * @property {string} emailHeadline
 * @property {CheckedStory[]} stories
 * @property {CheckedRide[]} rides
 */

/**
 * @param {string} raw
 * @returns {{ ok: boolean, problems: string[], draft: CheckedDraft|null }}
 */
function sectionKeyForHeading(line) {
  const heading = line.replace(/^##\s+/, "").trim().toLowerCase();
  return CANONICAL_SECTIONS.find(([, name]) => name.toLowerCase() === heading)?.[0] ?? null;
}

export function parseDriveDraft(raw) {
  const problems = [];
  const text = normalizeDriveMarkdown(raw);
  const lines = text.split("\n");
  let i = 0;
  while (i < lines.length && lines[i].trim() === "") i += 1;
  if (i >= lines.length) {
    return { ok: false, problems: ["checked copy is empty"], draft: null };
  }

  const titleLine = lines[i].trim();
  i += 1;
  if (OLD_COMMA_TITLE_RE.test(titleLine)) {
    return { ok: false, problems: [OLD_COMMA_MESSAGE], draft: null };
  }
  if (OLD_WEEKDAY_TITLE_RE.test(titleLine)) {
    return { ok: false, problems: [OLD_WEEKDAY_MESSAGE], draft: null };
  }
  if (OLD_COLON_TITLE_RE.test(titleLine)) {
    return { ok: false, problems: [OLD_COLON_MESSAGE], draft: null };
  }
  const title = parseTitle(titleLine);
  if (!title) {
    problems.push(
      `title must be "Parkio Daily for Month D, YYYY" with a real calendar date (got: ${JSON.stringify(titleLine)})`,
    );
  } else if (title.invalidCalendar) {
    problems.push(`title date ${title.monthName} ${title.day}, ${title.year} is not a real calendar date`);
  }

  let emailHeadline = "";
  const teaserParts = [];
  let teaserLines = [];
  while (i < lines.length && !/^##\s+/.test(lines[i]) && !/^\d+\.\s+\S/.test(lines[i].trim())) {
    const trimmed = lines[i].trim();
    const email = /^Email headline:\s*(\S.*)$/i.exec(trimmed);
    if (email && !emailHeadline && teaserLines.length === 0 && teaserParts.length === 0) {
      emailHeadline = collapseWs(email[1]);
      const app = appFeatureMention(emailHeadline);
      if (app) {
        problems.push(appFeatureProblem("email headline", app));
      }
      i += 1;
      continue;
    }
    if (trimmed === "") {
      if (teaserLines.length) {
        teaserParts.push(collapseWs(teaserLines.join(" ")));
        teaserLines = [];
      }
    } else {
      teaserLines.push(trimmed);
    }
    i += 1;
  }
  if (teaserLines.length) teaserParts.push(collapseWs(teaserLines.join(" ")));
  if (i < lines.length && /^\d+\.\s+\S/.test(lines[i].trim())) {
    return { ok: false, problems: [OLD_NUMBERED_MESSAGE], draft: null };
  }
  const lede = teaserParts[0] ?? "";
  if (teaserParts.length === 0) problems.push("checked copy has no teaser");
  else if (teaserParts.length > 1) problems.push("the teaser must be one paragraph");

  const stories = [];
  const rides = [];
  const seenSections = [];
  let section = null;
  let story = null;

  const finishStory = () => {
    if (!story) return;
    const body = collapseWs(story.bodyLines.join(" "));
    const headline = story.headline;
    if (!headline) problems.push("a story has an empty headline");
    if (!body) problems.push(`story ${JSON.stringify(headline)} has an empty body`);
    if (story.whatToDo) {
      problems.push(
        `old format: story ${JSON.stringify(headline)} has a "What to do" line. The Nov 20 label is "What this means for your day".`,
      );
    }
    if (section === "icymi" && story.whatThisMeans) {
      problems.push(
        `story ${JSON.stringify(headline)} has a "What this means for your day" line. ICYMI items on the Nov 20 issue do not.`,
      );
    }
    if (INSIGHT_SECTIONS.has(section) && !story.whatThisMeans) {
      problems.push(
        `story ${JSON.stringify(headline)} is missing a "What this means for your day" line`,
      );
    }
    let category = "";
    if (story.categoryRaw) {
      category = INSIGHT_CATEGORIES.get(story.categoryRaw.toLowerCase()) ?? "";
      if (!category) {
        problems.push(
          `story ${JSON.stringify(headline)} category ${JSON.stringify(story.categoryRaw)} is not Avoid / Risk, Timing Advantage, Opportunity, or Crowd Impact`,
        );
      }
    } else if (INSIGHT_SECTIONS.has(section) && story.whatThisMeans) {
      problems.push(`story ${JSON.stringify(headline)} is missing a Category line`);
    }
    let parkSlug;
    if (story.parkRaw) {
      parkSlug = parkSlugFromToken(story.parkRaw);
      if (!parkSlug) problems.push(`story ${JSON.stringify(headline)} park ${JSON.stringify(story.parkRaw)} is not a park code`);
    }
    if (!story.sourceUrl) problems.push(`story ${JSON.stringify(headline)} has no Source: URL`);
    else if (!canonicalSourceUrl(story.sourceUrl)) {
      problems.push(`story ${JSON.stringify(headline)} Source: is not an http(s) URL`);
    }
    stories.push({
      n: stories.length + 1,
      section,
      headline,
      body,
      sourceUrl: story.sourceUrl,
      sourceLabel: story.sourceLabel,
      whatThisMeans: story.whatThisMeans,
      category,
      parkSlug: parkSlug || undefined,
    });
    story = null;
  };

  while (i < lines.length) {
    const line = lines[i].trim();
    i += 1;
    if (line === "") continue;
    if (/^##\s+/.test(line)) {
      finishStory();
      const key = sectionKeyForHeading(line);
      if (!key) {
        problems.push(`unknown section ${JSON.stringify(line)}`);
        section = null;
        continue;
      }
      if (seenSections.includes(key)) problems.push(`section ${JSON.stringify(line)} is repeated`);
      const previous = seenSections.length ? CANONICAL_SECTIONS.findIndex(([id]) => id === seenSections[seenSections.length - 1]) : -1;
      const index = CANONICAL_SECTIONS.findIndex(([id]) => id === key);
      if (index < previous) {
        problems.push(
          `section ${JSON.stringify(CANONICAL_SECTIONS[index][1])} is out of the Nov 20 order (Best rides right now, Breaking news, Big news, Top stories, ICYMI, Spotlight)`,
        );
      }
      seenSections.push(key);
      section = key;
      continue;
    }
    if (!section) {
      problems.push(`unexpected text before the first section: ${JSON.stringify(line)}`);
      continue;
    }
    if (section === "rightNow") {
      const parts = line.replace(/^-\s+/, "").split("|").map((part) => part.trim());
      if (!line.startsWith("- ") || parts.length !== 3 || parts.some((part) => part === "")) {
        problems.push(`ride pick must be "- Name | park code | one-line reason" (got: ${JSON.stringify(line)})`);
        continue;
      }
      const parkSlug = parkSlugFromToken(parts[1]);
      if (!parkSlug) problems.push(`ride pick ${JSON.stringify(parts[0])} park ${JSON.stringify(parts[1])} is not a park code`);
      rides.push({ name: parts[0], parkSlug: parkSlug || "", note: parts[2] });
      continue;
    }
    if (/^###\s+/.test(line)) {
      finishStory();
      story = {
        headline: collapseWs(line.replace(/^###\s+/, "")),
        bodyLines: [],
        whatThisMeans: "",
        whatToDo: false,
        categoryRaw: "",
        parkRaw: "",
        sourceUrl: null,
        sourceLabel: "",
      };
      continue;
    }
    if (!story) {
      problems.push(`unexpected text in ${section}: ${JSON.stringify(line)}`);
      continue;
    }
    if (/^What to do:/i.test(line)) {
      story.whatToDo = true;
      continue;
    }
    const means = /^What this means for your day:\s*(\S.*)$/i.exec(line);
    if (means) {
      story.whatThisMeans = collapseWs(means[1]);
      continue;
    }
    const category = /^Category:\s*(\S.*)$/i.exec(line);
    if (category) {
      story.categoryRaw = collapseWs(category[1]);
      continue;
    }
    const park = /^Park:\s*(\S.*)$/i.exec(line);
    if (park) {
      story.parkRaw = collapseWs(park[1]);
      continue;
    }
    if (/^Source:\s+\S/.test(line)) {
      const parsed = parseSourceLine(line);
      story.sourceUrl = parsed?.url ?? null;
      story.sourceLabel = parsed?.label ?? "";
      continue;
    }
    story.bodyLines.push(line);
  }
  finishStory();

  const present = new Set(seenSections);
  const onlyOldTrio = present.size > 0 && [...present].every((key) => key === "bignews" || key === "topstories" || key === "icymi");
  if (onlyOldTrio) problems.push(OLD_LAYOUT_MESSAGE);
  else {
    for (const key of REQUIRED_SECTIONS) {
      if (!present.has(key)) {
        const heading = CANONICAL_SECTIONS.find(([id]) => id === key)[1];
        problems.push(`missing section "${heading}"`);
      }
    }
  }
  if (present.has("rightNow") && rides.length !== 3) {
    problems.push(`Best rides right now must have exactly 3 picks (got ${rides.length})`);
  }
  const headlines = stories.map((item) => item.headline);
  if (new Set(headlines).size !== headlines.length) problems.push("two stories share a headline");

  const draft = title && !title.invalidCalendar
    ? {
      titleLine,
      monthName: title.monthName,
      day: title.day,
      year: title.year,
      date: title.date,
      lede,
      emailHeadline,
      stories,
      rides,
    }
    : null;
  return { ok: problems.length === 0, problems, draft };
}

function requireNote(value, label, problems) {
  if (typeof value !== "string" || collapseWs(value) === "") problems.push(`${label} is missing a note`);
}

function requireSentencesCut(value, label, problems) {
  if (!Array.isArray(value)) {
    problems.push(`${label} sentencesCut must be an array`);
    return [];
  }
  const sentences = [];
  for (const sentence of value) {
    if (typeof sentence !== "string" || collapseWs(sentence) === "") {
      problems.push(`${label} has an empty sentencesCut entry`);
      continue;
    }
    sentences.push(collapseWs(sentence));
  }
  return sentences;
}

function sentenceStillPresent(sentence, ...chunks) {
  const needle = collapseWs(sentence);
  return chunks.some((chunk) => collapseWs(chunk).includes(needle));
}

/**
 * @param {{ markdown: string, log: object|string, expectedDate: string }} input
 */
export function validateCheckedIssue({ markdown, log, expectedDate }) {
  const problems = [];
  const expected = parseIsoDate(expectedDate);
  if (!expected) problems.push(`expected date ${JSON.stringify(expectedDate)} is not a real YYYY-MM-DD`);

  const parsed = parseDriveDraft(markdown);
  problems.push(...parsed.problems);
  const draft = parsed.draft;

  let record = log;
  if (typeof log === "string") {
    try {
      record = JSON.parse(log);
    } catch (err) {
      problems.push(`fact-check log is not JSON (${err.message})`);
      record = null;
    }
  }
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    if (record !== null) problems.push("fact-check log must be a JSON object");
    return { ok: false, problems, draft, post: null, passed: 0, cut: 0 };
  }

  if (expected && record.date !== expected) {
    problems.push(`fact-check log date ${JSON.stringify(record.date)} does not match ${expected}`);
  }
  if (expected && record.draftTitle !== `Parkio Daily ${expected}`) {
    problems.push(`fact-check log draftTitle must be "Parkio Daily ${expected}"`);
  }
  if (record.checker !== "grok") problems.push(`fact-check log checker must be "grok"`);
  if (expected && etCalendarDate(record.checkedAt) !== expected) {
    problems.push(`fact-check log checkedAt must fall on ${expected} in America/New_York`);
  }
  if (draft && expected && draft.date !== expected) {
    problems.push(`checked copy date ${draft.date} does not match ${expected}`);
  }

  const lede = record.lede;
  const ledeSentences = [];
  if (!lede || typeof lede !== "object" || Array.isArray(lede)) {
    problems.push("fact-check log is missing a lede entry");
  } else {
    if (lede.verdict !== "pass") problems.push("lede did not pass fact-check");
    if (!canonicalSourceUrl(lede.sourceUrl)) problems.push("lede is missing a source URL");
    else if (sourceTierForUrl(lede.sourceUrl) !== "official" && sourceTierForUrl(lede.sourceUrl) !== "primary") {
      problems.push("lede source must be official or primary");
    }
    if (lede.sourceTier !== "official" && lede.sourceTier !== "primary") {
      problems.push('lede sourceTier must be "official" or "primary"');
    } else if (canonicalSourceUrl(lede.sourceUrl) && lede.sourceTier !== sourceTierForUrl(lede.sourceUrl)) {
      problems.push("lede sourceTier does not match its source URL");
    }
    requireNote(lede.note, "lede", problems);
    ledeSentences.push(...requireSentencesCut(lede.sentencesCut, "lede", problems));
  }

  if (!Array.isArray(record.stories)) {
    problems.push("fact-check log stories must be an array");
    return finish(problems, draft, 0, 0);
  }

  const passes = [];
  const cuts = [];
  const seen = new Set();
  for (const [index, story] of record.stories.entries()) {
    const label = `log story ${index + 1}`;
    if (!story || typeof story !== "object" || Array.isArray(story)) {
      problems.push(`${label} is not an object`);
      continue;
    }
    const headline = collapseWs(story.headline);
    if (!headline) problems.push(`${label} is missing a headline`);
    else if (seen.has(headline)) problems.push(`fact-check log repeats headline ${JSON.stringify(headline)}`);
    else seen.add(headline);
    if (story.verdict !== "pass" && story.verdict !== "cut") {
      problems.push(`${label} (${headline}) verdict must be "pass" or "cut"`);
    }
    if (!canonicalSourceUrl(story.sourceUrl)) problems.push(`${label} (${headline}) is missing a source URL`);
    const derivedTier = sourceTierForUrl(story.sourceUrl);
    if (story.sourceTier !== "official" && story.sourceTier !== "primary" && story.sourceTier !== "secondary") {
      problems.push(`${label} (${headline}) sourceTier must be "official", "primary", or "secondary"`);
    } else if (derivedTier && story.sourceTier !== derivedTier) {
      problems.push(`${label} (${headline}) sourceTier ${story.sourceTier} does not match the source URL (${derivedTier})`);
    } else if (canonicalSourceUrl(story.sourceUrl) && !derivedTier) {
      problems.push(`${label} (${headline}) source URL is not a known official, primary, or secondary host`);
    }
    requireNote(story.note, `${label} (${headline})`, problems);
    const sentences = requireSentencesCut(story.sentencesCut, `${label} (${headline})`, problems);
    const entry = {
      headline,
      verdict: story.verdict,
      sourceUrl: story.sourceUrl,
      sourceTier: story.sourceTier,
      sentencesCut: sentences,
      note: story.note,
    };
    if (story.verdict === "pass") passes.push(entry);
    else if (story.verdict === "cut") cuts.push(entry);
  }

  const markdownStories = draft?.stories ?? [];
  const byHeadline = new Map(markdownStories.map((story) => [story.headline, story]));

  for (const story of markdownStories) {
    const logged = passes.find((entry) => entry.headline === story.headline);
    if (!logged) {
      problems.push(`story ${JSON.stringify(story.headline)} is in the checked copy but has no passing log entry`);
      continue;
    }
    if (canonicalSourceUrl(story.sourceUrl) !== canonicalSourceUrl(logged.sourceUrl)) {
      problems.push(`story ${JSON.stringify(story.headline)} Source: URL does not match the fact-check log`);
    }
    if (logged.sourceTier === "secondary" && !hasSecondaryAttribution(`${story.headline} ${story.body}`)) {
      problems.push(
        `story ${JSON.stringify(story.headline)} is backed only by a fan site and is not labeled as secondary reporting`,
      );
    }
  }
  const lead = markdownStories.find((story) =>
    story.section === "breaking" || story.section === "bignews" || story.section === "topstories",
  );
  if (lead && !LEAD_MAY_BE_SECONDARY) {
    const leadLog = passes.find((entry) => entry.headline === lead.headline);
    if (leadLog && leadLog.sourceTier === "secondary") {
      problems.push("the lead story is secondary-only; it must be official or primary");
    }
  }
  for (const entry of passes) {
    if (!byHeadline.has(entry.headline)) {
      problems.push(`log says ${JSON.stringify(entry.headline)} passed but it is not in the checked copy`);
    }
  }
  for (const entry of cuts) {
    if (byHeadline.has(entry.headline)) {
      problems.push(`story ${JSON.stringify(entry.headline)} was cut but is still in the checked copy`);
    }
  }

  const survivingText = [
    draft?.lede ?? "",
    draft?.emailHeadline ?? "",
    ...markdownStories.map((story) => `${story.headline} ${story.body} ${story.whatThisMeans}`),
    ...(draft?.rides ?? []).map((ride) => `${ride.name} ${ride.note}`),
  ];
  for (const sentence of ledeSentences) {
    if (sentenceStillPresent(sentence, ...survivingText)) {
      problems.push("a sentence the lede fact-check cut is still in the checked copy");
    }
  }
  for (const entry of [...passes, ...cuts]) {
    for (const sentence of entry.sentencesCut) {
      if (sentenceStillPresent(sentence, ...survivingText)) {
        problems.push(`a sentence cut from ${JSON.stringify(entry.headline)} is still in the checked copy`);
      }
    }
  }

  for (const story of markdownStories) {
    const where = `story ${JSON.stringify(story.headline)}`;
    for (const [field, text] of [
      ["headline", story.headline],
      ["body", story.body],
      ["What this means for your day", story.whatThisMeans],
    ]) {
      const app = appFeatureMention(text);
      if (app) {
        problems.push(appFeatureProblem(`${where} ${field}`, app));
      }
    }
    if (story.whatThisMeans) {
      const confirmed = `${story.headline} ${story.body} ${story.sourceLabel}`;
      for (const hit of unsourcedFactualTokens(story.whatThisMeans, confirmed)) {
        problems.push(
          `${where} What this means mentions ${JSON.stringify(hit.token)} (${hit.why}), which is not in that story's confirmed headline, body, or source`,
        );
      }
    }
  }
  const confirmedIssue = markdownStories
    .map((story) => `${story.headline} ${story.body} ${story.sourceLabel}`)
    .join(" ");
  for (const ride of draft?.rides ?? []) {
    const app = appFeatureMention(`${ride.name} ${ride.note}`);
    if (app) {
      problems.push(
        appFeatureProblem(`ride pick ${JSON.stringify(ride.name)}`, app),
      );
    }
    for (const hit of unsourcedFactualTokens(ride.note, confirmedIssue)) {
      problems.push(
        `ride pick ${JSON.stringify(ride.name)} mentions ${JSON.stringify(hit.token)} (${hit.why}), which is not in the checked copy's confirmed facts`,
      );
    }
  }

  if (lede && lede.verdict === "pass" && canonicalSourceUrl(lede.sourceUrl)) {
    const ledeKey = canonicalSourceUrl(lede.sourceUrl);
    const grounded = passes.some((entry) => canonicalSourceUrl(entry.sourceUrl) === ledeKey && byHeadline.has(entry.headline));
    if (!grounded) problems.push("lede source URL must be the source URL of a story that passed");
  }

  const qualifying = passes.filter(
    (entry) => byHeadline.has(entry.headline) && countsTowardMinimum(entry.sourceTier),
  );
  if (qualifying.length < MIN_PASSING_STORIES) {
    const noun = qualifying.length === 1 ? "story" : "stories";
    problems.push(
      `only ${qualifying.length} official or primary ${noun} passed; secondary stories do not count; minimum is ${MIN_PASSING_STORIES}`,
    );
  }

  const checkedAt = typeof record.checkedAt === "string" ? record.checkedAt : undefined;
  return finish(problems, draft, qualifying.length, cuts.length, passes, checkedAt);
}

function finish(problems, draft, passed, cut, passes = [], checkedAt) {
  const ok = problems.length === 0 && !!draft;
  const post = ok ? attachTimestamps(buildDailyPost(draft, passes, { passed, cut }), checkedAt) : null;
  return { ok, problems, draft, post, passed, cut };
}

function inferParkSlug(text) {
  const hits = PARK_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([slug]) => slug);
  return hits.length === 1 ? hits[0] : undefined;
}

function teaserFromLede(lede) {
  const text = collapseWs(lede);
  if (text.length <= 220) return text;
  const cut = text.slice(0, 217).replace(/\s+\S*$/, "");
  return `${cut || text.slice(0, 217)}…`;
}

/**
 * DailyPost JSON in the Nov 20 shape. Slug and date are the only fields
 * the feed uses for guid, link, and pubDate.
 *
 * @param {CheckedDraft} draft
 * @param {{ headline: string, sourceUrl: string, sourceTier?: string }[]} passes
 * @param {{ passed: number, cut: number }} counts
 */
export function buildDailyPost(draft, passes, counts) {
  const sections = {
    breaking: [],
    bignews: [],
    topstories: [],
    icymi: [],
    spotlight: [],
  };
  for (const story of draft.stories) {
    const logged = passes.find((entry) => entry.headline === story.headline);
    const item = {
      title: story.headline,
      body: story.body,
      source: {
        label: story.sourceLabel || sourceLabel(story.sourceUrl),
        url: story.sourceUrl,
        tier: logged?.sourceTier,
      },
    };
    const parkSlug = story.parkSlug || inferParkSlug(`${story.headline} ${story.body}`);
    if (parkSlug) item.parkSlug = parkSlug;
    if (story.whatThisMeans) {
      item.parkioInsight = { category: story.category, text: story.whatThisMeans };
    }
    sections[story.section].push(item);
  }
  const lead = draft.stories.find((story) =>
    story.section === "breaking" || story.section === "bignews" || story.section === "topstories",
  );
  const rawHeadline = collapseWs(draft.emailHeadline || lead?.headline || "");
  const emailTitle = /^Parkio Daily:/i.test(rawHeadline) ? rawHeadline : `Parkio Daily: ${rawHeadline}`;
  return {
    title: draft.titleLine,
    emailTitle,
    slug: `parkio-daily-${draft.date}`,
    date: draft.date,
    teaser: teaserFromLede(draft.lede),
    rightNow: {
      headline: "Best rides right now",
      rides: draft.rides.map((ride) => ({
        name: ride.name,
        parkSlug: ride.parkSlug,
        note: ride.note,
      })),
    },
    sections,
    type: "daily-briefing",
    meta: {
      aiGenerated: true,
      sources: [...new Set(draft.stories.map((story) => story.sourceLabel || sourceLabel(story.sourceUrl)))],
      pipeline: "checked-draft",
      factcheck: {
        checker: "grok",
        passed: counts.passed,
        cut: counts.cut,
        minimum: MIN_PASSING_STORIES,
        secondaryCountsTowardMinimum: SECONDARY_COUNTS_TOWARD_MINIMUM,
        leadMayBeSecondary: LEAD_MAY_BE_SECONDARY,
      },
    },
  };
}

export function attachTimestamps(post, checkedAt) {
  return {
    ...post,
    updatedAt: checkedAt,
    meta: { ...post.meta, generatedAt: checkedAt },
  };
}

export function serializePost(post) {
  return `${JSON.stringify(post, null, 2)}\n`;
}

export function writeDailyPost({ root, post }) {
  const date = parseIsoDate(post?.date);
  if (!date || post.slug !== `parkio-daily-${date}`) {
    return { ok: false, problems: ["refusing to write a post whose slug and date are not a real Daily"] };
  }
  const jsonRel = guideJsonRel(date);
  const social = socialRel(date);
  if (existsSync(path.join(root, jsonRel)) || existsSync(path.join(root, social))) {
    return {
      ok: false,
      problems: [`refusing to write ${jsonRel}: a Daily for ${date} is already in the repo`],
    };
  }
  const dest = path.join(root, jsonRel);
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, serializePost(post));
  return { ok: true, problems: [], path: jsonRel };
}

function git(cwd, args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

/**
 * The tip commit of the check branch must be the checker identity and
 * must touch exactly today's two checked-copy files. The publish job
 * never merges this commit.
 */
export function assertCheckedCommit({ rev, date, authorName, authorEmail, changedPaths }) {
  const problems = [];
  if (!parseIsoDate(date)) problems.push(`checked-copy commit date ${JSON.stringify(date)} is not a real YYYY-MM-DD`);
  if (authorName !== CHECKER_AUTHOR_NAME || authorEmail !== CHECKER_AUTHOR_EMAIL) {
    problems.push(
      `checked-copy commit author must be ${CHECKER_AUTHOR_NAME} <${CHECKER_AUTHOR_EMAIL}>, got ${authorName} <${authorEmail}>`,
    );
  }
  const expected = [checkedMarkdownRel(date), checkedLogRel(date)].sort();
  const got = [...changedPaths].map((p) => p.trim()).filter(Boolean).sort();
  if (got.length !== expected.length || got.some((p, i) => p !== expected[i])) {
    problems.push(`checked-copy commit must change only ${expected.join(" and ")}; got ${got.join(", ") || "(none)"}`);
  }
  return { ok: problems.length === 0, problems };
}

export function readCheckedCommit(cwd, rev, date) {
  if (typeof rev !== "string" || rev.startsWith("-") || /\s/.test(rev)) {
    return { ok: false, problems: ["checked-copy revision is not a usable git rev"] };
  }
  let authorName;
  let authorEmail;
  let changedPaths;
  try {
    authorName = git(cwd, ["show", "-s", "--format=%an", rev]).trim();
    authorEmail = git(cwd, ["show", "-s", "--format=%ae", rev]).trim();
    changedPaths = git(cwd, ["diff", "--name-only", "-z", `${rev}^`, rev]).split("\0").filter(Boolean);
  } catch {
    return { ok: false, problems: [`checked-copy commit ${rev} is missing or has no parent`] };
  }
  const shape = assertCheckedCommit({ rev, date, authorName, authorEmail, changedPaths });
  if (!shape.ok) return shape;
  try {
    const markdown = git(cwd, ["show", `${rev}:${checkedMarkdownRel(date)}`]);
    const log = git(cwd, ["show", `${rev}:${checkedLogRel(date)}`]);
    const committerAt = git(cwd, ["show", "-s", "--format=%cI", rev]).trim();
    return { ok: true, problems: [], markdown, log, committerAt };
  } catch {
    return { ok: false, problems: [`checked-copy commit ${rev} is missing the markdown or the fact-check log`] };
  }
}

function argValue(argv, flag) {
  const index = argv.indexOf(flag);
  if (index === -1) return undefined;
  return argv[index + 1];
}

function printResult(result, { writePath } = {}) {
  if (!result.ok) {
    for (const problem of result.problems) console.error(`::error::${problem}`);
    console.error("::error::Refusing to publish. No Daily file was written.");
    return;
  }
  const identity = feedIdentity(result.post);
  console.log(
    `checked copy ok: date=${result.post.date} slug=${result.post.slug} passed=${result.passed} cut=${result.cut} guid=${identity.guid}`,
  );
  if (writePath) console.log(`wrote ${writePath}`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `date=${result.post.date}\nslug=${result.post.slug}\n`,
    );
  }
}

function main(argv) {
  const check = argv.includes("--check");
  const write = argv.includes("--write");
  if (check === write) {
    console.error("usage: ingestCheckedDaily.mjs --check|--write --date YYYY-MM-DD [--read-from-commit REV] [--markdown PATH --log PATH] [--root DIR]");
    return 2;
  }
  const root = path.resolve(argValue(argv, "--root") || process.cwd());
  const requested = argValue(argv, "--date");
  const expectedDate = requested ? parseIsoDate(requested) : todayEt();
  if (!expectedDate) {
    console.error(`::error::date must be a real YYYY-MM-DD (got ${JSON.stringify(requested)})`);
    return 1;
  }

  let markdown;
  let logText;
  let committerAt;
  const rev = argValue(argv, "--read-from-commit");
  if (rev) {
    const commit = readCheckedCommit(root, rev, expectedDate);
    if (!commit.ok) {
      printResult({ ok: false, problems: commit.problems });
      return 1;
    }
    markdown = commit.markdown;
    logText = commit.log;
    committerAt = commit.committerAt;
  } else {
    const markdownPath = argValue(argv, "--markdown") || path.join(root, checkedMarkdownRel(expectedDate));
    const logPath = argValue(argv, "--log") || path.join(root, checkedLogRel(expectedDate));
    if (!existsSync(markdownPath) || !existsSync(logPath)) {
      printResult({
        ok: false,
        problems: [`checked copy or fact-check log is missing for ${expectedDate}`],
      });
      return 1;
    }
    markdown = readFileSync(markdownPath, "utf8");
    logText = readFileSync(logPath, "utf8");
  }

  let record;
  try {
    record = JSON.parse(logText);
  } catch (err) {
    printResult({ ok: false, problems: [`fact-check log is not JSON (${err.message})`] });
    return 1;
  }
  const result = validateCheckedIssue({ markdown, log: record, expectedDate });
  if (!result.ok) {
    printResult(result);
    return 1;
  }
  const post = attachTimestamps(result.post, record.checkedAt);
  if (!write) {
    printResult({ ...result, post });
    return 0;
  }
  const nowArg = argValue(argv, "--now");
  const now = nowArg ? new Date(nowArg) : new Date();
  const timetable = [
    ...assertPublishWindow(now, expectedDate).problems,
    ...assertArrivedByDeadline(record.checkedAt, expectedDate, "the checker").problems,
  ];
  if (!rev) {
    timetable.push("refusing to write without --read-from-commit; the branch arrival time has to be checked");
  } else {
    timetable.push(...assertArrivedByDeadline(committerAt, expectedDate, "the checked-copy commit").problems);
  }
  if (timetable.length > 0) {
    printResult({ ok: false, problems: timetable });
    return 1;
  }
  const written = writeDailyPost({ root, post });
  if (!written.ok) {
    printResult({ ok: false, problems: written.problems });
    return 1;
  }
  printResult({ ...result, post }, { writePath: written.path });
  return 0;
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
