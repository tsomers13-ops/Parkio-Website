// @vitest-environment jsdom
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RSS_PICK_LABEL, RSS_TIP_LABEL, type DailyPost } from "@/lib/guideDaily";
import { validateCheckedIssue } from "../scripts/parkio-daily/ingestCheckedDaily.mjs";

const DAILY_DIR = path.join(process.cwd(), "content", "guide", "daily");

/** In-memory stand-in for content/guide/daily — mirrors tests/guideDaily.test.ts. */
let files: Record<string, string> = {};

vi.mock("node:fs", () => ({
  default: {
    statSync: (p: string) => {
      if (p === DAILY_DIR) return { isDirectory: () => true };
      throw new Error("ENOENT");
    },
    readdirSync: () => Object.keys(files),
    existsSync: (p: string) => path.basename(p) in files,
    readFileSync: (p: string) => {
      const name = path.basename(p);
      if (!(name in files)) throw new Error("ENOENT");
      return files[name]!;
    },
  },
}));

const { GET } = await import("@/app/feed.xml/route");

function post(date: string, overrides: Partial<DailyPost> = {}): DailyPost {
  return {
    slug: `parkio-daily-${date}`,
    title: `Parkio Daily — ${date}`,
    date,
    teaser: "Today's briefing.",
    ...overrides,
  };
}

function rawPost(date: string, overrides: Partial<DailyPost> = {}) {
  return JSON.stringify(post(date, overrides));
}

function parseXml(xml: string): Document {
  return new DOMParser().parseFromString(xml, "application/xml");
}

function hasParserError(doc: Document): boolean {
  return doc.getElementsByTagName("parsererror").length > 0;
}

async function feedAt(now: Date, posts: DailyPost[]): Promise<string> {
  files = Object.fromEntries(
    posts.map((entry) => [`${entry.slug}.json`, JSON.stringify(entry)]),
  );
  vi.useFakeTimers();
  vi.setSystemTime(now);
  try {
    return await GET().text();
  } finally {
    vi.useRealTimers();
  }
}

