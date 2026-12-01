/**
 * GET /api/ride-ratings/me/
 *
 * This guest's own ride ratings: `{ ratings: { rideKey: { overall, updatedAt } } }`.
 * Never mints an identity; without one the answer is no ratings. A native
 * client with an invalid credential is told so (401) rather than shown an
 * empty list, so it knows to replace the credential.
 */

import { readMyRideRatings } from "@/lib/rideRatingsDb";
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
import { jsonError } from "../../_lib/respond";

function noStore(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(req: Request) {
  const secret = readIdentitySecret();
  const bearer = readBearerCredential(req);

  let raterId: string | null;
  if (bearer !== null) {
    raterId = secret ? await verifyNativeCredential(bearer, secret) : null;
    if (!raterId) return jsonError(401, "invalid_credential", "Rating identity is not valid.");
  } else {
    raterId = secret ? await verifyRaterCookie(readCookie(req, RATER_COOKIE_NAME), secret) : null;
    if (!raterId) return noStore({ ratings: {} });
  }

  const result = await readMyRideRatings(getRatingsDb(), raterId);
  if (result.status === "unavailable") {
    return jsonError(503, "ratings_unavailable", "Ratings are temporarily unavailable.");
  }
  return noStore({ ratings: result.ratings });
}
