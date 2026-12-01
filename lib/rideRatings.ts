/**
 * Shared ride ratings: validation, public shapes and SQL.
 *
 * A ride rating is one Overall score, 1-5 in half steps, shared and averaged
 * across every guest like restaurant and festival ratings. It is filed under
 * the ride's immutable rideKey (lib/rideRatingKeys.ts). Rides carry no Taste,
 * Value or Quality; those dimensions describe food.
 */

import { RIDE_RATING_KEYS, isKnownRideKey, rideKeys } from "./rideRatingKeys";
import { RATING_MAX, RATING_MIN, isHalfStar } from "./ratingsTypes";

export { RIDE_RATING_KEYS, isHalfStar, isKnownRideKey, rideKeys };

export type RideRatingChange = { rideKey: string; overall: number | null };

/**
 * A guest catching up after a day in the park can send a batch. Twenty keeps
 * a resend under the write limiter and well inside a Worker's query allowance.
 */
export const MAX_RIDE_RATING_CHANGES = 20;

export type RideRatingValidation =
  | { ok: true; changes: RideRatingChange[] }
  | { ok: false; errors: string[] };

function validateChange(raw: unknown, where: string): { change?: RideRatingChange; errors: string[] } {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { errors: [`${where} must be an object`] };
  }
  const entry = raw as Record<string, unknown>;
  const errors: string[] = [];
  for (const key of Object.keys(entry)) {
    if (key !== "rideKey" && key !== "overall") errors.push(`${where}: unknown property '${key}'`);
  }
  if (!isKnownRideKey(entry.rideKey)) errors.push(`${where}: unknown rideKey`);
  if (!("overall" in entry)) {
    errors.push(`${where}: overall is required (a score, or null to clear)`);
  } else if (entry.overall !== null && !isHalfStar(entry.overall)) {
    errors.push(`${where}: overall must be ${RATING_MIN}-${RATING_MAX} in half steps, or null`);
  }
  if (errors.length > 0) return { errors };
  return {
    change: { rideKey: entry.rideKey as string, overall: entry.overall as number | null },
    errors,
  };
}

/**
 * Either one change, `{ rideKey, overall }`, or a batch, `{ ratings: [ … ] }`.
 * Fails closed: unknown properties, unknown keys, a duplicate key in one
 * batch and anything off the half-star scale reject the whole request.
 */
export function validateRideRatingPayload(payload: unknown): RideRatingValidation {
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
    if (list.length > MAX_RIDE_RATING_CHANGES) {
      return { ok: false, errors: [`ratings may carry at most ${MAX_RIDE_RATING_CHANGES} items`] };
    }
    const errors: string[] = [];
    const changes: RideRatingChange[] = [];
    const seen = new Set<string>();
    list.forEach((entry, i) => {
      const result = validateChange(entry, `ratings[${i}]`);
      errors.push(...result.errors);
      if (result.change) {
        if (seen.has(result.change.rideKey)) errors.push(`ratings[${i}]: duplicate rideKey`);
        seen.add(result.change.rideKey);
        changes.push(result.change);
      }
    });
    return errors.length > 0 ? { ok: false, errors } : { ok: true, changes };
  }

  const result = validateChange(raw, "rating");
  return result.change ? { ok: true, changes: [result.change] } : { ok: false, errors: result.errors };
}

// ── Public shapes ───────────────────────────────────────────────────────────

/**
 * One ride's shared rating. An unrated ride is a count of 0 and a null
 * average, never 0.0, which would read as "rated, and bad".
 */
export interface RideAggregate {
  ratingCount: number;
  overallAverage: number | null;
}

export function emptyRideAggregate(): RideAggregate {
  return { ratingCount: 0, overallAverage: null };
}

/** A guest's own stored rating of one ride. */
export interface MyRideRating {
  overall: number;
  updatedAt: string;
}

// ── SQL ─────────────────────────────────────────────────────────────────────

/** Every rated ride, in one statement with no bound list. */
export const RIDE_AGGREGATES_SQL = `
SELECT
  ride_key       AS ride_key,
  COUNT(overall) AS rating_count,
  AVG(overall)   AS overall_average
FROM ride_ratings
WHERE status = 'active'
GROUP BY ride_key
`.trim();

/** One guest's own active ratings. */
export const RIDE_MY_RATINGS_SQL = `
SELECT ride_key, overall, updated_at
FROM ride_ratings
WHERE rater_id = ? AND status = 'active'
`.trim();

/**
 * Set or revise one rating. `created_at` stays as first written; a hidden row
 * stays hidden, since `status` is never client-controllable.
 */
export const UPSERT_RIDE_RATING_SQL = `
INSERT INTO ride_ratings (ride_key, rater_id, overall, created_at, updated_at)
VALUES (?, ?, ?, ?, ?)
ON CONFLICT (ride_key, rater_id) DO UPDATE SET
  overall    = excluded.overall,
  updated_at = excluded.updated_at
`.trim();

/** Take a guest's rating back. Hidden rows are kept for audit. */
export const DELETE_RIDE_RATING_SQL = `
DELETE FROM ride_ratings
WHERE ride_key = ? AND rater_id = ? AND status = 'active'
`.trim();
