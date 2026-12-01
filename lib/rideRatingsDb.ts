/**
 * D1 persistence for shared ride ratings.
 *
 * All SQL comes from lib/rideRatings.ts and every value is bound. Reads keep
 * "nobody has rated this" and "the database could not be reached" apart.
 */

import type { RatingsDatabase } from "./ratingsDb";
import {
  DELETE_RIDE_RATING_SQL,
  RIDE_AGGREGATES_SQL,
  RIDE_MY_RATINGS_SQL,
  UPSERT_RIDE_RATING_SQL,
  emptyRideAggregate,
  isKnownRideKey,
  rideKeys,
  type MyRideRating,
  type RideAggregate,
  type RideRatingChange,
} from "./rideRatings";
import { ratingTimestamp } from "./ratingsSql";

export type RideAggregatesResult =
  | { status: "ok"; ratings: Record<string, RideAggregate> }
  | { status: "unavailable" };

interface AggregateRow {
  ride_key: string;
  rating_count: number | null;
  overall_average: number | null;
}

/** Every ride in the registry, rated or not. A failed read is `unavailable`. */
export async function readRideAggregates(db: RatingsDatabase | null): Promise<RideAggregatesResult> {
  if (!db) return { status: "unavailable" };
  const ratings: Record<string, RideAggregate> = {};
  for (const key of rideKeys()) ratings[key] = emptyRideAggregate();
  try {
    const result = await db.prepare(RIDE_AGGREGATES_SQL).all<AggregateRow>();
    for (const row of result.results ?? []) {
      // A key later dropped from the registry stays in the table, unshown.
      if (!Object.prototype.hasOwnProperty.call(ratings, row.ride_key)) continue;
      ratings[row.ride_key] = {
        ratingCount: row.rating_count ?? 0,
        overallAverage: row.overall_average ?? null,
      };
    }
    return { status: "ok", ratings };
  } catch {
    return { status: "unavailable" };
  }
}

export type MyRideRatingsResult =
  | { status: "ok"; ratings: Record<string, MyRideRating> }
  | { status: "unavailable" };

interface MyRow {
  ride_key: string;
  overall: number;
  updated_at: string;
}

/** This guest's own ratings, by rideKey. */
export async function readMyRideRatings(
  db: RatingsDatabase | null,
  raterId: string,
): Promise<MyRideRatingsResult> {
  if (!db) return { status: "unavailable" };
  try {
    const result = await db.prepare(RIDE_MY_RATINGS_SQL).bind(raterId).all<MyRow>();
    const ratings: Record<string, MyRideRating> = {};
    for (const row of result.results ?? []) {
      if (!isKnownRideKey(row.ride_key)) continue;
      ratings[row.ride_key] = { overall: row.overall, updatedAt: row.updated_at };
    }
    return { status: "ok", ratings };
  } catch {
    return { status: "unavailable" };
  }
}

/** Apply each change in order: scores upsert, `overall: null` deletes. */
export async function applyRideRatingChanges(
  db: RatingsDatabase,
  raterId: string,
  changes: RideRatingChange[],
  now: Date,
): Promise<void> {
  const timestamp = ratingTimestamp(now);
  for (const change of changes) {
    if (change.overall === null) {
      await db.prepare(DELETE_RIDE_RATING_SQL).bind(change.rideKey, raterId).run();
      continue;
    }
    await db
      .prepare(UPSERT_RIDE_RATING_SQL)
      .bind(change.rideKey, raterId, change.overall, timestamp, timestamp)
      .run();
  }
}
