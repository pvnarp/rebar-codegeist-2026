import { MAX_PARTS } from "../../prompts/extract-v1";
import type { Sentence } from "../api/types";
import type {
  Assumption,
  Boundary,
  Component,
  ComponentKind,
  Flow,
  SystemModel,
} from "../extract/model";
import { line, unsafeAiText, words } from "./ai-threats";

const KINDS: readonly ComponentKind[] = ["external", "process", "store"];

const MAX_NAME = 80;
const MAX_DATA = 120;
const MAX_TEXT = 240;
const MAX_SOURCES = 5;
const MAX_BOUNDARIES = 8;
const MAX_FLOWS = 30;
const MAX_ASSUMPTIONS = 10;

/** The result of checking an extraction's output. */
export interface Extracted {
  model: SystemModel;
  /** How many listed items failed a check or repeated another. */
  dropped: number;
  /**
   * True when more parts than the cap passed the checks. The page then
   * likely covers several systems, so the model is left empty.
   */
  tooMany: boolean;
}

type Raw = Record<string, unknown>;

/**
 * Checks the system model an extraction returned. An item is dropped when
 * a field is missing or the wrong shape, when it cites a sentence the page
 * doesn't have, or when its text has a link, an issue key its sentences
 * don't contain, or a note to a reviewer or an AI. A part is also dropped
 * when its name shares no word with its sentences; a boundary isn't, since
 * a page often only implies one. Parts and boundaries with the same name
 * are merged.
 * A flow is dropped when either end isn't a kept part, when both ends are
 * the same part, or when it repeats another flow. A part placed in a
 * boundary the answer doesn't define is kept, outside any boundary.
 * Whether a flow crosses a boundary is computed here, never taken from
 * the model. Ids are renumbered in order: `b1`, `c1`, `f1`.
 *
 * @param output The tool call arguments, not yet checked.
 * @param sentences The page's numbered sentences.
 * @param maxParts Most parts the model may have.
 * @returns The model that passed, how many items were dropped, and
 *   whether the page has too many parts to draw.
 * @throws TypeError when the output isn't an object with components and
 *   flows lists, so the caller can ask the model once more.
 */
export function validateSystemModel(
  output: unknown,
  sentences: readonly Sentence[],
  maxParts: number = MAX_PARTS,
): Extracted {
  const raw = (
    typeof output === "object" && output !== null ? output : {}
  ) as Raw;
  if (!Array.isArray(raw.components) || !Array.isArray(raw.flows)) {
    throw new TypeError("The output has no components and flows lists.");
  }
  const rawBoundaries = Array.isArray(raw.boundaries) ? raw.boundaries : [];
  const rawAssumptions = Array.isArray(raw.assumptions) ? raw.assumptions : [];
  const known = new Map(sentences.map(({ sid, text }) => [sid, text]));
  const listed =
    rawBoundaries.length +
    raw.components.length +
    raw.flows.length +
    rawAssumptions.length;

  const boundaryIds = new Map<string, string>();
  const boundaries = merge<Boundary>(
    rawBoundaries,
    known,
    "b",
    false,
    boundaryIds,
    () => ({}),
  ).slice(0, MAX_BOUNDARIES);
  const keptBoundaries = new Set(boundaries.map(({ id }) => id));

  const componentIds = new Map<string, string>();
  const components = merge<Component>(
    raw.components,
    known,
    "c",
    true,
    componentIds,
    (item) => {
      const kind = KINDS.find((candidate) => candidate === item.kind);
      if (kind === undefined) {
        return null;
      }
      const inside =
        typeof item.boundary === "string"
          ? boundaryIds.get(item.boundary)
          : undefined;
      return {
        kind,
        boundary:
          inside !== undefined && keptBoundaries.has(inside) ? inside : null,
      };
    },
  );
  if (components.length > maxParts) {
    return {
      model: { components: [], flows: [], boundaries: [], assumptions: [] },
      dropped: 0,
      tooMany: true,
    };
  }

  const zoneOf = new Map(components.map(({ id, boundary }) => [id, boundary]));
  const seenFlows = new Set<string>();
  const flows: Flow[] = [];
  for (const item of raw.flows) {
    const flow = toFlow(item, known, componentIds);
    if (flow === null || flows.length >= MAX_FLOWS) {
      continue;
    }
    const key = `${flow.from}\n${flow.to}\n${flow.data.toLowerCase()}`;
    if (seenFlows.has(key)) {
      continue;
    }
    seenFlows.add(key);
    flows.push({
      ...flow,
      id: `f${String(flows.length + 1)}`,
      crossesBoundary: zoneOf.get(flow.from) !== zoneOf.get(flow.to),
    });
  }

  const seenAssumptions = new Set<string>();
  const assumptions: Assumption[] = [];
  for (const item of rawAssumptions) {
    const fields = asRaw(item);
    const text = line(fields?.text, MAX_TEXT);
    const source = sources(fields?.source, known);
    if (
      text === null ||
      source === null ||
      unsafeAiText(text, citedText(source, known)) ||
      seenAssumptions.has(text.toLowerCase()) ||
      assumptions.length >= MAX_ASSUMPTIONS
    ) {
      continue;
    }
    seenAssumptions.add(text.toLowerCase());
    assumptions.push({ text, source });
  }

  const model = { components, flows, boundaries, assumptions };
  const kept =
    boundaries.length + components.length + flows.length + assumptions.length;
  return { model, dropped: listed - kept, tooMany: false };
}

