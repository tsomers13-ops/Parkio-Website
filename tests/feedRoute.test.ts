// @vitest-environment jsdom
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DailyPost } from "@/lib/guideDaily";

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

/**
 * The 2026-11-27 item was already emailed. guid, link, and pubDate are
 * derived only from slug and date (app/feed.xml/route.ts renderItem):
 *   link + guid = https://parkio.info/guide/${post.slug}
 *   pubDate = new Date(`${post.date}T10:00:00Z`).toUTCString()
 * Story text, teaser, and updatedAt are not inputs. These bytes match the
 * item live at https://parkio.info/feed.xml on 2026-11-28.
 */
describe("2026-11-27 feed identity stays byte-identical when the issue is edited", () => {
  const LINK_TAG = "<link>https://parkio.info/guide/parkio-daily-2026-11-27</link>";
  const GUID_TAG =
    '<guid isPermaLink="true">https://parkio.info/guide/parkio-daily-2026-11-27</guid>';
  const PUB_TAG = "<pubDate>Fri, 27 Nov 2026 10:00:00 GMT</pubDate>";
  // 16:00 UTC is 11:00 AM Eastern on 2026-11-28, so the 27th is still
  // inside the today/yesterday feed window.
  const now = new Date("2026-11-28T16:00:00Z");

  function identityTags(xml: string) {
    const item = xml.split("<item>").find((part) => part.includes("parkio-daily-2026-11-27"));
    expect(item).toBeTruthy();
    const link = item!.match(/<link>[^<]*<\/link>/)?.[0];
    const guid = item!.match(/<guid isPermaLink="true">[^<]*<\/guid>/)?.[0];
    const pubDate = item!.match(/<pubDate>[^<]*<\/pubDate>/)?.[0];
    return { link, guid, pubDate };
  }

  it("keeps guid, link, and pubDate byte-identical when story text changes", async () => {
    const published = post("2026-11-27", {
      title: "Parkio Daily for Friday, November 27, 2026",
      teaser: "while Magic Kingdom's Fab 50 statues start coming down.",
      sections: {
        topstories: [
          {
            title: "Magic Kingdom's Pirates of the Caribbean closes Jan 11 for most of 2027",
            body: "expected back near the end of 2027",
            parkioInsight: {
              category: "timing-advantage",
              text: "A trip in the first half of 2027 will miss it.",
            },
          },
        ],
      },
    } as Partial<DailyPost>);
    const corrected = post("2026-11-27", {
      title: "Parkio Daily for Friday, November 27, 2026",
      teaser: "Bucky Barnes and Yelena Belova debut at Avengers Campus this week ahead of Doomsday's December 18 release.",
      sections: {
        topstories: [
          {
            title: "Pirates of the Caribbean will be closed for refurbishment beginning January 11, 2027",
            body: "Pirates of the Caribbean will be closed for refurbishment beginning January 11, 2027, and will return near the end of the year with a little bit of new magic.",
          },
        ],
      },
    } as Partial<DailyPost>);

    const before = identityTags(await feedAt(now, [published, post("2026-11-28")]));
    const after = identityTags(await feedAt(now, [corrected, post("2026-11-28")]));

    expect(before).toEqual({ link: LINK_TAG, guid: GUID_TAG, pubDate: PUB_TAG });
    expect(after).toEqual(before);
    expect(await feedAt(now, [published])).not.toBe(await feedAt(now, [corrected]));
  });

  it("the on-disk 2026-11-27 briefing still emits those same three bytes", async () => {
    const realFs = await vi.importActual<typeof import("node:fs")>("node:fs");
    const onDisk = JSON.parse(
      realFs.readFileSync(
        path.join(process.cwd(), "content/guide/daily/parkio-daily-2026-11-27.json"),
        "utf8",
      ),
    ) as DailyPost;
    expect(onDisk.slug).toBe("parkio-daily-2026-11-27");
    expect(onDisk.date).toBe("2026-11-27");

    const tags = identityTags(await feedAt(now, [onDisk, post("2026-11-28")]));
    expect(tags).toEqual({ link: LINK_TAG, guid: GUID_TAG, pubDate: PUB_TAG });
  });
});
