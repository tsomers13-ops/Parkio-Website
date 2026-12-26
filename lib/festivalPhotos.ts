/**
 * Shared guest photos of festival food and drink items.
 *
 * Photos go with shared festival ratings (lib/festivalRatings.ts): the same
 * item ids, the same anonymous identity, and each photo is shown beside its
 * sender's own rating of that item.
 *
 * This module is pure: limits, JPEG checks and metadata stripping, the
 * moderation settings and the SQL. D1 calls are in lib/festivalPhotosDb.ts and
 * R2 access is in lib/photoStore.ts.
 */

// ── Limits ──────────────────────────────────────────────────────────────────

/** The app sends a JPEG no longer than 1600 px on its long edge, about 300 KB. */
export const MAX_PHOTO_BYTES = 1_500_000;
export const MAX_PHOTO_EDGE = 2048;
export const MIN_PHOTO_EDGE = 320;

/** And a thumbnail no longer than 400 px, about 30 KB. */
export const MAX_THUMB_BYTES = 200_000;
export const MAX_THUMB_EDGE = 512;

/** Whole multipart body: both images plus a little form overhead. */
export const MAX_UPLOAD_BODY_BYTES = MAX_PHOTO_BYTES + MAX_THUMB_BYTES + 16_384;

/** Photos one guest may have waiting or live on one item. */
export const MAX_PHOTOS_PER_ITEM_PER_GUEST = 3;

/** Photos one guest may send in 24 hours, on top of the per-minute limiter. */
export const MAX_PHOTOS_PER_DAY_PER_GUEST = 10;

/** Live photos returned per item, newest first. */
export const MAX_PHOTOS_PER_ITEM_SHOWN = 12;

/** Reports from different guests that take a live photo down for review. */
export const AUTO_HIDE_REPORTS = 2;

export const PHOTO_REPORT_REASONS = [
  "inappropriate",
  "not_this_item",
  "spam",
  "abusive",
  "other",
] as const;
export type PhotoReportReason = (typeof PHOTO_REPORT_REASONS)[number];

export function isPhotoReportReason(value: unknown): value is PhotoReportReason {
  return typeof value === "string" && (PHOTO_REPORT_REASONS as readonly string[]).includes(value);
}

export type PhotoStatus = "pending" | "live" | "hidden" | "removed";

export const PHOTO_SIZES = ["full", "thumb"] as const;
export type PhotoSize = (typeof PHOTO_SIZES)[number];

export function isPhotoSize(value: unknown): value is PhotoSize {
  return value === "full" || value === "thumb";
}

/** 32 lower-case hex characters. Never anything a caller chose. */
const PHOTO_ID_PATTERN = /^[0-9a-f]{32}$/;

export function isPhotoId(value: unknown): value is string {
  return typeof value === "string" && PHOTO_ID_PATTERN.test(value);
}

export function createPhotoId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** R2 object key for one size of one photo. */
export function photoObjectKey(festivalId: string, photoId: string, size: PhotoSize): string {
  return `festival/${festivalId}/${photoId}/${size}.jpg`;
}

/** The path a client loads one size of a live photo from. */
export function photoImagePath(photoId: string, size: PhotoSize): string {
  return `/api/festival-photos/photo/${photoId}/${size}/`;
}

// ── Settings ────────────────────────────────────────────────────────────────

const env = (): Record<string, unknown> =>
  (globalThis as { process?: { env?: Record<string, unknown> } }).process?.env ?? {};

/**
 * `review` (the default): a new photo waits, visible only to its sender, until
 * the reviewer approves it. `open`: a new photo is live at once and reports
 * take it down. Anything unrecognised means `review`, so a typo fails safe.
 */
export type PhotoModerationMode = "review" | "open";

export function readPhotoModerationMode(): PhotoModerationMode {
  return env().PHOTO_MODERATION_MODE === "open" ? "open" : "review";
}

