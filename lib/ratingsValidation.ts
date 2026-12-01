/**
 * Pure validation for rating submissions.
 *
 * Deliberately hand-written: a schema library would be a dependency and a
 * bundle cost for four half-star numbers. Fails closed — anything not explicitly
 * allowed is rejected, including unknown properties, so a malformed or
 * probing payload can never reach SQL.
 *
 * The database enforces the same contract independently (hardened typeof()
 * CHECKs), so neither layer is trusted alone.
 */

import { isKnownDiningVenueKey } from "./dining";
import { RATING_MAX, RATING_MIN, isHalfStar, type DiningRatingInput } from "./ratingsTypes";

const ALLOWED_KEYS = ["overall", "taste", "value", "quality"] as const;

export type RatingValidationResult =
  | { ok: true; value: DiningRatingInput }
  | { ok: false; errors: string[] };

export function validateRatingInput(payload: unknown): RatingValidationResult {
  const errors: string[] = [];

  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, errors: ["payload must be an object"] };
  }
  const raw = payload as Record<string, unknown>;

  for (const key of Object.keys(raw)) {
    if (!(ALLOWED_KEYS as readonly string[]).includes(key)) {
      errors.push(`unknown property '${key}'`);
    }
  }

  if (!("overall" in raw)) {
    errors.push("overall is required");
  } else if (!isHalfStar(raw.overall)) {
    errors.push(`overall must be ${RATING_MIN}-${RATING_MAX} in half steps`);
  }

  for (const key of ["taste", "value", "quality"] as const) {
    if (!(key in raw) || raw[key] === undefined) continue;
    if (!isHalfStar(raw[key])) {
      errors.push(`${key} must be ${RATING_MIN}-${RATING_MAX} in half steps when present`);
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  const value: DiningRatingInput = { overall: raw.overall as number };
  for (const key of ["taste", "value", "quality"] as const) {
    if (key in raw && raw[key] !== undefined) value[key] = raw[key] as number;
  }
  return { ok: true, value };
}

/**
 * A rating may only be filed against a minted permanent venueKey.
 *
 * Rejects canonicalIds, slugs, externalIds, festival booth ids and attraction
 * ids. There is no fallback resolution: a venueKey that happens to share text
 * with a slug is still only accepted because it is in the venueKey registry.
 */
export function validateRatingVenueKey(venueKey: unknown): RatingValidationResult extends never
  ? never
  : { ok: true; venueKey: string } | { ok: false; errors: string[] } {
  if (typeof venueKey !== "string" || venueKey.trim() === "") {
    return { ok: false, errors: ["venueKey must be a non-empty string"] };
  }
  if (!isKnownDiningVenueKey(venueKey)) {
    return { ok: false, errors: [`unknown venueKey '${venueKey}'`] };
  }
  return { ok: true, venueKey };
}
