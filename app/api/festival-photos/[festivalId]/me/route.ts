/**
 * GET /api/festival-photos/[festivalId]/me/   this guest's own photos
 *
 * App only (native bearer). Lists every photo the guest sent in this festival
 * that they haven't removed, with its status, so the app can show "Waiting
 * for review" or "Taken down" on their own photos:
 *   { festivalId, photos: [ { id, itemId, status, width, height, createdAt } ] }
 */

import { isKnownFestival } from "@/lib/festivalRatings";
import { readMyPhotos } from "@/lib/festivalPhotosDb";
import { getRatingsDb } from "@/lib/ratingsDb";
import { noStore, photosUnavailable, requireNativeIdentity } from "../../../_lib/photoAuth";
import { notFound } from "../../../_lib/respond";

interface Params {
  params: Promise<{ festivalId: string }>;
}

export async function GET(req: Request, props: Params) {
  const { festivalId } = await props.params;
  if (!isKnownFestival(festivalId)) return notFound(`Unknown festival: ${festivalId}`);

  const identity = await requireNativeIdentity(req);
  if (!identity.ok) return identity.response;

  const result = await readMyPhotos(getRatingsDb(), festivalId, identity.raterId);
  if (result.status === "unavailable") return photosUnavailable();
  return noStore({ festivalId, photos: result.photos });
}
