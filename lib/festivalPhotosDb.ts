/**
 * D1 persistence for festival dish photos.
 *
 * All SQL comes from lib/festivalPhotos.ts and every value is bound. Reads
 * keep "no photos yet" and "the database could not be reached" apart, as the
 * ratings modules do.
 */

import {
  APPLY_REPORTS_SQL,
  AUTO_HIDE_REPORTS,
  COUNT_ITEM_PHOTOS_SQL,
  COUNT_RECENT_PHOTOS_SQL,
  HIDE_RATER_PHOTOS_SQL,
  INSERT_BAN_SQL,
  INSERT_PHOTO_SQL,
  INSERT_REPORT_SQL,
  IS_BANNED_SQL,
  LIVE_PHOTOS_SQL,
  MAX_PHOTOS_PER_ITEM_SHOWN,
  MY_PHOTOS_SQL,
  REMOVE_OWN_PHOTO_SQL,
  REPORTS_FOR_PHOTO_SQL,
  REVIEW_QUEUE_SQL,
  SELECT_PHOTO_SQL,
  SET_PHOTO_STATUS_SQL,
  photoImagePath,
  uploaderKey,
  type MyFestivalPhoto,
  type PhotoReportReason,
  type PhotoStatus,
  type PublicFestivalPhoto,
} from "./festivalPhotos";
import { festivalItemLabel } from "./festivalRatings";
import type { RatingsDatabase } from "./ratingsDb";
import { ratingTimestamp } from "./ratingsSql";

export interface PhotoRow {
  id: string;
  festival_id: string;
  item_id: string;
  rater_id: string;
  width: number;
  height: number;
  status: PhotoStatus;
  report_count: number;
  created_at: string;
}

// ── Public read ─────────────────────────────────────────────────────────────

export type LivePhotosResult =
  | { status: "ok"; photos: Record<string, PublicFestivalPhoto[]> }
  | { status: "unavailable" };

interface LiveRow {
  id: string;
  item_id: string;
  rater_id: string;
  width: number;
  height: number;
  created_at: string;
  r_overall: number | null;
  r_taste: number | null;
  r_value: number | null;
  r_quality: number | null;
}

/**
 * Live photos by item id, newest first, at most MAX_PHOTOS_PER_ITEM_SHOWN per
 * item, each with its sender's current shared rating of that item. Items with
 * no live photo are left out.
 */
export async function readLivePhotos(
  db: RatingsDatabase | null,
  festivalId: string,
  isKnownItem: (itemId: string) => boolean,
  secret: string,
): Promise<LivePhotosResult> {
  if (!db) return { status: "unavailable" };
  try {
    const result = await db.prepare(LIVE_PHOTOS_SQL).bind(festivalId).all<LiveRow>();
    const photos: Record<string, PublicFestivalPhoto[]> = {};
    const keys = new Map<string, string>();
    for (const row of result.results ?? []) {
      if (!isKnownItem(row.item_id)) continue;
      const list = (photos[row.item_id] ??= []);
      if (list.length >= MAX_PHOTOS_PER_ITEM_SHOWN) continue;
      let key = keys.get(row.rater_id);
      if (!key) {
        key = await uploaderKey(row.rater_id, secret);
        keys.set(row.rater_id, key);
      }
      list.push({
        id: row.id,
        imageUrl: photoImagePath(row.id, "full"),
        thumbUrl: photoImagePath(row.id, "thumb"),
        width: row.width,
        height: row.height,
        uploaderKey: key,
        createdAt: row.created_at,
        rating:
          row.r_overall === null
            ? null
            : {
                overall: row.r_overall,
                taste: row.r_taste ?? null,
                value: row.r_value ?? null,
                quality: row.r_quality ?? null,
              },
      });
    }
    return { status: "ok", photos };
  } catch {
    return { status: "unavailable" };
  }
}

// ── A guest's own photos ────────────────────────────────────────────────────

export type MyPhotosResult =
  | { status: "ok"; photos: MyFestivalPhoto[] }
  | { status: "unavailable" };

export async function readMyPhotos(
  db: RatingsDatabase | null,
  festivalId: string,
  raterId: string,
): Promise<MyPhotosResult> {
  if (!db) return { status: "unavailable" };
  try {
    const result = await db
      .prepare(MY_PHOTOS_SQL)
      .bind(festivalId, raterId)
      .all<{ id: string; item_id: string; status: MyFestivalPhoto["status"]; width: number; height: number; created_at: string }>();
    return {
      status: "ok",
      photos: (result.results ?? []).map((r) => ({
        id: r.id,
        itemId: r.item_id,
        status: r.status,
        width: r.width,
        height: r.height,
        createdAt: r.created_at,
      })),
    };
  } catch {
    return { status: "unavailable" };
  }
}

// ── Upload ──────────────────────────────────────────────────────────────────

