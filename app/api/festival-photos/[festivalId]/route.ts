/**
 * GET  /api/festival-photos/[festivalId]/   live guest photos for every item
 * POST /api/festival-photos/[festivalId]/   send a photo of one item (app only)
 *
 * GET returns `{ festivalId, photos: { "<itemId>": [ photo, … ] } }`, newest
 * first, at most 12 per item, and only items that have a live photo. Each
 * photo carries its sender's current shared rating of that item, or null:
 *   { id, imageUrl, thumbUrl, width, height, uploaderKey, createdAt,
 *     rating: { overall, taste, value, quality } | null }
 *
 * POST is multipart/form-data with the native bearer credential:
 *   itemId  the item's id in the festival menu data ("<booth-id>/<item-id>")
 *   photo   JPEG, long edge 320-2048 px, at most 1.5 MB
 *   thumb   JPEG, long edge at most 512 px, at most 200 KB
 * Both are re-checked and stripped of EXIF/XMP/IPTC metadata here before they
 * are stored, whatever the app already did. The answer is the new photo's id
 * and status: `pending` until reviewed (PHOTO_MODERATION_MODE=review, the
 * default) or `live` (open mode).
 *
 * Order of checks follows the ratings routes: host, limiter, festival,
 * identity, then the body.
 */

import { isKnownFestival, isKnownFestivalItem } from "@/lib/festivalRatings";
import {
  MAX_PHOTOS_PER_DAY_PER_GUEST,
  MAX_PHOTOS_PER_ITEM_PER_GUEST,
  MAX_UPLOAD_BODY_BYTES,
  checkUploadedJpeg,
  createPhotoId,
  photoImagePath,
  photoObjectKey,
  readPhotoModerationMode,
} from "@/lib/festivalPhotos";
import {
  countItemPhotos,
  countPhotosSince,
  insertPhoto,
  isBanned,
  readLivePhotos,
} from "@/lib/festivalPhotosDb";
import { getPhotoBucket } from "@/lib/photoStore";
import { getRatingsDb } from "@/lib/ratingsDb";
import { readIdentitySecret } from "@/lib/ratingsIdentity";
import { checkRateLimit } from "@/lib/ratingsRateLimit";
import { isAllowedCommunityWriteRequest } from "@/lib/ratingsWriteHost";
import { noStore, photosUnavailable, requireNativeIdentity } from "../../_lib/photoAuth";
import { badRequest, jsonError, jsonOk, notFound, tooManyRequests } from "../../_lib/respond";

/** Same short edge cache as the festival ratings. */
const PHOTOS_S_MAXAGE = 60;
const PHOTOS_SWR = 120;

interface Params {
  params: Promise<{ festivalId: string }>;
}

export async function GET(_req: Request, props: Params) {
  const { festivalId } = await props.params;
  if (!isKnownFestival(festivalId)) return notFound(`Unknown festival: ${festivalId}`);

  const secret = readIdentitySecret();
  if (!secret) return photosUnavailable();

  const result = await readLivePhotos(
    getRatingsDb(),
    festivalId,
    (itemId) => isKnownFestivalItem(festivalId, itemId),
    secret,
  );
  if (result.status === "unavailable") return photosUnavailable();
  return jsonOk({ festivalId, photos: result.photos }, PHOTOS_S_MAXAGE, PHOTOS_SWR);
}

async function fileBytes(value: FormDataEntryValue | null): Promise<Uint8Array | null> {
  if (value === null || typeof value === "string") return null;
  return new Uint8Array(await value.arrayBuffer());
}

