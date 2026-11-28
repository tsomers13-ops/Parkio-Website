import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildPost, inferParkSlug } from "../scripts/parkio-daily/build.mjs";

const NOV28_BLIZZARD_BEACH = [
  "Blizzard Beach closure extended through Sunday",
  "Inside the Magic reports Disney's Blizzard Beach is now listed as closed all day Sunday, November 29, after an earlier plan to reopen. WDWNT also noted a closure through the weekend amid cold, rainy weather. The site says Typhoon Lagoon is also unavailable.",
].join(" ");

describe("inferParkSlug", () => {
  it("gives Blizzard Beach, Typhoon Lagoon, and Disney Springs no slug", () => {
    expect(inferParkSlug("Blizzard Beach will stay closed Sunday.", "magic-kingdom")).toBeNull();
    expect(inferParkSlug("Typhoon Lagoon is closed for maintenance.", "epcot")).toBeNull();
    expect(inferParkSlug("A new shop opened at Disney Springs.", "magic-kingdom")).toBeNull();
    expect(inferParkSlug(NOV28_BLIZZARD_BEACH, "magic-kingdom")).toBeNull();
  });

  it("keeps a magic-kingdom slug when the story names no water park or Disney Springs", () => {
    expect(
      inferParkSlug("Space Mountain reopened at Magic Kingdom.", "magic-kingdom"),
    ).toBe("magic-kingdom");
    expect(inferParkSlug("Jungle Cruise is down for a refurbishment.", "magic-kingdom")).toBe(
      "magic-kingdom",
    );
    expect(inferParkSlug("Mickey's Very Merry Christmas Party returns.", "magic-kingdom")).toBe(
      "magic-kingdom",
    );
  });

  it("never changes one slug into a different slug", () => {
    expect(inferParkSlug("Spaceship Earth has a short wait at EPCOT.", "epcot")).toBe("epcot");
    expect(inferParkSlug("Spaceship Earth has a short wait at EPCOT.", "magic-kingdom")).toBe(
      "magic-kingdom",
    );
    expect(inferParkSlug("Avengers Campus added a new meet.", "california-adventure")).toBe(
      "california-adventure",
    );
    expect(inferParkSlug("A new parade is on at Tokyo Disneyland.", null)).toBeNull();
    expect(inferParkSlug("Hong Kong Disneyland extended its hours.", "disneyland")).toBe(
      "disneyland",
    );
    expect(inferParkSlug("Shanghai Disneyland opened a new land.", undefined)).toBeUndefined();
  });

  it("leaves a null slug null", () => {
    expect(inferParkSlug("Space Mountain reopened at Magic Kingdom.", null)).toBeNull();
    expect(inferParkSlug("The holiday kitchens are open at EPCOT.", null)).toBeNull();
  });
});

describe("buildPost parkSlug", () => {
  it("nulls a water-park slug and leaves every other model slug alone", () => {
    const post = buildPost({
      claudeResult: {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              title: "Parkio Daily",
              slug: "parkio-daily-2026-11-28",
              date: "2026-11-28",
              teaser: "EPCOT's Festival of the Holidays opened Friday.",
              sections: {
                topstories: [
                  {
                    title: "Blizzard Beach closure extended through Sunday",
                    body: "Inside the Magic reports Disney's Blizzard Beach is now listed as closed all day Sunday, November 29, after an earlier plan to reopen. WDWNT also noted a closure through the weekend amid cold, rainy weather. The site says Typhoon Lagoon is also unavailable.",
                    parkSlug: "magic-kingdom",
                  },
                  {
                    title: "Holiday kitchens",
                    body: "The holiday kitchens are open at EPCOT.",
                    parkSlug: "magic-kingdom",
                  },
                  {
                    title: "Quiet morning",
                    body: "Magic Kingdom opens at 9.",
                    parkSlug: null,
                  },
                ],
              },
              videos: [],
            }),
          },
        ],
      },
      etDate: "2026-11-28",
      slug: "parkio-daily-2026-11-28",
      niceDate: "November 28, 2026",
      rankedVideos: [],
    });

    expect(post.sections.topstories[0].parkSlug).toBeNull();
    expect(post.sections.topstories[0].title).toBe(
      "Blizzard Beach closure extended through Sunday",
    );
    expect(post.sections.topstories[1].parkSlug).toBe("magic-kingdom");
    expect(post.sections.topstories[2].parkSlug).toBeNull();
  });
});

describe("stored daily stories", () => {
  it("changes a stored slug only by clearing a water park or Disney Springs story", () => {
    const dir = path.join(process.cwd(), "content", "guide", "daily");
    const files = fs.readdirSync(dir).filter((name) => name.endsWith(".json"));
    const place = /\b(?:blizzard beach|typhoon lagoon|disney springs)\b/i;
    let total = 0;
    const changes: { date: string; title: string; oldSlug: string; next: null }[] = [];

    for (const file of files) {
      const post = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      const sections = post.sections ?? {};
      for (const sec of Object.values(sections)) {
        if (!Array.isArray(sec)) continue;
        for (const item of sec) {
          if (!item || typeof item !== "object") continue;
          total += 1;
          const text = `${item.title ?? ""} ${item.body ?? ""}`;
          const next = inferParkSlug(text, item.parkSlug);
          const hadSlug = typeof item.parkSlug === "string" && item.parkSlug.length > 0;
          if (hadSlug && next !== item.parkSlug) {
            expect(next, item.title).toBeNull();
            expect(text, item.title).toMatch(place);
            changes.push({
              date: post.date,
              title: item.title,
              oldSlug: item.parkSlug,
              next: null,
            });
          } else if (item.parkSlug == null) {
            expect(next == null, item.title).toBe(true);
          } else {
            expect(next, item.title).toBe(item.parkSlug);
          }
        }
      }
    }

    expect(total).toBeGreaterThan(2000);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.every((row) => row.next === null)).toBe(true);
  });
});
