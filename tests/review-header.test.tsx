import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Severity } from "../src/api/types";
import type { KeyLike } from "../static/map/src/keys";
import {
  KeysHelp,
  MoreMenu,
  Popover,
  SeverityBar,
  ShowMenu,
  escapePopover,
  passesFilter,
  popoverId,
  severityMix,
  showLabel,
  type ShowFilter,
} from "../static/map/src/ReviewControls";

const counts = (
  critical: number,
  high: number,
  medium: number,
  low: number,
): { severity: Severity; count: number }[] => [
  { severity: "Critical", count: critical },
  { severity: "High", count: high },
  { severity: "Medium", count: medium },
  { severity: "Low", count: low },
];

const all: ShowFilter = {
  levels: new Set(),
  toReview: false,
  showDismissed: false,
};

/** Every element in a tree, depth first, calling function components. */
function elements(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) {
    return node.flatMap(elements);
  }
  if (!isValidElement<Record<string, unknown>>(node)) {
    return [];
  }
  if (typeof node.type === "function") {
    return elements((node.type as (p: unknown) => ReactNode)(node.props));
  }
  return [node, ...elements(node.props.children as ReactNode)];
}

/** The menu item whose text includes `text`. */
function item(
  tree: ReactElement,
  text: string,
): ReactElement<Record<string, unknown>> {
  const found = elements(tree).find(
    (el) =>
      typeof el.props.role === "string" &&
      el.props.role.startsWith("menuitem") &&
      renderToStaticMarkup(el).includes(text),
  );
  if (found === undefined) {
    throw new Error(`No menu item "${text}"`);
  }
  return found;
}

const click = (el: ReactElement<Record<string, unknown>>): void => {
  (el.props.onClick as () => void)();
};

const press = (key: string, modifiers: Partial<KeyLike> = {}): KeyLike => ({
  key,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  target: null,
  ...modifiers,
});

describe("the header's severity bar", () => {
  it("reads the counts worst first, leaving out severities with none", () => {
    expect(severityMix(counts(1, 6, 6, 4))).toBe(
      "1 critical · 6 high · 6 medium · 4 low",
    );
    expect(severityMix(counts(0, 2, 0, 1))).toBe("2 high · 1 low");
    expect(severityMix(counts(0, 0, 0, 0))).toBe("No threats");
  });

  it("draws one segment per severity, critical first, sized by count", () => {
    const html = renderToStaticMarkup(
      <SeverityBar counts={counts(1, 6, 0, 4)} />,
    );
    expect(html).toContain('viewBox="0 0 11 1"');
    const rects = [
      ...html.matchAll(
        /<rect class="sev-fill-(\w+)" x="(\d+)"[^>]*width="(\d+)"/g,
      ),
    ].map(([, level, x, width]) => `${level ?? ""}@${x ?? ""}+${width ?? ""}`);
    expect(rects).toEqual(["critical@0+1", "high@1+6", "low@7+4"]);
    expect(html).toContain("1 critical · 6 high · 4 low");
  });

  it("is a thin bar about 140 px wide and 8 px high", () => {
    const css = readFileSync(
      new URL("../static/map/src/styles.css", import.meta.url),
      "utf8",
    );
    const bar = /\.sev-bar\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(bar).toMatch(/width:\s*140px/);
    expect(bar).toMatch(/height:\s*8px/);
  });
});

