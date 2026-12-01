/**
 * Browser-side contract for shared festival item ratings.
 *
 * The app runs `trailingSlash: true`, so every URL here ends in a slash; a
 * POST without one would be 308-redirected and re-sent as a GET.
 */

import type { FestivalItemAggregate } from "./festivalRatings";

export function festivalRatingsUrl(festivalId: string): string {
  return `/api/festival-ratings/${encodeURIComponent(festivalId)}/`;
}

export function festivalMyRatingsUrl(festivalId: string): string {
  return `/api/festival-ratings/${encodeURIComponent(festivalId)}/me/`;
}

/** `null` means the ratings could not be read, which is not "unrated". */
export type FestivalAggregatesLoad = Record<string, FestivalItemAggregate> | null;

export async function fetchFestivalAggregates(
  festivalId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<FestivalAggregatesLoad> {
  try {
    const res = await fetchImpl(festivalRatingsUrl(festivalId), {
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ratings?: Record<string, FestivalItemAggregate> };
    return body.ratings ?? null;
  } catch {
    return null;
  }
}

/**
 * One request per festival per page view, however many menu blocks ask.
 * A failed load is not cached, so the next mount tries again.
 */
const inFlight = new Map<string, Promise<FestivalAggregatesLoad>>();

export function loadFestivalAggregatesOnce(festivalId: string): Promise<FestivalAggregatesLoad> {
  let pending = inFlight.get(festivalId);
  if (!pending) {
    pending = fetchFestivalAggregates(festivalId).then((result) => {
      if (result === null) inFlight.delete(festivalId);
      return result;
    });
    inFlight.set(festivalId, pending);
  }
  return pending;
}
