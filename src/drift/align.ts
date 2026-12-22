import type { Sentence } from "../api/types";
import type { Component, Flow, SystemModel } from "../extract/model";
import { partKey } from "./diff";

/** The redraw, put in the reviewed model's terms. */
export interface Aligned {
  model: SystemModel;
  /** How many parts the redraw added from text that didn't change. */
  ignored: number;
}

/** How alike two sentences must be to count as one sentence, edited. */
const SAME_SENTENCE = 0.5;

/**
 * Pairs each new sentence of the edited page with the old sentence it was
 * edited from: the one it shares the most words with, when that is at
 * least half of them.
 *
 * @param before The reviewed page's sentences.
 * @param after The edited page's sentences.
 * @returns The old text by the new text, for edited sentences only.
 */
export function editedFrom(
  before: readonly Sentence[],
  after: readonly Sentence[],
): Map<string, string> {
  const old = new Set(before.map(({ text }) => text));
  const now = new Set(after.map(({ text }) => text));
  const gone = [...old].filter((text) => !now.has(text));
  const fresh = [...now].filter((text) => !old.has(text));
  const goneWords = gone.map(wordsOf);
  const pairs = fresh
    .flatMap((to) => {
      const words = wordsOf(to);
      return gone.map((from, i) => {
        const others = goneWords[i] ?? new Set<string>();
        return {
          from,
          to,
          score: (2 * common(words, others)) / (words.size + others.size || 1),
        };
      });
    })
    .filter(({ score }) => score >= SAME_SENTENCE)
    .sort((a, b) => b.score - a.score);
  const origin = new Map<string, string>();
  const taken = new Set<string>();
  for (const { from, to } of pairs) {
    if (!origin.has(to) && !taken.has(from)) {
      origin.set(to, from);
      taken.add(from);
    }
  }
  return origin;
}

/**
 * Puts the edited page's model in the reviewed model's terms, so that
 * comparing the two shows the edit and not how the redraw worded it.
 * Parts match by name, then by the sentences they cite; flows match by
 * their ends, then by the sentences they cite. The page text then decides:
 *
 * - A match whose sentences are all unchanged is the reviewed part or
 *   flow as it was. One with an edited sentence keeps the reviewed name,
 *   so its threats stay on it, and takes the rest from the redraw.
 * - A reviewed part or flow the redraw left out stays while every
 *   sentence it cites is still on the page.
 * - A part or flow the redraw added stays only when it cites text the
 *   reviewed page didn't have, or is an end of a flow that does.
 *
 * shortcut: a new sentence that says a part is gone doesn't remove it
 * while the sentences it cites stay, and a part the first draft missed
 * isn't added. Both show after a redraft.
 *
 * @param reviewed The reviewed model.
 * @param before The sentences it was drawn from.
 * @param redrawn The edited page's model.
 * @param after The edited page's sentences.
 * @returns The edited page's model, with ids renumbered in order.
 */
export function alignModel(
  reviewed: SystemModel,
  before: readonly Sentence[],
  redrawn: SystemModel,
  after: readonly Sentence[],
): Aligned {
  const text = pageText(before, after);
  const oldOf = matchParts(reviewed.components, redrawn.components, text);
  const matched = new Set(oldOf.values());
  const onNewFlow = new Set(
    redrawn.flows
      .filter(({ source }) => text.isNew(source))
      .flatMap(({ from, to }) => [from, to]),
  );
  const zoneOf = matchZones(reviewed, redrawn, oldOf);

  const components: Component[] = [];
  /** Where each part of either model ended up, by its id there. */
  const oldId = new Map<string, string>();
  const newId = new Map<string, string>();
  const add = (part: Component): string => {
    const id = `c${String(components.length + 1)}`;
    components.push({ ...part, id });
    return id;
  };
  for (const part of redrawn.components) {
    const old = oldOf.get(part);
    if (old === undefined) {
      if (text.isNew(part.source) || onNewFlow.has(part.id)) {
        newId.set(part.id, add(part));
      }
      continue;
    }
    const id = add(
      text.stays(old.source) && !text.isNew(part.source)
        ? { ...old, boundary: part.boundary, source: text.moved(old.source) }
        : { ...part, name: old.name },
    );
    newId.set(part.id, id);
    oldId.set(old.id, id);
  }
  for (const old of reviewed.components) {
    if (!matched.has(old) && text.stays(old.source)) {
      const boundary = zoneOf.get(old.boundary ?? "") ?? null;
      oldId.set(
        old.id,
        add({ ...old, boundary, source: text.moved(old.source) }),
      );
    }
  }

  const oldFlows = moveEnds(reviewed.flows, oldId);
  const newFlows = moveEnds(redrawn.flows, newId);
  const oldFlowOf = matchFlows(oldFlows, newFlows, text);
  const matchedFlows = new Set(oldFlowOf.values());
  const flows = [
    ...newFlows.flatMap((flow) => {
      const old = oldFlowOf.get(flow);
      if (
        text.isNew(flow.source) ||
        (old !== undefined && !text.stays(old.source))
      ) {
        return [flow];
      }
      return old === undefined
        ? []
        : [{ ...old, source: text.moved(old.source) }];
    }),
    ...oldFlows
      .filter((flow) => !matchedFlows.has(flow) && text.stays(flow.source))
      .map((flow) => ({ ...flow, source: text.moved(flow.source) })),
  ];
  const zones = new Map(components.map(({ id, boundary }) => [id, boundary]));
  return {
    model: {
      ...redrawn,
      components,
      flows: flows.map((flow, i) => ({
        ...flow,
        id: `f${String(i + 1)}`,
        crossesBoundary: zones.get(flow.from) !== zones.get(flow.to),
      })),
    },
    ignored: redrawn.components.length - newId.size,
  };
}

