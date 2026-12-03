/**
 * Identity for the festival photo routes.
 *
 * Photos are sent, reported and removed from the iPhone app only, so these
 * routes take the native bearer credential from /api/identity/anonymous/ and
 * nothing else: no cookie path, no identity minted on the fly. The same
 * credential the app already uses for shared ratings, so a photo and its
 * sender's rating share one raterId.
 */

import { readIdentitySecret } from "@/lib/ratingsIdentity";
import { readBearerCredential, verifyNativeCredential } from "@/lib/ratingsNativeIdentity";
import { jsonError } from "./respond";

export type PhotoIdentity =
  | { ok: true; raterId: string; secret: string }
  | { ok: false; response: Response };

export async function requireNativeIdentity(req: Request): Promise<PhotoIdentity> {
  const secret = readIdentitySecret();
  if (!secret) {
    return {
      ok: false,
      response: jsonError(503, "photos_unavailable", "Photos are temporarily unavailable."),
    };
  }
  const bearer = readBearerCredential(req);
  if (bearer === null) {
    return {
      ok: false,
      response: jsonError(401, "credential_required", "Photos can only be sent from the Parkio app."),
    };
  }
  const raterId = await verifyNativeCredential(bearer, secret);
  if (!raterId) {
    return {
      ok: false,
      response: jsonError(401, "invalid_credential", "Rating identity is not valid."),
    };
  }
  return { ok: true, raterId, secret };
}

export function photosUnavailable(): Response {
  return jsonError(503, "photos_unavailable", "Photos are temporarily unavailable.");
}

export function noStore(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
