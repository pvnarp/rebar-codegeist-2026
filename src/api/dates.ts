/**
 * The time zone to show dates in: the one given, when the runtime knows
 * it, else UTC. The zone comes from the browser's Forge context, so it is
 * checked before use.
 *
 * @param timeZone An IANA zone name such as "America/Chicago", or null.
 * @returns The zone, or "UTC".
 */
export function zoneOrUtc(timeZone: string | null | undefined): string {
  if (typeof timeZone !== "string" || timeZone === "" || timeZone.length > 64) {
    return "UTC";
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/**
 * The zone a click sent, checked by the same rule as zoneOrUtc, or null
 * when it sent none or one the runtime doesn't know.
 *
 * @param payload The request as received.
 * @returns The zone, or null.
 */
export function zoneFrom(payload: unknown): string | null {
  const zone = (payload as { timeZone?: unknown } | null | undefined)?.timeZone;
  return typeof zone === "string" && zoneOrUtc(zone) === zone ? zone : null;
}

/**
 * The checked request with the zone the click sent, when that is valid.
 *
 * @param request The checked request.
 * @param payload The request as received.
 * @returns The request, with `timeZone` only when it was valid.
 */
export function withZone<T extends object>(
  request: T,
  payload: unknown,
): T & { timeZone?: string } {
  const timeZone = zoneFrom(payload);
  return timeZone === null ? request : { ...request, timeZone };
}

/**
 * An accepted or reviewed date as Rebar shows it everywhere, such as
 * "Dec 9, 2026", on the day it was in the given zone. The stored value
 * stays an instant; only this text depends on the zone.
 *
 * @param at The moment; an invalid Date shows as "an unknown date".
 * @param timeZone The reader's zone, or null for UTC.
 * @returns The date.
 */
export function formatDay(
  at: Date,
  timeZone: string | null | undefined,
): string {
  if (Number.isNaN(at.getTime())) {
    return "an unknown date";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: zoneOrUtc(timeZone),
  }).format(at);
}