/** The reviewer's token, or null when unset. Review is closed without one. */
export function readPhotoReviewToken(): string | null {
  const token = env().PHOTO_REVIEW_TOKEN;
  return typeof token === "string" && token.length >= 32 ? token : null;
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** True when the request carries `Authorization: Bearer <PHOTO_REVIEW_TOKEN>`. */
export function isReviewerRequest(req: Request): boolean {
  const token = readPhotoReviewToken();
  if (!token) return false;
  const header = req.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return false;
  return constantTimeEquals(header.slice(7).trim(), token);
}

/**
 * A stable public handle for a photo's sender, so the app can let a guest
 * block everything one person posts. It is an HMAC of the rater id, so it
 * can't be turned back into the rater id or matched against ratings.
 */
export async function uploaderKey(raterId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`festival-photo-uploader:${raterId}`),
  );
  return [...new Uint8Array(sig).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ── JPEG ────────────────────────────────────────────────────────────────────

export type JpegResult =
  | { ok: true; bytes: Uint8Array; width: number; height: number }
  | { ok: false; error: string };

/** Start-of-frame markers that carry the image size (not DHT, JPG or DAC). */
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

const ICC_SIGNATURE = "ICC_PROFILE\0";

function startsWithAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Check a baseline or progressive JPEG and return it with every metadata
 * segment removed: EXIF (which is where GPS location lives), XMP, IPTC,
 * Photoshop blocks, maker notes and comments. Kept: APP0 (JFIF), an ICC colour
 * profile in APP2, and everything the decoder needs.
 *
 * The app already strips metadata before sending; this is the server making
 * sure, because a location in a stored photo cannot be taken back once
 * someone has downloaded it.
 *
 * EXIF also carries orientation, so the app must draw the pixels upright
 * before encoding (it does: it re-renders the image).
 */
export function stripJpegMetadata(input: Uint8Array): JpegResult {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) {
    return { ok: false, error: "not a JPEG" };
  }

  const chunks: Uint8Array[] = [Uint8Array.of(0xff, 0xd8)];
  let width = 0;
  let height = 0;
  let i = 2;

  while (i < input.length) {
    if (input[i] !== 0xff) return { ok: false, error: "malformed JPEG segment" };
    // Fill bytes: any number of 0xFF may precede a marker.
    while (i < input.length && input[i] === 0xff) i += 1;
    if (i >= input.length) return { ok: false, error: "truncated JPEG" };
    const marker = input[i];
    i += 1;

    // Standalone markers carry no length.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      return { ok: false, error: "unexpected JPEG marker" };
    }
    if (marker === 0xd9) return { ok: false, error: "JPEG has no image data" };

    if (i + 2 > input.length) return { ok: false, error: "truncated JPEG" };
    const length = (input[i] << 8) | input[i + 1];
    if (length < 2 || i + length > input.length) return { ok: false, error: "truncated JPEG" };
    const segStart = i - 2; // the 0xFF and marker
    const segEnd = i + length;

    if (marker === 0xda) {
      // Start of scan: the rest is entropy-coded data and later scans, kept
      // as is. Metadata segments after the first scan are not something any
      // camera or the app writes, and decoders ignore them.
      if (width === 0 || height === 0) return { ok: false, error: "JPEG has no frame header" };
      chunks.push(input.subarray(segStart));
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const bytes = new Uint8Array(total);
      let at = 0;
      for (const c of chunks) {
        bytes.set(c, at);
        at += c.length;
      }
      return { ok: true, bytes, width, height };
    }

    let keep = true;
    if (marker >= 0xe1 && marker <= 0xef) {
      // APP1-APP15: EXIF, XMP, IPTC, Photoshop, maker data. Only an ICC
      // profile in APP2 is worth keeping.
      keep = marker === 0xe2 && startsWithAscii(input, i + 2, ICC_SIGNATURE);
    } else if (marker === 0xfe) {
      keep = false; // comment
    }

    if (isStartOfFrame(marker)) {
      if (length < 7) return { ok: false, error: "malformed JPEG frame header" };
      height = (input[i + 3] << 8) | input[i + 4];
      width = (input[i + 5] << 8) | input[i + 6];
    }

    if (keep) {
      chunks.push(input.subarray(segStart, segEnd));
    }
    i = segEnd;
  }
  return { ok: false, error: "JPEG has no image data" };
}

export type ImageCheck =
  | { ok: true; bytes: Uint8Array; width: number; height: number }
  | { ok: false; error: string };

/** Strip, then hold the image to the size limits for its role. */
export function checkUploadedJpeg(input: Uint8Array, role: PhotoSize): ImageCheck {
  const maxBytes = role === "full" ? MAX_PHOTO_BYTES : MAX_THUMB_BYTES;
  if (input.length === 0) return { ok: false, error: `${role}: empty file` };
  if (input.length > maxBytes) return { ok: false, error: `${role}: larger than ${maxBytes} bytes` };

  const stripped = stripJpegMetadata(input);
  if (!stripped.ok) return { ok: false, error: `${role}: ${stripped.error}` };

  const longEdge = Math.max(stripped.width, stripped.height);
  const maxEdge = role === "full" ? MAX_PHOTO_EDGE : MAX_THUMB_EDGE;
  if (longEdge > maxEdge) return { ok: false, error: `${role}: longer than ${maxEdge} px` };
  if (role === "full" && longEdge < MIN_PHOTO_EDGE) {
    return { ok: false, error: `${role}: shorter than ${MIN_PHOTO_EDGE} px` };
  }
  return stripped;
}

// ── Public shapes ───────────────────────────────────────────────────────────

/** The sender's own shared rating of the item the photo shows. */
export interface PhotoSenderRating {
  overall: number;
  taste: number | null;
  value: number | null;
  quality: number | null;
}

/** One live photo, as anyone sees it. */
export interface PublicFestivalPhoto {
  id: string;
  imageUrl: string;
  thumbUrl: string;
  width: number;
  height: number;
  uploaderKey: string;
  createdAt: string;
  /** null when the sender hasn't rated this item, or took the rating back. */
  rating: PhotoSenderRating | null;
}

