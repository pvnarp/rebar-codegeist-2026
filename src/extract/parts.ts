import type { Stride, Threat } from "../api/types";
import type { Component, SystemModel } from "./model";

/** STRIDE per element: the letters each kind of part is asked. */
const LETTERS: Record<Component["kind"], readonly Stride[]> = {
  external: ["S", "R"],
  process: ["S", "T", "R", "I", "D", "E"],
  store: ["T", "I", "D"],
};

/**
 * shortcut: a store counts as an audit log when its name says so. Ask the
 * extraction for it as a field if real pages name their logs otherwise.
 */
const AUDIT_LOG = /\b(audit|log|logs|ledger)\b/i;

/** A part as the per-part draft sees it. */
export interface DraftPart {
  id: string;
  name: string;
  kind: Component["kind"];
  /** The STRIDE letters this part may be asked. */
  letters: Stride[];
  /** The sentences about it: its own, and those of the flows it is on. */
  source: string[];
}

/**
 * The STRIDE letters a part may be asked, from the element table in
 * docs/architecture.md. A data store is asked R only when it is an
 * audit log.
 *
 * @param part The part.
 * @returns Its letters, in STRIDE order.
 */
export function allowedLetters(
  part: Pick<Component, "kind" | "name">,
): Stride[] {
  if (part.kind === "store" && AUDIT_LOG.test(part.name)) {
    return ["T", "R", "I", "D"];
  }
  return [...LETTERS[part.kind]];
}

/**
 * The parts of a model with their letters and the sentences about each:
 * the ones the part cites, then the ones its flows cite.
 *
 * @param model The checked system model.
 * @returns One entry per part, in model order.
 */
export function draftParts(model: SystemModel): DraftPart[] {
  return model.components.map((part) => {
    const flowSources = model.flows
      .filter(({ from, to }) => from === part.id || to === part.id)
      .flatMap(({ source }) => source);
    return {
      id: part.id,
      name: part.name,
      kind: part.kind,
      letters: allowedLetters(part),
      source: [...new Set([...part.source, ...flowSources])],
    };
  });
}

/**
 * Ties threats to the parts of a model by name, so each one pins to its
 * box. The threat's cited sentences are tried in order; the first that
 * is about a part whose letters allow the threat decides, preferring a
 * part that cites the sentence itself over one whose flow does, then the
 * first in model order. A threat no part fits keeps its own part.
 *
 * shortcut: rule-pack threats cite sentences in page order, so the first
 * cited sentence is not always the main one. Let each rule name the kind
 * of part it is about if real pages tie threats to the wrong part.
 *
 * @param threats Threats with free-text parts, such as the rule pack's.
 * @param model The checked system model.
 * @returns The threats, each on its part's name where one fits.
 */
export function tieToModel(
  threats: readonly Threat[],
  model: SystemModel,
): Threat[] {
  const parts = draftParts(model);
  const own = new Map(
    model.components.map(({ id, source }) => [id, new Set(source)]),
  );
  const partFor = (stride: Stride, sid: string): DraftPart | undefined => {
    const fits = parts.filter(
      (part) => part.letters.includes(stride) && part.source.includes(sid),
    );
    return fits.find(({ id }) => own.get(id)?.has(sid) === true) ?? fits[0];
  };
  return threats.map((threat) => {
    for (const sid of threat.source) {
      const part = partFor(threat.stride, sid);
      if (part !== undefined) {
        return { ...threat, part: part.name };
      }
    }
    return threat;
  });
}
