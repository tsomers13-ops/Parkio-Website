import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  apiFallbackEnabled,
  checkRoutineDraft,
  composeDraftPost,
  loadRoutineDraft,
  todaysSlugAndDate,
  tooEarlyForApi,
  videoSummary,
} from "../scripts/parkio-daily/build.mjs";

const etDate = "2026-12-02";
const slug = `parkio-daily-${etDate}`;

function story(title: string, extra: Record<string, unknown> = {}) {
  return {
    title,
    body: `${title}. Two sentences of body text.`,
    source: { label: "Disney Parks Blog", url: "https://disneyparksblog.com/post" },
    parkioInsight: { category: "opportunity", text: "Go early." },
    ...extra,
  };
}

function validDraft(overrides: Record<string, unknown> = {}) {
  return {
    title: "Parkio Daily: Test Day",
    slug,
    date: etDate,
    teaser: "Three things to know today.",
    sections: {
      breaking: [],
      bignews: [story("Big one", { parkSlug: "epcot" })],
      topstories: [story("Second"), story("Third")],
      icymi: [],
      spotlight: [story("Spotlight")],
    },
    ...overrides,
  };
}

describe("checkRoutineDraft", () => {
  it("accepts a well-formed draft for today", () => {
    expect(checkRoutineDraft(validDraft(), { etDate, slug })).toEqual([]);
  });

  it("refuses a draft for another day", () => {
    const problems = checkRoutineDraft(validDraft({ slug: "parkio-daily-2026-12-01", date: "2026-12-01" }), {
      etDate,
      slug,
    });
    expect(problems.join(" ")).toContain("expected");
  });

  it("refuses a story with no https source", () => {
    const d = validDraft();
    (d.sections.topstories[0] as any).source = { label: "x", url: "http://example.com" };
    expect(checkRoutineDraft(d, { etDate, slug }).join(" ")).toContain("https link");
  });

  it("refuses a draft with no bignews or too few stories", () => {
    const d = validDraft();
    d.sections.bignews = [];
    d.sections.topstories = [];
    const problems = checkRoutineDraft(d, { etDate, slug }).join(" ");
    expect(problems).toContain("bignews");
    expect(problems).toContain("needs at least 3");
  });

  it("refuses an unknown insight category", () => {
    const d = validDraft();
    (d.sections.spotlight[0] as any).parkioInsight = { category: "hype", text: "x" };
    expect(checkRoutineDraft(d, { etDate, slug }).join(" ")).toContain("parkioInsight");
  });
});

describe("loadRoutineDraft", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "routine-draft-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("reports a missing file and bad JSON without throwing", () => {
    expect(loadRoutineDraft(path.join(dir, "nope.json"), { etDate, slug }).ok).toBe(false);
    const f = path.join(dir, "bad.json");
    fs.writeFileSync(f, "{not json");
    const r = loadRoutineDraft(f, { etDate, slug });
    expect(r.ok).toBe(false);
    expect(r.reason).toContain("not valid JSON");
  });

  it("loads a good draft", () => {
    const f = path.join(dir, "good.json");
    fs.writeFileSync(f, JSON.stringify(validDraft()));
    expect(loadRoutineDraft(f, { etDate, slug }).ok).toBe(true);
  });
});

describe("composeDraftPost", () => {
  const ranked = [
    {
      videoId: "abc",
      title: "A video",
      channel: "Paging Mr. Morrow",
      publishedAt: "2026-12-01T10:00:00Z",
      thumbnailUrl: "https://i.ytimg.com/vi/abc/mqdefault.jpg",
      viewCount: 10,
      url: "https://www.youtube.com/watch?v=abc",
    },
  ];

  it("keeps the routine's stories, adds the ranked videos with a summary, and marks the writer", () => {
    const draft = { ...validDraft(), rightNow: { rides: [] }, meta: { factCheck: "All 5 checked.", aiGenerated: false } };
    const post = composeDraftPost({ draft, etDate, slug, niceDate: "December 2, 2026", rankedVideos: ranked });
    expect(post.sections.bignews[0].title).toBe("Big one");
    expect(post.videos).toHaveLength(1);
    expect(post.videos[0].summary).toBe("New on YouTube from Paging Mr. Morrow.");
    expect(post.rightNow).toBeUndefined();
    expect(post.meta.writer).toBe("routine-draft");
    expect(post.meta.factCheck).toBe("All 5 checked.");
    expect(post.meta.aiGenerated).toBe(true);
    expect(post.meta.tokens).toBeUndefined();
    expect(post.meta.fallbackReason).toBeUndefined();
    expect(post.type).toBe("daily-briefing");
  });

  it("publishes with no videos when YouTube gave none", () => {
    const post = composeDraftPost({ draft: validDraft(), etDate, slug, niceDate: "December 2, 2026", rankedVideos: [] });
    expect(post.videos).toEqual([]);
  });
});

