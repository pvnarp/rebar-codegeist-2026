import { randomUUID } from "node:crypto";
import { severityOf } from "../draft/severity";
import { announce } from "../live/page-channel";
import { withZone } from "./dates";
import { loadDraft as loadSaved, loadSentences } from "../store/drafts";
import { saveAddedThreat, saveEdit, type EditResult } from "../store/reviews";
import { line } from "../validate/ai-threats";
import {
  EDIT_ONLY,
  stateOf,
  withPage,
  type ContentContext,
} from "./macro-context";
import { isThreatId } from "./review-threat";
import type {
  AddThreatRequest,
  EditRequest,
  Level,
  MacroResponse,
  Stride,
  Threat,
  ThreatText,
} from "./types";

/** Limits on what a person types, the same as on the AI pass's threats. */
const MAX_PART = 80;
const MAX_TITLE = 120;
const MAX_LINE = 240;
const MAX_STEPS = 5;
const MAX_CRITERIA = 4;
const MAX_SOURCES = 3;
const SENTENCE_ID = /^s[1-9]\d{0,5}$/;

const STRIDE: readonly Stride[] = ["S", "T", "R", "I", "D", "E"];
const LEVELS: readonly Level[] = ["low", "medium", "high"];

const BAD_EDIT =
  "Rebar couldn't save that. Fill in the title, at least one attack step, the fix and at least one acceptance criterion, within their limits.";
const BAD_ADD =
  "Rebar couldn't add that threat. Fill in every field, pick the sentence it comes from, and keep each field within its limits.";
const NO_DRAFT = "Draft the threat model first, then add threats to it.";
const NO_SENTENCE =
  "That sentence is no longer in the page text Rebar read. Redraft open threats, then add the threat.";
const EDIT_REFUSED: Record<Exclude<EditResult, "saved">, string> = {
  missing:
    "That threat is no longer on this page. Reload to see the latest draft.",
  dismissed: "Reopen this threat before you edit it.",
  has_story:
    "This threat already has a Jira story. Change the story in Jira instead.",
};

/** Why an added threat's likelihood and impact have no reason of their own. */
const SET_BY_PERSON = "Set by the reviewer who added this threat.";

/**
 * Saves a person's new text for one threat as edited, and tells the
 * page's other open macros.
 *
 * @param context The Forge resolver context.
 * @param payload The request from the macro, not yet checked.
 * @param now The time of the edit.
 * @returns The updated draft, or a message to show.
 */
export function editThreat(
  context: ContentContext,
  payload: unknown,
  now: Date = new Date(),
): Promise<MacroResponse> {
  const request = parseEditRequest(payload);
  if (request === null) {
    return Promise.resolve({ ok: false, message: BAD_EDIT });
  }
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const result = await saveEdit(call.id, request, call.accountId, now);
    if (result !== "saved") {
      return { ok: false, message: EDIT_REFUSED[result] };
    }
    const [state] = await Promise.all([
      stateOf(call),
      announce(call.id, {
        kind: "review",
        threatId: request.threatId,
        status: "edited",
      }),
    ]);
    return state;
  });
}

/**
 * Adds a threat a person found, with origin person. It must cite at least
 * one sentence of the page text the latest draft read, since every card
 * shows its quote.
 *
 * @param context The Forge resolver context.
 * @param payload The request from the macro, not yet checked.
 * @param now The time it was added.
 * @returns The updated draft, or a message to show.
 */
