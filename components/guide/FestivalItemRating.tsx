"use client";

import { useEffect, useState } from "react";
import type { FestivalItemAggregate } from "@/lib/festivalRatings";
import { loadFestivalAggregatesOnce } from "@/lib/festivalRatingsClient";
import { guestRatingLabel, ratingCountLabel } from "@/lib/ratingsClient";
import { toDisplayAverage } from "@/lib/ratingsTypes";

/**
 * The shared guest rating for one festival item, beside its price in the
 * festival food guide. Ratings come from Parkio app users and are averaged
 * across everyone, on a half-star scale.
 *
 * Renders nothing when ratings could not be read, when nobody has rated the
 * item yet, or before the one page-wide request has come back — so an
 * unrated menu looks exactly as it did before ratings existed.
 */
export function FestivalItemRating({
  festivalId,
  itemId,
}: {
  festivalId: string;
  itemId: string;
}) {
  const [aggregate, setAggregate] = useState<FestivalItemAggregate | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadFestivalAggregatesOnce(festivalId).then((ratings) => {
      if (!cancelled) setAggregate(ratings?.[itemId] ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [festivalId, itemId]);

  if (!aggregate || aggregate.ratingCount < 1) return null;
  const average = toDisplayAverage(aggregate.overallAverage);
  if (average === null) return null;

  return (
    <span className="mt-0.5 flex items-center gap-1 text-xs text-ink-500">
      <span className="sr-only">{guestRatingLabel(average, aggregate.ratingCount)}</span>
      <svg
        viewBox="0 0 20 20"
        aria-hidden="true"
        focusable="false"
        className="h-3.5 w-3.5 shrink-0 text-amber-500"
        fill="currentColor"
      >
        <path d="M10 1.6l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.2l-4.94 2.6.94-5.5-4-3.9 5.53-.8L10 1.6z" />
      </svg>
      <span aria-hidden="true" className="font-semibold text-ink-800">
        {average.toFixed(1)}
      </span>
      <span aria-hidden="true">({ratingCountLabel(aggregate.ratingCount)})</span>
    </span>
  );
}
