/** A time that already says its zone, such as `Z` or `+02:00`. */
const HAS_ZONE = /(Z|[+-]\d\d:?\d\d)$/i;

/**
 * Formats a time for a DATETIME column, in UTC.
 *
 * @param date The time to store.
 * @returns The time as `YYYY-MM-DD HH:MM:SS`.
 */
export function toSqlTime(date: Date): string {
  return date
    .toISOString()
    .slice(0, "YYYY-MM-DDTHH:MM:SS".length)
    .replace("T", " ");
}

/**
 * Reads a DATETIME column that holds a UTC time.
 *
 * @param value The column value, as Forge SQL returns it.
 * @returns The time in ISO 8601, or null when the column is empty or
 *   unreadable.
 */
export function fromSqlTime(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const time = new Date(
    HAS_ZONE.test(value) ? value : `${value.replace(" ", "T")}Z`,
  );
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}
