/**
 * Content store for Parkio Guide.
 *
 * NOT a blog. Posts are short, structured, and end in a CTA that
 * sends the reader to an actual Parkio surface (a park page, the
 * parks index, or a specific recommendation card). The shape forces
 * each post to scan in under 30 seconds — no walls of prose.
 *
 * Add posts by appending to GUIDE_POSTS. Type safety prevents shipping
 * a post without a "Do This Now" block + primary CTA.
 */

import { FESTIVAL_OF_THE_HOLIDAYS_2026 } from "./festivalRatingsKeys";
import { todayInOrlando } from "./seasonalDate";
import type { ParkId } from "./types";

/* ──────────────────────── Types ──────────────────────── */

export type GuideCategory = "live" | "strategy" | "parent";

export interface GuideCta {
  /** Short verb-led label, e.g. "Open Magic Kingdom on Parkio". */
  label: string;
  /** Internal Parkio path. Should always start with "/". */
  href: string;
  /**
   * Optional — when set, the detail page can theme the CTA with the
   * park's accent color and surface the park's name in microcopy.
   */
  parkSlug?: ParkId;
}

/**
 * Body block discriminated union. Each post is a short sequence of
 * blocks (3–7 typical). Renderer in components/GuideArticle.tsx
 * handles each kind with a distinct visual treatment.
 */
export type GuideBlock = GuideBlockContent & {
  /**
   * For a post with `ended`: what this block becomes once the event is
   * over. `null` leaves it out. Without it the block stays as it is.
   */
  whenEnded?: GuideBlockContent | null;
};

type GuideBlockContent =
  | { kind: "p"; body: string }
  | { kind: "h2"; text: string }
  | { kind: "list"; intro?: string; items: string[] }
  | { kind: "tip"; title: string; body: string }
  | {
      kind: "callout";
      tone?: "info" | "warn" | "success";
      body: string;
    }
  | {
      /**
       * One festival booth's menu, split into its item types (food,
       * drinks, drinks with alcohol) so a reader can scan one type
       * instead of a long comma list. Empty groups are left out.
       */
      kind: "menu";
      /** Booth name, with its location in parentheses. */
      title: string;
      /**
       * The festival whose shared guest ratings this booth's items show,
       * when its items carry an `id`. See lib/festivalRatings.ts.
       */
      festivalId?: string;
      groups: GuideMenuGroup[];
      /** Short extra line under the groups, e.g. a popcorn bucket. */
      note?: string;
    }
  | {
      /**
       * Today's remaining showtimes for a park, read live from Parkio's
       * own /api/parks/{slug}/live (ThemeParks.wiki upstream) in the
       * reader's browser. Renders nothing when there's no data.
       */
      kind: "liveShowtimes";
      parkSlug: ParkId;
      heading: string;
    };

export type GuideMenuGroupLabel = "Food" | "Drinks" | "Drinks with alcohol";

export interface GuideMenuGroup {
  label: GuideMenuGroupLabel;
  items: Array<{
    /**
     * The item's stable id in the festival data ("<booth-id>/<item-id>"),
     * the same id the iPhone app saves it under. Shared guest ratings are
     * keyed by it.
     */
    id?: string;
    /** Item name, with any marks such as "(plant-based)" or "(cookie stroll)". */
    name: string;
    /** Price as published, e.g. "$6.29" or "$6.25/$9.75". */
    price: string;
  }>;
}

export interface GuidePost {
  slug: string;
  /** Headline. Should match the user's search query when possible. */
  title: string;
  /** SEO meta description AND card preview. ~150–160 chars. */
  description: string;
  category: GuideCategory;
  parkSlug?: ParkId;
  /** ISO date — when the post first went live. */
  publishedAt: string;
  /** ISO date — when content was last edited. Populated for "live" posts. */
  updatedAt?: string;
  readMinutes: number;
  /** Body of the post, rendered top-to-bottom. */
  blocks: GuideBlock[];
  /**
   * Mandatory action block. Shown prominently at the END of every
   * post. The primaryCta is the single most important link on the
   * page — it should always send the user into the live product.
   */
  doThisNow: {
    heading: string;
    steps: string[];
    primaryCta: GuideCta;
  };
  /**
   * Optional secondary pathways into Parkio. Each is rendered as a
   * compact link card under the primary CTA so a reader who isn't
   * ready for the primary action still has somewhere relevant to go.
   */
  related?: GuideCta[];
  /**
   * For a post about an event with a last day. From the first build after
   * that day the page stays up as a record of the event: `notice` opens it,
   * and what is given here replaces what the post said while it was on.
   * See guidePostOn().
   */
  ended?: {
    /** Last day of the event, ISO date, Orlando local time. */
    endsOn: string;
    /** Opens the page, so nobody plans a visit around it. */
    notice: string;
    description: string;
    /** Day the ended version takes over, for the sitemap. */
    updatedAt: string;
    doThisNow: GuidePost["doThisNow"];
  };
}

/* ──────────────────────── Posts ──────────────────────── */

const ENDED_FESTIVAL_NEXT_STEPS: GuidePost["doThisNow"] = {
  heading: "Do this now",
  steps: [
    "Open EPCOT on Parkio to see what's on today",
    "Check the current waits before you pick a ride",
  ],
  primaryCta: {
    label: "Open EPCOT on Parkio",
    href: "/parks/epcot",
    parkSlug: "epcot",
  },
};

