import { describe, expect, it } from "vitest";
import { fromSqlTime, toSqlTime } from "../src/store/time";

describe("SQL times", () => {
  it("writes UTC without a zone or fraction", () => {
    expect(toSqlTime(new Date("2026-11-08T23:05:09.123Z"))).toBe(
      "2026-11-08 23:05:09",
    );
  });

  it.each([
    ["2026-11-08 23:05:09", "2026-11-08T23:05:09.000Z"],
    ["2026-11-08 23:05:09.000", "2026-11-08T23:05:09.000Z"],
    ["2026-11-08T23:05:09.000Z", "2026-11-08T23:05:09.000Z"],
    ["2026-11-08T23:05:09+01:00", "2026-11-08T22:05:09.000Z"],
  ])("reads %s as UTC", (value, iso) => {
    expect(fromSqlTime(value)).toBe(iso);
  });

  it.each([null, "not a time"])("reads %j as no time", (value) => {
    expect(fromSqlTime(value)).toBeNull();
  });
});
