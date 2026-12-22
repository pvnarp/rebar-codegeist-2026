import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishGlobal, signRealtimeToken } from "@forge/realtime";
import { announce, channelFor, liveChannelFor } from "../src/live/page-channel";

vi.mock("@forge/realtime", () => ({
  publishGlobal: vi.fn(),
  signRealtimeToken: vi.fn(),
}));

const signed = (token: string | null): object =>
  token === null
    ? { token: null, expiresAt: null, errors: [{ message: "no" }] }
    : { token, expiresAt: 1_800_000_000 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(signRealtimeToken).mockResolvedValue(signed("jwt") as never);
  vi.mocked(publishGlobal).mockResolvedValue({
    eventId: "e1",
    eventTimestamp: "1",
  });
});

describe("channelFor", () => {
  it("names one channel per page", () => {
    expect(channelFor("524289")).toBe("rebar-page-524289");
  });
});

describe("liveChannelFor", () => {
  it("signs a subscribe-only token whose claim is the page", async () => {
    await expect(liveChannelFor("524289")).resolves.toEqual({
      channel: "rebar-page-524289",
      token: "jwt",
    });
    expect(signRealtimeToken).toHaveBeenCalledWith(
      "rebar-page-524289",
      { pageId: "524289" },
      ["subscribe"],
    );
  });

  it("is null when Realtime won't sign", async () => {
    vi.mocked(signRealtimeToken).mockResolvedValue(signed(null) as never);
    await expect(liveChannelFor("524289")).resolves.toBeNull();
  });
});

describe("announce", () => {
  const change = {
    kind: "story",
    issueId: "10001",
    status: "done",
  } as const;

  it("publishes the change with a publish-only token for the page", async () => {
    await announce("524289", change);
    expect(signRealtimeToken).toHaveBeenCalledWith(
      "rebar-page-524289",
      { pageId: "524289" },
      ["publish"],
    );
    expect(publishGlobal).toHaveBeenCalledWith("rebar-page-524289", change, {
      token: "jwt",
    });
  });

  it("sends only ids and statuses", async () => {
    await announce("524289", {
      kind: "review",
      threatId: "self-approval",
      status: "accepted",
    });
    const payload = vi.mocked(publishGlobal).mock.calls[0]?.[1];
    expect(Object.keys(payload as object).sort()).toEqual([
      "kind",
      "status",
      "threatId",
    ]);
  });

  it("publishes nothing when Realtime won't sign", async () => {
    vi.mocked(signRealtimeToken).mockResolvedValue(signed(null) as never);
    await announce("524289", change);
    expect(publishGlobal).not.toHaveBeenCalled();
  });

  it("logs a refused publish instead of throwing", async () => {
    vi.mocked(publishGlobal).mockResolvedValue({
      eventId: null,
      eventTimestamp: null,
      errors: [{ message: "RATE_LIMIT_EXCEEDED" }],
    });
    await expect(announce("524289", change)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });

  it("never throws, so a saved change isn't reported as failed", async () => {
    vi.mocked(publishGlobal).mockRejectedValue(new Error("down"));
    await expect(announce("524289", change)).resolves.toBeUndefined();
  });
});
