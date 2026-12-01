/**
 * GET /api/festival-ratings/[festivalId]/me/
 *
 * This guest's own festival item ratings: `{ festivalId, ratings: { itemId:
 * score } }`. Never mints an identity; without one the answer is no ratings.
 * A native client with an invalid credential is told so (401) rather than
 * shown an empty list, so it knows to replace the credential.
 */

import { isKnownFestival } from "@/lib/festivalRatings";
import { readMyFestivalRatings } from "@/lib/festivalRatingsDb";
import { getRatingsDb } from "@/lib/ratingsDb";
import {
  RATER_COOKIE_NAME,
  readCookie,
  readIdentitySecret,
  verifyRaterCookie,
} from "@/lib/ratingsIdentity";
import {
  readBearerCredential,
  verifyNativeCredential,
} from "@/lib/ratingsNativeIdentity";
import { jsonError, notFound } from "../../../_lib/respond";

interface Params {
  params: Promise<{ festivalId: string }>;
}

function noStore(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(req: Request, props: Params) {
  const { festivalId } = await props.params;
  if (!isKnownFestival(festivalId)) return notFound(`Unknown festival: ${festivalId}`);

  const secret = readIdentitySecret();
  const bearer = readBearerCredential(req);

  let raterId: string | null;
  if (bearer !== null) {
    raterId = secret ? await verifyNativeCredential(bearer, secret) : null;
    if (!raterId) return jsonError(401, "invalid_credential", "Rating identity is not valid.");
  } else {
    raterId = secret ? await verifyRaterCookie(readCookie(req, RATER_COOKIE_NAME), secret) : null;
    if (!raterId) return noStore({ festivalId, ratings: {} });
  }

  const result = await readMyFestivalRatings(getRatingsDb(), festivalId, raterId);
  if (result.status === "unavailable") {
    return jsonError(503, "ratings_unavailable", "Ratings are temporarily unavailable.");
  }
  return noStore({ festivalId, ratings: result.ratings });
}
