import { isAccepted, type ReviewedThreat } from "../../../src/api/types";

/** What a key does in the review. */
export type KeyAction = "next" | "previous" | "accept" | "dismiss";

const KEYS: Record<string, KeyAction> = {
  j: "next",
  k: "previous",
  ArrowDown: "next",
  ArrowRight: "next",
  ArrowUp: "previous",
  ArrowLeft: "previous",
  a: "accept",
  d: "dismiss",
};

/** The parts of a key event the review reads. */
export interface KeyLike {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  target: EventTarget | null;
}

/**
 * The review action a key press asks for: j or an arrow down or right
 * for the next threat, k or an arrow up or left for the one before, a to
 * accept, d to dismiss. Keys typed into a field or
 * pressed inside a form, keys pressed with a modifier, and every key
 * while a form is open do nothing, so typing or editing never accepts.
 *
 * @param event The key press.
 * @param formOpen Whether the Edit or Add form is open.
 * @returns The action, or null.
 */
export function reviewKey(event: KeyLike, formOpen = false): KeyAction | null {
  if (formOpen || event.altKey || event.ctrlKey || event.metaKey) {
    return null;
  }
  const target = event.target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    closest?: unknown;
  } | null;
  const tag = typeof target?.tagName === "string" ? target.tagName : "";
  if (
    ["INPUT", "TEXTAREA", "SELECT"].includes(tag.toUpperCase()) ||
    target?.isContentEditable === true ||
    (typeof target?.closest === "function" &&
      (target as Element).closest("form") !== null)
  ) {
    return null;
  }
  return KEYS[event.key] ?? null;
}

/** Whether a key press closes an open count badge list: Escape alone. */
export function closesList(event: KeyLike): boolean {
  return (
    event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey
  );
}

/** What a key does in the panel's list of threats in review order. */
export type OrderListKey = "next" | "previous" | "first" | "last" | "pick";

const ORDER_KEYS: Record<string, OrderListKey> = {
  ArrowDown: "next",
  ArrowUp: "previous",
  Home: "first",
  End: "last",
  Enter: "pick",
  " ": "pick",
};

/**
 * The list action a key press asks for: the arrows move, Home and End go
 * to the ends, Enter or Space picks. Keys with a modifier do nothing.
 */
export function orderListKey(event: KeyLike): OrderListKey | null {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return null;
  }
  return ORDER_KEYS[event.key] ?? null;
}

/** The review's status filter. */
export type StatusFilter =
  "active" | "draft" | "accepted" | "dismissed" | "all";

/**
 * Whether a threat passes the status filter. "active" is everything not
 * dismissed; "accepted" counts edited threats too.
 */
export function matchesStatus(
  threat: Pick<ReviewedThreat, "review">,
  filter: StatusFilter,
): boolean {
  const { status } = threat.review;
  switch (filter) {
    case "all":
      return true;
    case "active":
      return status !== "dismissed";
    case "accepted":
      return isAccepted(status);
    default:
      return status === filter;
  }
}
