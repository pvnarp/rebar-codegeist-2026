import type { Sentence } from "../api/types";
import type { Component, Flow, SystemModel } from "../extract/model";

/** How a part or flow differs from the reviewed model. */
export type Change = "added" | "removed" | "changed";

/** One part or flow that differs from the reviewed model. */
export interface PartChange {
  change: Change;
  /** A component, or a flow between two components. */
  kind: "component" | "flow";
  /** The component's name, or "A to B" for a flow. */
  name: string;
  /** The names of the components a flow joins; empty for a component. */
  ends: string[];
}

/**
 * How part names are compared: case and spacing don't count. The map
 * matches threats to boxes the same way.
 *
 * @param name A part name.
 * @returns The name in the form compared.
 */
export function partKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Compares the reviewed model with the model of the edited page.
 * Components match by name and must keep their type; flows match by the
 * names of their ends. A matched part or flow also counts as changed
 * when the text of the sentences it cites changed, or a flow's data did,
 * so an edit to what the page says about a part is seen.
 *
 * Each model comes from its own AI pass, so run the edited page's model
 * through alignModel first: this compares names and wording as they are.
 *
 * @param before The reviewed model.
 * @param beforeText The sentences the reviewed model was drawn from.
 * @param after The edited page's model.
 * @param afterText The edited page's sentences.
 * @returns The changes, components first, each list in model order.
 */
export function diffModels(
  before: SystemModel,
  beforeText: readonly Sentence[],
  after: SystemModel,
  afterText: readonly Sentence[],
): PartChange[] {
  const quote = (text: readonly Sentence[]) => {
    const textOf = new Map(text.map(({ sid, text: t }) => [sid, t]));
    return (source: readonly string[]): string =>
      source
        .map((sid) => textOf.get(sid) ?? "")
        .sort()
        .join("\n");
  };
  const quoteBefore = quote(beforeText);
  const quoteAfter = quote(afterText);
  const changes: PartChange[] = [];

  const oldParts = new Map(
    before.components.map((part) => [partKey(part.name), part]),
  );
  const newParts = new Map(
    after.components.map((part) => [partKey(part.name), part]),
  );
  for (const part of after.components) {
    const old = oldParts.get(partKey(part.name));
    if (old === undefined) {
      changes.push(component("added", part));
    } else if (
      old.kind !== part.kind ||
      quoteBefore(old.source) !== quoteAfter(part.source)
    ) {
      changes.push(component("changed", part));
    }
  }
  for (const part of before.components) {
    if (!newParts.has(partKey(part.name))) {
      changes.push(component("removed", part));
    }
  }

  const oldFlows = flowsByEnds(before);
  const newFlows = flowsByEnds(after);
  for (const [ends, flows] of newFlows) {
    // Flows that are the same on both sides pair first, so one removed or
    // added between the same two parts doesn't shift the others.
    const olds = [...(oldFlows.get(ends) ?? [])];
    const others = flows.filter(({ flow }) => {
      const same = olds.findIndex(
        (old) =>
          partKey(old.flow.data) === partKey(flow.data) &&
          quoteBefore(old.flow.source) === quoteAfter(flow.source),
      );
      if (same !== -1) {
        olds.splice(same, 1);
      }
      return same === -1;
    });
    for (const flow of others) {
      changes.push(
        flowChange(olds.shift() === undefined ? "added" : "changed", flow),
      );
    }
    oldFlows.set(ends, olds);
  }
  for (const olds of oldFlows.values()) {
    for (const old of olds) {
      changes.push(flowChange("removed", old));
    }
  }
  return changes;
}

/**
 * The parts a second look covers, by their compared names: every changed
 * component, and both ends of every changed flow.
 *
 * @param changes The changes since review.
 * @returns The part names, as partKey gives them.
 */
export function touchedParts(changes: readonly PartChange[]): Set<string> {
  return new Set(
    changes.flatMap(({ kind, name, ends }) =>
      (kind === "component" ? [name] : ends).map(partKey),
    ),
  );
}

/**
 * The threats whose cited sentence is no longer on the page, judged by
 * the text each threat quoted when it was drafted.
 *
 * @param threats The page's threats with their quotes.
 * @param sentences The edited page's sentences.
 * @returns Their ids, in the order given.
 */
export function removedQuotes(
  threats: readonly { id: string; quotes: readonly string[] }[],
  sentences: readonly Sentence[],
): string[] {
  const onPage = new Set(sentences.map(({ text }) => text));
  return threats
    .filter(({ quotes }) =>
      quotes.some((quote) => quote !== "" && !onPage.has(quote)),
    )
    .map(({ id }) => id);
}

interface NamedFlow {
  flow: Flow;
  from: string;
  to: string;
}

function flowsByEnds(model: SystemModel): Map<string, NamedFlow[]> {
  const nameOf = new Map(model.components.map(({ id, name }) => [id, name]));
  const byEnds = new Map<string, NamedFlow[]>();
  for (const flow of model.flows) {
    const from = nameOf.get(flow.from) ?? flow.from;
    const to = nameOf.get(flow.to) ?? flow.to;
    const ends = `${partKey(from)}\n${partKey(to)}`;
    byEnds.set(ends, [...(byEnds.get(ends) ?? []), { flow, from, to }]);
  }
  return byEnds;
}

function component(change: Change, part: Component): PartChange {
  return { change, kind: "component", name: part.name, ends: [] };
}

function flowChange(change: Change, { from, to }: NamedFlow): PartChange {
  return { change, kind: "flow", name: `${from} to ${to}`, ends: [from, to] };
}
