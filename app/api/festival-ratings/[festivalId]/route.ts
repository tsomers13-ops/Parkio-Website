/**
 * GET  /api/festival-ratings/[festivalId]/   shared ratings for every item
 * POST /api/festival-ratings/[festivalId]/   set, revise or clear this
 *                                            guest's ratings
 *
 * Festival food and drink ratings are shared and averaged across everyone,
 * exactly like restaurant ratings (Overall, plus optional Taste, Value and
 * Quality, 1-5 in half steps), but keyed by the item's id in the festival
 * menu data rather than a restaurant venueKey.
 *
 * Identity, host, origin and rate-limit rules are the restaurant route's,
 * unchanged: a browser is identified by its signed cookie, a native client by
 * the bearer credential from /api/identity/anonymous/, and both resolve to the
 * same raterId. A read never mints an identity.
 *
 * POST body, one change:   { "itemId": "seasons-eatings/reuben-croquettes", "overall": 4.5,
 *                            "taste": 5, "value": 3.5, "quality": 4 }   (taste/value/quality optional)
 *           or a batch:    { "ratings": [ { "itemId": "…", "overall": 4 }, … ] }  (max 20)
 * `overall: null` takes the guest's rating for that item back.
 */

import {
  isKnownFestival,
  validateFestivalRatingPayload,
} from "@/lib/festivalRatings";
import {
  applyFestivalRatingChanges,
  readFestivalAggregates,
  readMyFestivalRatings,
} from "@/lib/festivalRatingsDb";
import { getRatingsDb } from "@/lib/ratingsDb";
import {
  RATER_COOKIE_NAME,
  createRaterId,
  encodeRaterCookie,
  readCookie,
  readIdentitySecret,
  serializeRaterCookie,
  verifyRaterCookie,
} from "@/lib/ratingsIdentity";
import {
  readBearerCredential,
  verifyNativeCredential,
} from "@/lib/ratingsNativeIdentity";
import {
  MAX_RATING_BODY_BYTES,
  isAllowedWriteOrigin,
  isJsonContentType,
} from "@/lib/ratingsOrigin";
import { checkRateLimit } from "@/lib/ratingsRateLimit";
import { isAllowedCommunityWriteRequest } from "@/lib/ratingsWriteHost";
import { badRequest, jsonError, jsonOk, notFound, tooManyRequests } from "../../_lib/respond";

/** Same short edge cache as the restaurant aggregates. */
const AGGREGATE_S_MAXAGE = 60;
const AGGREGATE_SWR = 120;

/**
 * A batch of 20 changes is about 2 KB of JSON; the restaurant limit is sized
 * for one rating, so this route allows a little more and no further.
 */
const MAX_FESTIVAL_BODY_BYTES = Math.max(MAX_RATING_BODY_BYTES, 4096);

interface Params {
  params: Promise<{ festivalId: string }>;
}

function noStore(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/** Never an aggregate of zero: "no ratings yet" would mislead during an outage. */
function ratingsUnavailable(): Response {
  return jsonError(503, "ratings_unavailable", "Ratings are temporarily unavailable.");
}

export async function GET(_req: Request, props: Params) {
  const { festivalId } = await props.params;
  if (!isKnownFestival(festivalId)) return notFound(`Unknown festival: ${festivalId}`);

  const result = await readFestivalAggregates(getRatingsDb(), festivalId);
  if (result.status === "unavailable") return ratingsUnavailable();

  return jsonOk({ festivalId, ratings: result.ratings }, AGGREGATE_S_MAXAGE, AGGREGATE_SWR);
}

export async function POST(req: Request, props: Params) {
  const { festivalId } = await props.params;

  // Same order as the restaurant route: host first, then the limiter, both
  // ahead of anything that would tell an unauthorized caller what exists.
  if (!isAllowedCommunityWriteRequest(req)) {
    return jsonError(403, "forbidden_host", "Ratings cannot be submitted from this host.");
  }
  if (!(await checkRateLimit(req, "RATING_WRITE_LIMITER")).allowed) {
    return tooManyRequests();
  }

  if (!isKnownFestival(festivalId)) return notFound(`Unknown festival: ${festivalId}`);

  const bearer = readBearerCredential(req);
  const isNativeRequest = bearer !== null;

  if (!isNativeRequest && !isAllowedWriteOrigin(req.headers.get("origin"))) {
    return jsonError(403, "forbidden_origin", "Cross-site submissions are not allowed.");
  }
  if (!isJsonContentType(req.headers.get("content-type"))) {
    return jsonError(415, "unsupported_media_type", "Content-Type must be application/json.");
  }

  const raw = await req.text();
  if (raw.length > MAX_FESTIVAL_BODY_BYTES) {
    return jsonError(413, "payload_too_large", "Rating payload is too large.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return badRequest("Body must be valid JSON.");
  }

  const parsed = validateFestivalRatingPayload(festivalId, payload);
  if (!parsed.ok) return badRequest(parsed.errors.join("; "));

  const secret = readIdentitySecret();
  if (!secret) return ratingsUnavailable();

  const db = getRatingsDb();
  if (!db) return ratingsUnavailable();

  let raterId: string;
  let mintCookie = false;

  if (isNativeRequest) {
    const nativeRater = await verifyNativeCredential(bearer, secret);
    if (!nativeRater) {
      return jsonError(401, "invalid_credential", "Rating identity is not valid.");
    }
    raterId = nativeRater;
  } else {
    const existing = await verifyRaterCookie(readCookie(req, RATER_COOKIE_NAME), secret);
    raterId = existing ?? createRaterId();
    mintCookie = existing === null;
  }

  try {
    await applyFestivalRatingChanges(db, festivalId, raterId, parsed.changes, new Date());
  } catch {
    // A batch is applied in order; on a failure part of it may have landed.
    // The client keeps its own copy and resends, and every change is
    // idempotent, so a resend converges instead of stacking.
    return jsonError(503, "ratings_write_failed", "Your rating could not be saved.");
  }

  // The response is authoritative for the items this request touched.
  const [aggregates, mine] = await Promise.all([
    readFestivalAggregates(db, festivalId),
    readMyFestivalRatings(db, festivalId, raterId),
  ]);
  const touched = parsed.changes.map((c) => c.itemId);
  const body = {
    festivalId,
    ratings: Object.fromEntries(
      touched.map((id) => [id, mine.status === "ok" ? (mine.ratings[id] ?? null) : null]),
    ),
    aggregates:
      aggregates.status === "ok"
        ? Object.fromEntries(touched.map((id) => [id, aggregates.ratings[id]]))
        : null,
  };

  const response = noStore(body, 200);
  // Never on the native path: the app keeps its credential in the Keychain.
  if (mintCookie) {
    const isSecure = new URL(req.url).protocol === "https:";
    response.headers.append(
      "Set-Cookie",
      serializeRaterCookie(await encodeRaterCookie(raterId, secret), isSecure),
    );
  }
  return response;
}
