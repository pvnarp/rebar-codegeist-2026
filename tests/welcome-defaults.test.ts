import { describe, expect, it } from "vitest";
import {
  defaultProjectKey,
  defaultSpaceId,
  spaceLabel,
} from "../static/welcome/src/defaults";

const eng = { id: "1", key: "ENG", name: "Engineering" };
const mine = {
  id: "2",
  key: "~5b10ac8d82e05b22cc7d4ef5",
  name: "Alex Rivera",
  personal: true as const,
};

describe("defaultSpaceId", () => {
  it("starts on the user's personal space", () => {
    expect(defaultSpaceId([eng, mine])).toBe("2");
  });

  it("starts on the first space when the user has no personal space", () => {
    expect(defaultSpaceId([eng])).toBe("1");
  });

  it("is empty with no spaces", () => {
    expect(defaultSpaceId([])).toBe("");
  });
});

describe("defaultProjectKey", () => {
  const sbx = { key: "SBX", name: "Sandbox" };
  const sec = { key: "SEC", name: "Security" };
  const rd = { key: "RD", name: "Rebar demo" };
  const rebar2 = { key: "RB", name: "REBAR stories" };

  it("prefers the project the site last used for Rebar stories", () => {
    expect(defaultProjectKey([sbx, sec, rd], "SBX", "SEC")).toBe("SEC");
  });

  it("then the first project with Rebar in its name, any case", () => {
    expect(defaultProjectKey([sbx, rebar2, rd], "SBX", null)).toBe("RB");
    expect(defaultProjectKey([sbx, rd], "SBX", "OPS")).toBe("RD");
  });

  it("then the site setting when the user can see it", () => {
    expect(defaultProjectKey([sbx, sec], "SEC", null)).toBe("SEC");
    expect(defaultProjectKey([sbx, sec], "SEC")).toBe("SEC");
  });

  it("then the only project", () => {
    expect(defaultProjectKey([sbx], null)).toBe("SBX");
    expect(defaultProjectKey([sbx], "SEC", "OPS")).toBe("SBX");
  });

  it("picks the first project when several match nothing", () => {
    expect(defaultProjectKey([sbx, sec], null)).toBe("SBX");
    expect(defaultProjectKey([sbx, sec], "OPS")).toBe("SBX");
  });

  it("picks none only when there are no projects", () => {
    expect(defaultProjectKey([], null)).toBe("");
    expect(defaultProjectKey([], "SEC", "RD")).toBe("");
  });
});

describe("spaceLabel", () => {
  it("names a personal space without its account id key", () => {
    expect(spaceLabel(mine)).toBe("Alex Rivera (your personal space)");
    expect(spaceLabel(eng)).toBe("Engineering (ENG)");
  });
});
