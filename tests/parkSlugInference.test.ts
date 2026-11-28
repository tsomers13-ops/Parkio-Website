import { describe, expect, it } from "vitest";

import { buildPost, inferParkSlug } from "../scripts/parkio-daily/build.mjs";

const NOV28_BLIZZARD_BEACH = [
  "Blizzard Beach closure extended through Sunday",
  "Inside the Magic reports Disney's Blizzard Beach is now listed as closed all day Sunday, November 29, after an earlier plan to reopen. WDWNT also noted a closure through the weekend amid cold, rainy weather. The site says Typhoon Lagoon is also unavailable.",
].join(" ");

describe("inferParkSlug", () => {
  it("gives water parks no slug", () => {
    expect(inferParkSlug("Blizzard Beach will stay closed Sunday.")).toBeNull();
    expect(inferParkSlug("Typhoon Lagoon is closed for maintenance.")).toBeNull();
  });

  it("gives Disney Springs, resorts, and multi-park stories no slug", () => {
    expect(inferParkSlug("A new shop opened at Disney Springs.")).toBeNull();
    expect(inferParkSlug("The Grand Floridian Resort is renovating its lobby.")).toBeNull();
    expect(inferParkSlug("Construction walls came down at Disneyland Resort.")).toBeNull();
    expect(inferParkSlug("Animal Kingdom Lodge is adding a restaurant.")).toBeNull();
    expect(inferParkSlug("Magic Kingdom and EPCOT both open at 9 AM.")).toBeNull();
    expect(
      inferParkSlug("EPCOT's festival starts Friday. Magic Kingdom is hosting a party the same night."),
    ).toBeNull();
  });

  it("does not let a passing mention or a substring win", () => {
    expect(inferParkSlug("The monorail to Magic Kingdom stopped running.")).toBeNull();
    expect(inferParkSlug("The ferry to Magic Kingdom is delayed until noon.")).toBeNull();
    expect(inferParkSlug("Hollywood Studios waits were shorter than Magic Kingdom.")).toBe(
      "hollywood-studios",
    );
    // "Inside the Magic" and the separate words "magic" and "kingdom"
    // are not the park. A substring match would pick magic-kingdom.
    expect(inferParkSlug("Inside the Magic reports a new popcorn flavor.")).toBeNull();
    expect(
      inferParkSlug("Inside the Magic says the magic of the kingdom lives in a new show."),
    ).toBeNull();
  });

  it("assigns the slug for a clear story about each supported park", () => {
    const cases: [string, string][] = [
      ["Space Mountain reopened at Magic Kingdom.", "magic-kingdom"],
      ["The holiday kitchens are open at EPCOT.", "epcot"],
      ["A new show debuted at Hollywood Studios.", "hollywood-studios"],
      ["A new trail opened at Disney's Animal Kingdom.", "animal-kingdom"],
      ["A new parade starts Friday at Disneyland Park.", "disneyland"],
      ["Bucky Barnes meets guests at Disney California Adventure.", "california-adventure"],
    ];
    for (const [text, slug] of cases) {
      expect(inferParkSlug(text), text).toBe(slug);
    }
  });

  it("gives the Nov 28 Blizzard Beach story no slug", () => {
    expect(inferParkSlug(NOV28_BLIZZARD_BEACH)).toBeNull();
  });
});

describe("buildPost parkSlug", () => {
  it("drops a model slug the story text does not support, and keeps a real one", () => {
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

    expect(post.sections.topstories[0].parkSlug).toBeUndefined();
    expect(post.sections.topstories[0].title).toBe(
      "Blizzard Beach closure extended through Sunday",
    );
    expect(post.sections.topstories[1].parkSlug).toBe("epcot");
  });
});
