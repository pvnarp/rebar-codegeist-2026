import { describe, expect, it } from "vitest";
import type { ReviewedThreat, ThreatStatus } from "../src/api/types";
import { matchesStatus, reviewKey } from "../static/map/src/keys";

const press = (
  key: string,
  target: { tagName?: string; isContentEditable?: boolean } | null = {
    tagName: "BODY",
  },
  modifiers: Partial<{
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
  }> = {},
): ReturnType<typeof reviewKey> =>
  reviewKey({
    key,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...modifiers,
    target: target as EventTarget | null,
  });

describe("reviewKey", () => {
  it("maps j, k, a and d", () => {
    expect(press("j")).toBe("next");
    expect(press("k")).toBe("previous");
    expect(press("a")).toBe("accept");
    expect(press("d")).toBe("dismiss");
    expect(press("x")).toBeNull();
  });

  it("ignores keys typed into a field", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "input"]) {
      expect(press("a", { tagName })).toBeNull();
    }
    expect(press("d", { tagName: "DIV", isContentEditable: true })).toBeNull();
  });

  it("ignores keys while a form is open or focus sits in one", () => {
    const of = (target: object): EventTarget => target as EventTarget;
    const button = of({ tagName: "BUTTON" });
    const keyOf = (
      key: string,
      target: EventTarget,
      formOpen: boolean,
    ): ReturnType<typeof reviewKey> =>
      reviewKey(
        { key, altKey: false, ctrlKey: false, metaKey: false, target },
        formOpen,
      );
    // The Edit form is open but focus is on a plain button.
    for (const key of ["j", "k", "a", "d"]) {
      expect(keyOf(key, button, true)).toBeNull();
    }
    expect(keyOf("a", of({ tagName: "BODY" }), true)).toBeNull();
    // Focus is on a button inside a form.
    const inForm = of({
      tagName: "BUTTON",
      closest: (selector: string) => (selector === "form" ? {} : null),
    });
    expect(keyOf("d", inForm, false)).toBeNull();
    // No form anywhere: shortcuts still work on a plain button.
    expect(keyOf("a", button, false)).toBe("accept");
  });

  it("ignores keys pressed with a modifier", () => {
    expect(press("a", undefined, { metaKey: true })).toBeNull();
    expect(press("d", undefined, { ctrlKey: true })).toBeNull();
    expect(press("j", undefined, { altKey: true })).toBeNull();
  });
});

describe("matchesStatus", () => {
  const of = (status: ThreatStatus): Pick<ReviewedThreat, "review"> => ({
    review: {
      status,
      dismissReason: null,
      reviewedBy: null,
      reviewedAt: null,
    },
  });

  it.each([
    ["active", "draft", true],
    ["active", "dismissed", false],
    ["accepted", "edited", true],
    ["accepted", "draft", false],
    ["dismissed", "dismissed", true],
    ["draft", "accepted", false],
    ["all", "dismissed", true],
  ] as const)("%s lets %s through: %s", (filter, status, through) => {
    expect(matchesStatus(of(status), filter)).toBe(through);
  });
});