export function addThreat(
  context: ContentContext,
  payload: unknown,
  now: Date = new Date(),
): Promise<MacroResponse> {
  const request = parseAddRequest(payload);
  if (request === null) {
    return Promise.resolve({ ok: false, message: BAD_ADD });
  }
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const draft = await loadSaved(call.id);
    if (draft === null) {
      return { ok: false, message: NO_DRAFT };
    }
    const textOf = new Map(
      (await loadSentences(call.id)).map(({ sid, text }) => [sid, text]),
    );
    const quotes = request.source.map((sid) => textOf.get(sid));
    if (quotes.some((quote) => quote === undefined)) {
      return { ok: false, message: NO_SENTENCE };
    }
    const threat: Threat = {
      id: `person-${randomUUID().replace(/-/g, "").slice(0, 12)}`,
      part: request.part,
      stride: request.stride,
      title: request.title,
      attackStory: request.attackStory,
      likelihood: { level: request.likelihood, why: SET_BY_PERSON },
      impact: { level: request.impact, why: SET_BY_PERSON },
      severity: severityOf(request.likelihood, request.impact),
      source: request.source,
      mitigation: request.mitigation,
      acceptanceCriteria: request.acceptanceCriteria,
      origin: "person",
    };
    await saveAddedThreat(
      call.id,
      threat,
      quotes as string[],
      draft.pageVersion,
      call.accountId,
      now,
      request.timeZone ?? null,
    );
    const [state] = await Promise.all([
      stateOf(call),
      announce(call.id, {
        kind: "review",
        threatId: threat.id,
        status: "accepted",
      }),
    ]);
    return state;
  });
}

/**
 * Checks an edit request from the macro.
 *
 * @param payload The request as received.
 * @returns The request with its text cleaned, or null when it isn't valid.
 */
export function parseEditRequest(payload: unknown): EditRequest | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const raw = payload as Record<string, unknown>;
  // The threat id follows the same rule as a review's.
  const text = parseText(raw);
  return !isThreatId(raw.threatId) || text === null
    ? null
    : withZone({ threatId: raw.threatId, ...text }, payload);
}

/**
 * Checks a request to add a threat. The sentence ids are checked against
 * the page later, once the page is known.
 *
 * @param payload The request as received.
 * @returns The request with its text cleaned, or null when it isn't valid.
 */
export function parseAddRequest(payload: unknown): AddThreatRequest | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const raw = payload as Record<string, unknown>;
  const text = parseText(raw);
  const part = field(raw.part, MAX_PART);
  const stride = STRIDE.find((letter) => letter === raw.stride);
  const likelihood = LEVELS.find((level) => level === raw.likelihood);
  const impact = LEVELS.find((level) => level === raw.impact);
  const source = sentenceIds(raw.source);
  if (
    text === null ||
    part === null ||
    stride === undefined ||
    likelihood === undefined ||
    impact === undefined ||
    source === null
  ) {
    return null;
  }
  return withZone(
    { part, stride, likelihood, impact, source, ...text },
    payload,
  );
}

function parseText(raw: Record<string, unknown>): ThreatText | null {
  const title = field(raw.title, MAX_TITLE);
  const mitigation = field(raw.mitigation, MAX_LINE);
  const attackStory = fields(raw.attackStory, MAX_STEPS);
  const acceptanceCriteria = fields(raw.acceptanceCriteria, MAX_CRITERIA);
  if (
    title === null ||
    mitigation === null ||
    attackStory === null ||
    acceptanceCriteria === null
  ) {
    return null;
  }
  return { title, attackStory, mitigation, acceptanceCriteria };
}

/** One line of text, refused when empty or too long rather than cut. */
function field(value: unknown, max: number): string | null {
  const text = line(value, Number.MAX_SAFE_INTEGER);
  return text === null || text.length > max ? null : text;
}

/** One to `max` lines, each checked like a field; blank lines dropped. */
function fields(value: unknown, max: number): string[] | null {
  if (!Array.isArray(value) || value.length > max * 2) {
    return null;
  }
  const kept: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") {
      return null;
    }
    if (entry.trim() === "") {
      continue;
    }
    const text = field(entry, MAX_LINE);
    if (text === null) {
      return null;
    }
    kept.push(text);
  }
  return kept.length === 0 || kept.length > max ? null : kept;
}

function sentenceIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }
  const unique = [...new Set(value)];
  if (
    unique.length > MAX_SOURCES ||
    !unique.every((sid) => typeof sid === "string" && SENTENCE_ID.test(sid))
  ) {
    return null;
  }
  return unique as string[];
}
