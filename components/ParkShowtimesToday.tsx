"use client";

import { useEffect, useMemo, useState } from "react";
import { getParkConfig } from "@/lib/disneyParkConfig";
import { showtimesStillToCome } from "@/lib/showtimesToday";
import type { Park } from "@/lib/types";
import { useParkLive } from "./ParkLiveDataProvider";
import { ShowtimesTodayList } from "./ShowtimesTodayList";

/**
 * "Showtimes today" on a park page: every show and character meet with
 * a start time still to come today, from the same shared live data the
 * map and "Happening soon" use (no extra fetch). Hidden when there is
 * nothing left today or the live data hasn't arrived.
 */
export function ParkShowtimesToday({ park }: { park: Park }) {
  const { liveApi, parkApi } = useParkLive();
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const timezone =
    parkApi?.timezone ??
    getParkConfig(park.id)?.timezone ??
    "America/New_York";

  const rows = useMemo(
    () => showtimesStillToCome(liveApi?.events, now, timezone),
    [liveApi, now, timezone],
  );

  if (rows.length === 0) return null;

  return (
    <section
      id="showtimes"
      className="mx-auto max-w-5xl px-5 pt-8 sm:px-8"
      aria-labelledby="showtimes-today"
    >
      <p className="text-xs font-semibold uppercase tracking-widest text-ink-500">
        Live
      </p>
      <h2
        id="showtimes-today"
        className="mt-1 text-2xl font-semibold tracking-tight text-ink-900 sm:text-3xl"
      >
        Showtimes today
      </h2>
      <p className="mt-1.5 text-sm text-ink-600">
        Shows and character meets still to come today at {park.name}.
      </p>
      <div className="mt-4">
        <ShowtimesTodayList rows={rows} />
      </div>
    </section>
  );
}
