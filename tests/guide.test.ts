import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  GUIDE_POSTS,
  categoryLabel,
  getGuidePost,
  guidePostOn,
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
  const menus = post.blocks.filter(
    (b): b is Extract<typeof b, { kind: "menu" }> => b.kind === "menu",
  );
  const lists = post.blocks.filter(
    (b): b is Extract<typeof b, { kind: "list" }> => b.kind === "list",
  );
  const menu = (title: string) => menus.find((m) => m.title.startsWith(title))!;
  const group = (title: string, label: string) =>
    (menu(title).groups.find((g) => g.label === label)?.items ?? []).map(
      (i) => `${i.name} ${i.price}`,
    );
  const allItems = menus.flatMap((m) => m.groups.flatMap((g) => g.items));

  it("lists every booth, including Sommerfest, La Poutinerie and the UK Beer Cart", () => {
    // 31 booths as menus, plus the Joffrey's latte list.
    expect(menus).toHaveLength(31);
    expect(lists.filter((l) => l.intro?.startsWith("Joffrey's"))).toHaveLength(1);
    for (const name of ["Sommerfest", "La Poutinerie", "UK Beer Cart"]) {
      expect(menus.some((m) => m.title.startsWith(name))).toBe(true);
    }
  });

  it("splits every booth into food, drinks and drinks with alcohol, in that order", () => {
    const order = ["Food", "Drinks", "Drinks with alcohol"];
    for (const m of menus) {
      expect(m.groups.length, m.title).toBeGreaterThan(0);
      const labels = m.groups.map((g) => g.label);
      expect(labels, m.title).toEqual(order.filter((l) => labels.includes(l as never)));
      for (const g of m.groups) expect(g.items.length, `${m.title} ${g.label}`).toBeGreaterThan(0);
    }
    // Every item of the 172 is listed once: 168 at the booths, 4 Joffrey's lattes.
    expect(allItems).toHaveLength(168);
  });

  it("matches the festival data file item for item", () => {
    const data = JSON.parse(
      readFileSync("docs/festival-of-the-holidays-2026-menus.json", "utf8"),
    ) as {
      booths: Array<{
        id: string;
        items: Array<{ name: string; kind: string; alcohol: string; price: string }>;
      }>;
    };
    const typeOf = (i: { kind: string; alcohol: string }) =>
      i.kind === "food" ? "Food" : i.alcohol === "always" ? "Drinks with alcohol" : "Drinks";
    const booths = data.booths.filter((b) => !b.id.startsWith("joffrey"));
    expect(booths).toHaveLength(menus.length);
    booths.forEach((b, i) => {
      const m = menus[i];
      for (const label of ["Food", "Drinks", "Drinks with alcohol"]) {
        const want = b.items.filter((it) => typeOf(it) === label);
        const got = m.groups.find((g) => g.label === label)?.items ?? [];
        expect(got.map((g) => g.name.replace(/ \((plant-based|cookie stroll|plant-based, cookie stroll)\)$/, "")), `${m.title} ${label}`).toEqual(
          want.map((w) => w.name),
        );
        expect(got.map((g) => g.price), `${m.title} ${label} prices`).toEqual(
          want.map((w) => w.price),
        );
      }
    });
  });

  it("carries the full Season's Eatings board, not just one highlight", () => {
    const text = menu("Season's Eatings")
      .groups.flatMap((g) => g.items.map((i) => `${i.name} ${i.price}`))
      .join(" ");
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
    // The passport lists only the non-alcoholic punch at Block & Hans.
    expect(JSON.stringify(menu("Block & Hans"))).not.toContain("Moonshine");
    expect(group("Shanghai", "Drinks with alcohol").join(" ")).toContain("Phoenix Lantern");
    expect(group("Shanghai", "Drinks with alcohol").join(" ")).toContain("Peach of Longevity");
    expect(group("Shi Wasu", "Drinks with alcohol").join(" ")).toContain("Japanese Punch");
    expect(group("Swirled Showcase", "Drinks with alcohol").join(" ")).toContain("Yuletide Float");
    expect(group("Mele Kalikimaka", "Drinks with alcohol").join(" ")).toContain("Melon Breeze");
    // Non-alcoholic drinks with a spirited version stay under Drinks.
    expect(group("Yukon", "Drinks").join(" ")).toContain("Frozen Joffrey's Coffee");
  });

  it("marks the Holiday Cookie Stroll cookies and explains the stroll", () => {
    const names = allItems.map((i) => i.name);
    expect(names).toContain("Hazelnut Linzer Cookie (cookie stroll)");
    expect(names).toContain("Cranberry-Oatmeal Cookie (plant-based, cookie stroll)");
    expect(names).toContain("Ginger-Molasses Cookie (cookie stroll)");
    expect(names).toContain("Coffee-Mocha Cookie (cookie stroll)");
    expect(names.filter((n) => n.endsWith("cookie stroll)"))).toHaveLength(9);
    const callouts = post.blocks.filter((b) => b.kind === "callout");
    expect(JSON.stringify(callouts)).toContain("Holiday Cookie Stroll");
  });

  it("gives every booth item a price", () => {
    for (const item of allItems) {
      expect(item.price, item.name).toMatch(/^\$\d/);
    }
  });

  it("keeps the Figment popcorn bucket note on Holiday Hearth Desserts", () => {
    expect(menu("Holiday Hearth Desserts").note).toContain("Figment Holiday Sweater popcorn bucket");
  });
});