/** One of a guest's own photos. Removed photos are not listed. */
export interface MyFestivalPhoto {
  id: string;
  itemId: string;
  status: Exclude<PhotoStatus, "removed">;
  width: number;
  height: number;
  createdAt: string;
}

// ── SQL ─────────────────────────────────────────────────────────────────────

/**
 * Every live photo in a festival with its sender's active rating of the same
 * item, newest first. Capped overall; the per-item cap is applied in code.
 */
export const LIVE_PHOTOS_SQL = `
SELECT
  p.id, p.item_id, p.rater_id, p.width, p.height, p.created_at,
  r.overall AS r_overall, r.taste AS r_taste, r.value AS r_value, r.quality AS r_quality
FROM festival_item_photos p
LEFT JOIN festival_item_ratings r
  ON  r.festival_id = p.festival_id
  AND r.item_id     = p.item_id
  AND r.rater_id    = p.rater_id
  AND r.status      = 'active'
WHERE p.festival_id = ? AND p.status = 'live'
ORDER BY p.created_at DESC, p.id
LIMIT 3000
`.trim();

export const MY_PHOTOS_SQL = `
SELECT id, item_id, status, width, height, created_at
FROM festival_item_photos
WHERE festival_id = ? AND rater_id = ? AND status <> 'removed'
ORDER BY created_at DESC
`.trim();

export const INSERT_PHOTO_SQL = `
INSERT INTO festival_item_photos
  (id, festival_id, item_id, rater_id, width, height, bytes, thumb_bytes, status, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`.trim();

/** Photos this guest has waiting or live on one item. */
export const COUNT_ITEM_PHOTOS_SQL = `
SELECT COUNT(*) AS n FROM festival_item_photos
WHERE festival_id = ? AND item_id = ? AND rater_id = ? AND status IN ('pending', 'live')
`.trim();

/** Photos this guest has sent since a time, whatever became of them. */
export const COUNT_RECENT_PHOTOS_SQL = `
SELECT COUNT(*) AS n FROM festival_item_photos
WHERE rater_id = ? AND created_at >= ?
`.trim();

export const IS_BANNED_SQL = `SELECT 1 AS banned FROM festival_photo_bans WHERE rater_id = ?`;

export const SELECT_PHOTO_SQL = `
SELECT id, festival_id, item_id, rater_id, width, height, status, report_count, created_at
FROM festival_item_photos
WHERE id = ?
`.trim();

export const SET_PHOTO_STATUS_SQL = `
UPDATE festival_item_photos SET status = ?, updated_at = ?, reviewed_at = ? WHERE id = ?
`.trim();

/** The sender removing their own photo. */
export const REMOVE_OWN_PHOTO_SQL = `
UPDATE festival_item_photos SET status = 'removed', updated_at = ?
WHERE id = ? AND rater_id = ? AND status <> 'removed'
`.trim();

/** A second report from the same guest changes nothing. */
export const INSERT_REPORT_SQL = `
INSERT INTO festival_photo_reports (photo_id, rater_id, reason, created_at)
VALUES (?, ?, ?, ?)
ON CONFLICT (photo_id, rater_id) DO NOTHING
`.trim();

/**
 * Recount reports, and take a live photo down once enough different guests
 * have reported it. One statement, so two reports arriving together still
 * count correctly.
 */
export const APPLY_REPORTS_SQL = `
UPDATE festival_item_photos
SET report_count = (SELECT COUNT(*) FROM festival_photo_reports WHERE photo_id = festival_item_photos.id),
    status = CASE
      WHEN status = 'live'
       AND (SELECT COUNT(*) FROM festival_photo_reports WHERE photo_id = festival_item_photos.id) >= ?
      THEN 'hidden' ELSE status END,
    updated_at = ?
WHERE id = ?
`.trim();

/** What the reviewer needs to look at: waiting photos, and any photo with reports. */
export const REVIEW_QUEUE_SQL = `
SELECT id, festival_id, item_id, rater_id, width, height, status, report_count, created_at
FROM festival_item_photos
WHERE status = 'pending'
   OR (status IN ('live', 'hidden')
       AND EXISTS (SELECT 1 FROM festival_photo_reports rp
                   WHERE rp.photo_id = festival_item_photos.id
                     AND (festival_item_photos.reviewed_at IS NULL
                          OR rp.created_at > festival_item_photos.reviewed_at)))
ORDER BY created_at
LIMIT 200
`.trim();

export const REPORTS_FOR_PHOTO_SQL = `
SELECT reason, created_at FROM festival_photo_reports WHERE photo_id = ? ORDER BY created_at
`.trim();

export const INSERT_BAN_SQL = `
INSERT INTO festival_photo_bans (rater_id, created_at) VALUES (?, ?)
ON CONFLICT (rater_id) DO NOTHING
`.trim();

/** Hide everything a banned guest has waiting or live. */
export const HIDE_RATER_PHOTOS_SQL = `
UPDATE festival_item_photos SET status = 'hidden', updated_at = ?, reviewed_at = ?
WHERE rater_id = ? AND status IN ('pending', 'live')
`.trim();
