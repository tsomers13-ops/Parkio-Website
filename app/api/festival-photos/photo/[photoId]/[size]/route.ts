/**
 * GET /api/festival-photos/photo/[photoId]/[size]/   the image itself
 *
 * `size` is `full` or `thumb`. Only a live photo is served to the public, so
 * taking a photo down takes it off the site straight away, apart from copies
 * already in a viewer's own cache (max-age one hour). The reviewer, sending
 * the review token, can load any photo that still has its files.
 */

import { isPhotoId, isPhotoSize, isReviewerRequest, photoObjectKey } from "@/lib/festivalPhotos";
import { readPhoto } from "@/lib/festivalPhotosDb";
import { getPhotoBucket } from "@/lib/photoStore";
import { getRatingsDb } from "@/lib/ratingsDb";
import { photosUnavailable } from "../../../../_lib/photoAuth";
import { notFound } from "../../../../_lib/respond";

interface Params {
  params: Promise<{ photoId: string; size: string }>;
}

export async function GET(req: Request, props: Params) {
  const { photoId, size } = await props.params;
  if (!isPhotoId(photoId) || !isPhotoSize(size)) return notFound("No such photo.");

  const db = getRatingsDb();
  const bucket = getPhotoBucket();
  if (!db || !bucket) return photosUnavailable();

  const reviewer = isReviewerRequest(req);
  let festivalId: string;
  try {
    const photo = await readPhoto(db, photoId);
    if (!photo || photo.status === "removed") return notFound("No such photo.");
    if (photo.status !== "live" && !reviewer) return notFound("No such photo.");
    festivalId = photo.festival_id;
  } catch {
    return photosUnavailable();
  }

  const object = await bucket.get(photoObjectKey(festivalId, photoId, size));
  if (!object || !object.body) return notFound("No such photo.");

  return new Response(object.body, {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(object.size),
      "Cache-Control": reviewer ? "no-store" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
