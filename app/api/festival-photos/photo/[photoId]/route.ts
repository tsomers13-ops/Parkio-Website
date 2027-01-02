/**
 * DELETE /api/festival-photos/photo/[photoId]/   a guest removes their own photo
 *
 * App only (native bearer). The row is kept as `removed` and the image files
 * are deleted from storage. Removing a photo that isn't yours, or is already
 * gone, answers 404 either way, so nobody learns whose a photo is.
 */

import { isPhotoId, photoObjectKey } from "@/lib/festivalPhotos";
import { readPhoto, removeOwnPhoto } from "@/lib/festivalPhotosDb";
import { getPhotoBucket } from "@/lib/photoStore";
import { getRatingsDb } from "@/lib/ratingsDb";
import { checkRateLimit } from "@/lib/ratingsRateLimit";
import { isAllowedCommunityWriteRequest } from "@/lib/ratingsWriteHost";
import { noStore, photosUnavailable, requireNativeIdentity } from "../../../_lib/photoAuth";
import { jsonError, notFound, tooManyRequests } from "../../../_lib/respond";

interface Params {
  params: Promise<{ photoId: string }>;
}

export async function DELETE(req: Request, props: Params) {
  const { photoId } = await props.params;

  if (!isAllowedCommunityWriteRequest(req)) {
    return jsonError(403, "forbidden_host", "Photos cannot be changed from this host.");
  }
  if (!(await checkRateLimit(req, "RATING_WRITE_LIMITER")).allowed) {
    return tooManyRequests();
  }
  if (!isPhotoId(photoId)) return notFound("No such photo.");

  const identity = await requireNativeIdentity(req);
  if (!identity.ok) return identity.response;

  const db = getRatingsDb();
  const bucket = getPhotoBucket();
  if (!db || !bucket) return photosUnavailable();

  try {
    const photo = await readPhoto(db, photoId);
    const removed = await removeOwnPhoto(db, photoId, identity.raterId, new Date());
    if (!removed || !photo) return notFound("No such photo.");
    await bucket.delete([
      photoObjectKey(photo.festival_id, photoId, "full"),
      photoObjectKey(photo.festival_id, photoId, "thumb"),
    ]);
    return noStore({ photoId, removed: true });
  } catch {
    return photosUnavailable();
  }
}