export const GUIDE_POSTS: GuidePost[] = [
  /* ───────────── 1. LIVE — Magic Kingdom hub ───────────── */
  {
    slug: "what-to-ride-at-magic-kingdom-right-now",
    title: "What to ride at Magic Kingdom right now",
    description:
      "The trick at Magic Kingdom isn't picking the best ride — it's picking the best ride right now. Live picks, refreshed every minute on Parkio.",
    category: "live",
    parkSlug: "magic-kingdom",
    publishedAt: "2026-04-26",
    updatedAt: "2026-04-26",
    readMinutes: 3,
    blocks: [
      {
        kind: "p",
        body:
          "Magic Kingdom's longest waits aren't always the best rides — they're just the most popular ones at the wrong moment. Use live wait data to flip that.",
      },
      {
        kind: "h2",
        text: "Start with whatever Parkio Picks is showing",
      },
      {
        kind: "p",
        body:
          "Parkio's Best Right Now card is tuned to surface headliners with sub-30-minute waits and walk-on hidden gems. Open it once you're inside the park, before you commit to a route.",
      },
      {
        kind: "tip",
        title: "Look for low-wait headliners between 9–10am",
        body:
          "Pirates of the Caribbean, Haunted Mansion, and Tiana's Bayou Adventure routinely sit at 5–15 minutes during the first park hour. After 11am, expect 30+.",
      },
      {
        kind: "h2",
        text: "Use the map to chain rides in the same land",
      },
      {
        kind: "list",
        intro:
          "Walk time is real time. Once you've ridden one Adventureland headliner, look for what's next door before crossing the park:",
        items: [
          "Pirates → Jungle Cruise → Magic Carpets of Aladdin",
          "Haunted Mansion → It's a Small World → Peter Pan's Flight",
          "Space Mountain → Peoplemover → Astro Orbiter",
        ],
      },
      {
        kind: "callout",
        tone: "info",
        body:
          "Parkio's Near You section uses your last selected ride to suggest nearby short-wait options — so you don't have to mentally walk the park yourself.",
      },
      {
        kind: "h2",
        text: "Save fireworks-time slots for short waits",
      },
      {
        kind: "p",
        body:
          "While most guests cluster on Main Street for fireworks, Tomorrowland and Frontierland headliners drop into walk-on territory. Skip the crowd, ride twice, then catch fireworks from the back.",
      },
    ],
    doThisNow: {
      heading: "Do this now",
      steps: [
        "Open the Magic Kingdom park page on Parkio",
        "Read the top of Best Right Now — that's your next ride",
        "If you've already selected one ride, scroll to Near You for a short walk",
      ],
      primaryCta: {
        label: "Open Magic Kingdom on Parkio",
        href: "/parks/magic-kingdom",
        parkSlug: "magic-kingdom",
      },
    },
    related: [
      {
        label: "All parks",
        href: "/parks",
      },
      {
        label: "How to skip the longest Disney wait times",
        href: "/guide/skip-longest-disney-wait-times",
      },
    ],
  },

  /* ───────────── 2. STRATEGY — Wait times explained ───────────── */
  {
    slug: "skip-longest-disney-wait-times",
    title: "How to skip the longest Disney wait times with Parkio Picks",
    description:
      "Disney wait times move every minute. Parkio Picks ranks the smartest ride right now using live data — here's how to read it like a pro.",
    category: "strategy",
    publishedAt: "2026-04-26",
    readMinutes: 4,
    blocks: [
      {
        kind: "p",
        body:
          "Most Disney wait-time apps just show you a list. Parkio Picks ranks rides for you — by combining wait time, ride popularity, and how close you are to it.",
      },
      {
        kind: "h2",
        text: "How the ranking actually works",
      },
      {
        kind: "list",
        intro:
          "Three tiers, in order of priority on the Best Right Now card:",
        items: [
          "Headliners (≤ 60 min wait): always rank above non-headliners with reasonable waits",
          "Walk-on gems (any non-headliner ≤ 10 min): jump up the list when waits are tiny",
          "Short-wait gems (≤ 25 min): fill remaining slots after the picks above",
        ],
      },
      {
        kind: "tip",
        title: "A mid-wait headliner beats a far-away walk-on",
        body:
          "30-minute Space Mountain still wins over a 5-minute ride on the opposite side of the park. Parkio bakes that into the score so you don't have to.",
      },
      {
        kind: "h2",
        text: "Read the badges",
      },
      {
        kind: "list",
        items: [
          'Headliner — curated top-tier ride for that park',
          'Low wait — anything ≤ 15 minutes (true walk-on territory)',
          'Color-coded wait pill — green ≤ 30, amber 31–60, rose 60+',
        ],
      },
      {
        kind: "h2",
        text: "Three ways to use it",
      },
      {
        kind: "list",
        items: [
          "First ride of the day: tap the top of Best Right Now and walk straight there",
          "Mid-park reset: when you finish a ride, scroll to Near You for the next one without opening the map",
          "Crowded afternoon: switch to Skip For Now to plan around 60+ minute lines",
        ],
      },
      {
        kind: "callout",
        tone: "success",
        body:
          "Best Right Now refreshes every minute. If a ride drops below 15 min, you'll see it within 60 seconds.",
      },
    ],
    doThisNow: {
      heading: "Do this now",
      steps: [
        "Pick the park you're in",
        "Scroll to Parkio Picks",
        "Tap the top ride — it's already the highest-scoring pick",
      ],
      primaryCta: {
        label: "Pick a park",
        href: "/parks",
      },
    },
    related: [
      {
        label: "Today at Magic Kingdom",
        href: "/guide/what-to-ride-at-magic-kingdom-right-now",
      },
      {
        label: "Best rides today at Hollywood Studios",
        href: "/guide/best-rides-hollywood-studios-today",
      },
    ],
  },

  /* ───────────── 3. PARENT — Princesses ───────────── */
  {
    slug: "princess-meet-greets-magic-kingdom-parents",
    title: "Princess meet & greets at Magic Kingdom: a parent's playbook",
    description:
      "Where to find every princess at Magic Kingdom, how long the lines run, and how to use Parkio's Happening Soon section to never miss a meet.",
    category: "parent",
    parkSlug: "magic-kingdom",
    publishedAt: "2026-04-26",
    readMinutes: 4,
    blocks: [
      {
        kind: "p",
        body:
          "Princess meets aren't queue rides — they're scheduled appearances. That means the second-best feature at Magic Kingdom (after the rides) is your daily showtimes list.",
      },
      {
        kind: "h2",
        text: "Where the princesses actually are",
      },
      {
        kind: "list",
        intro: "Three core meeting spots — each has different rotations:",
        items: [
          "Princess Fairytale Hall — Cinderella + a rotating princess (often Elena, Tiana, Rapunzel)",
          "Town Square Theater — Mickey, Tinker Bell, and special character rotations",
          "Pete's Silly Sideshow — classic characters in costume (Mickey-as-magician, Goofy, Donald, Daisy)",
        ],
      },
      {
        kind: "tip",
        title: "Lines build fast at character switchovers",
        body:
          "When one princess steps out and another steps in, queues balloon for the next 15 minutes. Arriving 10 minutes BEFORE a switchover gets you the most out of your wait.",
      },
      {
        kind: "h2",
        text: "Let Parkio tell you when the next show is",
      },
      {
        kind: "p",
        body:
          "The Happening Soon section on every park page lists shows, parades, fireworks, and character meets starting in the next 90 minutes — sorted by soonest first. A 👑 means it's a character; 🎭 means it's a show or parade.",
      },
      {
        kind: "callout",
        tone: "info",
        body:
          "Happening Soon refreshes automatically. If you're mid-ride and a princess goes on at 3:15, you'll see it the moment you check your phone.",
      },
      {
        kind: "h2",
        text: "Plan around naps, not around the parade",
      },
      {
        kind: "list",
        items: [
          "Morning: knock out 1–2 headliner rides while the princesses sleep in",
          "Late morning (10:30–noon): princess meets are short, fresh out of opening",
          "Mid-afternoon: stroller break + Happening Soon check before committing to a meet",
          "Evening: princesses often appear earlier in dinner hours — fewer kids, shorter lines",
        ],
      },
    ],
    doThisNow: {
      heading: "Do this now",
      steps: [
        "Open Magic Kingdom on Parkio",
        "Scroll to Happening Soon — anything princess-shaped will be at the top",
        "Tap the soonest meet to see when (and where) it starts",
      ],
      primaryCta: {
        label: "Open Magic Kingdom on Parkio",
        href: "/parks/magic-kingdom",
        parkSlug: "magic-kingdom",
      },
    },
    related: [
      {
        label: "What to ride at Magic Kingdom right now",
        href: "/guide/what-to-ride-at-magic-kingdom-right-now",
      },
      {
        label: "All parks",
        href: "/parks",
      },
    ],
  },

  /* ───────────── 4. STRATEGY — Hollywood Studios busy day ───────────── */
  {
    slug: "best-rides-hollywood-studios-today",
    title: "Best Disney rides right now at Hollywood Studios",
    description:
      "Hollywood Studios runs hot. Here's how to find walk-on windows on Slinky Dog Dash, Tower of Terror, and Rise of the Resistance using live wait data.",
    category: "strategy",
    parkSlug: "hollywood-studios",
    publishedAt: "2026-04-26",
    readMinutes: 4,
    blocks: [
      {
        kind: "p",
        body:
          "Hollywood Studios has fewer headliners than Magic Kingdom, which means waits are concentrated. Live data turns that into an opportunity — short windows are dramatic when they happen.",
      },
      {
        kind: "h2",
        text: "Three rides worth chasing",
      },
      {
        kind: "tip",
        title: "Slinky Dog Dash — best in the first hour",
        body:
          "Toy Story Land opens with the rest of the park. The first 60 minutes routinely sit under 30, then climb past 60 by mid-morning.",
      },
      {
        kind: "tip",
        title: "Tower of Terror — late-afternoon dip",
        body:
          "Tower drops noticeably between 4–5pm as guests migrate toward the evening shows. Parkio Picks usually surfaces it in Best Right Now during that window.",
      },
      {
        kind: "tip",
        title: "Rise of the Resistance — usually a Skip",
        body:
          "Rise lives in Skip For Now most of the day (60+ min waits). Catch it in the last hour before close — it sometimes drops to 45.",
      },
      {
        kind: "h2",
        text: "Backup picks when waits are awful",
      },
      {
        kind: "list",
        intro:
          "When everything's at 60+, Parkio's Backup picks & quick wins surface these:",
        items: [
          "Star Tours — Original headliner, often forgotten, often walk-on",
          "Toy Story Mania! — moderate wait, family-friendly, weather-proof",
          "Alien Swirling Saucers — short, low-stress, great for stroller breaks",
        ],
      },
      {
        kind: "callout",
        tone: "warn",
        body:
          "Rock 'n' Roller Coaster is currently in refurb. Parkio surfaces this on the map and removes it from picks automatically — you won't accidentally walk over.",
      },
    ],
    doThisNow: {
      heading: "Do this now",
      steps: [
        "Open Hollywood Studios on Parkio",
        "Scan the Best Right Now card — that's your first ride",
        "If everything's high, switch to Backup picks & quick wins",
      ],
      primaryCta: {
        label: "Open Hollywood Studios on Parkio",
        href: "/parks/hollywood-studios",
        parkSlug: "hollywood-studios",
      },
    },
    related: [
      {
        label: "How to skip the longest Disney wait times",
        href: "/guide/skip-longest-disney-wait-times",
      },
      {
        label: "All parks",
        href: "/parks",
      },
    ],
  },
  /* ───────────── 5. SEASONAL — EPCOT Festival of the Holidays ───────────── */
  {
    slug: "epcot-holiday-showtimes",
    title: "EPCOT Festival of the Holidays 2026 showtimes",
    description:
      "Candlelight Processional narrators, showtimes, and where to line up, JOYFUL!, the Dickens Carolers, every holiday storyteller, where to meet Santa, and the festival's scavenger hunt and other extras at EPCOT through Dec 30.",
    category: "strategy",
    parkSlug: "epcot",
    publishedAt: "2026-11-29",
    updatedAt: "2026-11-30",
    ended: {
      endsOn: "2026-12-30",
      notice:
        "The 2026 Festival of the Holidays ended on December 30, so none of these shows are on now. This page stays up as a record of the festival.",
      description:
        "The 2026 festival ended December 30. This is its full show lineup, kept for reference: Candlelight Processional narrators, JOYFUL!, the holiday storytellers, and where Santa was.",
      updatedAt: "2026-12-31",
      doThisNow: ENDED_FESTIVAL_NEXT_STEPS,
    },
    readMinutes: 5,
    blocks: [
      {
        kind: "p",
        body:
          "The EPCOT International Festival of the Holidays runs through December 30, 2026. Here's every show, storyteller, and Santa meet, with showtimes, plus the festival's other extras, so you can build them into your park day.",
        whenEnded: {
          kind: "p",
          body:
            "The EPCOT International Festival of the Holidays ran from November 27 through December 30, 2026. Here's every show, storyteller, and Santa meet, with showtimes, plus the festival's other extras.",
        },
      },
      {
        kind: "liveShowtimes",
        parkSlug: "epcot",
        heading: "Showtimes still to come today",
        whenEnded: null,
      },
      {
        kind: "h2",
        text: "Candlelight Processional",
      },
      {
        kind: "p",
        body:
          "A retelling of the Christmas story with a celebrity narrator, massed choir, 50-piece orchestra, herald trumpets, and the Voices of Liberty. Performed nightly at 4:45 p.m., 6:30 p.m., and 8 p.m. in the America Gardens Theatre. Showtimes are slightly earlier than previous years.",
      },
      {
        kind: "list",
        intro: "Narrators by date:",
        items: [
          "Nov. 27-28: Jordan Fisher",
          "Nov. 29-Dec. 1: Gary Sinise",
          "Dec. 2-3: Benjamin Bratt",
          "Dec. 4-5: Whoopi Goldberg",
          "Dec. 6-7: Robin Roberts",
          "Dec. 8-9: Jason Kelce",
          "Dec. 10-12: Neil Patrick Harris",
          "Dec. 13-14: Josh Groban",
          "Dec. 15-16: Lauren Daigle",
          "Dec. 17-19: Ralph Macchio",
          "Dec. 20-21: Henry Winkler",
          "Dec. 22-23: Lacey Chabert",
          "Dec. 24-25: Jodi Benson",
          "Dec. 26-27: Simu Liu",
          "Dec. 28-30: Eva Longoria",
        ],
      },
      {
        kind: "callout",
        tone: "info",
        body:
          "Narrators can change. Check Disney's festival page the day before you go.",
        whenEnded: null,
      },
      {
        kind: "tip",
        title: "Where to line up for Candlelight",
        body:
          "With a Candlelight dining package, enter the queue closest to Japan no later than 15 minutes before showtime. For standby seating, enter the queue closest to Italy.",
      },
      {
        kind: "h2",
        text: "JOYFUL!",
      },
      {
        kind: "p",
        body:
          "A musical tribute to Christmas and Kwanzaa with gospel, R&B, and holiday songs. Daily at CommuniCore Plaza Stage from November 27 to December 30, 2026, at 2 p.m., 3:05 p.m., 4:10 p.m., and 5:10 p.m.",
      },
      {
        kind: "h2",
        text: "Voices of Liberty as Dickens Carolers",
      },
      {
        kind: "p",
        body:
          "Classic holiday songs from the Voices of Liberty, dressed as Dickens Carolers in traditional Victorian costumes, at 11:30 a.m., 12:15 p.m., 1 p.m., 1:45 p.m., 2:30 p.m., 3:15 p.m., and 4 p.m.",
      },
      {
        kind: "h2",
        text: "Holiday storytellers",
      },
      {
        kind: "list",
        intro: "Showtimes by pavilion:",
        items: [
          "Mexico, Las Posadas Celebration (Sunday to Thursday, no shows Friday or Saturday): 11:05 a.m., 12:00, 12:50, 2:35, 3:40, 5:15 p.m.",
          "Norway, A Mischievous Magical Barn Santa (daily): 11:40 a.m., 12:30, 1:25, 2:15, 3:10, 4:55, 5:45, 6:30 p.m.",
          "China, Chinese Lion Dancer (daily through Dec 25): 12:00, 1:00, 2:00, 3:00, 4:00 p.m.",
          "Germany, Adventskalender: 12:40, 1:30, 2:35, 3:55, 5:00, 6:05 p.m.",
          "Italy, La Befana (daily): 11:30 a.m., 12:15, 1:00, 1:55, 3:30, 4:15, 5:00, 5:40 p.m.",
          "Japan, Daruma Storyteller: 10:45 a.m., 11:45, 12:45, 1:35, 2:35, 4:15, 5:00, 5:50 p.m.",
          "Between Morocco and France, Hanukkah Storyteller: 12:00, 1:00, 1:50, 2:50, 3:45, 5:05, 5:45, 6:25 p.m.",
          "France, Père Noël (daily): 10:00, 11:05 a.m., 12:10, 12:50, 2:20, 3:25, 4:30, 5:15 p.m.",
          "United Kingdom, Father Christmas: 11:45 a.m., 12:30, 1:20, 2:05, 3:50, 4:45, 5:35, 6:30 p.m.",
          "Canada, Canadian Holiday Voyageurs (musical performances, daily in the afternoons): 3:25, 4:35, 5:35, 6:40, 7:40, 8:40 p.m.",
        ],
      },
      {
        kind: "callout",
        tone: "warn",
        body:
          "Germany's times are the November schedule. December times haven't been posted yet, but they're expected to be the same or similar.",
        whenEnded: {
          kind: "callout",
          tone: "info",
          body: "Germany's times are from the November schedule.",
        },
      },
      {
        kind: "h2",
        text: "Meet Santa",
      },
      {
        kind: "tip",
        title: "Santa Claus in CommuniCore Hall",
        body:
          "Daily through December 24 at 10 a.m., 11:30 a.m., 1 p.m., 2:30 p.m., and 4 p.m.",
      },
      {
        kind: "tip",
        title: "Goofy as Santa in The Odyssey Pavilion",
        body:
          "Daily for the whole festival, through December 30, from 11:30 a.m. to 3:15 p.m. and from 4:10 p.m. to 6:45 p.m.",
      },
      {
        kind: "h2",
        text: "More to do at the festival",
      },
      {
        kind: "tip",
        title: "Olaf's Holiday Tradition Expedition scavenger hunt",
        body:
          "Hunt for the holiday traditions Olaf gathered and lost along the way. Buy a map at select merchandise locations, then redeem the finished map for a mystery keepsake, while supplies last.",
      },
      {
        kind: "tip",
        title: "Living with the Land: Glimmering Greenhouses",
        body:
          "The boat ride through The Land's greenhouses adds twinkling holiday light displays. Check the My Disney Experience app for operating hours.",
      },
      {
        kind: "tip",
        title: "Celebration Countdown presented by Citizen",
        body:
          "A holiday celebration in CommuniCore Hall built around a gingerbread Spaceship Earth.",
      },
      {
        kind: "tip",
        title: "Festive Fragrances presented by Scentsy",
        body:
          "Holiday scents from around the world, from Noche Buena to Diwali, on the walkway between World Showcase and the Imagination! Pavilion.",
      },
    ],
    doThisNow: {
      heading: "Do this now",
      steps: [
        "Pick your Candlelight night by narrator",
        "Plan rides around the storytellers you want to catch",
        "Open EPCOT on Parkio to fill the gaps between shows",
      ],
      primaryCta: {
        label: "Open EPCOT on Parkio",
        href: "/parks/epcot",
        parkSlug: "epcot",
      },
    },
    related: [
      {
        label: "Festival of the Holidays food and drink menu",
        href: "/guide/epcot-holiday-food-and-drink",
      },
      {
        label: "Best rides at EPCOT today",
        href: "/epcot-best-rides-today",
      },
      {
        label: "EPCOT wait times today",
        href: "/epcot-wait-times-today",
      },
    ],
  },
  /* ───────────── 6. SEASONAL — EPCOT Festival of the Holidays food ───────────── */
  {
    slug: "epcot-holiday-food-and-drink",
    title: "EPCOT Festival of the Holidays 2026 food and drink menu",
    description:
      "The full menu at every Holiday Kitchen and festival booth at EPCOT, with all food, drinks, and prices, for the Festival of the Holidays through Dec 30.",
    category: "strategy",
    parkSlug: "epcot",
    publishedAt: "2026-11-29",
    updatedAt: "2026-11-30",
    ended: {
      endsOn: "2026-12-30",
      notice:
        "The 2026 Festival of the Holidays ended on December 30, so these booths and menus are gone. This page stays up as a record of the festival.",
      description:
        "The 2026 festival ended December 30. This is the full menu from every Holiday Kitchen and festival booth at EPCOT, with all food, drinks, and prices, kept for reference.",
      updatedAt: "2026-12-31",
      doThisNow: ENDED_FESTIVAL_NEXT_STEPS,
    },
    readMinutes: 9,
    blocks: [
      {
        kind: "p",
        body:
          "The full menu at every Holiday Kitchen and festival booth at EPCOT: 32 locations and 172 items, grouped by area. Each booth splits its menu into food, drinks, and drinks with alcohol, with a price on every item. The festival runs through December 30, 2026.",
        whenEnded: {
          kind: "p",
          body:
            "The full menu from every Holiday Kitchen and festival booth at EPCOT: 32 locations and 172 items, grouped by area. Each booth splits its menu into food, drinks, and drinks with alcohol, with a price on every item. The festival ran from November 27 through December 30, 2026.",
        },
      },
      {
        kind: "callout",
        tone: "info",
        body:
          "Item names, booths, and which drinks have alcohol follow the official Festival Passport. Prices are from the full menus published by WDW News Today and BlogMickey, checked against the menu board at Season's Eatings, and can change. Prices are before tax. Where a beer or cider has two prices, they are 6 oz and 12 oz pours. Drinks with alcohol (21+) have their own group at each booth.",
      },
      {
        kind: "callout",
        tone: "info",
        body:
          "Holiday Cookie Stroll: buy any five items marked cookie stroll, get a stamp in your Festival Passport for each, then take the stamped passport to Holiday Sweets & Treats for a festival treat. It runs November 27 through December 30, 2026.",
        whenEnded: {
          kind: "callout",
          tone: "info",
          body:
            "Holiday Cookie Stroll: guests bought any five items marked cookie stroll, got a stamp in the Festival Passport for each, then took the stamped passport to Holiday Sweets & Treats for a festival treat.",
        },
      },
      { kind: "h2", text: "World Celebration" },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Experimental Prototype Cookies of Tomorrow (CommuniCore Hall)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "experimental-prototype-cookies-of-tomorrow/prototype-cookie", name: "Prototype Cookie", price: "$4.99" },
              { id: "experimental-prototype-cookies-of-tomorrow/salted-caramel-spaceship-earth-cookie", name: "Salted Caramel Spaceship Earth Cookie", price: "$5.49" },
              { id: "experimental-prototype-cookies-of-tomorrow/ginger-molasses-cookie", name: "Ginger-Molasses Cookie (cookie stroll)", price: "$3.79" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "experimental-prototype-cookies-of-tomorrow/jelly-doughnut-milkshake", name: "Jelly Doughnut Milkshake", price: "$5.79" },
              { id: "experimental-prototype-cookies-of-tomorrow/hot-cocoa-non-alcoholic", name: "Hot Cocoa (non-alcoholic)", price: "$4.19" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "experimental-prototype-cookies-of-tomorrow/hot-cocoa-with-whipped-cream-vodka", name: "Hot Cocoa with whipped cream vodka", price: "$12.25" },
              { id: "experimental-prototype-cookies-of-tomorrow/keel-farms-gingerbread-hard-cider", name: "Keel Farms Gingerbread Hard Cider", price: "$13.25" },
              { id: "experimental-prototype-cookies-of-tomorrow/intracoastal-brewing-company-blueberry-shortbread-cookie-blonde-stout", name: "Intracoastal Brewing Company Blueberry Shortbread Cookie Blonde Stout", price: "$13.25" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Season's Eatings (CommuniCore Plaza)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "seasons-eatings/reuben-croquettes", name: "Reuben Croquettes", price: "$6.29" },
              { id: "seasons-eatings/holly-jolly-banh-mi", name: "Holly Jolly Bánh Mì", price: "$6.29" },
              { id: "seasons-eatings/cranberry-almond-frangipane-bar", name: "Cranberry-Almond Frangipane Bar", price: "$4.99" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "seasons-eatings/coca-cola-fountain-drinks-and-powerade", name: "Coca-Cola fountain drinks and POWERADE", price: "$4.99 to $5.59" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "seasons-eatings/great-lakes-brewing-co-christmas-ale", name: "Great Lakes Brewing Co Christmas Ale", price: "$6.25/$9.75" },
              { id: "seasons-eatings/keel-farms-pecan-pie-hard-cider", name: "Keel Farms Pecan Pie Hard Cider", price: "$6.25/$9.75" },
              { id: "seasons-eatings/southern-tier-brewing-company-black-forest-cake-imperial-stout", name: "Southern Tier Brewing Company Black Forest Cake Imperial Stout", price: "$6.25/$9.75" },
              { id: "seasons-eatings/beverage-flight", name: "Beverage Flight", price: "$13.50" },
              { id: "seasons-eatings/seasonal-white-wine", name: "Seasonal White Wine", price: "$7.50" },
              { id: "seasons-eatings/seasonal-red-wine", name: "Seasonal Red Wine", price: "$6.50" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Connections Café",
        groups: [
          {
            label: "Food",
            items: [
              { id: "connections-cafe/wreath-matcha-mochi-doughnut", name: "Wreath Matcha Mochi Doughnut", price: "$5.29" },
              { id: "connections-cafe/cranberry-oatmeal-cookie", name: "Cranberry-Oatmeal Cookie (plant-based, cookie stroll)", price: "$4.79" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Connections Eatery",
        groups: [
          {
            label: "Food",
            items: [
              { id: "connections-eatery/sausage-pizza", name: "Sausage Pizza", price: "$12.99" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "connections-eatery/mistletoe-margarita", name: "Mistletoe Margarita", price: "$17" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Holiday Hearth Desserts (The Odyssey)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "holiday-hearth-desserts/apple-caramel-crumb-cake", name: "Apple-Caramel Crumb Cake", price: "$5.19" },
              { id: "holiday-hearth-desserts/christmas-sugar-cookie", name: "Christmas Sugar Cookie (cookie stroll)", price: "$3.79" },
              { id: "holiday-hearth-desserts/hot-chocolate-mousse-cup", name: "Hot Chocolate Mousse Cup", price: "$5.79" },
              { id: "holiday-hearth-desserts/milk-chocolate-minnie-bows-and-mickey-shaped-nonpareils", name: "Milk Chocolate Minnie Bows and Mickey-shaped Nonpareils", price: "$7.29" },
              { id: "holiday-hearth-desserts/peppermint-bark", name: "Peppermint Bark", price: "$9.99" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "holiday-hearth-desserts/frozen-caramel-hot-cocoa", name: "Frozen Caramel Hot Cocoa", price: "$5.59" },
              { id: "holiday-hearth-desserts/hot-cocoa-non-alcoholic", name: "Hot Cocoa (non-alcoholic)", price: "$4.19" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "holiday-hearth-desserts/hot-cocoa-with-peppermint-schnapps", name: "Hot Cocoa with peppermint schnapps", price: "$12.50" },
              { id: "holiday-hearth-desserts/central-28-beer-company-no-snowsuit-required-smores-inspired-brown-ale", name: "Central 28 Beer Company No Snowsuit Required S'mores Inspired Brown Ale", price: "$6.25/$9.75" },
              { id: "holiday-hearth-desserts/crooked-can-brewing-company-christmas-cookie-ale", name: "Crooked Can Brewing Company Christmas Cookie Ale", price: "$6.25/$9.75" },
              { id: "holiday-hearth-desserts/wicked-weed-brewing-jack-frost-ipa", name: "Wicked Weed Brewing Jack Frost IPA", price: "$6.25/$9.75" },
              { id: "holiday-hearth-desserts/keel-farms-strawberry-snowflake-hard-cider", name: "Keel Farms Strawberry Snowflake Hard Cider", price: "$6.25/$9.75" },
              { id: "holiday-hearth-desserts/blakes-hard-cider-co-nocturna-hard-cider", name: "Blake's Hard Cider Co. Nocturna Hard Cider", price: "$6.25/$9.75" },
              { id: "holiday-hearth-desserts/3-daughters-brewing-jingle-juice-hard-cider", name: "3 Daughters Brewing Jingle Juice Hard Cider", price: "$6.25/$9.75" },
              { id: "holiday-hearth-desserts/beer-flight", name: "Beer Flight", price: "$13.50" },
              { id: "holiday-hearth-desserts/hard-cider-flight", name: "Hard Cider Flight", price: "$13.50" },
            ],
          },
        ],
        note: "Figment Holiday Sweater popcorn bucket with jelly doughnut popcorn, limit two per person (price not published)",
      },
      { kind: "h2", text: "World Discovery" },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Refreshment Station Hosted by Coca-Cola",
        groups: [
          {
            label: "Drinks",
            items: [
              { id: "refreshment-station-hosted-by-coca-cola/frozen-crafted-soda-with-coca-cola", name: "Frozen Crafted Soda with Coca-Cola", price: "$6.99" },
              { id: "refreshment-station-hosted-by-coca-cola/frozen-crafted-soda-with-fanta-orange", name: "Frozen Crafted Soda with Fanta Orange", price: "$6.99" },
            ],
          },
        ],
      },
      { kind: "h2", text: "World Nature" },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Sunshine Seasons",
        groups: [
          {
            label: "Food",
            items: [
              { id: "sunshine-seasons/mickey-shaped-caramel-gingerbread-macaron", name: "Mickey-shaped Caramel-Gingerbread Macaron", price: "$4.79" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "sunshine-seasons/snickerdoodle-milkshake", name: "Snickerdoodle Milkshake", price: "$10.99" },
            ],
          },
        ],
      },
      { kind: "h2", text: "World Showcase" },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Chestnuts & Good Cheer Holiday Kitchen (near Disney Traders)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "chestnuts-and-good-cheer-holiday-kitchen/fire-roasted-chestnuts", name: "Fire-roasted Chestnuts (plant-based)", price: "$6.49" },
              { id: "chestnuts-and-good-cheer-holiday-kitchen/cinnamon-glazed-cashews", name: "Cinnamon-glazed Cashews (plant-based)", price: "$5.99" },
              { id: "chestnuts-and-good-cheer-holiday-kitchen/cinnamon-glazed-pecans", name: "Cinnamon-glazed Pecans (plant-based)", price: "$5.99" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "chestnuts-and-good-cheer-holiday-kitchen/eggnog-non-alcoholic", name: "Eggnog (non-alcoholic)", price: "$4.19" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "chestnuts-and-good-cheer-holiday-kitchen/eggnog-with-fireball-or-skrewball", name: "Eggnog with Fireball or Skrewball", price: "$12.25" },
              { id: "chestnuts-and-good-cheer-holiday-kitchen/ivanhoe-park-brewing-co-toasted-pecan-porter", name: "Ivanhoe Park Brewing Co. Toasted Pecan Porter", price: "$6.25/$9.75" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Las Posadas Holiday Kitchen (Mexico)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "las-posadas-holiday-kitchen/empanada-de-carnitas", name: "Empanada de Carnitas", price: "$8.50" },
              { id: "las-posadas-holiday-kitchen/taco-nochebuena", name: "Taco Nochebuena", price: "$8.75" },
              { id: "las-posadas-holiday-kitchen/dulce-de-leche-filled-churro", name: "Dulce de Leche-filled Churro", price: "$6.75" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "las-posadas-holiday-kitchen/holiday-cerveza", name: "Holiday Cerveza", price: "$7/$13" },
              { id: "las-posadas-holiday-kitchen/churro-horchata-margarita", name: "Churro-Horchata Margarita", price: "$14" },
              { id: "las-posadas-holiday-kitchen/festive-margarita", name: "Festive Margarita", price: "$13.50" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Norway Cart (Norway)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "norway-cart/salted-chai-bolle", name: "Salted Chai Bolle", price: "$5.49" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Shanghai Holiday Kitchen (China)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "shanghai-holiday-kitchen/beef-noodle-soup-bowl", name: "Beef Noodle Soup Bowl", price: "$9.75" },
              { id: "shanghai-holiday-kitchen/bbq-char-siu-pork-fried-rice", name: "BBQ Char Siu Pork Fried Rice", price: "$9.50" },
              { id: "shanghai-holiday-kitchen/vegetable-spring-rolls", name: "Vegetable Spring Rolls", price: "$6.25" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "shanghai-holiday-kitchen/taro-bubble-milk-tea", name: "Taro Bubble Milk Tea", price: "$8.75" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "shanghai-holiday-kitchen/crooked-can-brewing-company-oolong-tea-white-ale", name: "Crooked Can Brewing Company Oolong Tea White Ale", price: "$6/$10.75" },
              { id: "shanghai-holiday-kitchen/peach-of-longevity", name: "Peach of Longevity", price: "$14.75" },
              { id: "shanghai-holiday-kitchen/phoenix-lantern", name: "Phoenix Lantern", price: "$14.75" },
              { id: "shanghai-holiday-kitchen/lychee-martini", name: "Lychee Martini", price: "$14.50" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Refreshment Outpost Hosted by Coca-Cola (Outpost)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "refreshment-outpost-hosted-by-coca-cola/spiced-shrimp-stew", name: "Spiced Shrimp Stew", price: "$7.19" },
              { id: "refreshment-outpost-hosted-by-coca-cola/dole-whip-raspberry", name: "DOLE Whip Raspberry in a Waffle Cone (plant-based)", price: "$6.29" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "refreshment-outpost-hosted-by-coca-cola/boyd-and-blair-chai-tea-mule", name: "Boyd & Blair Chai Tea Mule", price: "$12.50" },
              { id: "refreshment-outpost-hosted-by-coca-cola/sweetwater-brewing-company-festive-ale-winter-warmer", name: "SweetWater Brewing Company Festive Ale Winter Warmer", price: "$13.25" },
              { id: "refreshment-outpost-hosted-by-coca-cola/sixpoint-brewery-dubai-chocolate-stout", name: "Sixpoint Brewery Dubai Chocolate Stout", price: "$13.25" },
              { id: "refreshment-outpost-hosted-by-coca-cola/bold-rock-apple-crumble-hard-cider", name: "Bold Rock Apple Crumble Hard Cider", price: "$13.25" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Bavaria Holiday Kitchen (Germany)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "bavaria-holiday-kitchen/pork-schnitzel", name: "Pork Schnitzel", price: "$6.99" },
              { id: "bavaria-holiday-kitchen/cheese-fondue", name: "Cheese Fondue", price: "$8.79" },
              { id: "bavaria-holiday-kitchen/hazelnut-linzer-cookie", name: "Hazelnut Linzer Cookie (cookie stroll)", price: "$3.99" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "bavaria-holiday-kitchen/possmann-pure-hard-cider", name: "Possmann Pure Hard Cider", price: "$6.25/$9.75" },
              { id: "bavaria-holiday-kitchen/weihenstephaner-kristallweissbier", name: "Weihenstephaner Kristallweissbier", price: "$6.25/$9.75" },
              { id: "bavaria-holiday-kitchen/regional-riesling", name: "Regional Riesling", price: "$9" },
              { id: "bavaria-holiday-kitchen/gluhwein", name: "Glühwein", price: "$9.75" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Sommerfest (Germany)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "sommerfest/christmas-market-bratwurst", name: "Christmas Market Bratwurst", price: "$14.99" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Tuscany Holiday Kitchen (Italy)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "tuscany-holiday-kitchen/carbonara", name: "Carbonara", price: "$8.75" },
              { id: "tuscany-holiday-kitchen/croquette-di-patate", name: "Croquette di Patate", price: "$7.50" },
              { id: "tuscany-holiday-kitchen/biscotto-allarancia-e-pistacchio", name: "Biscotto all'Arancia e Pistacchio", price: "$5" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "tuscany-holiday-kitchen/peroni-pilsner", name: "Peroni Pilsner", price: "$6.50/$12" },
              { id: "tuscany-holiday-kitchen/prosecco", name: "Prosecco", price: "$12" },
              { id: "tuscany-holiday-kitchen/saracco-moscato-dasti", name: "Saracco Moscato d'Asti", price: "$13" },
              { id: "tuscany-holiday-kitchen/villa-matilde-greco-di-tufo", name: "Villa Matilde Greco di Tufo", price: "$13" },
              { id: "tuscany-holiday-kitchen/villa-matilde-aglianico", name: "Villa Matilde Aglianico", price: "$12" },
              { id: "tuscany-holiday-kitchen/lambrusco-cloud", name: "Lambrusco Cloud", price: "$16" },
              { id: "tuscany-holiday-kitchen/italian-white-sangria", name: "Italian White Sangria", price: "$14" },
              { id: "tuscany-holiday-kitchen/italian-inspired-blood-orange-margarita", name: "Italian-inspired Blood Orange Margarita", price: "$15" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Regal Eagle Smokehouse (The American Adventure)",
        groups: [
          {
            label: "Drinks",
            items: [
              { id: "regal-eagle-smokehouse/chocolate-covered-cherry-shake", name: "Chocolate-covered Cherry Shake", price: "$6.79" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Block & Hans (The American Adventure)",
        groups: [
          {
            label: "Drinks",
            items: [
              { id: "block-and-hans/frozen-merry-punch-non-alcoholic", name: "Frozen Merry Punch (non-alcoholic)", price: "$6.29" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "American Holiday Table (The American Adventure)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "american-holiday-table/carved-roasted-ham", name: "Carved Roasted Ham", price: "$7.29" },
              { id: "american-holiday-table/slow-roasted-turkey", name: "Slow-roasted Turkey", price: "$6.99" },
              { id: "american-holiday-table/chocolate-cookie", name: "Chocolate Cookie (cookie stroll)", price: "$3.99" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "american-holiday-table/crooked-can-brewing-company-snowball-protocol-stout", name: "Crooked Can Brewing Company Snowball Protocol Stout", price: "$6.25/$9.75" },
              { id: "american-holiday-table/country-boy-brewing-mocha-latte-porter", name: "Country Boy Brewing Mocha Latte Porter", price: "$6.25/$9.75" },
              { id: "american-holiday-table/3-daughters-brewing-eggnog-white-porter", name: "3 Daughters Brewing Eggnog White Porter", price: "$6.25/$9.75" },
              { id: "american-holiday-table/beer-flight", name: "Beer Flight", price: "$13.50" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Funnel Cake (The American Adventure)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "funnel-cake/hot-cocoa-funnel-cake", name: "Hot Cocoa Funnel Cake", price: "$12.50" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Shi Wasu Holiday Kitchen (Japan)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "shi-wasu-holiday-kitchen/miso-ramen", name: "Miso Ramen", price: "$8.50" },
              { id: "shi-wasu-holiday-kitchen/toshikoshi-soba", name: "Toshikoshi Soba", price: "$8.50" },
              { id: "shi-wasu-holiday-kitchen/sushi-tree-roll", name: "Sushi Tree Roll", price: "$7.75" },
              { id: "shi-wasu-holiday-kitchen/strawberry-chocolate-bun", name: "Strawberry-Chocolate Bun", price: "$8" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "shi-wasu-holiday-kitchen/yuzu-refresher", name: "Yuzu Refresher", price: "$7" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "shi-wasu-holiday-kitchen/japanese-punch", name: "Japanese Punch", price: "$8.25" },
              { id: "shi-wasu-holiday-kitchen/soba-beer-ale", name: "Soba Beer Ale", price: "$5.75/$9.75" },
              { id: "shi-wasu-holiday-kitchen/spicy-plum-sake", name: "Spicy Plum Sake", price: "$14.50" },
              { id: "shi-wasu-holiday-kitchen/chocolate-nigori-sake", name: "Chocolate Nigori Sake", price: "$14.50" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Tangierine Café: Flavors of the Medina (Morocco)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "tangierine-cafe-flavors-of-the-medina/chorba", name: "Chorba", price: "$6.79" },
              { id: "tangierine-cafe-flavors-of-the-medina/spiced-flank-steak-hummus-bowl", name: "Spiced Flank Steak Hummus Bowl", price: "$7.29" },
              { id: "tangierine-cafe-flavors-of-the-medina/chermoula-chicken-hummus-bowl", name: "Chermoula Chicken Hummus Bowl", price: "$6.79" },
              { id: "tangierine-cafe-flavors-of-the-medina/ras-el-hanout-cauliflower-bowl", name: "Ras el Hanout Cauliflower Bowl (plant-based)", price: "$6.49" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "tangierine-cafe-flavors-of-the-medina/coronado-brewing-co-vanilla-chai-hard-cider", name: "Coronado Brewing Co. Vanilla Chai Hard Cider", price: "$6.25/$9.75" },
              { id: "tangierine-cafe-flavors-of-the-medina/keel-farms-fig-and-cranberry-hard-cider", name: "Keel Farms Fig & Cranberry Hard Cider", price: "$6.25/$9.75" },
              { id: "tangierine-cafe-flavors-of-the-medina/b-nektar-spiced-poached-perry-hard-cider", name: "B. Nektar Spiced Poached Perry Hard Cider", price: "$6.25/$9.75" },
              { id: "tangierine-cafe-flavors-of-the-medina/hard-cider-flight", name: "Hard Cider Flight", price: "$13.50" },
              { id: "tangierine-cafe-flavors-of-the-medina/sparkling-holiday-fig-cocktail", name: "Sparkling Holiday Fig Cocktail", price: "$11.75" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "L'Chaim! Holiday Kitchen (between France and Morocco)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "lchaim-holiday-kitchen/brisket-nosh", name: "Brisket Nosh", price: "$7.79" },
              { id: "lchaim-holiday-kitchen/smoked-salmon-potato-latke", name: "Smoked Salmon Potato Latke", price: "$6.49" },
              { id: "lchaim-holiday-kitchen/potato-latkes", name: "Potato Latkes (plant-based)", price: "$4.99" },
              { id: "lchaim-holiday-kitchen/mickey-shaped-almond-black-and-white-cookie", name: "Mickey-shaped Almond Black and White Cookie (cookie stroll)", price: "$4.29" },
              { id: "lchaim-holiday-kitchen/raspberry-walnut-rugelach", name: "Raspberry-Walnut Rugelach (cookie stroll)", price: "$4.29" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "lchaim-holiday-kitchen/brooklyn-brewery-black-chocolate-stout", name: "Brooklyn Brewery Black Chocolate Stout", price: "$6.25/$9.75" },
              { id: "lchaim-holiday-kitchen/frozen-new-york-whiskey-sour", name: "Frozen New York Whiskey Sour", price: "$12.75" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Le Marché de Noël Holiday Kitchen (France)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "le-marche-de-noel-holiday-kitchen/poulet-truffe-et-champignons", name: "Poulet Truffe et Champignons", price: "$9.95" },
              { id: "le-marche-de-noel-holiday-kitchen/burger-de-saumon", name: "Burger de Saumon", price: "$9.95" },
              { id: "le-marche-de-noel-holiday-kitchen/macaron-de-noel-aux-epices", name: "Macaron de Noël aux Épices", price: "$9.50" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "le-marche-de-noel-holiday-kitchen/maison-andel-cuvee-brut-rose-cremant-de-bourgogne", name: "Maison Andel Cuvée Brut Rosé, Crémant de Bourgogne", price: "$7.50" },
              { id: "le-marche-de-noel-holiday-kitchen/vin-chaud", name: "Vin Chaud French Mulled Wine", price: "$9.95" },
              { id: "le-marche-de-noel-holiday-kitchen/frozen-hot-chocolate-martini", name: "Frozen Hot Chocolate Martini", price: "$14.75" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "UK Beer Cart (United Kingdom)",
        groups: [
          {
            label: "Drinks with alcohol",
            items: [
              { id: "uk-beer-cart/christmas-cake-coffee", name: "Christmas Cake Coffee", price: "$18" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Yukon Holiday Kitchen (Canada)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "yukon-holiday-kitchen/seared-salmon", name: "Seared Salmon", price: "$7.79" },
              { id: "yukon-holiday-kitchen/beef-bourguignon", name: "Beef Bourguignon", price: "$7.99" },
              { id: "yukon-holiday-kitchen/maple-leaf-shortbread-cookie", name: "Maple Leaf Shortbread Cookie (cookie stroll)", price: "$4.29" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "yukon-holiday-kitchen/frozen-joffreys-coffee", name: "Frozen Joffrey's Coffee", price: "$5.29 (non-alcoholic) or $14.75 (with maple whiskey)" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "yukon-holiday-kitchen/81bay-brewing-co-peanut-butter-banana-porter", name: "81Bay Brewing Co. Peanut Butter Banana Porter", price: "$6.25/$9.75" },
              { id: "yukon-holiday-kitchen/playalinda-brewing-co-maple-cookie-blonde-ale", name: "Playalinda Brewing Co. Maple Cookie Blonde Ale", price: "$6.25/$9.75" },
              { id: "yukon-holiday-kitchen/collective-arts-brewing-stranger-than-chocolate-and-orange-stout", name: "Collective Arts Brewing Stranger Than Chocolate & Orange Stout", price: "$6.25/$9.75" },
              { id: "yukon-holiday-kitchen/beer-flight", name: "Beer Flight", price: "$13.50" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "La Poutinerie Hosted by Air Canada (near Canada)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "la-poutinerie-hosted-by-air-canada/english-pub-poutine", name: "English Pub Poutine", price: "$11.99" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "la-poutinerie-hosted-by-air-canada/northern-crimson-slushy", name: "Northern Crimson Slushy", price: "$6.29" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Holiday Sweets & Treats (near Port of Entry)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "holiday-sweets-and-treats/chocolate-peppermint-soft-serve", name: "Chocolate-Peppermint Soft-serve", price: "$6.79" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "holiday-sweets-and-treats/chocolate-peppermint-shake", name: "Chocolate-Peppermint Shake", price: "$12.50 (with whipped cream vodka) or $5.29 (non-alcoholic)" },
              { id: "holiday-sweets-and-treats/hot-cocoa-non-alcoholic", name: "Hot Cocoa (non-alcoholic)", price: "$4.19" },
              { id: "holiday-sweets-and-treats/festive-flight-three-non-alcoholic-hot-cocoas", name: "Festive Flight (three non-alcoholic hot cocoas)", price: "$6.79" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "holiday-sweets-and-treats/hot-cocoa-with-baileys-buffalo-trace-bourbon-cream-or-skrewball", name: "Hot Cocoa with Baileys, Buffalo Trace Bourbon Cream, or Skrewball", price: "$12.25 to $15.50" },
              { id: "holiday-sweets-and-treats/playalinda-brewing-co-eggnog-cheesecake-white-stout", name: "Playalinda Brewing Co. Eggnog Cheesecake White Stout", price: "$13.25" },
              { id: "holiday-sweets-and-treats/intracoastal-brewing-company-red-velvet-cake-cream-ale", name: "Intracoastal Brewing Company Red Velvet Cake Cream Ale", price: "$13.25" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Swirled Showcase (walkway between World Showcase and Imagination!)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "swirled-showcase/liquid-nitrogen-eggnog-cheesecake-mousse", name: "Liquid Nitrogen Eggnog Cheesecake Mousse", price: "$5.79" },
              { id: "swirled-showcase/soft-serve-in-a-waffle-cone", name: "Soft-serve in a waffle cone", price: "$6.29" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "swirled-showcase/soda-float", name: "Soda Float", price: "$6.79" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "swirled-showcase/dubai-style-chocolate-liqueur-float", name: "Dubai-style Chocolate Liqueur Float", price: "$13.50" },
              { id: "swirled-showcase/yuletide-float", name: "Yuletide Float", price: "$12.75" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Mele Kalikimaka Holiday Kitchen (walkway between World Showcase and Imagination!)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "mele-kalikimaka-holiday-kitchen/lomilomi-salmon", name: "Lomilomi Salmon", price: "$6.79" },
              { id: "mele-kalikimaka-holiday-kitchen/kalua-pork", name: "Kālua Pork", price: "$6.29" },
              { id: "mele-kalikimaka-holiday-kitchen/coffee-mocha-cookie", name: "Coffee-Mocha Cookie (cookie stroll)", price: "$3.99" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "mele-kalikimaka-holiday-kitchen/melon-breeze", name: "Melon Breeze", price: "$14.25" },
              { id: "mele-kalikimaka-holiday-kitchen/florida-orange-groves-winery-pog-sparkling-wine", name: "Florida Orange Groves Winery POG Sparkling Wine", price: "$12" },
              { id: "mele-kalikimaka-holiday-kitchen/civil-society-brewing-sticky-business-ipa", name: "Civil Society Brewing Sticky Business IPA", price: "$6.25/$9.75" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Diwali Holiday Kitchen (walkway between World Showcase and Imagination!)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "diwali-holiday-kitchen/pani-puri", name: "Pani Puri (plant-based)", price: "$5.99" },
              { id: "diwali-holiday-kitchen/chicken-biryani", name: "Chicken Biryani", price: "$6.49" },
              { id: "diwali-holiday-kitchen/mango-mousse-cup", name: "Mango Mousse Cup (plant-based)", price: "$4.99" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "diwali-holiday-kitchen/thandai-milkshake", name: "Thandai Milkshake", price: "$5.49" },
            ],
          },
        ],
      },
      {
        kind: "menu",
        festivalId: FESTIVAL_OF_THE_HOLIDAYS_2026,
        title: "Nochebuena Cocina (walkway between World Showcase and Imagination!)",
        groups: [
          {
            label: "Food",
            items: [
              { id: "nochebuena-cocina/rotisserie-lechon", name: "Rotisserie Lechón", price: "$6.79" },
              { id: "nochebuena-cocina/plancha-seared-corvina", name: "Plancha-seared Corvina", price: "$7.49" },
              { id: "nochebuena-cocina/bauducco-chocottone", name: "Bauducco Chocottone", price: "$5.49" },
              { id: "nochebuena-cocina/pan-de-jamon", name: "Pan de Jamón", price: "$6.19" },
            ],
          },
          {
            label: "Drinks",
            items: [
              { id: "nochebuena-cocina/ponche-navideno", name: "Ponche Navideño", price: "$4.29" },
            ],
          },
          {
            label: "Drinks with alcohol",
            items: [
              { id: "nochebuena-cocina/3-daughters-brewing-3-kings-cake-hard-cider", name: "3 Daughters Brewing 3 Kings Cake Hard Cider", price: "$6.25/$9.75" },
            ],
          },
        ],
      },
      { kind: "h2", text: "Throughout the Park" },
      {
        kind: "list",
        intro:
          "Joffrey's Coffee & Tea Company has a different latte at each of four locations. Each latte is $7.49 non-alcoholic or $15.99 spirited, hot or iced.",
        items: [
          "The American Adventure: Mallow Drop Latte (spirited version with Baileys)",
          "Near Guardians of the Galaxy: Cosmic Rewind: Sugar Sleigh Bells Latte (spirited version with Baileys)",
          "Near Disney Traders: Candy Cane Latte (spirited version with Baileys)",
          "Between United Kingdom and Canada: Berry Merry Snowball Latte (spirited version with Grey Goose vodka)",
        ],
      },
    ],
    doThisNow: {
      heading: "Do this now",
      steps: [
        "Pick the Holiday Kitchens you want to hit",
        "Line them up with the shows you plan to catch",
        "Open EPCOT on Parkio to plan rides between stops",
      ],
      primaryCta: {
        label: "Open EPCOT on Parkio",
        href: "/parks/epcot",
        parkSlug: "epcot",
      },
    },
    related: [
      {
        label: "Festival of the Holidays showtimes",
        href: "/guide/epcot-holiday-showtimes",
      },
      {
        label: "EPCOT wait times today",
        href: "/epcot-wait-times-today",
      },
    ],
  },
];

/* ──────────────────────── Helpers ──────────────────────── */

export function getGuidePost(slug: string): GuidePost | undefined {
  return GUIDE_POSTS.find((p) => p.slug === slug);
}

/**
 * The post as it reads on a given day. A post about an event that is over
 * comes back as its ended version; every other post comes back unchanged.
 *
 * The site is statically built, and rebuilt daily by the Parkio Daily
 * publish, so the page switches over on the first build after the last day,
 * like the park page's cards (ParkSeasonalGuide).
 */
export function guidePostOn(post: GuidePost, now: Date = new Date()): GuidePost {
  const { ended } = post;
  if (!ended || todayInOrlando(now) <= ended.endsOn) return post;
  return {
    ...post,
    description: ended.description,
    updatedAt: ended.updatedAt,
    doThisNow: ended.doThisNow,
    blocks: [
      { kind: "callout", tone: "warn", body: ended.notice },
      ...post.blocks.flatMap((block) =>
        block.whenEnded === undefined
          ? [block]
          : block.whenEnded === null
            ? []
            : [block.whenEnded],
      ),
    ],
  };
}

export function listGuidePosts(): GuidePost[] {
  // Newest first; within the same publish date, by slug for stability.
  return [...GUIDE_POSTS].sort((a, b) => {
    if (a.publishedAt !== b.publishedAt) {
      return a.publishedAt < b.publishedAt ? 1 : -1;
    }
    return a.slug < b.slug ? -1 : 1;
  });
}

export function listGuideSlugs(): string[] {
  return GUIDE_POSTS.map((p) => p.slug);
}

export function categoryLabel(c: GuideCategory): string {
  switch (c) {
    case "live":
      return "Right now";
    case "strategy":
      return "Strategy";
    case "parent":
      return "For parents";
  }
}