beforeEach(() => {
  files = {};
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("/feed.xml rolling today/yesterday window", () => {
  it("resolves today/yesterday by America/New_York calendar date during EDT", async () => {
    const now = new Date("2026-10-17T15:00:00Z");
    const xml = await feedAt(now, [
      post("2026-10-17"),
      post("2026-10-16"),
      post("2026-10-15"),
    ]);
    expect(xml).toContain("parkio-daily-2026-10-17");
    expect(xml).toContain("parkio-daily-2026-10-16");
    expect(xml).not.toContain("parkio-daily-2026-10-15");
  });

  it("resolves a UTC instant that falls on the PRIOR Eastern calendar date", async () => {
    // 02:00 UTC is 22:00 the previous day in America/New_York during EDT
    // (UTC-4) — the exact case that would be wrong if this used UTC
    // calendar dates instead of the Eastern ones.
    const now = new Date("2026-10-17T02:00:00Z");
    const xml = await feedAt(now, [
      post("2026-10-17"),
      post("2026-10-16"),
      post("2026-10-15"),
      post("2026-10-14"),
    ]);
    expect(xml).not.toContain("parkio-daily-2026-10-17");
    expect(xml).toContain("parkio-daily-2026-10-16");
    expect(xml).toContain("parkio-daily-2026-10-15");
    expect(xml).not.toContain("parkio-daily-2026-10-14");
  });

  it("excludes a week-old post that a later app rebuild re-surfaces", async () => {
    const xml = await feedAt(new Date("2026-10-17T15:00:00Z"), [post("2026-10-09")]);
    expect(xml).not.toContain("parkio-daily-2026-10-09");
  });
});

describe("buildFeedXml — strict XML validity", () => {
  const now = new Date("2026-10-17T15:00:00Z");

  it("emits a well-formed RSS shell with no parser errors", async () => {
    const xml = await feedAt(now, [post("2026-10-17")]);
    expect(hasParserError(parseXml(xml))).toBe(false);
  });

  it("escapes &, <, >, quotes, and apostrophes in title/description so the feed still parses", async () => {
    const tricky = post("2026-10-17", {
      title: `Magic Kingdom & EPCOT: "Can't Miss" <Today>`,
      teaser: `Wait times & crowds — don't miss "Pecos Bill" <today>.`,
    });
    const xml = await feedAt(now, [tricky]);
    const doc = parseXml(xml);
    expect(hasParserError(doc)).toBe(false);
    expect(xml).toContain("&amp;");
    expect(xml).toContain("&lt;Today&gt;");
  });

  it("no longer emits undeclared HTML named entities (e.g. &mdash;, &rarr;) anywhere in the feed", async () => {
    const withRideNote = post("2026-10-17", {
      rightNow: { rides: [{ name: "Space Mountain", parkSlug: "magic-kingdom", note: "short wait" }] },
      sections: {
        topstories: [
          {
            title: "Big news",
            parkSlug: "magic-kingdom",
            parkioInsight: { text: "Ride it before noon." },
          },
        ],
      },
    } as Partial<DailyPost>);
    const xml = await feedAt(now, [withRideNote]);
    expect(hasParserError(parseXml(xml))).toBe(false);
    expect(xml).not.toContain("&mdash;");
    expect(xml).not.toContain("&rarr;");
    // The literal replacement characters are still present (as real
    // Unicode text, not entities) — this isn't just deleting content.
    expect(xml).toContain("—");
    expect(xml).toContain("→");
  });

  it("stays valid with multiple eligible items, each carrying tricky characters", async () => {
    const xml = await feedAt(
      now,
      [
        post("2026-10-17", { title: `Today's "Briefing" & More` }),
        post("2026-10-16", { teaser: `<b>Not real HTML</b> & other stuff` }),
      ],
    );
    expect(hasParserError(parseXml(xml))).toBe(false);
  });
});

describe("email parity with the current Daily", () => {
  it("keeps What to do and the park waits link, and states the 6:50 send", async () => {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    files = {
      [`parkio-daily-${today}.json`]: rawPost(today, {
        title: "Parkio Daily: A real headline",
        sections: {
          bignews: [
            {
              title: "A park story",
              body: "One park.",
              parkSlug: "epcot",
              parkioInsight: { category: "opportunity", text: "Go early." },
            },
          ],
          topstories: [
            {
              title: "Today's Walt Disney World hours",
              body: "Hours for several parks.",
            },
          ],
        },
      }),
    };
    const xml = await GET().text();
    expect(xml).toContain("Parkio Daily: A real headline");
    expect(RSS_TIP_LABEL).toBe("What to do (Parkio tip):");
    expect(xml).toContain(`<strong>${RSS_TIP_LABEL}</strong> Go early.`);
    expect(xml).not.toContain("<strong>What to do:</strong>");
    expect(xml).not.toContain("<strong>Parkio tip:</strong>");
    expect(xml).toContain("epcot-wait-times-today");
    expect(xml).toContain("See live waits");
    expect(xml.match(/See live waits/g)).toHaveLength(1);
    expect(xml).not.toContain("parkio.info/wait-times-today");
    expect(xml).toContain("fresh every morning at 6 AM ET");
    expect(xml).not.toContain("fresh every morning at 6:50 AM ET");
  });
});

describe("checked issue RSS matches the Nov 28 Buttondown item", () => {
  const markers = [
    "<strong>What to do (Parkio tip):</strong>",
    "See live waits",
    "Read the full briefing on Parkio Daily",
    "Crowd patterns can change",
    "fresh every morning at 6 AM ET",
  ];

  it("uses the email headline, the tip label, and labeled ride picks", async () => {
    const { readFileSync } = await vi.importActual<typeof import("node:fs")>("node:fs");
    const markdown = readFileSync("fixtures/parkio-daily-checked/sample.md", "utf8");
    const log = JSON.parse(readFileSync("fixtures/parkio-daily-checked/sample.factcheck.json", "utf8"));
    const checked = validateCheckedIssue({
      markdown,
      log,
      expectedDate: "2026-11-28",
    });
    expect(checked.ok, checked.problems?.join("\n")).toBe(true);
    expect(checked.post?.title).toBe("Parkio Daily for November 28, 2026");
    expect(checked.post?.emailTitle).toBe("Parkio Daily: Holiday hours and the festival");

    const fixtureXml = await feedAt(new Date("2026-11-28T15:00:00Z"), [checked.post as DailyPost]);
    const liveShape = JSON.parse(
      readFileSync(path.join(DAILY_DIR, "parkio-daily-2026-11-28.json"), "utf8"),
    ) as DailyPost;
    const liveXml = await feedAt(new Date("2026-11-28T15:00:00Z"), [liveShape]);

    expect(hasParserError(parseXml(fixtureXml))).toBe(false);
    expect(hasParserError(parseXml(liveXml))).toBe(false);
    const fixtureTitle = parseXml(fixtureXml).getElementsByTagName("item")[0]
      ?.getElementsByTagName("title")[0]?.textContent;
    const liveTitle = parseXml(liveXml).getElementsByTagName("item")[0]
      ?.getElementsByTagName("title")[0]?.textContent;
    expect(fixtureTitle).toBe("Parkio Daily: Holiday hours and the festival");
    expect(liveTitle).toBe("Parkio Daily: EPCOT Holidays Kick Off, Avengers Campus Adds Heroes");
    expect(fixtureXml).toContain("<strong>What to do (Parkio tip):</strong>");
    expect(liveXml).toContain("<strong>What to do (Parkio tip):</strong>");
    expect(fixtureXml).not.toContain("<strong>What to do:</strong>");
    expect(fixtureXml).toContain(
      `<p style="margin:0 0 4px;font-weight:700">🏰 Best rides right now</p><ul style="margin:0 0 18px"><li><strong>${RSS_PICK_LABEL}</strong> Space Mountain — A strong choice while the park is still filling in.</li>`,
    );
    expect(RSS_PICK_LABEL).toBe("Our pick:");
    expect(fixtureXml.indexOf("Best rides right now")).toBeLessThan(fixtureXml.indexOf("Walt Disney World hours"));
    const hoursAt = fixtureXml.indexOf("Walt Disney World hours");
    const hoursBlock = fixtureXml.slice(fixtureXml.lastIndexOf("<div", hoursAt), fixtureXml.indexOf("</div>", hoursAt));
    expect(hoursBlock).not.toContain("See live waits");
    expect(fixtureXml).toContain("epcot-wait-times-today");
    expect(fixtureXml).not.toContain("parkio.info/wait-times-today");
    expect(liveXml).not.toContain("Best rides right now");

    const indexes = (xml: string) => {
      const item = xml.slice(xml.indexOf("<item>"));
      return markers.map((marker) => item.indexOf(marker));
    };
    const fixtureAt = indexes(fixtureXml);
    const liveAt = indexes(liveXml);
    expect(fixtureAt.every((n) => n >= 0)).toBe(true);
    expect(liveAt.every((n) => n >= 0)).toBe(true);
    expect([...fixtureAt].sort((a, b) => a - b)).toEqual(fixtureAt);
    expect([...liveAt].sort((a, b) => a - b)).toEqual(liveAt);
  });
});

describe("GET /feed.xml", () => {
  it("does not link the Nov 28 Blizzard Beach story to Magic Kingdom live waits", async () => {
    const { readFileSync } = await vi.importActual<typeof import("node:fs")>("node:fs");
    const raw = readFileSync(
      path.join(DAILY_DIR, "parkio-daily-2026-11-28.json"),
      "utf8",
    );
    files = { "parkio-daily-2026-11-28.json": raw };
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-28T15:00:00Z"));
    try {
      const xml = await GET().text();
      const doc = parseXml(xml);
      expect(hasParserError(doc)).toBe(false);

      const item = [...doc.getElementsByTagName("item")].find((node) =>
        node.getElementsByTagName("guid")[0]?.textContent?.includes("2026-11-28"),
      );
      expect(item).toBeTruthy();
      const guid = item!.getElementsByTagName("guid")[0]?.textContent;
      const link = item!.getElementsByTagName("link")[0]?.textContent;
      const pubDate = item!.getElementsByTagName("pubDate")[0]?.textContent;
      expect(guid).toBe("https://parkio.info/guide/parkio-daily-2026-11-28");
      expect(link).toBe("https://parkio.info/guide/parkio-daily-2026-11-28");
      expect(pubDate).toBe("Sat, 28 Nov 2026 10:00:00 GMT");
      expect(pubDate).toBe(new Date("2026-11-28T10:00:00Z").toUTCString());

      const titleAt = xml.indexOf("Blizzard Beach closure extended through Sunday");
      expect(titleAt).toBeGreaterThan(-1);
      const start = xml.lastIndexOf(`<div style="margin:0 0 18px">`, titleAt);
      const end = xml.indexOf("</div>", titleAt);
      const blizzard = xml.slice(start, end + "</div>".length);
      expect(blizzard).not.toContain("magic-kingdom-wait-times-today");
      expect(blizzard).not.toContain("See live waits");
      expect(blizzard).not.toContain("wait-times-today");
    } finally {
      vi.useRealTimers();
    }
  });

  it("serves a well-formed RSS document with the expected content type", async () => {
    files = {
      "parkio-daily-2026-09-27.json": rawPost("2026-09-27"),
    };
    const res = GET();
    expect(res.headers.get("Content-Type")).toContain("application/rss+xml");
    const xml = await res.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8" ?>')).toBe(true);
    expect(xml).toContain("<rss version=\"2.0\"");
    expect(xml).toContain("<channel>");
    expect(xml).toContain("<title>Parkio Daily</title>");
    expect(xml).toContain("</channel>");
    expect(xml).toContain("</rss>");
    expect(hasParserError(parseXml(xml))).toBe(false);
  });

  it("emits a valid, parser-clean shell with no content directory at all", async () => {
    files = {};
    const xml = await GET().text();
    expect(xml).toContain("<channel>");
    expect(xml).toContain("</rss>");
    expect(hasParserError(parseXml(xml))).toBe(false);
  });
});
