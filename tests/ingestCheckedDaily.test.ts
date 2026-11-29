import { Evaluator, Lexer, Parser, data } from "@actions/expressions";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { isAllowedPath } from "../scripts/parkio-daily/validatePublishCandidate.mjs";
import {
  CHECKER_AUTHOR_EMAIL,
  CHECKER_AUTHOR_NAME,
  MIN_PASSING_STORIES,
  assertCheckedCommit,
  LEAD_MAY_BE_SECONDARY,
  SECONDARY_COUNTS_TOWARD_MINIMUM,
  assertArrivedByDeadline,
  assertPublishWindow,
  canonicalSourceUrl,
  feedIdentity,
  hasSecondaryAttribution,
  isOfficialOrPrimaryUrl,
  parseDriveDraft,
  sourceTierForUrl,
  unsourcedFactualTokens,
  validateCheckedIssue,
  writeDailyPost,
} from "../scripts/parkio-daily/ingestCheckedDaily.mjs";

const DATE = "2026-11-28";
const CHECKED_AT = "2026-11-28T06:30:00-05:00";
const PUBLISH_NOW = "2026-11-28T11:50:00Z";
const FESTIVAL = "https://disneyparksblog.com/disney-experiences/festival-of-the-holidays/";
const HOURS = "https://www.themeparks.wiki";
const HEROES = "https://disneyparksblog.com/disney-experiences/avengers-doomsday-at-disney-parks/";
const JOLLYWOOD = "https://disneyworld.disney.go.com/entertainment/hollywood-studios/jollywood-nights/";
const FAN = "https://www.laughingplace.com/w/news/unconfirmed-parade/";

const PASSING = [
  {
    headline: "Today's Walt Disney World hours",
    body: "Magic Kingdom is open 9 AM to 11 PM, EPCOT 9 AM to 9 PM, Disney's Hollywood Studios 9 AM to 7 PM, and Disney's Animal Kingdom 8 AM to 6 PM.",
    sourceUrl: HOURS,
  },
  {
    headline: "EPCOT Festival of the Holidays",
    body: "The festival is open at EPCOT through December 30.",
    sourceUrl: FESTIVAL,
  },
  {
    headline: "Bucky Barnes and Yelena Belova",
    body: "Bucky Barnes and Yelena Belova meet guests at Avengers Campus.",
    sourceUrl: HEROES,
  },
  {
    headline: "Jollywood Nights tickets",
    body: "Jollywood Nights returns to Disney's Hollywood Studios.",
    sourceUrl: JOLLYWOOD,
  },
];

const OPINION = "Worth a look if this is on your list.";

function storyBlock(story: (typeof PASSING)[number] & { what?: string; category?: string; park?: string }) {
  const means = story.what ?? OPINION;
  const category = story.category ?? "Opportunity";
  const park = story.park ? `\nPark: ${story.park}` : "";
  return `### ${story.headline}\n${story.body}\nWhat this means for your day: ${means}\nCategory: ${category}${park}\nSource: ${story.sourceUrl}`;
}

function markdownFor(stories: typeof PASSING, title = "Parkio Daily for November 28, 2026") {
  const blocks = stories.map((story) => storyBlock(story));
  const breaking = blocks[0] ? `## Breaking news\n\n${blocks[0]}\n` : "";
  const spotlight = blocks.length >= 3 ? `## Spotlight\n\n${blocks[blocks.length - 1]}\n` : "";
  const middle = blocks.slice(1, blocks.length >= 3 ? -1 : undefined);
  const big = middle.length ? `## Big news\n\n${middle.join("\n\n")}\n` : "";
  return `${title}\n\nEmail headline: Holiday hours and the festival\n\nJollywood Nights and the EPCOT festival lead a holiday Saturday.\n\n## Best rides right now\n\n- Space Mountain | MK | A strong choice while the park is still filling in.\n- Remy's Ratatouille Adventure | EP | Worth a look if you are already in this part of the park.\n- Slinky Dog Dash | HS | A good fit once you are over this way.\n\n${breaking}\n${big}\n${spotlight}`;
}

