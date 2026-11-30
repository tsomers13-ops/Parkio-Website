import type { ShowtimeRow } from "@/lib/showtimesToday";
import { THEMEPARKS_WIKI_CREDIT } from "@/lib/showtimesToday";

/**
 * Presentational list of today's remaining showtimes, with the
 * ThemeParks.wiki credit. Shared by the park page and the festival
 * showtimes guide; the callers own fetching.
 */
export function ShowtimesTodayList({ rows }: { rows: ShowtimeRow[] }) {
  return (
    <div>
      <div className="rounded-3xl border border-ink-100 bg-ink-50/40 p-2 sm:p-3">
        <ul className="divide-y divide-ink-100/70">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex items-start gap-3 px-3 py-3 sm:px-4"
              data-testid="showtime-row"
            >
              <span
                className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm ring-1 ${
                  row.type === "meet"
                    ? "bg-rose-50 text-rose-600 ring-rose-100"
                    : "bg-accent-50 text-accent-700 ring-accent-100"
                }`}
                aria-hidden
              >
                {row.type === "meet" ? "👑" : "🎭"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold tracking-tight text-ink-900">
                  {row.name}
                </p>
                <ul
                  className="mt-1.5 flex flex-wrap gap-1.5"
                  aria-label={`${row.name} showtimes`}
                >
                  {row.times.map((t) => (
                    <li
                      key={t.iso}
                      className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-medium tabular-nums text-ink-700 ring-1 ring-ink-100"
                    >
                      <time dateTime={t.iso}>{t.label}</time>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-2 text-[12px] text-ink-500">
        Live times can change through the day.{" "}
        <a
          href={THEMEPARKS_WIKI_CREDIT.href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-ink-600 underline decoration-ink-200 underline-offset-2 hover:text-ink-800"
        >
          {THEMEPARKS_WIKI_CREDIT.text}
        </a>
      </p>
    </div>
  );
}
