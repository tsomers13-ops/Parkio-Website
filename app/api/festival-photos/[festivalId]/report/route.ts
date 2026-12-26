/**
 * POST /api/festival-photos/[festivalId]/report/   report a photo (app only)
 *
 * Body: { "photoId": "<32 hex>", "reason": "inappropriate" | "not_this_item"
 *         | "spam" | "abusive" | "other" }
 *
 * One report per guest per photo; reporting again changes nothing. Once two
 * different guests have reported a live photo it is taken down at once and
 * waits for review. Every report also puts the photo in the review queue.
 * A guest can't report their own photo (they can remove it instead).
 *
 * The answer is `{ photoId, hidden }`. The app hides a reported photo for
 * the reporting guest straight away, whatever `hidden` says.
 */

import { isPhotoId, isPhotoReportReason } from "@/lib/festivalPhotos";
import { readPhoto, reportPhoto } from "@/lib/festivalPhotosDb";
import { isKnownFestival } from "@/lib/festivalRatings";
import { getRatingsDb } from "@/lib/ratingsDb";
import { MAX_RATING_BODY_BYTES, isJsonContentType } from "@/lib/ratingsOrigin";
import { checkRateLimit } from "@/lib/ratingsRateLimit";
import { isAllowedCommunityWriteRequest } from "@/lib/ratingsWriteHost";
import { noStore, photosUnavailable, requireNativeIdentity } from "../../../_lib/photoAuth";
import { badRequest, jsonError, notFound, tooManyRequests } from "../../../_lib/respond";

interface Params {
  params: Promise<{ festivalId: string }>;
}

export async function POST(req: Request, props: Params) {
  const { festivalId } = await props.params;

  if (!isAllowedCommunityWriteRequest(req)) {
    return jsonError(403, "forbidden_host", "Reports cannot be sent from this host.");
  }
  if (!(await checkRateLimit(req, "RATING_WRITE_LIMITER")).allowed) {
    return tooManyRequests();
  }
  if (!isKnownFestival(festivalId)) return notFound(`Unknown festival: ${festivalId}`);

  const identity = await requireNativeIdentity(req);
  if (!identity.ok) return identity.response;

  if (!isJsonContentType(req.headers.get("content-type"))) {
    return jsonError(415, "unsupported_media_type", "Content-Type must be application/json.");
  }
  const raw = await req.text();
  if (raw.length > MAX_RATING_BODY_BYTES) {
    return jsonError(413, "payload_too_large", "Report is too large.");
  }
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return badRequest("Body must be an object.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return badRequest("Body must be valid JSON.");
  }
  for (const key of Object.keys(body)) {
    if (key !== "photoId" && key !== "reason") return badRequest(`unknown property '${key}'`);
  }
  if (!isPhotoId(body.photoId)) return badRequest("photoId is not valid");
  if (!isPhotoReportReason(body.reason)) return badRequest("reason is not valid");

  const db = getRatingsDb();
  if (!db) return photosUnavailable();

  try {
    const photo = await readPhoto(db, body.photoId);
    if (!photo || photo.festival_id !== festivalId || photo.status === "removed") {
      return notFound("No such photo.");
    }
    if (photo.rater_id === identity.raterId) {
      return badRequest("You can remove your own photo instead of reporting it.");
    }
    const status = await reportPhoto(db, body.photoId, identity.raterId, body.reason, new Date());
    return noStore({ photoId: body.photoId, hidden: status !== "live" });
  } catch {
    return photosUnavailable();
  }
}