function logFor(stories: typeof PASSING, extra: Record<string, unknown>[] = []) {
  return {
    date: DATE,
    draftTitle: `Parkio Daily ${DATE}`,
    checkedAt: CHECKED_AT,
    checker: "grok",
    lede: {
      verdict: "pass",
      sourceUrl: FESTIVAL,
      sourceTier: "official",
      sentencesCut: [],
      note: "The lede only names the festival story, which passed.",
    },
    stories: [
      ...stories.map((story) => ({
        headline: story.headline,
        verdict: "pass",
        sourceUrl: story.sourceUrl,
        sourceTier: sourceTierForUrl(story.sourceUrl),
        sentencesCut: [] as string[],
        note: "Confirmed on the cited page.",
      })),
      ...extra,
    ],
  };
}

function issue(stories = PASSING, extra: Record<string, unknown>[] = []) {
  return validateCheckedIssue({
    markdown: markdownFor(stories),
    log: logFor(stories, extra),
    expectedDate: DATE,
  });
}

describe("Drive draft parsing", () => {
  it("accepts the unescaped draft and a Drive export that escapes periods and URLs", () => {
    const clean = parseDriveDraft(markdownFor(PASSING));
    expect(clean.ok).toBe(true);
    expect(clean.draft?.stories).toHaveLength(4);

    const escaped = markdownFor(PASSING)
      .replaceAll("###", "\\#\\#\\#")
      .replaceAll("##", "\\#\\#")
      .replaceAll("https://", "https\\://");
    const parsed = parseDriveDraft(escaped);
    expect(parsed.ok).toBe(true);
    expect(parsed.draft?.stories[0]?.sourceUrl).toBe(HOURS);
  });

  it("rejects the old comma date title", () => {
    const result = validateCheckedIssue({
      markdown: markdownFor(PASSING, "Parkio Daily, Friday, November 28, 2026"),
      log: logFor(PASSING),
      expectedDate: DATE,
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/old format: the title is a date line/);
  });

  it("rejects a title that is not a real calendar date", () => {
    const result = parseDriveDraft(
      markdownFor(PASSING, "Parkio Daily for February 31, 2026"),
    );
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/not a real calendar date/);
  });

  it("rejects a weekday inside the title and the Big news / Top stories / ICYMI layout", () => {
    const weekday = validateCheckedIssue({
      markdown: markdownFor(PASSING, "Parkio Daily for Saturday, November 28, 2026"),
      log: logFor(PASSING),
      expectedDate: DATE,
    });
    expect(weekday.ok).toBe(false);
    expect(weekday.problems.join(" ")).toMatch(/old format: the title is "Parkio Daily for Weekday/);

    const trio = `Parkio Daily for November 28, 2026

Jollywood Nights and the EPCOT festival lead a holiday Saturday.

## Big news

### EPCOT Festival of the Holidays
The festival is open at EPCOT through December 30.
What this means for your day: ${OPINION}
Category: Opportunity
Source: ${FESTIVAL}

## Top stories

### Bucky Barnes and Yelena Belova
Bucky Barnes and Yelena Belova meet guests at Avengers Campus.
What this means for your day: ${OPINION}
Category: Opportunity
Source: ${HEROES}

## ICYMI

### Jollywood Nights tickets
Jollywood Nights returns to Disney's Hollywood Studios.
Source: ${JOLLYWOOD}
`;
    const layout = validateCheckedIssue({
      markdown: trio,
      log: logFor(PASSING.slice(1)),
      expectedDate: DATE,
    });
    expect(layout.ok).toBe(false);
    expect(layout.problems.join(" ")).toMatch(/old format: this is the Big news \/ Top stories \/ ICYMI layout/);
  });
});

describe("advice labels stay opinion unless the fact is in the story", () => {
  function withTip(headline: string, what: string) {
    const stories = PASSING.map((story) => (story.headline === headline ? { ...story, what } : story));
    return validateCheckedIssue({
      markdown: markdownFor(stories),
      log: logFor(stories),
      expectedDate: DATE,
    });
  }

  it("rejects an unsourced date in a tip and accepts the same date when the story states it", () => {
    const unsourced = withTip("EPCOT Festival of the Holidays", "The festival closes December 31.");
    expect(unsourced.ok).toBe(false);
    expect(unsourced.problems.join(" ")).toMatch(/December 31/);
    expect(unsourced.problems.join(" ")).toMatch(/not in that story's confirmed headline, body, or source/);

    const sourced = withTip(
      "EPCOT Festival of the Holidays",
      "The festival is open at EPCOT through December 30.",
    );
    expect(sourced.ok).toBe(true);
    expect(sourced.post?.sections?.bignews?.[0]?.parkioInsight?.text).toBe(
      "The festival is open at EPCOT through December 30.",
    );
  });

  it("accepts a pure-opinion tip and rejects an app-feature mention", () => {
    const opinion = withTip("EPCOT Festival of the Holidays", OPINION);
    expect(opinion.ok).toBe(true);

    const app = withTip("EPCOT Festival of the Holidays", "Download the Parkio app for a reminder.");
    expect(app.ok).toBe(false);
    expect(app.problems.join(" ")).toMatch(/app feature/);
    expect(app.problems.join(" ")).toMatch(/Parkio/);
  });

  it("rejects a bare 'the app' and allows a named Disney app", () => {
    const bare = withTip("EPCOT Festival of the Holidays", "Check the app before you go.");
    expect(bare.ok).toBe(false);
    expect(bare.problems.join(" ")).toMatch(/"the app"/);
    expect(bare.problems.join(" ")).toMatch(/My Disney Experience app/);

    const named = withTip(
      "EPCOT Festival of the Holidays",
      "Check the My Disney Experience app, or the Disneyland app, before you go.",
    );
    expect(named.ok).toBe(true);
  });

  it("flags unsourced dates, times, and closures, and lets opinion through", () => {
    const tokens = (advice: string, confirmed = "") =>
      unsourcedFactualTokens(advice, confirmed).map((hit: { token: string }) => hit.token.toLowerCase());

    expect(tokens("Plan for Nov 30.")).toContain("nov 30");
    expect(tokens("Plan for Sept 2.")).toContain("sept 2");
    expect(tokens("Plan for 11/30.")).toContain("11/30");
    expect(tokens("Plan for 11/30/2026.")).toEqual(expect.arrayContaining(["11/30/2026", "2026"]));
    expect(tokens("Go today.")).toContain("today");
    expect(tokens("Go tomorrow.")).toContain("tomorrow");
    expect(tokens("Go tonight.")).toContain("tonight");
    expect(tokens("Go this weekend.")).toContain("this weekend");
    expect(tokens("Arrive by 7:30.")).toContain("7:30");
    expect(tokens("It is down for refurbishment.")).toEqual(expect.arrayContaining(["down for", "refurbishment"]));
    expect(tokens("It is down for a refurb.")).toEqual(expect.arrayContaining(["down for", "refurb"]));
    expect(tokens("Expect a 2 hours wait.")).toContain("2 hours");
    expect(tokens("Expect a 2 hrs wait.")).toContain("2 hrs");
    expect(tokens("Plan for November 30.")).toEqual(expect.arrayContaining(["november 30"]));
    expect(tokens("Go on Saturday.")).toContain("saturday");
    expect(tokens("Wait until 2027.")).toContain("2027");
    expect(tokens("It costs $45.")).toContain("$45");
    expect(tokens("Arrive by 7 PM.")).toContain("7 pm");
    expect(tokens("Arrive by 7:30 PM.")).toEqual(expect.arrayContaining(["7:30 pm", "7:30"]));
    expect(tokens("The ride is closed.")).toContain("closed");
    expect(tokens("The ride closes.")).toContain("closes");
    expect(tokens("Expect a 45 min wait.")).toContain("45 min");
    expect(tokens("The opening weekend is quieter.")).toContain("opening weekend");

    expect(tokens("You may want to ride it first.")).toEqual([]);
    expect(tokens("Ride it first if you are close by.")).toEqual([]);
    expect(tokens("Crowds march this way after noon.")).toEqual([]);
    expect(tokens("A great opening act if you start here.")).toEqual([]);
    expect(tokens("The festival is open through December 30.", "The festival is open at EPCOT through December 30.")).toEqual([]);

    const combined = withTip(
      "EPCOT Festival of the Holidays",
      "Space Mountain is down for refurbishment until 11/30.",
    );
    expect(combined.ok).toBe(false);
    expect(combined.problems.join(" ")).toMatch(/refurbishment/);
    expect(combined.problems.join(" ")).toMatch(/11\/30/);
    expect(combined.problems.join(" ")).toMatch(/not in that story's confirmed headline, body, or source/);
  });
});

describe("fact-check log gate", () => {
  it("publishes four passing stories and keeps the feed identity on the slug and date", () => {
    const result = issue(PASSING, [
      {
        headline: "Unconfirmed parade rumor",
        verdict: "cut",
        sourceUrl: FAN,
        sourceTier: "secondary",
        sentencesCut: [],
        note: "Laughing Place is not an official or primary source, and no official page confirmed the parade.",
      },
    ]);
    expect(result.ok).toBe(true);
    expect(result.post?.slug).toBe("parkio-daily-2026-11-28");
    expect(result.post?.date).toBe(DATE);
    expect(result.post?.title).toBe("Parkio Daily for November 28, 2026");
    expect(result.post?.sections?.breaking?.[0]?.parkioInsight?.category).toBe("opportunity");
    expect(result.post?.rightNow?.rides).toHaveLength(3);
    expect(result.post?.rightNow?.rides?.map((ride: { parkSlug?: string }) => ride.parkSlug)).toEqual([
      "magic-kingdom",
      "epcot",
      "hollywood-studios",
    ]);
    expect(result.post?.sections?.breaking?.map((item: { title: string }) => item.title)).toEqual([
      "Today's Walt Disney World hours",
    ]);
    expect(result.post?.sections?.bignews?.map((item: { title: string }) => item.title)).toEqual([
      "EPCOT Festival of the Holidays",
      "Bucky Barnes and Yelena Belova",
    ]);
    expect(result.post?.sections?.spotlight?.map((item: { title: string }) => item.title)).toEqual([
      "Jollywood Nights tickets",
    ]);
    expect(JSON.stringify(result.post)).not.toContain("Unconfirmed parade rumor");
    expect(result.post?.sections?.breaking?.[0]?.parkSlug).toBeUndefined();
    expect(result.post?.sections?.bignews?.[0]?.parkSlug).toBe("epcot");
    const identity = feedIdentity(result.post!);
    expect(identity.guid).toBe("https://parkio.info/guide/parkio-daily-2026-11-28");
    expect(identity.link).toBe(identity.guid);
    expect(identity.guidIsPermaLink).toBe(true);
    expect(identity.pubDate).toBe(new Date("2026-11-28T10:00:00Z").toUTCString());
  });

  it("refuses when the log is not paired with a source URL", () => {
    const log = logFor(PASSING);
    delete (log.stories[1] as { sourceUrl?: string }).sourceUrl;
    const result = validateCheckedIssue({
      markdown: markdownFor(PASSING),
      log,
      expectedDate: DATE,
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/missing a source URL/);
    expect(result.post).toBeNull();
  });

  it("refuses a passing story cited only to a fan site", () => {
    const stories = PASSING.map((story, index) =>
      index === 3 ? { ...story, sourceUrl: FAN } : story,
    );
    const result = issue(stories);
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/not labeled as secondary reporting/);
    expect(isOfficialOrPrimaryUrl(FAN)).toBe(false);
    expect(isOfficialOrPrimaryUrl(HOURS)).toBe(true);
    expect(isOfficialOrPrimaryUrl(JOLLYWOOD)).toBe(true);
    expect(canonicalSourceUrl(`${HOURS}/`)).toBe(canonicalSourceUrl("https://themeparks.wiki"));
  });

  it("refuses when a cut story is still in the copy", () => {
    const stories = [
      ...PASSING,
      {
        headline: "Unconfirmed parade rumor",
        body: "A new parade starts tonight.",
        sourceUrl: FAN,
      },
    ];
    const result = issue(stories, [
      {
        headline: "Unconfirmed parade rumor",
        verdict: "cut",
        sourceUrl: FAN,
        sourceTier: "secondary",
        sentencesCut: [],
        note: "The core claim is not on an official page.",
      },
    ]);
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/was cut but is still in the checked copy/);
  });

  it("refuses when a cut sentence is still in the story", () => {
    const stories = PASSING.map((story, index) =>
      index === 0
        ? {
            ...story,
            body: `${story.body} Early Entry starts 30 minutes before opening.`,
          }
        : story,
    );
    const log = logFor(stories);
    log.stories[0]!.sentencesCut = ["Early Entry starts 30 minutes before opening."];
    const result = validateCheckedIssue({
      markdown: markdownFor(stories),
      log,
      expectedDate: DATE,
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/still in the checked copy/);
  });

  it("refuses when fewer than four stories pass", () => {
    const stories = PASSING.slice(0, 3);
    const result = issue(stories, [
      {
        headline: "Jollywood Nights tickets",
        verdict: "cut",
        sourceUrl: JOLLYWOOD,
        sourceTier: "official",
        sentencesCut: [],
        note: "The date on the official page did not match the draft.",
      },
    ]);
    expect(result.ok).toBe(false);
    expect(result.passed).toBe(3);
    expect(result.problems.join(" ")).toMatch(new RegExp(`minimum is ${MIN_PASSING_STORIES}`));
    expect(MIN_PASSING_STORIES).toBe(4);
  });

  it("refuses a checkedAt timestamp from the previous Eastern day", () => {
    const log = logFor(PASSING);
    log.checkedAt = "2026-11-27T12:10:00-05:00";
    const result = validateCheckedIssue({
      markdown: markdownFor(PASSING),
      log,
      expectedDate: DATE,
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/America\/New_York/);
  });
});

describe("publish paths and an existing Daily", () => {
  it("does not allow the checked copy or the log onto the no-approval publish commit", () => {
    expect(isAllowedPath("content/daily-checked/parkio-daily-2026-11-28.md")).toBe(false);
    expect(isAllowedPath("content/daily-checked/parkio-daily-2026-11-28.factcheck.json")).toBe(false);
    expect(isAllowedPath("content/guide/daily/parkio-daily-2026-11-28.json")).toBe(true);
    expect(isAllowedPath("content/social/parkio-daily-2026-11-28.md")).toBe(true);
  });

  it("refuses to overwrite a Daily that is already in the repo", () => {
    const result = issue();
    const root = mkdtempSync(path.join(os.tmpdir(), "parkio-daily-ingest-"));
    mkdirSync(path.join(root, "content/guide/daily"), { recursive: true });
    writeFileSync(path.join(root, "content/guide/daily/parkio-daily-2026-11-28.json"), "{}\n");
    const written = writeDailyPost({ root, post: result.post });
    expect(written.ok).toBe(false);
    expect(written.problems.join(" ")).toMatch(/already in the repo/);
    expect(readFileSync(path.join(root, "content/guide/daily/parkio-daily-2026-11-28.json"), "utf8")).toBe("{}\n");
  });

  it("keeps the route's guid, link, and pubDate formula", () => {
    const route = readFileSync(path.join(process.cwd(), "app/feed.xml/route.ts"), "utf8");
    expect(route).toContain("const url = `${SITE_URL}/guide/${post.slug}`;");
    expect(route).toContain('const pubDate = new Date(`${post.date}T10:00:00Z`).toUTCString();');
    expect(route).toContain('<guid isPermaLink="true">${url}</guid>');
    expect(route).toContain("<link>${url}</link>");
  });
});

describe("checker commit", () => {
  it("accepts a checker commit that touches only the two checked-copy files", () => {
    const shape = assertCheckedCommit({
      rev: "abc",
      date: DATE,
      authorName: CHECKER_AUTHOR_NAME,
      authorEmail: CHECKER_AUTHOR_EMAIL,
      changedPaths: [
        "content/daily-checked/parkio-daily-2026-11-28.factcheck.json",
        "content/daily-checked/parkio-daily-2026-11-28.md",
      ],
    });
    expect(shape.ok).toBe(true);

    const widened = assertCheckedCommit({
      rev: "abc",
      date: DATE,
      authorName: CHECKER_AUTHOR_NAME,
      authorEmail: CHECKER_AUTHOR_EMAIL,
      changedPaths: [
        "content/daily-checked/parkio-daily-2026-11-28.md",
        "content/daily-checked/parkio-daily-2026-11-28.factcheck.json",
        ".github/workflows/parkio-daily.yml",
      ],
    });
    expect(widened.ok).toBe(false);
  });

  it("checks a real commit and writes the JSON only from that commit", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "parkio-daily-commit-"));
    const git = (args: string[]) =>
      execFileSync("git", args, {
        cwd: root,
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: CHECKER_AUTHOR_NAME,
          GIT_AUTHOR_EMAIL: CHECKER_AUTHOR_EMAIL,
          GIT_COMMITTER_NAME: CHECKER_AUTHOR_NAME,
          GIT_COMMITTER_EMAIL: CHECKER_AUTHOR_EMAIL,
          GIT_AUTHOR_DATE: CHECKED_AT,
          GIT_COMMITTER_DATE: CHECKED_AT,
        },
      });
    git(["init", "-b", "main"]);
    writeFileSync(path.join(root, "README"), "base\n");
    git(["add", "README"]);
    git(["commit", "-m", "base"]);

    const relMd = "content/daily-checked/parkio-daily-2026-11-28.md";
    const relLog = "content/daily-checked/parkio-daily-2026-11-28.factcheck.json";
    mkdirSync(path.dirname(path.join(root, relMd)), { recursive: true });
    writeFileSync(path.join(root, relMd), markdownFor(PASSING));
    writeFileSync(path.join(root, relLog), `${JSON.stringify(logFor(PASSING))}\n`);
    git(["add", relMd, relLog]);
    git(["commit", "-m", "check 2026-11-28"]);

    const check = execFileSync(
      process.execPath,
      [
        path.join(process.cwd(), "scripts/parkio-daily/ingestCheckedDaily.mjs"),
        "--check",
        "--date",
        DATE,
        "--root",
        root,
        "--read-from-commit",
        "HEAD",
      ],
      { encoding: "utf8" },
    );
    expect(check).toContain("guid=https://parkio.info/guide/parkio-daily-2026-11-28");

    execFileSync(
      process.execPath,
      [
        path.join(process.cwd(), "scripts/parkio-daily/ingestCheckedDaily.mjs"),
        "--write",
        "--date",
        DATE,
        "--root",
        root,
        "--read-from-commit",
        "HEAD",
        "--now",
        PUBLISH_NOW,
      ],
      { encoding: "utf8" },
    );
    const written = JSON.parse(
      readFileSync(path.join(root, "content/guide/daily/parkio-daily-2026-11-28.json"), "utf8"),
    );
    expect(written.slug).toBe("parkio-daily-2026-11-28");
    expect(written.date).toBe(DATE);
    expect(written.updatedAt).toBe(CHECKED_AT);
    expect(written.meta.generatedAt).toBe(CHECKED_AT);
    expect(written.rightNow?.rides).toHaveLength(3);

    let failed = false;
    try {
      execFileSync(
        process.execPath,
        [
          path.join(process.cwd(), "scripts/parkio-daily/ingestCheckedDaily.mjs"),
          "--write",
          "--date",
          DATE,
          "--root",
          root,
          "--read-from-commit",
          "HEAD",
          "--now",
          PUBLISH_NOW,
        ],
        { encoding: "utf8" },
      );
    } catch (err) {
      failed = true;
      const stderr = (err as { stderr?: Buffer | string }).stderr?.toString() ?? "";
      expect(`${(err as Error).message}\n${stderr}`).toMatch(/already in the repo/);
    }
    expect(failed).toBe(true);
    expect(existsSync(path.join(root, "content/guide/daily/parkio-daily-2026-11-28.json"))).toBe(true);
  });
});

