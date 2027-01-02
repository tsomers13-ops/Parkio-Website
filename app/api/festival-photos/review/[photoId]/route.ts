/**
 * POST /api/festival-photos/review/[photoId]/   act on one photo (reviewer only)
 *
 * Needs `Authorization: Bearer <PHOTO_REVIEW_TOKEN>`. Body:
 *   { "action": "approve" }   make it live (also clears it from the queue)
 *   { "action": "hide" }      take it down; files kept, can be approved later
 *   { "action": "delete" }    take it down and delete its files for good
 *   { "action": "ban" }       hide every photo from this sender and stop them
 *                             sending more (their ratings are untouched)
 */

import { isPhotoId, isReviewerRequest, photoObjectKey } from "@/lib/festivalPhotos";
import { banRater, readPhoto, setPhotoStatus } from "@/lib/festivalPhotosDb";
import { getPhotoBucket } from "@/lib/photoStore";
import { getRatingsDb } from "@/lib/ratingsDb";
import { isJsonContentType } from "@/lib/ratingsOrigin";
import { isAllowedCommunityWriteRequest } from "@/lib/ratingsWriteHost";
import { noStore, photosUnavailable } from "../../../_lib/photoAuth";
import { badRequest, jsonError, notFound } from "../../../_lib/respond";

const ACTIONS = ["approve", "hide", "delete", "ban"] as const;
type Action = (typeof ACTIONS)[number];

interface Params {
  params: Promise<{ photoId: string }>;
}

export async function POST(req: Request, props: Params) {
  if (!isAllowedCommunityWriteRequest(req) || !isReviewerRequest(req)) return notFound("Not found.");
  const { photoId } = await props.params;
  if (!isPhotoId(photoId)) return notFound("No such photo.");

  if (!isJsonContentType(req.headers.get("content-type"))) {
    return jsonError(415, "unsupported_media_type", "Content-Type must be application/json.");
  }
  let action: Action;
  try {
    const body = JSON.parse(await req.text()) as { action?: unknown };
    if (!(ACTIONS as readonly unknown[]).includes(body?.action)) return badRequest("unknown action");
    action = body.action as Action;
  } catch {
    return badRequest("Body must be valid JSON.");
  }

  const db = getRatingsDb();
  const bucket = getPhotoBucket();
  if (!db || !bucket) return photosUnavailable();

  try {
    const photo = await readPhoto(db, photoId);
    if (!photo || photo.status === "removed") return notFound("No such photo.");
    const now = new Date();
    switch (action) {
      case "approve":
        await setPhotoStatus(db, photoId, "live", now);
        break;
      case "hide":
        await setPhotoStatus(db, photoId, "hidden", now);
        break;
      case "delete":
        await setPhotoStatus(db, photoId, "removed", now);
        await bucket.delete([
          photoObjectKey(photo.festival_id, photoId, "full"),
          photoObjectKey(photo.festival_id, photoId, "thumb"),
        ]);
        break;
      case "ban":
        await banRater(db, photo.rater_id, now);
        break;
    }
    const after = await readPhoto(db, photoId);
    return noStore({ photoId, status: after?.status ?? null });
  } catch {
    return photosUnavailable();
  }
}