describe("helpers", () => {
  it("treats only 'off' as turning the API fallback off", () => {
    expect(apiFallbackEnabled(undefined)).toBe(true);
    expect(apiFallbackEnabled("")).toBe(true);
    expect(apiFallbackEnabled("on")).toBe(true);
    expect(apiFallbackEnabled(" OFF ")).toBe(false);
  });

  it("holds the API writer back before 6:40 AM Eastern", () => {
    // 3:30 AM EST, the time GitHub's late backup cron ran on Dec 2, 2026.
    expect(tooEarlyForApi(new Date("2026-12-02T08:30:00Z"))).toBe(true);
    // 6:39 and 6:40 AM EST.
    expect(tooEarlyForApi(new Date("2026-12-02T11:39:00Z"))).toBe(true);
    expect(tooEarlyForApi(new Date("2026-12-02T11:40:00Z"))).toBe(false);
    // 6:45 AM EDT in summer.
    expect(tooEarlyForApi(new Date("2026-07-01T10:45:00Z"))).toBe(false);
    // Late evening is never "early".
    expect(tooEarlyForApi(new Date("2026-12-02T23:55:00Z"))).toBe(false);
    // A bad setting falls back to 06:40.
    expect(tooEarlyForApi(new Date("2026-12-02T08:30:00Z"), "soon")).toBe(true);
  });

  it("writes a plain video line", () => {
    expect(videoSummary({ channel: " Koda " })).toBe("New on YouTube from Koda.");
    expect(videoSummary({})).toBe("New on YouTube.");
  });
});

// Real subprocess, like dailyBuildIdempotency: the entry point's order
// of checks is what matters.
describe("build.mjs writer choice", () => {
  const scriptPath = path.resolve(__dirname, "../scripts/parkio-daily/build.mjs");
  let tmpDir: string;
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "daily-writer-choice-"));
  });
  afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  function run(env: Record<string, string>) {
    const clean = { ...process.env };
    delete clean.ANTHROPIC_API_KEY;
    delete clean.PARKIO_DAILY_DRAFT_PATH;
    delete clean.PARKIO_DAILY_API_FALLBACK;
    delete clean.PARKIO_DAILY_API_NOT_BEFORE;
    try {
      const stdout = execFileSync("node", [scriptPath], {
        cwd: tmpDir,
        encoding: "utf8",
        env: { ...clean, YOUTUBE_API_KEY: "test-unused", ...env },
        timeout: 10_000,
      });
      return { code: 0, out: stdout };
    } catch (err: any) {
      return { code: err.status ?? 1, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
    }
  }

  it("stops without writing anything when there is no draft and the API fallback is off", () => {
    const r = run({ PARKIO_DAILY_API_FALLBACK: "off" });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("PARKIO_DAILY_API_FALLBACK is off");
    const { slug: today } = todaysSlugAndDate();
    expect(fs.existsSync(path.join(tmpDir, "content", "guide", "daily", `${today}.json`))).toBe(false);
  }, 15_000);

  it("refuses a draft for the wrong day and, with the fallback off, writes nothing", () => {
    const f = path.join(tmpDir, "draft.json");
    // A fixed past date, so this never collides with the day the test runs.
    fs.writeFileSync(f, JSON.stringify(validDraft({ slug: "parkio-daily-2000-01-01", date: "2000-01-01" })));
    const r = run({ PARKIO_DAILY_DRAFT_PATH: f, PARKIO_DAILY_API_FALLBACK: "off" });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("Routine draft not used");
  }, 15_000);

  it("writes nothing and calls no API when it runs before the draft can have come", () => {
    const r = run({ PARKIO_DAILY_API_NOT_BEFORE: "24:00" });
    expect(r.code).toBe(0);
    expect(r.out).toContain("Writer: none yet");
    const { slug: today } = todaysSlugAndDate();
    expect(fs.existsSync(path.join(tmpDir, "content", "guide", "daily", `${today}.json`))).toBe(false);
  }, 15_000);

  it("still needs the API key when it falls back to the API writer", () => {
    const r = run({ PARKIO_DAILY_API_NOT_BEFORE: "00:00" });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("ANTHROPIC_API_KEY");
  }, 15_000);
});
