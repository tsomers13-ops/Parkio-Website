/** Today's date in Orlando as YYYY-MM-DD, for events with a last day. */
export function todayInOrlando(now: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}
