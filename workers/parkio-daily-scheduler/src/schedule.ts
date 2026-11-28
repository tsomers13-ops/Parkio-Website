/**
 * Which UTC cron is allowed to dispatch, and the log line for the one
 * that is not. Cloudflare crons are UTC-only, so each Eastern target has
 * two entries (EDT and EST). On any given day only one of the pair is
 * the target minute in America/New_York; the other must no-op.
 *
 * Spring-forward (2027-03-14) and fall-back (2027-11-07) move 2:00 AM,
 * not 6:50 AM or 7:15 AM, so both targets stay unambiguous on those days.
 * The offset still flips, which is why both crons exist and why this
 * guard has to look at the wall clock rather than at the cron string alone.
 */

import { getEasternWallClock } from "./easternTime";

/** 6:50 AM EDT (UTC-4). */
export const PUBLISH_CRON_EDT = "50 10 * * *";
/** 6:50 AM EST (UTC-5). */
export const PUBLISH_CRON_EST = "50 11 * * *";
/** 7:15 AM EDT (UTC-4). */
export const HEALTH_CHECK_CRON_EDT = "15 11 * * *";
/** 7:15 AM EST (UTC-5). */
export const HEALTH_CHECK_CRON_EST = "15 12 * * *";

export const PUBLISH_CRONS = [PUBLISH_CRON_EDT, PUBLISH_CRON_EST] as const;
export const HEALTH_CHECK_CRONS = [HEALTH_CHECK_CRON_EDT, HEALTH_CHECK_CRON_EST] as const;

export type CronPurpose = "dispatch" | "alert";

export function purposeForCron(cron: string): CronPurpose | null {
  if ((PUBLISH_CRONS as readonly string[]).includes(cron)) return "dispatch";
  if ((HEALTH_CHECK_CRONS as readonly string[]).includes(cron)) return "alert";
  return null;
}

export type TimeGuardResult = { dispatch: true } | { dispatch: false; log: string };

/**
 * Dispatch only when the America/New_York wall clock is exactly
 * targetHour:targetMinute. Otherwise return the log line the handler
 * must write before returning. The log names the cron and the wall
 * clock; it never includes credentials.
 */
export function timeGuard(
  now: Date,
  targetHour: number,
  targetMinute: number,
  label: string,
  cron: string
): TimeGuardResult {
  const clock = getEasternWallClock(now);
  if (clock.hour === targetHour && clock.minute === targetMinute) {
    return { dispatch: true };
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const offset = clock.utcOffsetHours < 0 ? String(clock.utcOffsetHours) : `+${clock.utcOffsetHours}`;
  return {
    dispatch: false,
    log: `[parkio-daily-scheduler] skip ${label}: cron "${cron}" is ${pad(clock.hour)}:${pad(clock.minute)} America/New_York (UTC offset ${offset}), not ${pad(targetHour)}:${pad(targetMinute)}. No dispatch.`,
  };
}
