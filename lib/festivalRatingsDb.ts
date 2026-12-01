/**
 * D1 persistence for shared festival item ratings.
 *
 * All SQL comes from lib/festivalRatings.ts and every value is bound. Reads
 * keep "nobody has rated this" and "the database could not be reached" apart,
 * exactly as lib/ratingsDb.ts does for restaurants.
 */

import type { RatingsDatabase } from "./ratingsDb";
import {
  DELETE_FESTIVAL_RATING_SQL,
  FESTIVAL_AGGREGATES_SQL,
  FESTIVAL_MY_RATINGS_SQL,
  UPSERT_FESTIVAL_RATING_SQL,
  emptyFestivalItemAggregate,
  festivalItemIds,
  type FestivalItemAggregate,
  type FestivalRatingChange,
  type MyFestivalRating,
} from "./festivalRatings";
import { ratingTimestamp } from "./ratingsSql";

export type FestivalAggregatesResult =
  | { status: "ok"; ratings: Record<string, FestivalItemAggregate> }
  | { status: "unavailable" };

interface AggregateRow {
  item_id: string;
  rating_count: number | null;
  overall_average: number | null;
  taste_count: number | null;
  taste_average: number | null;
  value_count: number | null;
  value_average: number | null;
  quality_count: number | null;
  quality_average: number | null;
}

/**
 * Every item in the festival, rated or not. Unrated items are a genuine zero;
 * a failed read is `unavailable`, never a page of zeroes.
 */
export async function readFestivalAggregates(
  db: RatingsDatabase | null,
  festivalId: string,
): Promise<FestivalAggregatesResult> {
  if (!db) return { status: "unavailable" };

  const ratings: Record<string, FestivalItemAggregate> = {};
  for (const id of festivalItemIds(festivalId)) ratings[id] = emptyFestivalItemAggregate();

  try {
    const result = await db.prepare(FESTIVAL_AGGREGATES_SQL).bind(festivalId).all<AggregateRow>();
    for (const row of result.results ?? []) {
      // Only ids still in the registry are reported; a row for an id later
      // dropped from the menu data stays in the table but is not shown.
      if (!Object.prototype.hasOwnProperty.call(ratings, row.item_id)) continue;
      ratings[row.item_id] = {
        ratingCount: row.rating_count ?? 0,
        overallAverage: row.overall_average ?? null,
        tasteAverage: row.taste_average ?? null,
        tasteCount: row.taste_count ?? 0,
        valueAverage: row.value_average ?? null,
        valueCount: row.value_count ?? 0,
        qualityAverage: row.quality_average ?? null,
        qualityCount: row.quality_count ?? 0,
      };
    }
    return { status: "ok", ratings };
  } catch {
    // Never leak a database message, never degrade into a fabricated zero.
    return { status: "unavailable" };
  }
}

export type MyFestivalRatingsResult =
  | { status: "ok"; ratings: Record<string, MyFestivalRating> }
  | { status: "unavailable" };

interface MyRow {
  item_id: string;
  overall: number;
  taste: number | null;
  value: number | null;
  quality: number | null;
}

/** This guest's own ratings in the festival, by item id. */
export async function readMyFestivalRatings(
  db: RatingsDatabase | null,
  festivalId: string,
  raterId: string,
): Promise<MyFestivalRatingsResult> {
  if (!db) return { status: "unavailable" };
  try {
    const result = await db
      .prepare(FESTIVAL_MY_RATINGS_SQL)
      .bind(festivalId, raterId)
      .all<MyRow>();
    const ratings: Record<string, MyFestivalRating> = {};
    for (const row of result.results ?? []) {
      ratings[row.item_id] = {
        overall: row.overall,
        taste: row.taste ?? null,
        value: row.value ?? null,
        quality: row.quality ?? null,
      };
    }
    return { status: "ok", ratings };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * Apply each change in order: scores upsert, `overall: null` deletes.
 * Timestamps are the server's, never the client's.
 */
export async function applyFestivalRatingChanges(
  db: RatingsDatabase,
  festivalId: string,
  raterId: string,
  changes: FestivalRatingChange[],
  now: Date,
): Promise<void> {
  const timestamp = ratingTimestamp(now);
  for (const change of changes) {
    if (change.overall === null) {
      await db
        .prepare(DELETE_FESTIVAL_RATING_SQL)
        .bind(festivalId, change.itemId, raterId)
        .run();
      continue;
    }
    await db
      .prepare(UPSERT_FESTIVAL_RATING_SQL)
      .bind(
        festivalId,
        change.itemId,
        raterId,
        change.overall,
        change.taste ?? null,
        change.value ?? null,
        change.quality ?? null,
        timestamp,
        timestamp,
      )
      .run();
  }
}
