/**
 * Shared guest ratings for festival food and drink items.
 *
 * They mirror restaurant ratings (lib/ratings*.ts): Overall required, Taste,
 * Value and Quality optional, 1-5 in half steps, one current rating per guest,
 * averaged across everyone. They live in their own table because a festival
 * item has no restaurant venueKey and belongs to one festival edition.
 *
 * This module is pure: the item registry, input validation and the SQL. The
 * D1 calls are in lib/festivalRatingsDb.ts.
 */

import holidays2026 from "../docs/festival-of-the-holidays-2026-menus.json";
import { FESTIVAL_OF_THE_HOLIDAYS_2026 } from "./festivalRatingsKeys";
import { RATING_MAX, RATING_MIN, isHalfStar } from "./ratingsTypes";

export { FESTIVAL_OF_THE_HOLIDAYS_2026, isHalfStar };

// ── Registry ────────────────────────────────────────────────────────────────

interface MenuDocument {
  booths: Array<{ id: string; name?: string; items: Array<{ id: string; name?: string }> }>;
}

/**
 * Every festival that takes ratings, and the item ids it accepts.
 *
 * The ids come straight from the menu data file the iPhone app's festival
 * menu is generated from, so the app and the site file a rating against the
 * same key. An id that is not in the file is refused; there is no fallback
 * resolution by name.
 */
const REGISTRY: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  [
    FESTIVAL_OF_THE_HOLIDAYS_2026,
    new Set(
      (holidays2026 as unknown as MenuDocument).booths.flatMap((b) => b.items.map((i) => i.id)),
    ),
  ],
]);

export function isKnownFestival(festivalId: unknown): festivalId is string {
  return typeof festivalId === "string" && REGISTRY.has(festivalId);
}

export function isKnownFestivalItem(festivalId: string, itemId: unknown): itemId is string {
  return typeof itemId === "string" && (REGISTRY.get(festivalId)?.has(itemId) ?? false);
}

/**
 * "Item name (Booth name)" for review screens, or the id when the menu data
 * has no name. Only festivals in the registry are known.
 */
const LABELS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  [
    FESTIVAL_OF_THE_HOLIDAYS_2026,
    new Map(
      (holidays2026 as unknown as MenuDocument).booths.flatMap((b) =>
        b.items.map((i) => [i.id, b.name ? `${i.name ?? i.id} (${b.name})` : (i.name ?? i.id)] as const),
      ),
    ),
  ],
]);

export function festivalItemLabel(festivalId: string, itemId: string): string {
  return LABELS.get(festivalId)?.get(itemId) ?? itemId;
}

/** Every item id a festival accepts. Empty for an unknown festival. */
export function festivalItemIds(festivalId: string): string[] {
  return [...(REGISTRY.get(festivalId) ?? [])];
}

// ── Input ───────────────────────────────────────────────────────────────────

/** The optional dimensions, as for restaurants. */
export const FESTIVAL_RATING_DIMENSIONS = ["taste", "value", "quality"] as const;
export type FestivalRatingDimension = (typeof FESTIVAL_RATING_DIMENSIONS)[number];

/** A guest's rating of one item. */
export interface FestivalRatingScores {
  overall: number;
  taste?: number;
  value?: number;
  quality?: number;
}

/**
 * One change: scores to set, or `overall: null` to take the guest's rating
 * for that item back.
 */
export type FestivalRatingChange =
  | ({ itemId: string } & FestivalRatingScores)
  | { itemId: string; overall: null };

/**
 * Most changes one request may carry. The iPhone app uploads ratings it saved
 * before sharing existed in batches of this size, so a guest with many rated
 * items does not trip the write limiter. Each change is one D1 statement, so
 * this stays well inside a Worker's per-request query allowance.
 */
export const MAX_FESTIVAL_RATING_CHANGES = 20;

export type FestivalRatingValidation =
  | { ok: true; changes: FestivalRatingChange[] }
  | { ok: false; errors: string[] };

function validateChange(
  festivalId: string,
  raw: unknown,
  where: string,
): { change?: FestivalRatingChange; errors: string[] } {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { errors: [`${where} must be an object`] };
  }
  const entry = raw as Record<string, unknown>;
  const errors: string[] = [];
  const allowed = ["itemId", "overall", ...FESTIVAL_RATING_DIMENSIONS];
  for (const key of Object.keys(entry)) {
    if (!allowed.includes(key)) errors.push(`${where}: unknown property '${key}'`);
  }
  if (!isKnownFestivalItem(festivalId, entry.itemId)) {
    errors.push(`${where}: unknown itemId`);
  }
  const scale = `${RATING_MIN}-${RATING_MAX} in half steps`;
  if (!("overall" in entry)) {
    errors.push(`${where}: overall is required (a score, or null to clear)`);
  } else if (entry.overall === null) {
    // Clearing takes the whole rating back, so it carries nothing else.
    for (const key of FESTIVAL_RATING_DIMENSIONS) {
      if (entry[key] !== undefined) errors.push(`${where}: ${key} cannot be sent when clearing`);
    }
  } else if (!isHalfStar(entry.overall)) {
    errors.push(`${where}: overall must be ${scale}, or null`);
  }
  if (entry.overall !== null) {
    for (const key of FESTIVAL_RATING_DIMENSIONS) {
      if (entry[key] === undefined) continue;
      if (!isHalfStar(entry[key])) errors.push(`${where}: ${key} must be ${scale} when present`);
    }
  }
  if (errors.length > 0) return { errors };

  const itemId = entry.itemId as string;
  if (entry.overall === null) return { change: { itemId, overall: null }, errors };
  const change: { itemId: string } & FestivalRatingScores = {
    itemId,
    overall: entry.overall as number,
  };
  for (const key of FESTIVAL_RATING_DIMENSIONS) {
    if (entry[key] !== undefined) change[key] = entry[key] as number;
  }
  return { change, errors };
}

