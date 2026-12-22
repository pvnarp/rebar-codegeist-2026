import { announce } from "../live/page-channel";
import { withZone } from "./dates";
import { STATUS_AFTER, saveReview } from "../store/reviews";
import {
  DISMISS_REASONS,
  type DismissReason,
  type MacroResponse,
  type ReviewRequest,
} from "./types";
import {
  EDIT_ONLY,
  stateOf,
  withPage,
  type ContentContext,
} from "./macro-context";

/** Threat ids are rule ids: lower-case words joined by hyphens. */
export const THREAT_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_THREAT_ID = 64;
/** A body hash is a SHA-256 in hex. */
const BODY_HASH = /^[0-9a-f]{64}$/;

const BAD_REQUEST = "Rebar didn't understand that review. Reload the page.";
const NO_THREAT =
  "That threat is no longer on this page. Reload to see the latest draft.";
const CHANGED =
  "That threat's text changed since you loaded it. Reload to read the new text, then review it again.";

/**
 * Records a decision on one threat of the page the macro sits on, and
 * tells the page's other open macros so a second reviewer sees it.
 *
 * @param context The Forge resolver context.
 * @param payload The request from the macro, not yet checked.
 * @param now The time of the decision.
 * @returns The updated draft, or a message to show.
 */
export function reviewThreat(
  context: ContentContext,
  payload: unknown,
  now: Date = new Date(),
): Promise<MacroResponse> {
  const request = parseReviewRequest(payload);
  if (request === null) {
    return Promise.resolve({ ok: false, message: BAD_REQUEST });
  }
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const saved = await saveReview(call.id, request, call.accountId, now);
    if (saved !== "saved") {
      return { ok: false, message: saved === "missing" ? NO_THREAT : CHANGED };
    }
    const [state] = await Promise.all([
      stateOf(call),
      announce(call.id, {
        kind: "review",
        threatId: request.threatId,
        status: STATUS_AFTER[request.decision],
      }),
    ]);
    return state;
  });
}

/**
 * Checks a review request from the macro.
 *
 * @param payload The request as received.
 * @returns The request, or null when it isn't a valid one.
 */
export function parseReviewRequest(payload: unknown): ReviewRequest | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const { threatId, decision, reason, bodyHash } = payload as Record<
    string,
    unknown
  >;
  if (!isThreatId(threatId)) {
    return null;
  }
  if (
    decision === "accept" &&
    typeof bodyHash === "string" &&
    BODY_HASH.test(bodyHash)
  ) {
    // The accepter's zone, so every reader sees the same accepted day.
    return withZone(
      { threatId, decision: "accept" as const, bodyHash },
      payload,
    );
  }
  if (decision === "reopen") {
    return { threatId, decision };
  }
  if (decision === "dismiss" && isDismissReason(reason)) {
    return withZone(
      { threatId, decision: "dismiss" as const, reason },
      payload,
    );
  }
  return null;
}

/**
 * Checks a threat id from the macro.
 *
 * @param value The id as received.
 * @returns Whether it is a well-formed threat id.
 */
export function isThreatId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_THREAT_ID &&
    THREAT_ID.test(value)
  );
}

function isDismissReason(value: unknown): value is DismissReason {
  return (DISMISS_REASONS as readonly unknown[]).includes(value);
}
