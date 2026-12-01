/**
 * Today's remaining showtimes, shaped for display.
 *
 * Pure and clock-injected so it can be tested without a browser. The
 * input is the `events` list from Parkio's own /api/parks/{slug}/live
 * (themeparks.wiki upstream), which already holds only start times at
 * or after the request. This trims anything that has since started,
 * formats times in the park's own timezone, and orders shows by their
 * next start.
 */

import type { ApiEvent, ApiEventType } from "./types";

export interface ShowtimeChip {
  iso: string;
  /** "4:45 PM" in the park's timezone. */
  label: string;
}

export interface ShowtimeRow {
  id: string;
  name: string;
  type: ApiEventType;
  times: ShowtimeChip[];
}

/** Credit ThemeParks.wiki asks for wherever its data is shown. */
export const THEMEPARKS_WIKI_CREDIT = {
  text: "Powered by ThemeParks.wiki",
  href: "https://www.themeparks.wiki",
} as const;

/**
 * Drop the festival name Disney appends to some show names, e.g.
 * "Candlelight Processional at EPCOT International Festival of the
 * Holidays" → "Candlelight Processional". The park and festival are
 * already obvious from the page.
 */
export function displayShowName(name: string): string {
  const trimmed = name
    .replace(/\s+at\s+EPCOT International .*Festival.*$/i, "")
    .trim();
  return trimmed.length > 0 ? trimmed : name;
}

export function formatShowtime(ts: number, timezone: string): string {
  try {
    return new Date(ts).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: timezone,
    });
  } catch {
    return new Date(ts).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  }
}

/** Calendar date "YYYY-MM-DD" of `ts` in `timezone`. */
function dayIn(ts: number, timezone: string): string {
  try {
    return new Date(ts).toLocaleDateString("en-CA", { timeZone: timezone });
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

/**
 * Every show with at least one start time still to come today (park
 * time), each with all of its remaining times, soonest show first.
 */
export function showtimesStillToCome(
  events: readonly ApiEvent[] | null | undefined,
  now: number,
  timezone: string,
): ShowtimeRow[] {
  const today = dayIn(now, timezone);
  const rows: Array<ShowtimeRow & { next: number }> = [];

  for (const event of events ?? []) {
    const seen = new Set<number>();
    const times: Array<{ ts: number; iso: string }> = [];
    for (const iso of event.showtimes) {
      const ts = Date.parse(iso);
      if (Number.isNaN(ts) || ts < now || seen.has(ts)) continue;
      if (dayIn(ts, timezone) !== today) continue;
      seen.add(ts);
      times.push({ ts, iso });
    }
    if (times.length === 0) continue;
    times.sort((a, b) => a.ts - b.ts);
    rows.push({
      id: event.id,
      name: displayShowName(event.name),
      type: event.type,
      times: times.map((t) => ({ iso: t.iso, label: formatShowtime(t.ts, timezone) })),
      next: times[0].ts,
    });
  }

  rows.sort((a, b) => a.next - b.next || a.name.localeCompare(b.name));
  return rows.map(({ next: _next, ...row }) => row);
}
