import type {
  PageBlock,
  ReviewedThreat,
  Sentence,
  SentenceSection,
} from "../../../src/api/types";
import { sourceSentences } from "./source";
import { WORST_FIRST } from "./summary";

/** One row of the review's page area. */
export interface PageRow {
  kind: PageBlock["kind"];
  /** A heading's text. */
  text?: string;
  level?: number;
  /** The sentence ids in the row, in order. */
  sids: string[];
  /** In the fallback, the section the sentence is under, as a small label. */
  label?: string;
}

/** A sentence id's place on the page: s12 is 12. */
export function sidNumber(sid: string): number {
  const match = /^s(\d+)$/.exec(sid);
  return match === null ? Number.POSITIVE_INFINITY : Number(match[1]);
}

/**
 * The rows of the page area: the page's own blocks when the block model
 * worked, else one row per sentence labelled with its section.
 *
 * @param blocks The page's blocks, or null when the model failed.
 * @param sentences The saved sentences of the draft.
 * @param sections The page's sections by sentence id; may be empty.
 * @returns The rows, in page order.
 */
export function pageRows(
  blocks: readonly PageBlock[] | null,
  sentences: readonly Sentence[],
  sections: readonly SentenceSection[],
): PageRow[] {
  const known = new Set(sentences.map(({ sid }) => sid));
  if (
    blocks !== null &&
    blocks.length > 0 &&
    blocks.every(({ sids }) => sids.every((sid) => known.has(sid)))
  ) {
    return blocks.map((block) => ({ ...block, sids: [...block.sids] }));
  }
  return sentences.map(({ sid }) => {
    const at = sidNumber(sid);
    const section = sections.find(
      ({ from, to }) => sidNumber(from) <= at && at <= sidNumber(to),
    );
    return section?.heading == null
      ? { kind: "paragraph", sids: [sid] }
      : { kind: "paragraph", sids: [sid], label: section.heading };
  });
}

/** The section a sentence is under, for "s12 in <section>". */
export function sectionOf(
  sid: string,
  sections: readonly SentenceSection[],
): string | null {
  const at = sidNumber(sid);
  return (
    sections.find(
      ({ from, to }) => sidNumber(from) <= at && at <= sidNumber(to),
    )?.heading ?? null
  );
}

/**
 * Where each threat sits on the page: the first of its sentences that is
 * still there as quoted. A threat whose sentences all left has none.
 *
 * @param threats The threats.
 * @param sentences The saved sentences.
 * @returns Each placed threat's sentence id, by threat id.
 */
export function anchors(
  threats: readonly Pick<ReviewedThreat, "id" | "source" | "quotes">[],
  sentences: readonly Sentence[],
): Map<string, string> {
  const found = new Map<string, string>();
  for (const threat of threats) {
    const sids = [...sourceSentences(threat, sentences)].sort(
      (a, b) => sidNumber(a) - sidNumber(b),
    );
    const first = sids[0];
    if (first !== undefined) {
      found.set(threat.id, first);
    }
  }
  return found;
}

/**
 * The threats in page order: by their sentence, worst first within one
 * sentence, and those no longer on the page last. The review steps
 * through them in this order ("1 of 17" is the first the page raises).
 *
 * @param threats The threats.
 * @param anchorOf Each threat's sentence, from anchors().
 * @returns The threats, in page order.
 */
export function pageOrder<T extends Pick<ReviewedThreat, "id" | "severity">>(
  threats: readonly T[],
  anchorOf: ReadonlyMap<string, string>,
): T[] {
  const rank = (threat: T): number => {
    const sid = anchorOf.get(threat.id);
    return sid === undefined ? Number.POSITIVE_INFINITY : sidNumber(sid);
  };
  return threats
    .map((threat, index) => ({ threat, index }))
    .sort(
      (a, b) =>
        rank(a.threat) - rank(b.threat) ||
        WORST_FIRST.indexOf(a.threat.severity) -
          WORST_FIRST.indexOf(b.threat.severity) ||
        a.index - b.index,
    )
    .map(({ threat }) => threat);
}

/**
 * The pins of each row: the threats whose sentence is in it, in order.
 *
 * @param rows The page rows.
 * @param order The threats shown, in page order.
 * @param anchorOf Each threat's sentence.
 * @returns The threat ids of each row, by row index.
 */
export function pinsByRow(
  rows: readonly PageRow[],
  order: readonly Pick<ReviewedThreat, "id">[],
  anchorOf: ReadonlyMap<string, string>,
): string[][] {
  const rowOf = new Map<string, number>();
  rows.forEach(({ sids }, index) => {
    for (const sid of sids) {
      rowOf.set(sid, index);
    }
  });
  const pins = rows.map((): string[] => []);
  for (const { id } of order) {
    const sid = anchorOf.get(id);
    const row = sid === undefined ? undefined : rowOf.get(sid);
    if (row !== undefined) {
      pins[row]?.push(id);
    }
  }
  return pins;
}

/**
 * The threat one step from the picked one, in page order, stopping at
 * either end. With none picked, the first (or last, going back).
 *
 * @param order The threats shown, in page order.
 * @param pickedId The picked threat's id, if any.
 * @param by 1 for next, -1 for previous.
 * @returns The id to pick, or null when there are no threats.
 */
export function stepThreat(
  order: readonly Pick<ReviewedThreat, "id">[],
  pickedId: string | null,
  by: 1 | -1,
): string | null {
  if (order.length === 0) {
    return null;
  }
  const at = order.findIndex(({ id }) => id === pickedId);
  if (at === -1) {
    return (by === 1 ? order[0] : order.at(-1))?.id ?? null;
  }
  return order[Math.min(order.length - 1, Math.max(0, at + by))]?.id ?? null;
}

/** "11 of 17", in page order, or "" when the threat isn't shown. */
export function positionText(
  order: readonly Pick<ReviewedThreat, "id">[],
  pickedId: string | null,
): string {
  const at = order.findIndex(({ id }) => id === pickedId);
  return at === -1 ? "" : `${String(at + 1)} of ${String(order.length)}`;
}

/** The top bar's Create button: its words, and whether it can be used. */
export function createButton(waiting: number): {
  label: string;
  disabled: boolean;
} {
  return {
    label: `Create ${String(waiting)} ${waiting === 1 ? "story" : "stories"}`,
    disabled: waiting <= 0,
  };
}

/** The page URL query parameter that opens the review at a threat. */
export const THREAT_PARAM = "rebarThreat";

/** The shape of a saved threat id: a rule id, ai-3, person-2 and so on. */
const THREAT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/**
 * The threat a deep link asks for, checked: a well-formed id of a threat
 * that is on this page. Anything else is ignored.
 *
 * @param value The raw value, from a URL or a stored request.
 * @param threats The page's threats.
 * @returns The threat id, or null.
 */
export function linkedThreat(
  value: unknown,
  threats: readonly Pick<ReviewedThreat, "id">[],
): string | null {
  if (typeof value !== "string" || !THREAT_ID.test(value)) {
    return null;
  }
  return threats.some(({ id }) => id === value) ? value : null;
}

/**
 * The design page's address with the threat to open, for the Jira
 * panel's link. An address that doesn't parse is returned as it was.
 *
 * @param pageUrl The page's address.
 * @param threatId The threat's id.
 * @returns The address with the parameter set.
 */
export function threatLink(pageUrl: string, threatId: string): string {
  try {
    const url = new URL(pageUrl);
    url.searchParams.set(THREAT_PARAM, threatId);
    return url.toString();
  } catch {
    return pageUrl;
  }
}