async function count(db: RatingsDatabase, sql: string, ...values: unknown[]): Promise<number> {
  const row = await db.prepare(sql).bind(...values).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function isBanned(db: RatingsDatabase, raterId: string): Promise<boolean> {
  return (await db.prepare(IS_BANNED_SQL).bind(raterId).first<{ banned: number }>()) !== null;
}

export async function countItemPhotos(
  db: RatingsDatabase,
  festivalId: string,
  itemId: string,
  raterId: string,
): Promise<number> {
  return count(db, COUNT_ITEM_PHOTOS_SQL, festivalId, itemId, raterId);
}

export async function countPhotosSince(
  db: RatingsDatabase,
  raterId: string,
  since: Date,
): Promise<number> {
  return count(db, COUNT_RECENT_PHOTOS_SQL, raterId, ratingTimestamp(since));
}

export interface NewPhoto {
  id: string;
  festivalId: string;
  itemId: string;
  raterId: string;
  width: number;
  height: number;
  bytes: number;
  thumbBytes: number;
  status: "pending" | "live";
}

export async function insertPhoto(db: RatingsDatabase, photo: NewPhoto, now: Date): Promise<void> {
  const t = ratingTimestamp(now);
  await db
    .prepare(INSERT_PHOTO_SQL)
    .bind(
      photo.id,
      photo.festivalId,
      photo.itemId,
      photo.raterId,
      photo.width,
      photo.height,
      photo.bytes,
      photo.thumbBytes,
      photo.status,
      t,
      t,
    )
    .run();
}

// ── One photo ───────────────────────────────────────────────────────────────

export async function readPhoto(db: RatingsDatabase, photoId: string): Promise<PhotoRow | null> {
  return db.prepare(SELECT_PHOTO_SQL).bind(photoId).first<PhotoRow>();
}

/** True when the sender's own photo was removed now; false if it wasn't theirs or was gone. */
export async function removeOwnPhoto(
  db: RatingsDatabase,
  photoId: string,
  raterId: string,
  now: Date,
): Promise<boolean> {
  const before = await readPhoto(db, photoId);
  if (!before || before.rater_id !== raterId || before.status === "removed") return false;
  await db.prepare(REMOVE_OWN_PHOTO_SQL).bind(ratingTimestamp(now), photoId, raterId).run();
  return true;
}

/**
 * File one guest's report and recount. Returns the photo's status after the
 * report, so the caller can say whether it was taken down.
 */
export async function reportPhoto(
  db: RatingsDatabase,
  photoId: string,
  raterId: string,
  reason: PhotoReportReason,
  now: Date,
): Promise<PhotoStatus | null> {
  const t = ratingTimestamp(now);
  await db.prepare(INSERT_REPORT_SQL).bind(photoId, raterId, reason, t).run();
  await db.prepare(APPLY_REPORTS_SQL).bind(AUTO_HIDE_REPORTS, t, photoId).run();
  return (await readPhoto(db, photoId))?.status ?? null;
}

// ── Review ──────────────────────────────────────────────────────────────────

export interface ReviewEntry {
  id: string;
  festivalId: string;
  itemId: string;
  itemLabel: string;
  uploaderKey: string;
  status: PhotoStatus;
  reportCount: number;
  reports: Array<{ reason: string; createdAt: string }>;
  width: number;
  height: number;
  createdAt: string;
}

export async function readReviewQueue(
  db: RatingsDatabase,
  secret: string,
): Promise<ReviewEntry[]> {
  const rows = (await db.prepare(REVIEW_QUEUE_SQL).all<PhotoRow>()).results ?? [];
  const out: ReviewEntry[] = [];
  for (const row of rows) {
    const reports =
      (
        await db
          .prepare(REPORTS_FOR_PHOTO_SQL)
          .bind(row.id)
          .all<{ reason: string; created_at: string }>()
      ).results ?? [];
    out.push({
      id: row.id,
      festivalId: row.festival_id,
      itemId: row.item_id,
      itemLabel: festivalItemLabel(row.festival_id, row.item_id),
      uploaderKey: await uploaderKey(row.rater_id, secret),
      status: row.status,
      reportCount: row.report_count,
      reports: reports.map((r) => ({ reason: r.reason, createdAt: r.created_at })),
      width: row.width,
      height: row.height,
      createdAt: row.created_at,
    });
  }
  return out;
}

export async function setPhotoStatus(
  db: RatingsDatabase,
  photoId: string,
  status: PhotoStatus,
  now: Date,
): Promise<void> {
  const t = ratingTimestamp(now);
  await db.prepare(SET_PHOTO_STATUS_SQL).bind(status, t, t, photoId).run();
}

/** Stop a guest posting photos and hide everything they have waiting or live. */
export async function banRater(db: RatingsDatabase, raterId: string, now: Date): Promise<void> {
  const t = ratingTimestamp(now);
  await db.prepare(INSERT_BAN_SQL).bind(raterId, t).run();
  await db.prepare(HIDE_RATER_PHOTOS_SQL).bind(t, t, raterId).run();
}