/** What became of the sentences a part or flow cites. */
interface PageText {
  /** Whether every sentence an old item cites is still on the page. */
  stays: (source: readonly string[]) => boolean;
  /** Whether a new item cites text the reviewed page didn't have. */
  isNew: (source: readonly string[]) => boolean;
  /** An old item's citations, as ids on the edited page. */
  moved: (source: readonly string[]) => string[];
  /** The old text an old item cites. */
  ofOld: (source: readonly string[]) => Set<string>;
  /** The old text a new item cites, with edited sentences as they were. */
  ofNew: (source: readonly string[]) => Set<string>;
  /** The words the edit took out of the sentences an old item cites. */
  wordsOut: (source: readonly string[]) => Set<string>;
  /** The words the edit put in the sentences a new item cites. */
  wordsIn: (source: readonly string[]) => Set<string>;
}

function pageText(
  before: readonly Sentence[],
  after: readonly Sentence[],
): PageText {
  const oldText = new Map(before.map(({ sid, text }) => [sid, text]));
  const newText = new Map(after.map(({ sid, text }) => [sid, text]));
  const wasOnPage = new Set(oldText.values());
  // Reversed, so a sentence that is on the page twice gives its first id.
  const sidOf = new Map(
    [...after].reverse().map(({ sid, text }) => [text, sid]),
  );
  const origin = editedFrom(before, after);
  const editedTo = new Map([...origin].map(([to, from]) => [from, to]));
  const cited = (
    source: readonly string[],
    textOf: ReadonlyMap<string, string>,
  ): string[] =>
    source.flatMap((sid) => {
      const text = textOf.get(sid);
      return text === undefined ? [] : [text];
    });
  const without = (texts: string[], others: string[]): Set<string> => {
    const left = wordsOf(others.join(" "));
    return new Set(
      [...wordsOf(texts.join(" "))].filter((word) => !left.has(word)),
    );
  };
  return {
    stays: (source): boolean => {
      const texts = cited(source, oldText);
      return texts.length > 0 && texts.every((text) => sidOf.has(text));
    },
    isNew: (source) =>
      cited(source, newText).some((text) => !wasOnPage.has(text)),
    moved: (source) => [
      ...new Set(
        cited(source, oldText).flatMap((text) => sidOf.get(text) ?? []),
      ),
    ],
    ofOld: (source) => new Set(cited(source, oldText)),
    ofNew: (source) =>
      new Set(cited(source, newText).map((text) => origin.get(text) ?? text)),
    wordsOut: (source): Set<string> => {
      const texts = cited(source, oldText);
      return without(
        texts,
        texts.map((text) =>
          sidOf.has(text) ? text : (editedTo.get(text) ?? ""),
        ),
      );
    },
    wordsIn: (source): Set<string> => {
      const texts = cited(source, newText);
      return without(
        texts,
        texts.map((text) =>
          wasOnPage.has(text) ? text : (origin.get(text) ?? ""),
        ),
      );
    },
  };
}

/**
 * Pairs the redraw's parts with the reviewed ones: by name, then by name
 * without brackets, punctuation and plurals, then by a sentence both
 * cite. Parts matched by a sentence must have the same type, since one
 * sentence often names several parts, and either share most of their
 * names' words or have names the edit didn't put in or take out: "Okta"
 * edited to "Entra ID" is a new part, not the old one renamed.
 *
 * @returns The reviewed part by the redraw's part.
 */
