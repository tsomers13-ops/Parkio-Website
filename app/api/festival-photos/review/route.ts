/**
 * GET /api/festival-photos/review/   the photo review queue (reviewer only)
 *
 * Needs `Authorization: Bearer <PHOTO_REVIEW_TOKEN>`. Lists photos waiting
 * for approval and photos with reports since they were last reviewed, oldest
 * first, with each report's reason. Used by the private page /admin/photos/.
 * Without the token, or with none configured, it answers 404 as if it didn't
 * exist.
 */

import { isReviewerRequest } from "@/lib/festivalPhotos";
import { readReviewQueue } from "@/lib/festivalPhotosDb";
import { getRatingsDb } from "@/lib/ratingsDb";
import { readIdentitySecret } from "@/lib/ratingsIdentity";
import { isAllowedCommunityWriteRequest } from "@/lib/ratingsWriteHost";
import { noStore, photosUnavailable } from "../../_lib/photoAuth";
import { notFound } from "../../_lib/respond";

export async function GET(req: Request) {
  if (!isAllowedCommunityWriteRequest(req) || !isReviewerRequest(req)) return notFound("Not found.");

  const db = getRatingsDb();
  const secret = readIdentitySecret();
  if (!db || !secret) return photosUnavailable();

  try {
    return noStore({ photos: await readReviewQueue(db, secret) });
  } catch {
    return photosUnavailable();
  }
}