describe("the Show menu", () => {
  it("names what it lets through on its button", () => {
    expect(showLabel(all)).toBe("Show: All threats");
    expect(showLabel({ ...all, levels: new Set(["Low", "Critical"]) })).toBe(
      "Show: Critical, Low",
    );
    expect(showLabel({ ...all, toReview: true })).toBe("Show: To review");
  });

  it("lists All threats, To review only, then each severity with its count", () => {
    const html = renderToStaticMarkup(
      <ShowMenu
        filter={all}
        counts={counts(1, 6, 6, 4)}
        dismissedCount={0}
        onFilter={() => undefined}
      />,
    );
    const labels = [
      ...html.matchAll(/role="menuitem\w*"[^>]*>(.*?)<\/button>/g),
    ].map(([, inner]) => (inner ?? "").replace(/<[^>]*>/g, " ").trim());
    expect(labels).toEqual([
      "All threats",
      "To review only",
      "Critical  1",
      "High  6",
      "Medium  6",
      "Low  4",
    ]);
    expect(html).toContain('role="menuitemradio" aria-checked="true"');
  });

  it("toggles severities the way the pills did", () => {
    const onFilter = vi.fn<(filter: ShowFilter) => void>();
    const high = new Set<Severity>(["High"]);
    const menu = (filter: ShowFilter): ReactElement => (
      <ShowMenu
        filter={filter}
        counts={counts(1, 6, 6, 4)}
        dismissedCount={2}
        onFilter={onFilter}
      />
    );
    click(item(menu(all), "High"));
    expect(onFilter).toHaveBeenLastCalledWith({ ...all, levels: high });
    click(item(menu({ ...all, levels: high }), "High"));
    expect(onFilter).toHaveBeenLastCalledWith(all);
    click(item(menu(all), "To review only"));
    expect(onFilter).toHaveBeenLastCalledWith({ ...all, toReview: true });
    click(item(menu(all), "Dismissed"));
    expect(onFilter).toHaveBeenLastCalledWith({ ...all, showDismissed: true });
    // All threats clears severities and To review, and keeps Dismissed.
    click(
      item(
        menu({ levels: high, toReview: true, showDismissed: true }),
        "All threats",
      ),
    );
    expect(onFilter).toHaveBeenLastCalledWith({
      ...all,
      showDismissed: true,
    });
  });

  it("offers Dismissed only when some are", () => {
    const html = renderToStaticMarkup(
      <ShowMenu
        filter={all}
        counts={counts(1, 0, 0, 0)}
        dismissedCount={0}
        onFilter={() => undefined}
      />,
    );
    expect(html).not.toContain("Dismissed");
  });

  it("filters by severity, dismissed and to review", () => {
    const draft = { severity: "High" as const, review: { status: "draft" } };
    const done = { severity: "Low" as const, review: { status: "accepted" } };
    const gone = {
      severity: "High" as const,
      review: { status: "dismissed" },
    };
    const pass = (
      threat: typeof draft | typeof done | typeof gone,
      filter: ShowFilter,
    ): boolean =>
      passesFilter(threat as Parameters<typeof passesFilter>[0], filter);
    expect([draft, done, gone].map((t) => pass(t, all))).toEqual([
      true,
      true,
      false,
    ]);
    const high = { ...all, levels: new Set<Severity>(["High"]) };
    expect([draft, done, gone].map((t) => pass(t, high))).toEqual([
      true,
      false,
      false,
    ]);
    const open = { ...all, toReview: true, showDismissed: true };
    expect([draft, done, gone].map((t) => pass(t, open))).toEqual([
      true,
      false,
      false,
    ]);
    const shown = { ...all, showDismissed: true };
    expect(pass(gone, shown)).toBe(true);
  });
});

describe("the More menu", () => {
  it("holds Stories map and Add a threat, leaving out the ones not offered", () => {
    const stories = vi.fn();
    const add = vi.fn();
    const both = (
      <MoreMenu
        items={[
          { label: "Stories map", onSelect: stories },
          { label: "Add a threat", onSelect: add },
        ]}
      />
    );
    expect(
      [
        ...renderToStaticMarkup(both).matchAll(
          /role="menuitem"[^>]*>([^<]*)</g,
        ),
      ].map(([, label]) => label),
    ).toEqual(["Stories map", "Add a threat"]);
    click(item(both, "Stories map"));
    click(item(both, "Add a threat"));
    expect(stories).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledOnce();
    const html = renderToStaticMarkup(
      <MoreMenu
        items={[
          { label: "Stories map", onSelect: null },
          { label: "Add a threat", onSelect: add, disabled: true },
        ]}
      />,
    );
    expect(html).not.toContain("Stories map");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Add a threat/);
  });
});