/**
 * Either one change, `{ itemId, overall, taste?, value?, quality? }`, or a
 * batch, `{ ratings: [ …changes ] }`. Fails closed: unknown properties,
 * unknown items, a duplicate item in one batch and anything off the half-star
 * scale reject the whole request, so a malformed payload never reaches SQL.
 */
export function validateFestivalRatingPayload(
  festivalId: string,
  payload: unknown,
): FestivalRatingValidation {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, errors: ["payload must be an object"] };
  }
  const raw = payload as Record<string, unknown>;

  if ("ratings" in raw) {
    const extra = Object.keys(raw).filter((k) => k !== "ratings");
    if (extra.length > 0) {
      return { ok: false, errors: extra.map((k) => `unknown property '${k}'`) };
    }
    const list = raw.ratings;
    if (!Array.isArray(list) || list.length === 0) {
      return { ok: false, errors: ["ratings must be a non-empty array"] };
    }
    if (list.length > MAX_FESTIVAL_RATING_CHANGES) {
      return {
        ok: false,
        errors: [`ratings may carry at most ${MAX_FESTIVAL_RATING_CHANGES} items`],
      };
    }
    const errors: string[] = [];
    const changes: FestivalRatingChange[] = [];
    const seen = new Set<string>();
    list.forEach((entry, i) => {
      const result = validateChange(festivalId, entry, `ratings[${i}]`);
      errors.push(...result.errors);
      if (result.change) {
        if (seen.has(result.change.itemId)) errors.push(`ratings[${i}]: duplicate itemId`);
        seen.add(result.change.itemId);
        changes.push(result.change);
      }
    });
    return errors.length > 0 ? { ok: false, errors } : { ok: true, changes };
  }

  const result = validateChange(festivalId, raw, "rating");
  return result.change ? { ok: true, changes: [result.change] } : { ok: false, errors: result.errors };
}

// ── Public shapes ───────────────────────────────────────────────────────────

/**
 * One item's shared rating, shaped like a restaurant's aggregate. Every
 * optional dimension carries its own count. An unrated item is counts of 0
 * and null averages, never 0.0, which would read as "rated, and bad".
 */
export interface FestivalItemAggregate {
  ratingCount: number;
  overallAverage: number | null;
  tasteAverage: number | null;
  tasteCount: number;
  valueAverage: number | null;
  valueCount: number;
  qualityAverage: number | null;
  qualityCount: number;
}

export function emptyFestivalItemAggregate(): FestivalItemAggregate {
  return {
    ratingCount: 0,
    overallAverage: null,
    tasteAverage: null,
    tasteCount: 0,
    valueAverage: null,
    valueCount: 0,
    qualityAverage: null,
    qualityCount: 0,
  };
}

/** A guest's own stored rating of one item. */
export interface MyFestivalRating {
  overall: number;
  taste: number | null;
  value: number | null;
  quality: number | null;
}

// ── SQL ─────────────────────────────────────────────────────────────────────

/**
 * Every rated item in one festival, in one statement. Items nobody has rated
 * have no row; callers fill them in as a real zero.
 *
 * Grouping by festival rather than binding an IN list of item ids keeps this
 * one bound parameter, well under D1's per-statement limit, however many items
 * a festival has.
 */
export const FESTIVAL_AGGREGATES_SQL = `
SELECT
  item_id         AS item_id,
  COUNT(overall)  AS rating_count,
  AVG(overall)    AS overall_average,
  COUNT(taste)    AS taste_count,
  AVG(taste)      AS taste_average,
  COUNT(value)    AS value_count,
  AVG(value)      AS value_average,
  COUNT(quality)  AS quality_count,
  AVG(quality)    AS quality_average
FROM festival_item_ratings
WHERE festival_id = ? AND status = 'active'
GROUP BY item_id
`.trim();

/** One guest's own active ratings in one festival. */
export const FESTIVAL_MY_RATINGS_SQL = `
SELECT item_id, overall, taste, value, quality
FROM festival_item_ratings
WHERE festival_id = ? AND rater_id = ? AND status = 'active'
`.trim();

/**
 * Set or revise one rating. Every dimension is replaced, so a guest who
 * drops Taste on a revision drops it from the average too, as for
 * restaurants. `created_at` stays as first written; a hidden row stays
 * hidden, since `status` is never client-controllable.
 */
export const UPSERT_FESTIVAL_RATING_SQL = `
INSERT INTO festival_item_ratings
  (festival_id, item_id, rater_id, overall, taste, value, quality, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (festival_id, item_id, rater_id) DO UPDATE SET
  overall    = excluded.overall,
  taste      = excluded.taste,
  value      = excluded.value,
  quality    = excluded.quality,
  updated_at = excluded.updated_at
`.trim();

/**
 * Take a guest's rating back. Hidden rows are kept for audit, so clearing
 * only ever removes an active one.
 */
export const DELETE_FESTIVAL_RATING_SQL = `
DELETE FROM festival_item_ratings
WHERE festival_id = ? AND item_id = ? AND rater_id = ? AND status = 'active'
`.trim();
