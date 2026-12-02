//
//  rideRatingKeys.ts — Website-owned immutable identity for shared ride ratings.
//
//  HAND-AUTHORED, in the same way as lib/diningVenueKeys.ts. A rideKey is the
//  durable identity a shared ride rating is filed against. It is minted once
//  and never changes.
//
//  Why not the identifiers we already have:
//    stableID    is "Park|Land|Name" — it moves when Disney renames a ride or
//                re-designates a land, which would orphan every rating.
//    RIDES id    (lib/data.ts) is a public URL slug, allowed to change.
//    externalId  belongs to ThemeParks.wiki, not to us.
//
//  Where a ride already has a page on the site, its rideKey was minted with
//  the same text as that page's id, because both come from the same naming
//  convention. It must NEVER be derived from it at runtime.
//
//  Covers every non-dining attraction in the iPhone app's RideMasterData
//  (rides, shows, character meets, walkthroughs, transport), seeded or not,
//  plus the five Magic Kingdom entries and the EPCOT Short Film Festival the
//  Dec 2026 show audit adds. A row for
//  an attraction the app does not list is harmless; it is simply never rated.
//
//  If a stableID changes, THIS MAPPING is re-pointed; the rideKey stays put.
//

/** Syntax for a minted ride key: park-prefixed, lowercase, hyphenated. */
export const RIDE_KEY_PATTERN = /^(?:ep|hs|mk|ak|dl|dca)-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** iOS stableID -> rideKey (immutable, ours). */
export const RIDE_RATING_KEYS: Readonly<Record<string, string>> = {

  // ── Magic Kingdom (38) ───────────────────────────
  "Magic Kingdom|Adventureland|Jungle Cruise": "mk-jungle-cruise",
  "Magic Kingdom|Adventureland|Magic Carpets of Aladdin": "mk-magic-carpets-of-aladdin",
  "Magic Kingdom|Adventureland|Pirates of the Caribbean": "mk-pirates",
  "Magic Kingdom|Adventureland|Swiss Family Treehouse": "mk-swiss-family-treehouse",
  "Magic Kingdom|Adventureland|Walt Disney's Enchanted Tiki Room": "mk-enchanted-tiki-room",
  "Magic Kingdom|Fantasyland|Barnstormer": "mk-barnstormer",
  "Magic Kingdom|Fantasyland|Dumbo the Flying Elephant": "mk-dumbo",
  "Magic Kingdom|Fantasyland|Enchanted Tales with Belle": "mk-enchanted-tales-with-belle",
  "Magic Kingdom|Fantasyland|It's a Small World": "mk-its-a-small-world",
  "Magic Kingdom|Fantasyland|Mad Tea Party": "mk-mad-tea",
  "Magic Kingdom|Fantasyland|Mickey's PhilharMagic": "mk-philharmagic",
  "Magic Kingdom|Fantasyland|Pete's Silly Sideshow": "mk-petes-silly-sideshow",
  "Magic Kingdom|Fantasyland|Peter Pan's Flight": "mk-peter-pan",
  "Magic Kingdom|Fantasyland|Prince Charming Regal Carrousel": "mk-prince-charming-regal-carrousel",
  "Magic Kingdom|Fantasyland|Princess Fairytale Hall": "mk-princess-fairytale-hall",
  "Magic Kingdom|Fantasyland|Seven Dwarfs Mine Train": "mk-seven-dwarfs",
  "Magic Kingdom|Fantasyland|The Many Adventures of Winnie the Pooh": "mk-pooh",
  "Magic Kingdom|Fantasyland|Under the Sea – Journey of The Little Mermaid": "mk-mermaid",
  "Magic Kingdom|Frontierland|Big Thunder Mountain Railroad": "mk-thunder-mountain",
  "Magic Kingdom|Frontierland|Country Bear Jamboree": "mk-country-bear-jamboree",
  "Magic Kingdom|Frontierland|Tiana's Bayou Adventure": "mk-tiana",
  "Magic Kingdom|Liberty Square|Hall of Presidents": "mk-hall-of-presidents",
  "Magic Kingdom|Liberty Square|Haunted Mansion": "mk-haunted-mansion",
  "Magic Kingdom|Liberty Square|Liberty Belle Riverboat": "mk-liberty-belle-riverboat",
  "Magic Kingdom|Main Street, U.S.A.|Festival of Fantasy Parade": "mk-festival-of-fantasy-parade",
  "Magic Kingdom|Main Street, U.S.A.|Happily Ever After": "mk-happily-ever-after",
  "Magic Kingdom|Main Street, U.S.A.|Mickey Mouse at Town Square Theater": "mk-mickey-mouse-at-town-square-theater",
  "Magic Kingdom|Main Street, U.S.A.|Mickey's Magical Friendship Faire": "mk-mickeys-magical-friendship-faire",
  "Magic Kingdom|Main Street, U.S.A.|Tinker Bell at Town Square Theater": "mk-tinker-bell-at-town-square-theater",
  "Magic Kingdom|Main Street, U.S.A.|Walt Disney World Railroad": "mk-walt-disney-world-railroad",
  "Magic Kingdom|Tomorrowland|Astro Orbiter": "mk-astro-orbiter",
  "Magic Kingdom|Tomorrowland|Buzz Lightyear's Space Ranger Spin": "mk-buzz",
  "Magic Kingdom|Tomorrowland|Carousel of Progress": "mk-carousel-of-progress",
  "Magic Kingdom|Tomorrowland|Monsters, Inc. Laugh Floor": "mk-monsters-inc-laugh-floor",
  "Magic Kingdom|Tomorrowland|PeopleMover": "mk-peoplemover",
  "Magic Kingdom|Tomorrowland|Space Mountain": "mk-space-mountain",
  "Magic Kingdom|Tomorrowland|Tomorrowland Speedway": "mk-speedway",
  "Magic Kingdom|Tomorrowland|Tron Lightcycle / Run": "mk-tron",

  // ── EPCOT (18) ───────────────────────────────────
  "EPCOT|World Celebration|Disney and Pixar Short Film Festival": "ep-short-film-festival",
  "EPCOT|World Celebration|Disney Character Spot": "ep-disney-character-spot",
  "EPCOT|World Celebration|Figment at ImageWorks": "ep-figment-at-imageworks",
  "EPCOT|World Celebration|Journey Into Imagination With Figment": "ep-figment",
  "EPCOT|World Celebration|Spaceship Earth": "ep-spaceship-earth",
  "EPCOT|World Discovery|Guardians of the Galaxy: Cosmic Rewind": "ep-guardians",
  "EPCOT|World Discovery|Mission: SPACE": "ep-mission-space",
  "EPCOT|World Discovery|Test Track": "ep-test-track",
  "EPCOT|World Nature|Journey of Water, Inspired by Moana": "ep-journey-of-water-inspired-by-moana",
  "EPCOT|World Nature|Living with the Land": "ep-living-land",
  "EPCOT|World Nature|Soarin' Around the World": "ep-soarin",
  "EPCOT|World Nature|The Seas with Nemo & Friends": "ep-nemo",
  "EPCOT|World Nature|Turtle Talk with Crush": "ep-turtle-talk-with-crush",
  "EPCOT|World Showcase|Frozen Ever After": "ep-frozen",
  "EPCOT|World Showcase|Gran Fiesta Tour": "ep-gran-fiesta",
  "EPCOT|World Showcase|Luminous The Symphony of Us": "ep-luminous-the-symphony-of-us",
  "EPCOT|World Showcase|Remy's Ratatouille Adventure": "ep-remy",
  "EPCOT|World Showcase|The American Adventure": "ep-american-adventure",

  // ── Hollywood Studios (19) ───────────────────────
  "Hollywood Studios|Animation Courtyard|Disney Jr. Mickey Mouse Clubhouse Live!": "hs-disney-jr-mickey-mouse-clubhouse-live",
  "Hollywood Studios|Animation Courtyard|The Little Mermaid – A Musical Adventure": "hs-little-mermaid-a-musical-adventure",
  "Hollywood Studios|Animation Courtyard|Walt Disney Presents": "hs-walt-disney-presents",
  "Hollywood Studios|Echo Lake|For the First Time in Forever: A Frozen Sing-Along Celebration": "hs-for-the-first-time-in-forever-a-frozen-sing-along-celebration",
  "Hollywood Studios|Echo Lake|Indiana Jones Epic Stunt Spectacular!": "hs-indiana-jones-epic-stunt-spectacular",
  "Hollywood Studios|Echo Lake|Star Tours – The Adventures Continue": "hs-star-tours",
  "Hollywood Studios|Hollywood Boulevard|Disney Characters at Launch Bay": "hs-disney-characters-at-launch-bay",
  "Hollywood Studios|Hollywood Boulevard|Mickey & Minnie's Runaway Railway": "hs-runaway-railway",
  "Hollywood Studios|Star Wars: Galaxy's Edge|Millennium Falcon: Smugglers Run": "hs-millennium",
  "Hollywood Studios|Star Wars: Galaxy's Edge|Star Wars Character Experiences": "hs-star-wars-character-experiences",
  "Hollywood Studios|Star Wars: Galaxy's Edge|Star Wars: Rise of the Resistance": "hs-rise",
  "Hollywood Studios|Sunset Boulevard|Beauty and the Beast – Live on Stage": "hs-beauty-and-the-beast-live-on-stage",
  "Hollywood Studios|Sunset Boulevard|Disney Villains: Unfairly Ever After": "hs-disney-villains-unfairly-ever-after",
  "Hollywood Studios|Sunset Boulevard|Fantasmic!": "hs-fantasmic",
  "Hollywood Studios|Sunset Boulevard|Rock 'n' Roller Coaster Starring The Muppets": "hs-rocknroller",
  "Hollywood Studios|Sunset Boulevard|The Twilight Zone Tower of Terror": "hs-tower",
  "Hollywood Studios|Toy Story Land|Alien Swirling Saucers": "hs-alien-saucers",
  "Hollywood Studios|Toy Story Land|Slinky Dog Dash": "hs-slinky",
  "Hollywood Studios|Toy Story Land|Toy Story Mania!": "hs-toy-story-mania",

  // ── Animal Kingdom (13) ──────────────────────────
  "Animal Kingdom|Africa|Festival of the Lion King": "ak-festival-of-the-lion-king",
  "Animal Kingdom|Africa|Gorilla Falls Exploration Trail": "ak-gorilla-falls-exploration-trail",
  "Animal Kingdom|Africa|Kilimanjaro Safaris": "ak-safari",
  "Animal Kingdom|Africa|Wildlife Express Train": "ak-wildlife-express-train",
  "Animal Kingdom|Asia|Expedition Everest": "ak-everest",
  "Animal Kingdom|Asia|Kali River Rapids": "ak-kali",
  "Animal Kingdom|Asia|Maharajah Jungle Trek": "ak-maharajah-jungle-trek",
  "Animal Kingdom|Asia|UP! A Great Bird Adventure": "ak-up-a-great-bird-adventure",
  "Animal Kingdom|Discovery Island|Character Greetings at Discovery Island": "ak-character-greetings-at-discovery-island",
  "Animal Kingdom|Discovery Island|Finding Nemo: The Big Blue...and Beyond!": "ak-finding-nemo-the-big-blue-and-beyond",
  "Animal Kingdom|Discovery Island|Zootopia: Better Zoogether!": "ak-zootopia-better-zoogether",
  "Animal Kingdom|Pandora|Avatar Flight of Passage": "ak-flight-of-passage",
  "Animal Kingdom|Pandora|Na'vi River Journey": "ak-navi",

  // ── Disneyland (39) ──────────────────────────────
  "Disneyland|Adventureland|Enchanted Tiki Room": "dl-enchanted-tiki-room",
  "Disneyland|Adventureland|Indiana Jones Adventure": "dl-indy",
  "Disneyland|Adventureland|Jungle Cruise": "dl-jungle-cruise",
  "Disneyland|Bayou Country|The Many Adventures of Winnie the Pooh": "dl-many-adventures-of-winnie-the-pooh",
  "Disneyland|Bayou Country|Tiana's Bayou Adventure": "dl-tiana",
  "Disneyland|Fantasyland|Alice in Wonderland": "dl-alice",
  "Disneyland|Fantasyland|Casey Jr. Circus Train": "dl-casey-jr-circus-train",
  "Disneyland|Fantasyland|Dumbo the Flying Elephant": "dl-dumbo",
  "Disneyland|Fantasyland|It's a Small World": "dl-its-a-small-world",
  "Disneyland|Fantasyland|King Arthur Carrousel": "dl-king-arthur-carrousel",
  "Disneyland|Fantasyland|Mad Tea Party": "dl-mad-tea",
  "Disneyland|Fantasyland|Matterhorn Bobsleds": "dl-matterhorn",
  "Disneyland|Fantasyland|Mr. Toad's Wild Ride": "dl-mr-toad",
  "Disneyland|Fantasyland|Peter Pan's Flight": "dl-peter-pan",
  "Disneyland|Fantasyland|Pinocchio's Daring Journey": "dl-pinocchio",
  "Disneyland|Fantasyland|Snow White's Enchanted Wish": "dl-snow-white",
  "Disneyland|Fantasyland|Storybook Land Canal Boats": "dl-storybook",
  "Disneyland|Frontierland|Big Thunder Mountain Railroad": "dl-thunder-mountain",
  "Disneyland|Frontierland|Mark Twain Riverboat": "dl-mark-twain-riverboat",
  "Disneyland|Frontierland|Pirate's Lair on Tom Sawyer Island": "dl-pirates-lair-on-tom-sawyer-island",
  "Disneyland|Frontierland|Sailing Ship Columbia": "dl-sailing-ship-columbia",
  "Disneyland|Main Street, U.S.A.|Character Greetings at Town Square": "dl-character-greetings-at-town-square",
  "Disneyland|Main Street, U.S.A.|Disneyland Railroad": "dl-disneyland-railroad",
  "Disneyland|Main Street, U.S.A.|Main Street Vehicles": "dl-main-street-vehicles",
  "Disneyland|Mickey's Toontown|Chip 'n' Dale's GADGETcoaster": "dl-chip-n-dales-gadgetcoaster",
  "Disneyland|Mickey's Toontown|Mickey & Friends Character Greetings": "dl-mickey-and-friends-character-greetings",
  "Disneyland|Mickey's Toontown|Mickey & Minnie's Runaway Railway": "dl-runaway-railway",
  "Disneyland|Mickey's Toontown|Roger Rabbit's Car Toon Spin": "dl-roger-rabbit",
  "Disneyland|New Orleans Square|Haunted Mansion": "dl-haunted-mansion",
  "Disneyland|New Orleans Square|Pirates of the Caribbean": "dl-pirates",
  "Disneyland|Star Wars: Galaxy's Edge|Millennium Falcon: Smugglers Run": "dl-millennium-falcon",
  "Disneyland|Star Wars: Galaxy's Edge|Star Wars: Rise of the Resistance": "dl-rise",
  "Disneyland|Tomorrowland|Astro Orbitor": "dl-astro-orbitor",
  "Disneyland|Tomorrowland|Autopia": "dl-autopia",
  "Disneyland|Tomorrowland|Buzz Lightyear Astro Blasters": "dl-buzz",
  "Disneyland|Tomorrowland|Disneyland Monorail": "dl-disneyland-monorail",
  "Disneyland|Tomorrowland|Finding Nemo Submarine Voyage": "dl-nemo-sub",
  "Disneyland|Tomorrowland|Space Mountain": "dl-space-mountain",
  "Disneyland|Tomorrowland|Star Tours – The Adventures Continue": "dl-star-tours-the-adventures-continue",

  // ── Disney California Adventure (20) ─────────────
  "Disney California Adventure|Avengers Campus|Guardians of the Galaxy – Mission: BREAKOUT!": "dca-guardians",
  "Disney California Adventure|Avengers Campus|Marvel Character Greetings": "dca-marvel-character-greetings",
  "Disney California Adventure|Avengers Campus|WEB SLINGERS: A Spider-Man Adventure": "dca-webslingers",
  "Disney California Adventure|Buena Vista Street|Character Greetings at Buena Vista Street": "dca-character-greetings-at-buena-vista-street",
  "Disney California Adventure|Buena Vista Street|Red Car Trolley": "dca-red-car-trolley",
  "Disney California Adventure|Cars Land|Luigi's Rollickin' Roadsters": "dca-luigi",
  "Disney California Adventure|Cars Land|Mater's Junkyard Jamboree": "dca-maters",
  "Disney California Adventure|Cars Land|Radiator Springs Racers": "dca-radiator-springs",
  "Disney California Adventure|Grizzly Peak|Grizzly River Run": "dca-grizzly-river",
  "Disney California Adventure|Grizzly Peak|Soarin'": "dca-soarin",
  "Disney California Adventure|Hollywood Land|Monsters, Inc. Mike & Sulley to the Rescue!": "dca-monsters",
  "Disney California Adventure|Paradise Gardens Park|Golden Zephyr": "dca-golden-zephyr",
  "Disney California Adventure|Paradise Gardens Park|Goofy's Sky School": "dca-goofy",
  "Disney California Adventure|Paradise Gardens Park|Silly Symphony Swings": "dca-silly-symphony",
  "Disney California Adventure|Pixar Pier|Incredicoaster": "dca-incredicoaster",
  "Disney California Adventure|Pixar Pier|Inside Out Emotional Whirlwind": "dca-inside-out",
  "Disney California Adventure|Pixar Pier|Jessie's Critter Carousel": "dca-jessies-carousel",
  "Disney California Adventure|Pixar Pier|Pixar Pal-A-Round": "dca-pixar-pal",
  "Disney California Adventure|Pixar Pier|The Little Mermaid – Ariel's Undersea Adventure": "dca-mermaid",
  "Disney California Adventure|Pixar Pier|Toy Story Midway Mania!": "dca-toy-story",
};

const KNOWN_RIDE_KEYS: ReadonlySet<string> = new Set(Object.values(RIDE_RATING_KEYS));

/** Every rideKey the backend accepts, sorted. */
export function rideKeys(): string[] {
  return [...KNOWN_RIDE_KEYS].sort();
}

export function isKnownRideKey(value: unknown): value is string {
  return typeof value === "string" && KNOWN_RIDE_KEYS.has(value);
}