describe("secondary sources and the 6:50 AM window", () => {
  it("keeps the conservative defaults", () => {
    expect(SECONDARY_COUNTS_TOWARD_MINIMUM).toBe(false);
    expect(LEAD_MAY_BE_SECONDARY).toBe(false);
    expect(hasSecondaryAttribution("WDWNT reports a new popcorn bucket")).toBe(true);
    expect(hasSecondaryAttribution("reported by Laughing Place")).toBe(true);
    expect(hasSecondaryAttribution("A new parade starts tonight.")).toBe(false);
  });

  it("publishes a labeled fan-site story and does not let it fill the floor or the lead", () => {
    const labeled = {
      headline: "A popcorn bucket sighting",
      body: "WDWNT reports a new Doctor Doom popcorn bucket at a Hollywood Studios stand.",
      sourceUrl: "https://www.wdwnt.com/2026/11/doom-bucket/",
    };
    const withLabeled = issue([...PASSING, labeled], []);
    expect(withLabeled.ok).toBe(true);
    expect(withLabeled.passed).toBe(4);
    expect(JSON.stringify(withLabeled.post)).toContain("WDWNT reports");

    const threeOfficial = PASSING.slice(0, 3);
    const short = issue([...threeOfficial, labeled]);
    expect(short.ok).toBe(false);
    expect(short.problems.join(" ")).toMatch(/secondary stories do not count/);
    expect(short.problems.join(" ")).toMatch(/minimum is 4/);

    const lead = issue([labeled, ...PASSING]);
    expect(lead.ok).toBe(false);
    expect(lead.problems.join(" ")).toMatch(/lead story is secondary-only/);
  });

  it("accepts 6:50 AM in both EST and EDT and rejects the other UTC bracket", () => {
    expect(assertPublishWindow(new Date("2026-11-28T11:50:00Z"), DATE).ok).toBe(true);
    expect(assertPublishWindow(new Date("2026-07-15T10:50:00Z"), "2026-07-15").ok).toBe(true);
    expect(assertPublishWindow(new Date("2026-11-28T10:50:00Z"), DATE).ok).toBe(false);
    expect(assertPublishWindow(new Date("2026-07-15T11:50:00Z"), "2026-07-15").ok).toBe(false);
    expect(assertArrivedByDeadline(CHECKED_AT, DATE, "the checker").ok).toBe(true);
    expect(assertArrivedByDeadline("2026-11-28T06:46:00-05:00", DATE, "the checker").ok).toBe(false);
  });
});