describe("Festival of the Holidays showtimes guide", () => {
  const post = getGuidePost("epcot-holiday-showtimes")!;
  const text = JSON.stringify(post.blocks);

  it("says where to line up for the Candlelight Processional", () => {
    expect(text).toContain("queue closest to Japan");
    expect(text).toContain("queue closest to Italy");
  });

  it("shows today's live showtimes ahead of the static lineup", () => {
    const liveAt = post.blocks.findIndex((b) => b.kind === "liveShowtimes");
    const candlelightAt = post.blocks.findIndex(
      (b) => b.kind === "h2" && b.text === "Candlelight Processional",
    );
    expect(liveAt).toBeGreaterThan(-1);
    expect(liveAt).toBeLessThan(candlelightAt);
    expect(post.blocks[liveAt]).toMatchObject({ parkSlug: "epcot" });
    // The narrator schedule stays: live data has no narrators.
    expect(text).toContain("Narrators by date:");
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

describe("guides to an event that is over", () => {
  // Orlando is UTC-5 in winter: the last evening, and just after midnight.
  const lastEvening = new Date("2026-12-31T04:59:00Z");
  const dayAfter = new Date("2026-12-31T05:01:00Z");
  const slugs = ["epcot-holiday-showtimes", "epcot-holiday-food-and-drink"];

  it("leaves the holiday guides alone through the end of Dec 30 in Orlando", () => {
    for (const slug of slugs) {
      const post = getGuidePost(slug)!;
      expect(guidePostOn(post, lastEvening)).toBe(post);
    }
  });

  it("opens with a notice from Dec 31, and says nothing is still running", () => {
    for (const slug of slugs) {
      const post = guidePostOn(getGuidePost(slug)!, dayAfter);
      expect(post.blocks[0]).toMatchObject({ kind: "callout", tone: "warn" });
      expect(JSON.stringify(post.blocks[0])).toContain("ended on December 30");
      expect(post.description).toContain("ended December 30");
      expect(post.updatedAt).toBe("2026-12-31");
      const text = JSON.stringify([post.description, post.blocks, post.doThisNow]);
      expect(text).not.toMatch(/runs (through|November)|before you go|haven't been posted/);
    }
  });

  it("drops the live showtimes, which would list whatever EPCOT has on now", () => {
    const post = guidePostOn(getGuidePost("epcot-holiday-showtimes")!, dayAfter);
    expect(post.blocks.some((b) => b.kind === "liveShowtimes")).toBe(false);
  });

  it("keeps the whole lineup and every menu", () => {
    for (const slug of slugs) {
      const before = getGuidePost(slug)!;
      const after = guidePostOn(before, dayAfter);
      const kept = (kind: string, blocks: typeof before.blocks) =>
        blocks.filter((b) => b.kind === kind);
      for (const kind of ["h2", "list", "tip", "menu"]) {
        expect(kept(kind, after.blocks), `${slug} ${kind}`).toEqual(kept(kind, before.blocks));
      }
    }
  });

  it("changes no other post", () => {
    for (const post of GUIDE_POSTS.filter((p) => !slugs.includes(p.slug))) {
      expect(guidePostOn(post, dayAfter)).toBe(post);
    }
  });
});
