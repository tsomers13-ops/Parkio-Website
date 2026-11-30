import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  THEMEPARKS_WIKI_CREDIT,
  displayShowName,
  showtimesStillToCome,
} from "@/lib/showtimesToday";
import type { ApiEvent } from "@/lib/types";

const TZ = "America/New_York";
// Nov 30, 2026 at 2:30 PM in Orlando.
const NOW = Date.parse("2026-11-30T14:30:00-05:00");

function event(name: string, times: string[], type: ApiEvent["type"] = "show"): ApiEvent {
  return {
    id: name,
    parkSlug: "epcot",
    name,
    type,
    showtimes: times,
    lastUpdated: "2026-11-30T05:01:58Z",
  };
}

describe("showtimesStillToCome", () => {
  it("keeps only today's times still to come, in park time, soonest show first", () => {
    const rows = showtimesStillToCome(
      [
        event("Candlelight Processional at EPCOT International Festival of the Holidays", [
          "2026-11-30T16:45:00-05:00",
          "2026-11-30T18:30:00-05:00",
          "2026-11-30T20:00:00-05:00",
        ]),
        event("JOYFUL! A Celebration of the Season", [
          "2026-11-30T14:00:00-05:00", // already started
          "2026-11-30T15:05:00-05:00",
        ]),
        event("Luminous The Symphony of Us", ["2026-12-01T21:15:00-05:00"]), // tomorrow
        event("Meet Pluto Near EPCOT Main Entrance", ["2026-11-30T14:45:00-05:00"], "meet"),
      ],
      NOW,
      TZ,
    );
    expect(rows.map((r) => r.name)).toEqual([
      "Meet Pluto Near EPCOT Main Entrance",
      "JOYFUL! A Celebration of the Season",
      "Candlelight Processional",
    ]);
    expect(rows[2].times.map((t) => t.label)).toEqual(["4:45 PM", "6:30 PM", "8:00 PM"]);
    expect(rows[1].times.map((t) => t.label)).toEqual(["3:05 PM"]);
    expect(rows[0].type).toBe("meet");
  });

  it("formats in the park's own timezone, not the reader's", () => {
    const rows = showtimesStillToCome(
      [event("World of Color", ["2026-11-30T21:00:00-08:00"])],
      Date.parse("2026-11-30T12:00:00-08:00"),
      "America/Los_Angeles",
    );
    expect(rows[0].times[0].label).toBe("9:00 PM");
  });

  it("returns nothing for missing data or a finished day", () => {
    expect(showtimesStillToCome(null, NOW, TZ)).toEqual([]);
    expect(
      showtimesStillToCome([event("Done", ["2026-11-30T10:00:00-05:00"])], NOW, TZ),
    ).toEqual([]);
  });

  it("drops duplicate and unparseable times", () => {
    const rows = showtimesStillToCome(
      [event("Matsuriza", ["2026-11-30T15:35:00-05:00", "2026-11-30T15:35:00-05:00", "soon"])],
      NOW,
      TZ,
    );
    expect(rows[0].times).toHaveLength(1);
  });
});

describe("displayShowName", () => {
  it("drops the festival suffix and leaves other names alone", () => {
    expect(
      displayShowName("Candlelight Processional at EPCOT International Festival of the Holidays"),
    ).toBe("Candlelight Processional");
    expect(displayShowName("Matsuriza")).toBe("Matsuriza");
  });
});

describe("attribution", () => {
  it("credits ThemeParks.wiki with a link wherever the list renders", () => {
    expect(THEMEPARKS_WIKI_CREDIT).toEqual({
      text: "Powered by ThemeParks.wiki",
      href: "https://www.themeparks.wiki",
    });
    const list = readFileSync("components/ShowtimesTodayList.tsx", "utf8");
    expect(list).toContain("THEMEPARKS_WIKI_CREDIT.href");
    expect(list).toContain("THEMEPARKS_WIKI_CREDIT.text");
  });

  it("reads Parkio's cached API, never themeparks.wiki, from the browser", () => {
    for (const f of [
      "components/ParkShowtimesToday.tsx",
      "components/guide/GuideLiveShowtimes.tsx",
    ]) {
      expect(readFileSync(f, "utf8"), f).not.toContain("themeparksApi");
    }
  });
});