/**
 * Checks named items (parts or boundaries), merges the ones with the same
 * name, and renumbers them. When `tied`, a name must share a word with
 * its cited sentences. Each answer id is mapped to its kept id, so
 * references to a merged item still resolve.
 */
function merge<T extends { id: string; name: string; source: string[] }>(
  items: readonly unknown[],
  known: ReadonlyMap<string, string>,
  prefix: string,
  tied: boolean,
  ids: Map<string, string>,
  extra: (item: Raw) => Omit<T, "id" | "name" | "source"> | null,
): T[] {
  const byName = new Map<string, T>();
  const kept: T[] = [];
  for (const item of items) {
    const fields = asRaw(item);
    const answerId = typeof fields?.id === "string" ? fields.id : null;
    const name = line(fields?.name, MAX_NAME);
    const source = sources(fields?.source, known);
    const rest = fields === null ? null : extra(fields);
    if (
      answerId === null ||
      ids.has(answerId) ||
      name === null ||
      source === null ||
      rest === null
    ) {
      continue;
    }
    const cited = citedText(source, known);
    if (unsafeAiText(name, cited) || (tied && !sharesNameWord(name, cited))) {
      continue;
    }
    const same = byName.get(name.toLowerCase());
    if (same !== undefined) {
      same.source = [...new Set([...same.source, ...source])].slice(
        0,
        MAX_SOURCES,
      );
      ids.set(answerId, same.id);
      continue;
    }
    const entry = {
      ...rest,
      id: `${prefix}${String(kept.length + 1)}`,
      name,
      source,
    } as T;
    byName.set(name.toLowerCase(), entry);
    ids.set(answerId, entry.id);
    kept.push(entry);
  }
  return kept;
}

/** Three-letter words too common to tie a part's name to a sentence. */
const SHORT_STOPWORDS = new Set(
  "the and for are but not can its our has had any all one two new use via per out who how may own was you get set off too yet nor let did".split(
    " ",
  ),
);

/**
 * True when a part's name shares a word with its cited sentences. Unlike
 * `words()`, which the threat check uses, this also counts three-letter
 * words and two-letter all-caps tokens ("Pod", "VPN", "IdP", "UI"), and
 * matches -s, -es and -ies plurals ("addresses" ties "Address book").
 */
function sharesNameWord(name: string, cited: string): boolean {
  const citedForms = new Set([...nameTokens(cited)].flatMap(forms));
  return [...nameTokens(name)].some((token) =>
    forms(token).some((form) => citedForms.has(form)),
  );
}

/** Lower-cased content tokens of a text, for the name check only. */
function nameTokens(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const raw of text.match(/[A-Za-z0-9]+/g) ?? []) {
    const token = raw.toLowerCase();
    const keep =
      token.length >= 4
        ? words(token).size > 0
        : token.length === 3
          ? !SHORT_STOPWORDS.has(token)
          : /^[A-Z0-9]{2}$/.test(raw) && /[A-Z]/.test(raw);
    if (keep) tokens.add(token);
  }
  return tokens;
}

/** A token and its singular guesses: "policies" gives "policy", "addresses" gives "address". */
function forms(token: string): string[] {
  const out = [token];
  if (token.length > 3 && token.endsWith("s")) {
    out.push(token.slice(0, -1));
    if (token.endsWith("es")) out.push(token.slice(0, -2));
    if (token.endsWith("ies")) out.push(`${token.slice(0, -3)}y`);
  }
  return out.filter((form, index) => index === 0 || form.length >= 3);
}

function toFlow(
  item: unknown,
  known: ReadonlyMap<string, string>,
  componentIds: ReadonlyMap<string, string>,
): Omit<Flow, "id" | "crossesBoundary"> | null {
  const fields = asRaw(item);
  const from =
    typeof fields?.from === "string" ? componentIds.get(fields.from) : null;
  const to =
    typeof fields?.to === "string" ? componentIds.get(fields.to) : null;
  const data = line(fields?.data, MAX_DATA);
  const source = sources(fields?.source, known);
  if (
    from === undefined ||
    from === null ||
    to === undefined ||
    to === null ||
    from === to ||
    data === null ||
    source === null ||
    unsafeAiText(data, citedText(source, known))
  ) {
    return null;
  }
  return { from, to, data, source };
}

function asRaw(item: unknown): Raw | null {
  return typeof item === "object" && item !== null ? (item as Raw) : null;
}

/** The text of the cited sentences, joined. */
function citedText(
  source: readonly string[],
  known: ReadonlyMap<string, string>,
): string {
  return source.map((sid) => known.get(sid) ?? "").join(" ");
}

/** The cited sentence ids, or null when any is unknown or none is given. */
function sources(
  value: unknown,
  known: ReadonlyMap<string, string>,
): string[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }
  const unique = [...new Set(value)];
  if (!unique.every((sid) => typeof sid === "string" && known.has(sid))) {
    return null;
  }
  return (unique as string[]).slice(0, MAX_SOURCES);
}