function matchParts(
  olds: readonly Component[],
  news: readonly Component[],
  text: PageText,
): Map<Component, Component> {
  const oldOf = new Map<Component, Component>();
  const left = (): Component[] => {
    const taken = new Set(oldOf.values());
    return olds.filter((old) => !taken.has(old));
  };
  for (const same of [sameName, sameLooseName]) {
    const olderParts = left();
    const newer = news.filter((part) => !oldOf.has(part));
    for (const part of newer) {
      const [old, ...more] = olderParts.filter((one) => same(one, part));
      // Two parts with one loose name can't be told apart by it.
      if (
        old !== undefined &&
        more.length === 0 &&
        newer.filter((one) => same(old, one)).length === 1
      ) {
        oldOf.set(part, old);
      }
    }
  }
  const pairs = left().flatMap((old) => {
    const oldWords = wordsOf(old.name);
    const oldCites = text.ofOld(old.source);
    const out = text.wordsOut(old.source);
    return news
      .filter((part) => !oldOf.has(part) && part.kind === old.kind)
      .flatMap((part) => {
        const words = wordsOf(part.name);
        const cites = common(oldCites, text.ofNew(part.source));
        const alike =
          common(oldWords, words) / (Math.min(oldWords.size, words.size) || 1);
        const renamedByEdit =
          common(oldWords, out) > 0 ||
          common(words, text.wordsIn(part.source)) > 0;
        return cites > 0 && (alike > 0.5 || !renamedByEdit)
          ? [{ old, part, alike, cites }]
          : [];
      });
  });
  pairs.sort((a, b) => b.alike - a.alike || b.cites - a.cites);
  const taken = new Set<Component>();
  for (const { old, part } of pairs) {
    if (!oldOf.has(part) && !taken.has(old)) {
      oldOf.set(part, old);
      taken.add(old);
    }
  }
  return oldOf;
}

/**
 * The redraw's boundary for each reviewed one: the one with its name, or
 * the one a part they share now sits in.
 */
function matchZones(
  reviewed: SystemModel,
  redrawn: SystemModel,
  oldOf: ReadonlyMap<Component, Component>,
): Map<string, string> {
  const byName = new Map(
    redrawn.boundaries.map(({ id, name }) => [looseKey(name), id]),
  );
  const zoneOf = new Map<string, string>();
  for (const { id, name } of reviewed.boundaries) {
    const zone = byName.get(looseKey(name));
    if (zone !== undefined) {
      zoneOf.set(id, zone);
    }
  }
  for (const [part, old] of oldOf) {
    if (
      old.boundary !== null &&
      part.boundary !== null &&
      !zoneOf.has(old.boundary)
    ) {
      zoneOf.set(old.boundary, part.boundary);
    }
  }
  return zoneOf;
}

/** The flows with their ends' new ids; one that lost an end is left out. */
function moveEnds(
  flows: readonly Flow[],
  idOf: ReadonlyMap<string, string>,
): Flow[] {
  return flows.flatMap((flow) => {
    const from = idOf.get(flow.from);
    const to = idOf.get(flow.to);
    return from === undefined || to === undefined
      ? []
      : [{ ...flow, from, to }];
  });
}

/**
 * Pairs the redraw's flows with the reviewed ones between the same two
 * parts, the ones that share data or a sentence first. A flow from new
 * text doesn't take the place of one whose sentences all stay.
 *
 * @returns The reviewed flow by the redraw's flow.
 */
function matchFlows(
  olds: readonly Flow[],
  news: readonly Flow[],
  text: PageText,
): Map<Flow, Flow> {
  const pairs = olds.flatMap((old) =>
    news
      .filter(({ from, to }) => from === old.from && to === old.to)
      .map((flow) => ({
        old,
        flow,
        cites: common(text.ofOld(old.source), text.ofNew(flow.source)),
        sameData: Number(partKey(old.data) === partKey(flow.data)),
      }))
      .filter(
        ({ old, flow, cites }) =>
          cites > 0 || !text.stays(old.source) || !text.isNew(flow.source),
      ),
  );
  pairs.sort((a, b) => b.cites - a.cites || b.sameData - a.sameData);
  const oldOf = new Map<Flow, Flow>();
  const taken = new Set<Flow>();
  for (const { old, flow } of pairs) {
    if (!oldOf.has(flow) && !taken.has(old)) {
      oldOf.set(flow, old);
      taken.add(old);
    }
  }
  return oldOf;
}

/** Words that don't tell two names or sentences apart. */
const FILLER = new Set(["the", "a", "an", "of", "for", "our", "its"]);

/** A text's words: lower case, without filler words and plural endings. */
function wordList(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "" && !FILLER.has(word))
    .map((word) =>
      word.length > 3 && !/(ss|us|is)$/.test(word)
        ? word.replace(/ies$/, "y").replace(/s$/, "")
        : word,
    );
}

function wordsOf(text: string): Set<string> {
  return new Set(wordList(text));
}

const BRACKETS = /\([^)]*\)/g;

/** A name without what stands in brackets, punctuation and plurals. */
function looseKey(name: string): string {
  return wordList(name.replace(BRACKETS, " ")).join(" ") || partKey(name);
}

type Named = Pick<Component, "name">;

function sameName(a: Named, b: Named): boolean {
  return partKey(a.name) === partKey(b.name);
}

/** The same name but for brackets on one of them, punctuation or plurals. */
function sameLooseName(a: Named, b: Named): boolean {
  const bracketed = [a, b].every(({ name }) => name.search(BRACKETS) !== -1);
  return bracketed
    ? wordList(a.name).join(" ") === wordList(b.name).join(" ")
    : looseKey(a.name) === looseKey(b.name);
}

function common(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  return [...a].filter((item) => b.has(item)).length;
}
