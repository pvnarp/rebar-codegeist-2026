import { describe, expect, it } from "vitest";
import { projectUrl, storyUrl } from "../static/map/src/links";

describe("storyUrl", () => {
  it("finds the story by issue id, so a moved story is followed", () => {
    expect(storyUrl("https://example.atlassian.net", "10001")).toBe(
      "https://example.atlassian.net/issues/?jql=id%20%3D%2010001",
    );
  });
});

describe("projectUrl", () => {
  it("opens the project", () => {
    expect(projectUrl("https://example.atlassian.net", "SBX")).toBe(
      "https://example.atlassian.net/browse/SBX",
    );
  });
});
