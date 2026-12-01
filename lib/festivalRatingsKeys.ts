/**
 * Festival ids that shared festival-item ratings are filed under.
 *
 * Deliberately tiny and import-free so the guide content and browser code can
 * name a festival without pulling the menu data into their bundle. The item
 * registry itself lives in lib/festivalRatings.ts.
 *
 * An id names one edition. Next year's "seasons-eatings/reuben-croquettes" is
 * a different dish, so its ratings must not inherit this year's.
 */
export const FESTIVAL_OF_THE_HOLIDAYS_2026 = "epcot-festival-of-the-holidays-2026";