export async function POST(req: Request, props: Params) {
  const { festivalId } = await props.params;

  if (!isAllowedCommunityWriteRequest(req)) {
    return jsonError(403, "forbidden_host", "Photos cannot be sent from this host.");
  }
  if (!(await checkRateLimit(req, "PHOTO_UPLOAD_LIMITER")).allowed) {
    return tooManyRequests();
  }
  if (!isKnownFestival(festivalId)) return notFound(`Unknown festival: ${festivalId}`);

  const identity = await requireNativeIdentity(req);
  if (!identity.ok) return identity.response;
  const { raterId } = identity;

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return jsonError(415, "unsupported_media_type", "Content-Type must be multipart/form-data.");
  }
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BODY_BYTES) {
    return jsonError(413, "payload_too_large", "Photo is too large.");
  }

  const db = getRatingsDb();
  const bucket = getPhotoBucket();
  if (!db || !bucket) return photosUnavailable();

  let form: FormData;
  try {
    const raw = await req.arrayBuffer();
    if (raw.byteLength > MAX_UPLOAD_BODY_BYTES) {
      return jsonError(413, "payload_too_large", "Photo is too large.");
    }
    form = await new Response(raw, { headers: { "content-type": contentType } }).formData();
  } catch {
    return badRequest("Body must be multipart/form-data.");
  }

  const allowed = new Set(["itemId", "photo", "thumb"]);
  for (const key of form.keys()) {
    if (!allowed.has(key)) return badRequest(`unknown field '${key}'`);
  }
  const itemId = form.get("itemId");
  if (!isKnownFestivalItem(festivalId, itemId)) return badRequest("unknown itemId");

  const photoRaw = await fileBytes(form.get("photo"));
  const thumbRaw = await fileBytes(form.get("thumb"));
  if (!photoRaw || !thumbRaw) return badRequest("photo and thumb files are required");

  const photo = checkUploadedJpeg(photoRaw, "full");
  if (!photo.ok) return badRequest(photo.error);
  const thumb = checkUploadedJpeg(thumbRaw, "thumb");
  if (!thumb.ok) return badRequest(thumb.error);

  const now = new Date();
  try {
    if (await isBanned(db, raterId)) {
      return jsonError(403, "photos_not_allowed", "This device can no longer share photos.");
    }
    if ((await countItemPhotos(db, festivalId, itemId, raterId)) >= MAX_PHOTOS_PER_ITEM_PER_GUEST) {
      return jsonError(
        409,
        "item_photo_limit",
        `You can share up to ${MAX_PHOTOS_PER_ITEM_PER_GUEST} photos of one item.`,
      );
    }
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    if ((await countPhotosSince(db, raterId, dayAgo)) >= MAX_PHOTOS_PER_DAY_PER_GUEST) {
      return jsonError(429, "daily_photo_limit", "You've shared the most photos allowed today.");
    }
  } catch {
    return photosUnavailable();
  }

  const id = createPhotoId();
  const status = readPhotoModerationMode() === "open" ? "live" : "pending";
  const fullKey = photoObjectKey(festivalId, id, "full");
  const thumbKey = photoObjectKey(festivalId, id, "thumb");

  try {
    const httpMetadata = { contentType: "image/jpeg" };
    await bucket.put(fullKey, photo.bytes, { httpMetadata });
    await bucket.put(thumbKey, thumb.bytes, { httpMetadata });
    await insertPhoto(
      db,
      {
        id,
        festivalId,
        itemId,
        raterId,
        width: photo.width,
        height: photo.height,
        bytes: photo.bytes.length,
        thumbBytes: thumb.bytes.length,
        status,
      },
      now,
    );
  } catch {
    // No row, so nothing points at the objects; tidy them so storage holds
    // only photos that exist. Best effort.
    try {
      await bucket.delete([fullKey, thumbKey]);
    } catch {
      /* ignore */
    }
    return jsonError(503, "photo_write_failed", "Your photo could not be saved.");
  }

  return noStore(
    {
      festivalId,
      photo: {
        id,
        itemId,
        status,
        width: photo.width,
        height: photo.height,
        imageUrl: photoImagePath(id, "full"),
        thumbUrl: photoImagePath(id, "thumb"),
      },
    },
    201,
  );
}
