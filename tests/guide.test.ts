import { describe, expect, it } from "vitest";

import {
  GUIDE_POSTS,
  categoryLabel,
  getGuidePost,
  listGuidePosts,
  listGuideSlugs,
} from "@/lib/guide";

describe("getGuidePost", () => {
  it("finds a post by slug", () => {
    const slug = GUIDE_POSTS[0]!.slug;
    expect(getGuidePost(slug)?.slug).toBe(slug);
  });

  it("returns undefined for an unknown slug", () => {
    expect(getGuidePost("no-such-post")).toBeUndefined();
  });
});

describe("listGuidePosts", () => {
  it("sorts newest first, then by slug for stability", () => {
    const posts = listGuidePosts();
    for (let i = 1; i < posts.length; i++) {
      const prev = posts[i - 1]!;
      const curr = posts[i]!;
      if (prev.publishedAt === curr.publishedAt) {
        expect(prev.slug < curr.slug).toBe(true);
      } else {
        expect(prev.publishedAt > curr.publishedAt).toBe(true);
      }
    }
  });

  it("does not mutate the source array", () => {
    const before = GUIDE_POSTS.map((p) => p.slug);
    listGuidePosts();
    expect(GUIDE_POSTS.map((p) => p.slug)).toEqual(before);
  });
});