function evaluatePublishGate(expression: string, publish: boolean | string | undefined): boolean {
  const parsed = new Parser(new Lexer(expression).lex().tokens, ["github", "inputs", "vars"], []).parse();
  const inputs = new data.Dictionary();
  if (typeof publish === "boolean") inputs.add("publish", new data.BooleanData(publish));
  else if (typeof publish === "string") inputs.add("publish", new data.StringData(publish));
  const github = new data.Dictionary();
  github.add("ref", new data.StringData("refs/heads/main"));
  const vars = new data.Dictionary();
  vars.add("PARKIO_DAILY_NEW_PIPELINE", new data.StringData("enabled"));
  const context = new data.Dictionary();
  context.add("github", github);
  context.add("inputs", inputs);
  context.add("vars", vars);
  const result = new Evaluator(parsed, context).evaluate();
  return result.kind === data.Kind.Boolean && (result as data.BooleanData).value === true;
}

describe("the new workflow cannot send by being merged", () => {
  const workflowPath = path.join(process.cwd(), ".github/workflows/parkio-daily-checked.yml");
  const doc = YAML.parse(readFileSync(workflowPath, "utf8"));

  it("is workflow_dispatch only, with publish defaulting off", () => {
    expect(Object.keys(doc.on)).toEqual(["workflow_dispatch"]);
    expect(doc.on.schedule).toBeUndefined();
    expect(doc.on.workflow_dispatch.inputs.publish.default).toBe(false);
    expect(doc.on.workflow_dispatch.inputs.publish.type).toBe("boolean");
  });

  it("commits and publishes only on main, with the explicit input and the enable variable", () => {
    expect(doc.jobs.commit.if).toContain("refs/heads/main");
    expect(doc.jobs.commit.if).toContain("format('{0}', inputs.publish) == 'true'");
    expect(doc.jobs.commit.if).not.toContain("inputs.publish == 'true'");
    expect(JSON.stringify(doc.jobs.commit.steps)).toContain('[ \\"$PUBLISH_INPUT\\" != \\"true\\" ]');
    expect(doc.jobs.commit.if).toContain("PARKIO_DAILY_NEW_PIPELINE");
    expect(doc.jobs.commit.if).toContain("enabled");
    expect(doc.jobs.publish.secrets.CLOUDFLARE_API_TOKEN).toBe("${{ secrets.CLOUDFLARE_API_TOKEN }}");
    expect(doc.jobs.publish.secrets.CLOUDFLARE_ACCOUNT_ID).toBe("${{ secrets.CLOUDFLARE_ACCOUNT_ID }}");
    expect(doc.jobs.publish.secrets.NEXT_PUBLIC_CARTO_API_KEY).toBe(
      "${{ secrets.NEXT_PUBLIC_CARTO_API_KEY }}",
    );
    expect(doc.jobs.publish.permissions.contents).toBe("write");
    expect(doc.jobs.publish.uses).toBe("./.github/workflows/parkio-daily-publish.yml");
    const runs = JSON.stringify(doc.jobs);
    expect(runs).not.toContain("--now");
  });

  it("keeps the evening check from deploying", () => {
    const validatePath = path.join(process.cwd(), ".github/workflows/parkio-daily-checked-validate.yml");
    const validate = YAML.parse(readFileSync(validatePath, "utf8"));
    const text = readFileSync(validatePath, "utf8");
    expect(Object.keys(validate.on)).toEqual(["workflow_dispatch"]);
    expect(validate.on.schedule).toBeUndefined();
    const runs = JSON.stringify(validate.jobs);
    expect(runs).not.toContain("parkio-daily-publish.yml");
    expect(runs).not.toContain("wrangler deploy");
    expect(runs).not.toContain("--write");
    expect(runs).not.toContain("--now");
    expect(text).toContain("--check");
  });

  it("accepts boolean true and the string true, and rejects false or a missing input", () => {
    const expression = doc.jobs.commit.if as string;
    const cases: Array<{ publish: boolean | string | undefined; pass: boolean }> = [
      { publish: true, pass: true },
      { publish: "true", pass: true },
      { publish: false, pass: false },
      { publish: undefined, pass: false },
    ];
    for (const { publish, pass } of cases) {
      expect(evaluatePublishGate(expression, publish)).toBe(pass);
    }
  });

  it("leaves the old Daily workflow in place, with or without its cron", () => {
    // #57 does not remove the cron, and #60 does. Either order has to pass,
    // including #57 alone, because workers-production.yml runs npm test on
    // whatever main is at the production-release tag.
    const text = readFileSync(path.join(process.cwd(), ".github/workflows/parkio-daily.yml"), "utf8");
    const current = YAML.parse(text);
    const triggers = Object.keys(current.on);
    expect(triggers).toContain("workflow_dispatch");
    expect(triggers).not.toContain("push");
    const schedule = current.on.schedule as Array<{ cron: string }> | null | undefined;
    if (schedule == null) {
      expect(triggers).toEqual(["workflow_dispatch"]);
    } else {
      // Still present, so it is still this file's schedule and has not been rewritten.
      expect(schedule).toEqual([{ cron: "0 11 * * *" }]);
      expect(text).toContain('cron: "0 11 * * *"');
    }
    for (const file of ["parkio-daily-checked.yml", "parkio-daily-checked-validate.yml"]) {
      const doc = YAML.parse(
        readFileSync(path.join(process.cwd(), ".github/workflows", file), "utf8"),
      );
      expect(doc.on.schedule).toBeUndefined();
    }
  });
});
