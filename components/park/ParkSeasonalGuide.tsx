import Link from "next/link";
import type { Park } from "@/lib/types";

/**
 * Seasonal guide links shown on a park page while an event runs.
 *
 * The site is statically built (and rebuilt daily by the Parkio Daily
 * publish), so `endsOn` is checked at build time: the card drops off
 * on the first build after the event ends.
 */
interface SeasonalGuide {
  parkId: string;
  title: string;
  blurb: string;
  href: string;
  /** Last day of the event, ISO date, Orlando local time. */
  endsOn: string;
}

const SEASONAL_GUIDES: SeasonalGuide[] = [
  {
    parkId: "epcot",
    title: "Festival of the Holidays showtimes",
    blurb:
      "Candlelight Processional narrators, JOYFUL!, the holiday storytellers, and where to meet Santa. Through Dec 30.",
    href: "/guide/epcot-holiday-showtimes",
    endsOn: "2026-12-30",
  },
  {
    parkId: "epcot",
    title: "Festival of the Holidays food and drink",
    blurb:
      "Every Holiday Kitchen and booth with its menu and prices, grouped by area. Through Dec 30.",
    href: "/guide/epcot-holiday-food-and-drink",
    endsOn: "2026-12-30",
  },
];

function todayInOrlando(now: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

export function activeSeasonalGuides(
  parkId: string,
  now: Date = new Date(),
): SeasonalGuide[] {
  const today = todayInOrlando(now);
  return SEASONAL_GUIDES.filter(
    (g) => g.parkId === parkId && today <= g.endsOn,
  );
}

export function ParkSeasonalGuide({ park }: { park: Park }) {
  const guides = activeSeasonalGuides(park.id);
  if (guides.length === 0) return null;

  return (
    <section className="mx-auto grid max-w-5xl gap-3 px-5 pt-6 sm:grid-cols-2 sm:px-8">
      {guides.map((g) => (
        <Link
          key={g.href}
          href={g.href}
          className="block rounded-2xl border border-accent-100 bg-accent-50/60 px-5 py-4 shadow-soft transition hover:border-accent-200 hover:bg-accent-50"
        >
          <span className="text-[11px] font-semibold uppercase tracking-widest text-accent-700">
            Happening now
          </span>
          <span className="mt-1 block text-lg font-semibold tracking-tight text-ink-900">
            {g.title} →
          </span>
          <span className="mt-1 block text-sm text-ink-600">{g.blurb}</span>
        </Link>
      ))}
    </section>
  );
}
