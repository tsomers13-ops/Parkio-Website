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
export type GuideBlock =
  | { kind: "p"; body: string }
  | { kind: "h2"; text: string }
  | { kind: "list"; intro?: string; items: string[] }
  | { kind: "tip"; title: string; body: string }
  | {
      kind: "callout";
      tone?: "info" | "warn" | "success";
      body: string;
    };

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
}

/* ──────────────────────── Posts ──────────────────────── */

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
    updatedAt: "2026-11-29",
    readMinutes: 5,
    blocks: [
      {
        kind: "p",
        body:
          "The EPCOT International Festival of the Holidays runs through December 30, 2026. Here's every show, storyteller, and Santa meet, with showtimes, plus the festival's other extras, so you can build them into your park day.",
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
    updatedAt: "2026-11-29",
    readMinutes: 9,
    blocks: [
      {
        kind: "p",
        body:
          "The full menu at every Holiday Kitchen and festival booth at EPCOT: 32 locations and 172 items, with food, drinks, and prices, grouped by area. The festival runs through December 30, 2026.",
      },
      {
        kind: "callout",
        tone: "info",
        body:
          "Item names, booths, and which drinks have alcohol follow the official Festival Passport. Prices are from the full menus published by WDW News Today and BlogMickey, checked against the menu board at Season's Eatings, and can change. Prices are before tax. Where a beer or cider has two prices, they are 6 oz and 12 oz pours. Drinks with alcohol are listed on their own line.",
      },
      {
        kind: "callout",
        tone: "info",
        body:
          "Holiday Cookie Stroll: buy any five items marked cookie stroll, get a stamp in your Festival Passport for each, then take the stamped passport to Holiday Sweets & Treats for a festival treat. It runs November 27 through December 30, 2026.",
      },
      { kind: "h2", text: "World Celebration" },
      {
        kind: "list",
        intro: "Experimental Prototype Cookies of Tomorrow (CommuniCore Hall)",
        items: [
          "Food: Prototype Cookie $4.99, Salted Caramel Spaceship Earth Cookie $5.49, Ginger-Molasses Cookie (cookie stroll) $3.79",
          "Drinks: Jelly Doughnut Milkshake $5.79, Hot Cocoa (non-alcoholic) $4.19",
          "Drinks with alcohol: Hot Cocoa with whipped cream vodka $12.25, Keel Farms Gingerbread Hard Cider $13.25, Intracoastal Brewing Company Blueberry Shortbread Cookie Blonde Stout $13.25",
        ],
      },
      {
        kind: "list",
        intro: "Season's Eatings (CommuniCore Plaza)",
        items: [
          "Food: Reuben Croquettes $6.29, Holly Jolly Bánh Mì $6.29, Cranberry-Almond Frangipane Bar $4.99",
          "Drinks: Coca-Cola fountain drinks and POWERADE $4.99 to $5.59",
          "Drinks with alcohol: Great Lakes Brewing Co Christmas Ale $6.25/$9.75, Keel Farms Pecan Pie Hard Cider $6.25/$9.75, Southern Tier Brewing Company Black Forest Cake Imperial Stout $6.25/$9.75, Beverage Flight $13.50, Seasonal White Wine $7.50, Seasonal Red Wine $6.50",
        ],
      },
      {
        kind: "list",
        intro: "Connections Café",
        items: [
          "Food: Wreath Matcha Mochi Doughnut $5.29, Cranberry-Oatmeal Cookie (plant-based, cookie stroll) $4.79",
        ],
      },
      {
        kind: "list",
        intro: "Connections Eatery",
        items: [
          "Food: Sausage Pizza $12.99",
          "Drinks with alcohol: Mistletoe Margarita $17",
        ],
      },
      {
        kind: "list",
        intro: "Holiday Hearth Desserts (The Odyssey)",
        items: [
          "Food: Apple-Caramel Crumb Cake $5.19, Christmas Sugar Cookie (cookie stroll) $3.79, Hot Chocolate Mousse Cup $5.79, Milk Chocolate Minnie Bows and Mickey-shaped Nonpareils $7.29, Peppermint Bark $9.99",
          "Drinks: Frozen Caramel Hot Cocoa $5.59, Hot Cocoa (non-alcoholic) $4.19",
          "Drinks with alcohol: Hot Cocoa with peppermint schnapps $12.50, Central 28 Beer Company No Snowsuit Required S'mores Inspired Brown Ale $6.25/$9.75, Crooked Can Brewing Company Christmas Cookie Ale $6.25/$9.75, Wicked Weed Brewing Jack Frost IPA $6.25/$9.75, Keel Farms Strawberry Snowflake Hard Cider $6.25/$9.75, Blake's Hard Cider Co. Nocturna Hard Cider $6.25/$9.75, 3 Daughters Brewing Jingle Juice Hard Cider $6.25/$9.75, Beer Flight $13.50, Hard Cider Flight $13.50",
          "Also: Figment Holiday Sweater popcorn bucket with jelly doughnut popcorn, limit two per person (price not published)",
        ],
      },
      { kind: "h2", text: "World Discovery" },
      {
        kind: "list",
        intro: "Refreshment Station Hosted by Coca-Cola",
        items: [
          "Drinks: Frozen Crafted Soda with Coca-Cola $6.99, Frozen Crafted Soda with Fanta Orange $6.99",
        ],
      },
      { kind: "h2", text: "World Nature" },
      {
        kind: "list",
        intro: "Sunshine Seasons",
        items: [
          "Food: Mickey-shaped Caramel-Gingerbread Macaron $4.79",
          "Drinks: Snickerdoodle Milkshake $10.99",
        ],
      },
      { kind: "h2", text: "World Showcase" },
      {
        kind: "list",
        intro: "Chestnuts & Good Cheer Holiday Kitchen (near Disney Traders)",
        items: [
          "Food: Fire-roasted Chestnuts (plant-based) $6.49, Cinnamon-glazed Cashews (plant-based) $5.99, Cinnamon-glazed Pecans (plant-based) $5.99",
          "Drinks: Eggnog (non-alcoholic) $4.19",
          "Drinks with alcohol: Eggnog with Fireball or Skrewball $12.25, Ivanhoe Park Brewing Co. Toasted Pecan Porter $6.25/$9.75",
        ],
      },
      {
        kind: "list",
        intro: "Las Posadas Holiday Kitchen (Mexico)",
        items: [
          "Food: Empanada de Carnitas $8.50, Taco Nochebuena $8.75, Dulce de Leche-filled Churro $6.75",
          "Drinks with alcohol: Holiday Cerveza $7/$13, Churro-Horchata Margarita $14, Festive Margarita $13.50",
        ],
      },
      {
        kind: "list",
        intro: "Norway Cart (Norway)",
        items: [
          "Food: Salted Chai Bolle $5.49",
        ],
      },
      {
        kind: "list",
        intro: "Shanghai Holiday Kitchen (China)",
        items: [
          "Food: Beef Noodle Soup Bowl $9.75, BBQ Char Siu Pork Fried Rice $9.50, Vegetable Spring Rolls $6.25",
          "Drinks: Taro Bubble Milk Tea $8.75",
          "Drinks with alcohol: Crooked Can Brewing Company Oolong Tea White Ale $6/$10.75, Peach of Longevity $14.75, Phoenix Lantern $14.75, Lychee Martini $14.50",
        ],
      },
      {
        kind: "list",
        intro: "Refreshment Outpost Hosted by Coca-Cola (Outpost)",
        items: [
          "Food: Spiced Shrimp Stew $7.19, DOLE Whip Raspberry in a Waffle Cone (plant-based) $6.29",
          "Drinks with alcohol: Boyd & Blair Chai Tea Mule $12.50, SweetWater Brewing Company Festive Ale Winter Warmer $13.25, Sixpoint Brewery Dubai Chocolate Stout $13.25, Bold Rock Apple Crumble Hard Cider $13.25",
        ],
      },
      {
        kind: "list",
        intro: "Bavaria Holiday Kitchen (Germany)",
        items: [
          "Food: Pork Schnitzel $6.99, Cheese Fondue $8.79, Hazelnut Linzer Cookie (cookie stroll) $3.99",
          "Drinks with alcohol: Possmann Pure Hard Cider $6.25/$9.75, Weihenstephaner Kristallweissbier $6.25/$9.75, Regional Riesling $9, Glühwein $9.75",
        ],
      },
      {
        kind: "list",
        intro: "Sommerfest (Germany)",
        items: [
          "Food: Christmas Market Bratwurst $14.99",
        ],
      },
      {
        kind: "list",
        intro: "Tuscany Holiday Kitchen (Italy)",
        items: [
          "Food: Carbonara $8.75, Croquette di Patate $7.50, Biscotto all'Arancia e Pistacchio $5",
          "Drinks with alcohol: Peroni Pilsner $6.50/$12, Prosecco $12, Saracco Moscato d'Asti $13, Villa Matilde Greco di Tufo $13, Villa Matilde Aglianico $12, Lambrusco Cloud $16, Italian White Sangria $14, Italian-inspired Blood Orange Margarita $15",
        ],
      },
      {
        kind: "list",
        intro: "Regal Eagle Smokehouse (The American Adventure)",
        items: [
          "Drinks: Chocolate-covered Cherry Shake $6.79",
        ],
      },
      {
        kind: "list",
        intro: "Block & Hans (The American Adventure)",
        items: [
          "Drinks: Frozen Merry Punch (non-alcoholic) $6.29",
        ],
      },
      {
        kind: "list",
        intro: "American Holiday Table (The American Adventure)",
        items: [
          "Food: Carved Roasted Ham $7.29, Slow-roasted Turkey $6.99, Chocolate Cookie (cookie stroll) $3.99",
          "Drinks with alcohol: Crooked Can Brewing Company Snowball Protocol Stout $6.25/$9.75, Country Boy Brewing Mocha Latte Porter $6.25/$9.75, 3 Daughters Brewing Eggnog White Porter $6.25/$9.75, Beer Flight $13.50",
        ],
      },
      {
        kind: "list",
        intro: "Funnel Cake (The American Adventure)",
        items: [
          "Food: Hot Cocoa Funnel Cake $12.50",
        ],
      },
      {
        kind: "list",
        intro: "Shi Wasu Holiday Kitchen (Japan)",
        items: [
          "Food: Miso Ramen $8.50, Toshikoshi Soba $8.50, Sushi Tree Roll $7.75, Strawberry-Chocolate Bun $8",
          "Drinks: Yuzu Refresher $7",
          "Drinks with alcohol: Japanese Punch $8.25, Soba Beer Ale $5.75/$9.75, Spicy Plum Sake $14.50, Chocolate Nigori Sake $14.50",
        ],
      },
      {
        kind: "list",
        intro: "Tangierine Café: Flavors of the Medina (Morocco)",
        items: [
          "Food: Chorba $6.79, Spiced Flank Steak Hummus Bowl $7.29, Chermoula Chicken Hummus Bowl $6.79, Ras el Hanout Cauliflower Bowl (plant-based) $6.49",
          "Drinks with alcohol: Coronado Brewing Co. Vanilla Chai Hard Cider $6.25/$9.75, Keel Farms Fig & Cranberry Hard Cider $6.25/$9.75, B. Nektar Spiced Poached Perry Hard Cider $6.25/$9.75, Hard Cider Flight $13.50, Sparkling Holiday Fig Cocktail $11.75",
        ],
      },
      {
        kind: "list",
        intro: "L'Chaim! Holiday Kitchen (between France and Morocco)",
        items: [
          "Food: Brisket Nosh $7.79, Smoked Salmon Potato Latke $6.49, Potato Latkes (plant-based) $4.99, Mickey-shaped Almond Black and White Cookie (cookie stroll) $4.29, Raspberry-Walnut Rugelach (cookie stroll) $4.29",
          "Drinks with alcohol: Brooklyn Brewery Black Chocolate Stout $6.25/$9.75, Frozen New York Whiskey Sour $12.75",
        ],
      },
      {
        kind: "list",
        intro: "Le Marché de Noël Holiday Kitchen (France)",
        items: [
          "Food: Poulet Truffe et Champignons $9.95, Burger de Saumon $9.95, Macaron de Noël aux Épices $9.50",
          "Drinks with alcohol: Maison Andel Cuvée Brut Rosé, Crémant de Bourgogne $7.50, Vin Chaud French Mulled Wine $9.95, Frozen Hot Chocolate Martini $14.75",
        ],
      },
      {
        kind: "list",
        intro: "UK Beer Cart (United Kingdom)",
        items: [
          "Drinks with alcohol: Christmas Cake Coffee $18",
        ],
      },
      {
        kind: "list",
        intro: "Yukon Holiday Kitchen (Canada)",
        items: [
          "Food: Seared Salmon $7.79, Beef Bourguignon $7.99, Maple Leaf Shortbread Cookie (cookie stroll) $4.29",
          "Drinks: Frozen Joffrey's Coffee $5.29 (non-alcoholic) or $14.75 (with maple whiskey)",
          "Drinks with alcohol: 81Bay Brewing Co. Peanut Butter Banana Porter $6.25/$9.75, Playalinda Brewing Co. Maple Cookie Blonde Ale $6.25/$9.75, Collective Arts Brewing Stranger Than Chocolate & Orange Stout $6.25/$9.75, Beer Flight $13.50",
        ],
      },
      {
        kind: "list",
        intro: "La Poutinerie Hosted by Air Canada (near Canada)",
        items: [
          "Food: English Pub Poutine $11.99",
          "Drinks: Northern Crimson Slushy $6.29",
        ],
      },
      {
        kind: "list",
        intro: "Holiday Sweets & Treats (near Port of Entry)",
        items: [
          "Food: Chocolate-Peppermint Soft-serve $6.79",
          "Drinks: Chocolate-Peppermint Shake $12.50 (with whipped cream vodka) or $5.29 (non-alcoholic), Hot Cocoa (non-alcoholic) $4.19, Festive Flight (three non-alcoholic hot cocoas) $6.79",
          "Drinks with alcohol: Hot Cocoa with Baileys, Buffalo Trace Bourbon Cream, or Skrewball $12.25 to $15.50, Playalinda Brewing Co. Eggnog Cheesecake White Stout $13.25, Intracoastal Brewing Company Red Velvet Cake Cream Ale $13.25",
        ],
      },
      {
        kind: "list",
        intro: "Swirled Showcase (walkway between World Showcase and Imagination!)",
        items: [
          "Food: Liquid Nitrogen Eggnog Cheesecake Mousse $5.79, Soft-serve in a waffle cone $6.29",
          "Drinks: Soda Float $6.79",
          "Drinks with alcohol: Dubai-style Chocolate Liqueur Float $13.50, Yuletide Float $12.75",
        ],
      },
      {
        kind: "list",
        intro: "Mele Kalikimaka Holiday Kitchen (walkway between World Showcase and Imagination!)",
        items: [
          "Food: Lomilomi Salmon $6.79, Kālua Pork $6.29, Coffee-Mocha Cookie (cookie stroll) $3.99",
          "Drinks with alcohol: Melon Breeze $14.25, Florida Orange Groves Winery POG Sparkling Wine $12, Civil Society Brewing Sticky Business IPA $6.25/$9.75",
        ],
      },
      {
        kind: "list",
        intro: "Diwali Holiday Kitchen (walkway between World Showcase and Imagination!)",
        items: [
          "Food: Pani Puri (plant-based) $5.99, Chicken Biryani $6.49, Mango Mousse Cup (plant-based) $4.99",
          "Drinks: Thandai Milkshake $5.49",
        ],
      },
      {
        kind: "list",
        intro: "Nochebuena Cocina (walkway between World Showcase and Imagination!)",
        items: [
          "Food: Rotisserie Lechón $6.79, Plancha-seared Corvina $7.49, Bauducco Chocottone $5.49, Pan de Jamón $6.19",
          "Drinks: Ponche Navideño $4.29",
          "Drinks with alcohol: 3 Daughters Brewing 3 Kings Cake Hard Cider $6.25/$9.75",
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