describe("listGuideSlugs", () => {
  it("returns one unique slug per post", () => {
    const slugs = listGuideSlugs();
    expect(slugs).toHaveLength(GUIDE_POSTS.length);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});

describe("categoryLabel", () => {
  it("labels every category", () => {
    expect(categoryLabel("live")).toBe("Right now");
    expect(categoryLabel("strategy")).toBe("Strategy");
    expect(categoryLabel("parent")).toBe("For parents");
  });
});

describe("post content contract", () => {
  it("gives every post a Do This Now block with an internal primary CTA", () => {
    for (const post of GUIDE_POSTS) {
      expect(post.doThisNow.steps.length, post.slug).toBeGreaterThan(0);
      expect(post.doThisNow.primaryCta.href.startsWith("/"), post.slug).toBe(
        true,
      );
      expect(post.doThisNow.primaryCta.label.length, post.slug).toBeGreaterThan(
        0,
      );
    }
  });

  it("gives every post body blocks and a positive read time", () => {
    for (const post of GUIDE_POSTS) {
      expect(post.blocks.length, post.slug).toBeGreaterThan(0);
      expect(post.readMinutes, post.slug).toBeGreaterThan(0);
    }
  });

  it("uses internal hrefs for related links", () => {
    for (const post of GUIDE_POSTS) {
      for (const cta of post.related ?? []) {
        expect(cta.href.startsWith("/"), `${post.slug}: ${cta.href}`).toBe(
          true,
        );
      }
    }
  });

  it("uses ISO publish dates", () => {
    for (const post of GUIDE_POSTS) {
      expect(post.publishedAt, post.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("seasonal guide links", () => {
  it("points every seasonal link at a real guide post", async () => {
    const { activeSeasonalGuides } = await import(
      "@/components/park/ParkSeasonalGuide"
    );
    const during = new Date("2026-12-01T15:00:00Z");
    const guides = activeSeasonalGuides("epcot", during);
    expect(guides.length).toBeGreaterThan(0);
    for (const g of guides) {
      const slug = g.href.replace("/guide/", "");
      expect(getGuidePost(slug), g.href).toBeDefined();
    }
  });

  it("drops the EPCOT festival link after Dec 30", async () => {
    const { activeSeasonalGuides } = await import(
      "@/components/park/ParkSeasonalGuide"
    );
    // Dec 31, 2026 at 12:30 AM in Orlando.
    expect(
      activeSeasonalGuides("epcot", new Date("2026-12-31T05:30:00Z")),
    ).toHaveLength(0);
    // Dec 30, 2026 at 11:30 PM in Orlando — still on.
    expect(
      activeSeasonalGuides("epcot", new Date("2026-12-31T04:30:00Z")),
    ).toHaveLength(2);
  });
});

describe("Festival of the Holidays food and drink guide", () => {
  const post = getGuidePost("epcot-holiday-food-and-drink")!;
  const lists = post.blocks.filter(
    (b): b is Extract<typeof b, { kind: "list" }> => b.kind === "list",
  );

  it("lists every booth, including Sommerfest, La Poutinerie and the UK Beer Cart", () => {
    // 31 booths plus the Joffrey's latte list.
    expect(lists).toHaveLength(32);
    const intros = lists.map((l) => l.intro ?? "");
    for (const name of ["Sommerfest", "La Poutinerie", "UK Beer Cart"]) {
      expect(intros.some((i) => i.startsWith(name))).toBe(true);
    }
    expect(lists.flatMap((l) => l.items).join(" ")).not.toContain(
      "No holiday items listed",
    );
  });

  it("carries the full Season's Eatings board, not just one highlight", () => {
    const seasons = lists.find((l) => l.intro?.startsWith("Season's Eatings"));
    const text = seasons!.items.join(" ");
    for (const item of [
      "Reuben Croquettes $6.29",
      "Holly Jolly Bánh Mì $6.29",
      "Cranberry-Almond Frangipane Bar $4.99",
      "Beverage Flight $13.50",
      "Seasonal White Wine $7.50",
      "Seasonal Red Wine $6.50",
    ]) {
      expect(text).toContain(item);
    }
  });

  it("follows the Festival Passport on which drinks have alcohol", () => {
    const line = (booth: string, prefix: string) =>
      lists
        .find((l) => l.intro?.startsWith(booth))!
        .items.find((i) => i.startsWith(prefix)) ?? "";
    // The passport lists only the non-alcoholic punch at Block & Hans.
    const blockHans = lists.find((l) => l.intro?.startsWith("Block & Hans"))!;
    expect(blockHans.items.join(" ")).not.toContain("Moonshine");
    expect(line("Shanghai", "Drinks with alcohol:")).toContain("Phoenix Lantern");
    expect(line("Shanghai", "Drinks with alcohol:")).toContain("Peach of Longevity");
    expect(line("Shi Wasu", "Drinks with alcohol:")).toContain("Japanese Punch");
    expect(line("Swirled Showcase", "Drinks with alcohol:")).toContain("Yuletide Float");
    expect(line("Mele Kalikimaka", "Drinks with alcohol:")).toContain("Melon Breeze");
  });

  it("marks the Holiday Cookie Stroll cookies and explains the stroll", () => {
    const text = lists.flatMap((l) => l.items).join(" ");
    expect(text).toContain("Hazelnut Linzer Cookie (cookie stroll)");
    expect(text).toContain("Cranberry-Oatmeal Cookie (plant-based, cookie stroll)");
    expect(text).toContain("Ginger-Molasses Cookie (cookie stroll)");
    expect(text).toContain("Coffee-Mocha Cookie (cookie stroll)");
    expect(text.match(/cookie stroll\)/g)).toHaveLength(9);
    const callouts = post.blocks.filter((b) => b.kind === "callout");
    expect(JSON.stringify(callouts)).toContain("Holiday Cookie Stroll");
  });

  it("gives every booth's food and drink lines a price", () => {
    for (const list of lists) {
      // Joffrey's latte price is in its intro; "Also:" notes the popcorn bucket.
      if (list.intro?.startsWith("Joffrey's")) continue;
      for (const line of list.items.filter((l) => !l.startsWith("Also:"))) {
        expect(line).toMatch(/\$\d/);
      }
    }
  });
});

describe("Festival of the Holidays showtimes guide", () => {
  const post = getGuidePost("epcot-holiday-showtimes")!;
  const text = JSON.stringify(post.blocks);

  it("says where to line up for the Candlelight Processional", () => {
    expect(text).toContain("queue closest to Japan");
    expect(text).toContain("queue closest to Italy");
  });

  it("lists the festival extras from the Festival Passport", () => {
    for (const title of [
      "Olaf's Holiday Tradition Expedition scavenger hunt",
      "Living with the Land: Glimmering Greenhouses",
      "Celebration Countdown presented by Citizen",
      "Festive Fragrances presented by Scentsy",
    ]) {
      expect(text).toContain(title);
    }
  });
});
