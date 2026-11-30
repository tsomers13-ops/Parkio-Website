"use client";

import { useEffect, useMemo, useState } from "react";
import { ShowtimesTodayList } from "@/components/ShowtimesTodayList";
import { getParkConfig } from "@/lib/disneyParkConfig";
import { fetchParkLive } from "@/lib/parkioClient";
import { showtimesStillToCome } from "@/lib/showtimesToday";
import type { ApiParkLive } from "@/lib/types";

/** The live route is edge-cached for 5 minutes, so polling faster gains nothing. */
const REFRESH_MS = 5 * 60_000;

/**
 * Live "still to come today" showtimes inside a guide post. The post
 * itself is static; this reads Parkio's /api/parks/{slug}/live in the
 * reader's browser, refreshes every 5 minutes while the tab is visible,
 * and renders nothing if the data is missing or the day's shows are over.
 */
export function GuideLiveShowtimes({
  parkSlug,
  heading,
}: {
  parkSlug: string;
  heading: string;
}) {
  const [live, setLive] = useState<ApiParkLive | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    let ctl: AbortController | null = null;
    let cancelled = false;

    async function load() {
      if (typeof document !== "undefined" && document.hidden) return;
      ctl?.abort();
      ctl = new AbortController();
      try {
        const data = await fetchParkLive(parkSlug, ctl.signal);
        if (!cancelled) setLive(data);
      } catch {
        // Keep whatever we had; the block hides itself when empty.
      }
    }

    void load();
    const poll = setInterval(load, REFRESH_MS);
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      ctl?.abort();
      clearInterval(poll);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [parkSlug]);

  const timezone = getParkConfig(parkSlug)?.timezone ?? "America/New_York";
  const rows = useMemo(
    () => (live?.live ? showtimesStillToCome(live.events, now, timezone) : []),
    [live, now, timezone],
  );

  if (rows.length === 0) return null;

  return (
    <section aria-label={heading}>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight text-ink-900 sm:text-[26px]">
        {heading}
      </h2>
      <p className="mb-3 mt-1 text-sm text-ink-600">
        Live from the park, updated through the day. The full lineup and
        narrator schedule are below.
      </p>
      <ShowtimesTodayList rows={rows} />
    </section>
  );
}