describe("the Keys popover", () => {
  const keysText = (canEdit: boolean): string =>
    renderToStaticMarkup(<KeysHelp canEdit={canEdit} />)
      .replace(/<[^>]*>/g, " ")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();

  it("lists move, accept, dismiss and Esc, then the jump list keys, for an editor", () => {
    expect(keysText(true)).toBe(
      'j k or arrows move a accept d dismiss Esc closes Jump list: the "N of M" button Enter or Space opens arrows move Enter picks Esc closes',
    );
  });

  it("leaves out accept and dismiss for a viewer", () => {
    const html = renderToStaticMarkup(<KeysHelp canEdit={false} />);
    expect(html).not.toContain("accept");
    expect(html).not.toContain("dismiss");
    expect(html).toContain("Esc");
  });

  it("lists the jump list keys for a viewer too, one line each", () => {
    expect(keysText(false)).toBe(
      'j k or arrows move Esc closes Jump list: the "N of M" button Enter or Space opens arrows move Enter picks Esc closes',
    );
    const html = renderToStaticMarkup(<KeysHelp canEdit={false} />);
    // Four key and action pairs under the heading, no paragraph.
    const jump = html.slice(html.indexOf("keys-help-head"));
    expect(jump.match(/<dt>/g)).toHaveLength(4);
    expect(jump.match(/<dd>/g)).toHaveLength(4);
  });

  it("is a button that names its popover, which shows only when open", () => {
    const render = (open: "keys" | "show" | null): string =>
      renderToStaticMarkup(
        <Popover
          name="keys"
          label="Keys"
          title="Keyboard shortcuts"
          open={open}
          onOpen={() => undefined}
          role="dialog"
        >
          <KeysHelp canEdit />
        </Popover>,
      );
    const closed = render(null);
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).toContain(`aria-controls="${popoverId("keys")}"`);
    expect(closed).toContain('aria-haspopup="dialog"');
    expect(closed).not.toContain("keys-help");
    // Another popover open leaves this one shut.
    expect(render("show")).not.toContain("keys-help");
    const open = render("keys");
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain(`id="${popoverId("keys")}" role="dialog"`);
    expect(open).toContain("keys-help");
  });

  it("closes on Esc and puts focus back on its button", () => {
    const focus = vi.fn();
    const querySelector = vi.fn(() => ({ focus }));
    const root = { querySelector } as unknown as Pick<
      Document,
      "querySelector"
    >;
    expect(escapePopover(press("Escape"), "keys", root)).toBe(true);
    expect(querySelector).toHaveBeenCalledWith(
      `[aria-controls="${popoverId("keys")}"]`,
    );
    expect(focus).toHaveBeenCalledOnce();
  });

  it("leaves other keys, modified Esc and a closed popover alone", () => {
    const focus = vi.fn();
    const root = {
      querySelector: () => ({ focus }),
    } as unknown as Pick<Document, "querySelector">;
    expect(escapePopover(press("j"), "keys", root)).toBe(false);
    expect(
      escapePopover(press("Escape", { ctrlKey: true }), "keys", root),
    ).toBe(false);
    expect(escapePopover(press("Escape"), null, root)).toBe(false);
    expect(focus).not.toHaveBeenCalled();
  });
});

describe("the review's top bar", () => {
  const review = readFileSync(
    new URL("../static/map/src/Review.tsx", import.meta.url),
    "utf8",
  );

  it("has no severity pills, inline key hint or legend line left", () => {
    expect(review).not.toContain("sev-pill");
    expect(review).not.toContain('className="keys muted');
    const page = readFileSync(
      new URL("../static/map/src/PageView.tsx", import.meta.url),
      "utf8",
    );
    expect(page).not.toContain("page-legend");
  });

  it("puts Create, More and Close at its right end, Close as a subtle button", () => {
    const actions = review.slice(review.indexOf('className="top-actions"'));
    const at = (text: string): number => actions.indexOf(text);
    expect(at("{create.label}")).toBeGreaterThan(0);
    expect(at('name="more"')).toBeGreaterThan(at("{create.label}"));
    expect(at('className="subtle"')).toBeGreaterThan(at('name="more"'));
  });
});
