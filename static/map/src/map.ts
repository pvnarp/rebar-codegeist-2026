import dagre, {
  type EdgeLabel,
  type GraphLabel,
  type NodeLabel,
} from "@dagrejs/dagre";
import type { ReviewedThreat } from "../../../src/api/types";
import type {
  Boundary,
  Component,
  ComponentKind,
  Flow,
  SystemModel,
} from "../../../src/extract/model";
import { WORST_FIRST as SEVERITY_ORDER } from "./summary";

/**
 * Where a threat stands: open, in progress, done or dismissed. The map
 * drew it as a colored pin until the severity chips (chipSegments)
 * replaced the pins; only tests read it now.
 */
export type Pin = "open" | "progress" | "done" | "dismissed";

/** Standings from worst to best; a part takes the first its threats have. */
const WORST_FIRST: readonly Pin[] = ["open", "progress", "done", "dismissed"];

/**
 * Where one threat stands. An accepted threat is open until its story
 * is in progress or done, the same rule as the byline's open count. A
 * threat still waiting for review is open too: nobody has handled it.
 *
 * @param threat The threat with its review and story.
 * @returns Its standing.
 */
export function threatPin(
  threat: Pick<ReviewedThreat, "review" | "story">,
): Pin {
  if (threat.review.status === "dismissed") {
    return "dismissed";
  }
  if (threat.review.status === "draft") {
    return "open";
  }
  switch (threat.story?.status) {
    case "done":
      return "done";
    case "indeterminate":
      return "progress";
    default:
      return "open";
  }
}

/**
 * Where a part stands: the worst of its threats' standings.
 *
 * @param threats The part's threats.
 * @returns The standing, or null when the part has no threats.
 */
export function partPin(
  threats: readonly Pick<ReviewedThreat, "review" | "story">[],
): Pin | null {
  const pins = new Set(threats.map(threatPin));
  return WORST_FIRST.find((pin) => pins.has(pin)) ?? null;
}

/**
 * How a threat's part name is matched to a component name.
 *
 * shortcut: threats name their part in free text, so they are matched to
 * components by name. Switch to component ids once drafting runs per
 * component (extraction task 7).
 *
 * @param name A part or component name.
 * @returns The name in the form compared.
 */
export function partKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Words that don't tell two part names apart. */
const FILLER = new Set(["the", "a", "an", "of", "for", "our", "its"]);

/**
 * The words of a part name in the form matched: lower case, "&" as
 * "and", punctuation as spaces, filler words left out, and each word in
 * the singular, so "The Refunds API" and "refund-api" match.
 *
 * @param name A part or component name.
 * @returns The words, in order.
 */
export function partWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "" && !FILLER.has(word))
    .map(singular);
}

function singular(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.length > 3 && word.endsWith("s") && !/(ss|us|is)$/.test(word)) {
    return word.slice(0, -1);
  }
  return word;
}

/** The map's parts with one for every threat, and where each threat sits. */
export interface Placement {
  /** The model's parts, then any added for threats, in that order. */
  components: Component[];
  flows: Flow[];
  boundaries: Boundary[];
  /** The id of the part each threat sits on, by threat id. */
  nodeOf: Map<string, string>;
  /** Ids of the parts added because a threat named a part the model lacks. */
  added: Set<string>;
}

/**
 * Puts every threat on a part of the map. A threat goes on the part whose
 * name matches its own (see partWords); failing that, on the one part
 * whose words hold all of its words, or all of whose words it holds. A
 * threat with no such part, or more than one, gets a part of its own
 * named as the threat names it, shared by every threat naming the same
 * part. No AI call: the same input always gives the same map.
 *
 * @param model The extracted model, or null before there is one.
 * @param threats Every threat on the page, in the order they are listed.
 * @returns The parts to draw and each threat's part.
 */
export function placeThreats(
  model: Pick<SystemModel, "components" | "flows" | "boundaries"> | null,
  threats: readonly Pick<ReviewedThreat, "id" | "part">[],
): Placement {
  const base = model?.components ?? [];
  const words = base.map(({ name }) => partWords(name));
  const exact = new Map<string, string>();
  base.forEach(({ id }, index) => {
    const key = (words[index] ?? []).join(" ");
    if (!exact.has(key)) {
      exact.set(key, id);
    }
  });
  const components = [...base];
  const nodeOf = new Map<string, string>();
  const added = new Set<string>();
  const addedByKey = new Map<string, string>();
  for (const threat of threats) {
    const mine = partWords(threat.part);
    const key = mine.join(" ");
    let id = exact.get(key) ?? addedByKey.get(key);
    if (id === undefined && mine.length > 0) {
      const near = base.filter((_, index) =>
        overlaps(mine, words[index] ?? []),
      );
      id = near.length === 1 ? near[0]?.id : undefined;
    }
    if (id === undefined) {
      id = `added-${String(added.size + 1)}`;
      added.add(id);
      addedByKey.set(key, id);
      components.push({
        id,
        name: threat.part.trim().replace(/\s+/g, " ") || "Unnamed part",
        kind: "process",
        boundary: null,
        source: [],
      });
    }
    nodeOf.set(threat.id, id);
  }
  return {
    components,
    flows: model?.flows ?? [],
    boundaries: model?.boundaries ?? [],
    nodeOf,
    added,
  };
}

/**
 * Whether a threat's part name fits a map part: all its words are in the
 * part's ("Callback" fits "Callback handler"), or all the part's words
 * are in its own and the part's name is two words or more ("Refunds API
 * endpoint" fits "Refunds API"). A one-word part such as "Customer" is
 * too loose to hold "Customer email".
 */
function overlaps(threat: readonly string[], part: readonly string[]): boolean {
  if (threat.length === 0 || part.length === 0) {
    return false;
  }
  const within = (
    small: readonly string[],
    large: readonly string[],
  ): boolean => small.every((word) => large.includes(word));
  return within(threat, part) || (part.length >= 2 && within(part, threat));
}

/**
 * The layout that shows largest in a frame of the given shape: left to
 * right, or top to bottom.
 *
 * @param model The parts to draw.
 * @param aspect The frame's width over its height.
 * @returns The layout to draw.
 */
export function layoutToFit(
  model: Pick<SystemModel, "components" | "flows" | "boundaries">,
  aspect: number,
): MapLayout {
  const scale = ({ width, height }: MapLayout): number =>
    Math.min(aspect / Math.max(1, width), 1 / Math.max(1, height));
  const across = layoutMap(model, "LR");
  const down = layoutMap(model, "TB");
  return scale(down) > scale(across) ? down : across;
}

/**
 * Where every part stands, from the threats placed on it.
 *
 * @param placement Where each threat sits.
 * @param threats The threats, with their reviews and stories.
 * @returns Each part's standing by its id; parts with no threats have none.
 */
export function pinsByNode(
  placement: Pick<Placement, "nodeOf">,
  threats: readonly Pick<ReviewedThreat, "id" | "review" | "story">[],
): Map<string, Pin> {
  const byNode = new Map<string, (typeof threats)[number][]>();
  for (const threat of threats) {
    const node = placement.nodeOf.get(threat.id);
    if (node !== undefined) {
      byNode.set(node, [...(byNode.get(node) ?? []), threat]);
    }
  }
  const pins = new Map<string, Pin>();
  for (const [node, list] of byNode) {
    const pin = partPin(list);
    if (pin !== null) {
      pins.set(node, pin);
    }
  }
  return pins;
}

/** A component's box, by its top-left corner. */
export interface MapBox {
  id: string;
  name: string;
  /** The full name as drawn: one line, or two when it is long. */
  lines: string[];
  kind: ComponentKind;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A flow's arrow, as the points of its line. */
export interface MapArrow {
  id: string;
  /** The ids of the parts it flows from and to. */
  from: string;
  to: string;
  data: string;
  /** The data as drawn, whole: never cut (see shownLabels), wrapped to
   * LABEL_MAX_W (labelLines). */
  label: string;
  crossesBoundary: boolean;
  points: { x: number; y: number }[];
  /** Where the label sits. */
  labelAt: { x: number; y: number };
}

/** A trust boundary's dashed outline, by its top-left corner. */
export interface MapZone {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Everything the map draws, in one coordinate space. */
export interface MapLayout {
  width: number;
  height: number;
  zones: MapZone[];
  arrows: MapArrow[];
  boxes: MapBox[];
}

/** A part name's size on the map in drawing units (`.map text`). */
export const NAME_SIZE = 12;
/** Part names never show smaller than this, in px. */
export const MIN_NAME_PX = 11;

/** The map band's frame, in px. */
export interface Frame {
  width: number;
  height: number;
}

/** How the map band draws a layout: the SVG's size in px and its view. */
export interface BandFit {
  /** Screen px per drawing unit. */
  scale: number;
  /** The SVG's width and height in px: the frame's, so nothing scrolls. */
  width: number;
  height: number;
  /** The view box at that size, the layout centered in it. */
  box: { x: number; y: number; w: number; h: number };
}

/** The band never draws larger than this: the normal size, 1 px per unit. */
export const BAND_MAX_SCALE = 1;

/** The whole map fitted to the band, or the band shown as a summary. */
export interface WholeFit extends BandFit {
  /** Fitted, part names would show under MIN_NAME_PX: show the summary. */
  summary: boolean;
}

/**
 * Fits the whole map to the band, both ways, centered. The SVG is the
 * frame's size, so nothing scrolls. The map draws at its normal size at
 * most (BAND_MAX_SCALE), centered, never enlarged; a map larger than the
 * band shrinks to fit. When the fit would draw part names under
 * MIN_NAME_PX, `summary` says to show the band as a summary.
 *
 * @param layout The layout's size in drawing units.
 * @param frame The band's frame in px.
 * @returns The SVG's size and view box, and whether to summarize.
 */
export function fitBand(
  layout: Pick<MapLayout, "width" | "height">,
  frame: Frame,
): WholeFit {
  const w = Math.max(1, layout.width);
  const h = Math.max(1, layout.height);
  const scale = Math.min(BAND_MAX_SCALE, frame.width / w, frame.height / h);
  const boxW = frame.width / scale;
  const boxH = frame.height / scale;
  return {
    scale,
    width: frame.width,
    height: frame.height,
    box: { x: (w - boxW) / 2, y: (h - boxH) / 2, w: boxW, h: boxH },
    summary: scale * NAME_SIZE < MIN_NAME_PX,
  };
}

/** One trust boundary in the band's summary. */
export interface ZoneSummary {
  /** The boundary's id, or null for the parts in no boundary. */
  id: string | null;
  name: string;
  parts: number;
  threats: number;
}

/**
 * The map in a few boxes: each trust boundary with its part count and
 * the count of threats on those parts, in the model's order, then the
 * parts in no boundary. Boundaries with no parts are left out.
 *
 * @param placement The parts and where each threat sits.
 * @param threats The threats to count.
 * @returns One entry per boundary that holds a part.
 */
export function summarizeZones(
  placement: Pick<Placement, "components" | "boundaries" | "nodeOf">,
  threats: readonly Pick<ReviewedThreat, "id">[],
): ZoneSummary[] {
  const known = new Set(placement.boundaries.map(({ id }) => id));
  const zoneOf = new Map<string, string | null>();
  for (const { id, boundary } of placement.components) {
    zoneOf.set(id, boundary !== null && known.has(boundary) ? boundary : null);
  }
  const zones: ZoneSummary[] = [
    ...placement.boundaries.map(({ id, name }) => ({
      id,
      name,
      parts: 0,
      threats: 0,
    })),
    { id: null, name: "No boundary", parts: 0, threats: 0 },
  ];
  const byId = new Map(zones.map((zone) => [zone.id, zone]));
  for (const zone of zoneOf.values()) {
    const entry = byId.get(zone);
    if (entry !== undefined) {
      entry.parts += 1;
    }
  }
  for (const { id } of threats) {
    const node = placement.nodeOf.get(id);
    const entry =
      node === undefined ? undefined : byId.get(zoneOf.get(node) ?? null);
    if (entry !== undefined) {
      entry.threats += 1;
    }
  }
  return zones.filter(({ parts }) => parts > 0);
}

const BOX_HEIGHT = 48;
const BOX_MIN = 120;
const BOX_MAX = 200;
/** Rough width of one character at the map's font size. */
const CHAR = 7.5;
/** Rough width of one flow label character. */
const LABEL_CHAR = 6.5;
/** A flow label is never wider than the widest part box, in drawing
 * units: a longer one wraps, so it never widens the map. */
export const LABEL_MAX_W = BOX_MAX;
/** The most characters one line of a flow label holds. */
const LABEL_LINE_MAX = Math.floor(LABEL_MAX_W / LABEL_CHAR);
/** One flow label line's height, in drawing units (`.map text`). */
export const LABEL_LINE = 16;

/** The most characters one line of a box holds at its widest. */
const LINE_MAX = Math.floor((BOX_MAX - 32) / CHAR);

/**
 * A flow label as drawn: whole, wrapped at spaces so no line is wider
 * than LABEL_MAX_W. A word longer than a line breaks inside itself; no
 * text is ever dropped. Each line keeps its trailing space, so the lines
 * joined are the label again.
 *
 * @param label The flow's data.
 * @returns One line, or more when it is long.
 */
export function labelLines(label: string): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of label.split(/(?<= )/)) {
    if ((line + word).trimEnd().length <= LABEL_LINE_MAX) {
      line += word;
      continue;
    }
    if (line !== "") {
      lines.push(line);
    }
    line = word;
    while (line.trimEnd().length > LABEL_LINE_MAX) {
      lines.push(line.slice(0, LABEL_LINE_MAX));
      line = line.slice(LABEL_LINE_MAX);
    }
  }
  return line === "" && lines.length > 0 ? lines : [...lines, line];
}

/** A flow label's widest line's length, in characters. */
const widest = (lines: readonly string[]): number =>
  Math.max(...lines.map((line) => line.trimEnd().length));

/**
 * A part's full name on one line, or on two split at the space nearest
 * the middle when it is too long for one. Never cut.
 *
 * @param name The part's name.
 * @returns One or two lines.
 */
export function nameLines(name: string): string[] {
  const text = name.trim().replace(/\s+/g, " ");
  if (text.length <= LINE_MAX || !text.includes(" ")) {
    return [text];
  }
  const middle = text.length / 2;
  let split = -1;
  for (let at = text.indexOf(" "); at !== -1; at = text.indexOf(" ", at + 1)) {
    if (split === -1 || Math.abs(at - middle) < Math.abs(split - middle)) {
      split = at;
    }
  }
  return [text.slice(0, split), text.slice(split + 1)];
}

const partNode = (id: string): string => `part:${id}`;
const zoneNode = (id: string): string => `zone:${id}`;

/**
 * Lays out the system model, left to right along its flows. Each trust
 * boundary that holds a part becomes a cluster around its parts; a part
 * the page puts in no boundary sits outside all of them. Flows whose
 * ends aren't on the map are left out.
 *
 * @param model The components, flows and boundaries.
 * @param direction Left to right, or top to bottom.
 * @returns The boxes, arrows and outlines to draw.
 */
export function layoutMap(
  model: Pick<SystemModel, "components" | "flows" | "boundaries">,
  direction: "LR" | "TB" = "LR",
): MapLayout {
  const graph = new dagre.graphlib.Graph<GraphLabel, NodeLabel, EdgeLabel>({
    compound: true,
    multigraph: true,
  });
  graph.setGraph({
    rankdir: direction,
    nodesep: 32,
    ranksep: 72,
    marginx: 16,
    marginy: 24,
  });
  graph.setDefaultEdgeLabel(() => ({}));

  const used = new Set(model.components.map(({ boundary }) => boundary));
  const zones = model.boundaries.filter(({ id }) => used.has(id));
  for (const zone of zones) {
    graph.setNode(zoneNode(zone.id), { width: 0, height: 0 });
  }
  const zoneIds = new Set(zones.map(({ id }) => id));
  const linesOf = new Map(
    model.components.map(({ id, name }) => [id, nameLines(name)]),
  );
  for (const part of model.components) {
    const longest = Math.max(
      ...(linesOf.get(part.id) ?? []).map((line) => line.length),
    );
    // Wide enough for the longest line, so the name is never cut.
    const width = Math.max(BOX_MIN, longest * CHAR + 32);
    graph.setNode(partNode(part.id), { width, height: BOX_HEIGHT });
    if (part.boundary !== null && zoneIds.has(part.boundary)) {
      graph.setParent(partNode(part.id), zoneNode(part.boundary));
    }
  }
  const partIds = new Set(model.components.map(({ id }) => id));
  const flows = model.flows.filter(
    ({ from, to }) => partIds.has(from) && partIds.has(to),
  );
  for (const flow of flows) {
    // Room for the whole label, wrapped (labelLines): flow labels are
    // never cut, and never wider than LABEL_MAX_W. One that still touches
    // something is hidden and shows on hover or focus (shownLabels).
    const lines = labelLines(flow.data);
    graph.setEdge(
      partNode(flow.from),
      partNode(flow.to),
      {
        width: widest(lines) * LABEL_CHAR,
        height: lines.length * LABEL_LINE,
        labelpos: "c",
      },
      flow.id,
    );
  }

  dagre.layout(graph);

  const boxes = model.components.map((part): MapBox => {
    const node = graph.node(partNode(part.id));
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    return {
      id: part.id,
      name: part.name,
      lines: linesOf.get(part.id) ?? [part.name],
      kind: part.kind,
      x: x - node.width / 2,
      y: y - node.height / 2,
      width: node.width,
      height: node.height,
    };
  });
  const arrows = flows.map((flow): MapArrow => {
    const edge = graph.edge(partNode(flow.from), partNode(flow.to), flow.id);
    const points = edge.points ?? [];
    return {
      id: flow.id,
      from: flow.from,
      to: flow.to,
      data: flow.data,
      label: flow.data,
      crossesBoundary: flow.crossesBoundary,
      points,
      labelAt: { x: edge.x ?? 0, y: edge.y ?? 0 },
    };
  });
  const outlines = zones.map((zone): MapZone => {
    const node = graph.node(zoneNode(zone.id));
    return {
      id: zone.id,
      name: zone.name,
      x: (node.x ?? 0) - node.width / 2,
      y: (node.y ?? 0) - node.height / 2,
      width: node.width,
      height: node.height,
    };
  });
  const size = graph.graph();
  return {
    width: size.width ?? 0,
    height: size.height ?? 0,
    zones: outlines,
    arrows,
    boxes,
  };
}

/**
 * The focus view's model: the part, every part one flow away from it,
 * the flows between those parts, and the trust boundaries they sit in.
 *
 * @param model The map's parts, flows and boundaries.
 * @param nodeId The picked threat's part.
 * @returns The smaller model to lay out on its own.
 */
export function focusModel(
  model: Pick<SystemModel, "components" | "flows" | "boundaries">,
  nodeId: string,
): Pick<SystemModel, "components" | "flows" | "boundaries"> {
  const near = new Set([nodeId]);
  for (const { from, to } of model.flows) {
    if (from === nodeId) {
      near.add(to);
    }
    if (to === nodeId) {
      near.add(from);
    }
  }
  const components = model.components.filter(({ id }) => near.has(id));
  const ids = new Set(components.map(({ id }) => id));
  const zones = new Set(components.map(({ boundary }) => boundary));
  return {
    components,
    flows: model.flows.filter(({ from, to }) => ids.has(from) && ids.has(to)),
    boundaries: model.boundaries.filter(({ id }) => zones.has(id)),
  };
}

/** Under this band width in px, the band is text: a flow strip, or the
 * boundary summary as lines, in place of the drawing. At any width, a
 * focus view that would not fit with names at 11 px is the flow strip
 * too (FocusFit.strip). */
export const STRIP_MAX = 600;

/** The band's flow strip: the parts that only send to the picked part,
 * the parts that both send to it and get from it (`twoWay`), the picked
 * part, and the parts it only sends to, by full name (or, as
 * FlowStrip<T>, anything else per part, in the same places). Each part
 * is in one place only. */
export interface FlowStrip<T = string> {
  upstream: T[];
  /** Parts that both feed and read the picked part, drawn on the
   * upstream side with a two-way arrow; none when absent. */
  twoWay?: T[];
  picked: T;
  downstream: T[];
}

/**
 * The flow strip for a picked part, from the same flows as the focus
 * view. A part that flows both ways is listed once, in `twoWay`. Names
 * are in model order and never shortened.
 *
 * @param model The map's parts and flows.
 * @param nodeId The picked threat's part.
 * @returns The upstream, two-way, picked and downstream names.
 */
export function flowStrip(
  model: Pick<SystemModel, "components" | "flows">,
  nodeId: string,
): FlowStrip {
  const ids = flowStripIds(model, nodeId);
  const name = (id: string): string =>
    model.components.find((one) => one.id === id)?.name ?? "";
  return {
    upstream: ids.upstream.map(name),
    twoWay: (ids.twoWay ?? []).map(name),
    picked: name(ids.picked),
    downstream: ids.downstream.map(name),
  };
}

/**
 * The flow strip as part ids, in the same places as flowStrip's names.
 *
 * @param model The map's parts and flows.
 * @param nodeId The picked threat's part.
 * @returns The upstream, two-way, picked and downstream ids.
 */
export function flowStripIds(
  model: Pick<SystemModel, "components" | "flows">,
  nodeId: string,
): FlowStrip {
  const into = new Set<string>();
  const out = new Set<string>();
  for (const { from, to } of model.flows) {
    if (to === nodeId && from !== nodeId) {
      into.add(from);
    }
    if (from === nodeId && to !== nodeId) {
      out.add(to);
    }
  }
  const inOrder = (keep: (id: string) => boolean): string[] =>
    model.components.filter(({ id }) => keep(id)).map(({ id }) => id);
  return {
    upstream: inOrder((id) => into.has(id) && !out.has(id)),
    twoWay: inOrder((id) => into.has(id) && out.has(id)),
    picked: nodeId,
    downstream: inOrder((id) => out.has(id) && !into.has(id)),
  };
}

/** How far a "+N" badge or a stories chip reaches past its box's top right. */
const CORNER_REACH = 13;
/** Rough width of one boundary label character (bold). */
const ZONE_CHAR = 8;

/** A rectangle in drawing units, by its top-left corner. */
export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A threat as a part chip counts and lists it. */
type Chipped = Pick<ReviewedThreat, "severity" | "review">;

/** One segment of a part chip: a severity's count, or the dismissed. */
export interface ChipSegment {
  level: "critical" | "high" | "medium" | "low" | "dismissed";
  count: number;
}

/** Each segment's word, severities shortened as only the map chip does. */
const CHIP_WORDS: Record<ChipSegment["level"], string> = {
  critical: "crit",
  high: "high",
  medium: "med",
  low: "low",
  dismissed: "dismissed",
};

const isDismissed = ({ review }: Chipped): boolean =>
  review.status === "dismissed";

/**
 * A part chip's segments: a count per severity its threats have, worst
 * first, then the dismissed ones, which never count into a severity.
 *
 * @param threats The part's shown threats.
 * @returns The segments, empty when there are no threats.
 */
export function chipSegments(threats: readonly Chipped[]): ChipSegment[] {
  const open = threats.filter((threat) => !isDismissed(threat));
  const dismissed = threats.length - open.length;
  return [
    ...SEVERITY_ORDER.map((severity) => ({
      level: severity.toLowerCase() as ChipSegment["level"],
      count: open.filter((threat) => threat.severity === severity).length,
    })),
    { level: "dismissed" as const, count: dismissed },
  ].filter(({ count }) => count > 0);
}

/** A segment as the chip shows it: "2 high", "1 crit", "1 dismissed". */
export function segmentText({ level, count }: ChipSegment): string {
  return `${String(count)} ${CHIP_WORDS[level]}`;
}

/** Between a chip's segments. */
export const CHIP_JOIN = " · ";

/** A chip's whole text: "1 crit · 1 high". */
export function chipText(segments: readonly ChipSegment[]): string {
  return segments.map(segmentText).join(CHIP_JOIN);
}

/**
 * A part chip's screen reader name: "Raw-events topic: 3 threats, 3 high",
 * the severities in full words, no threat number.
 *
 * @param part The part's name.
 * @param threats The part's shown threats.
 * @returns The label.
 */
export function chipLabel(part: string, threats: readonly Chipped[]): string {
  const counts = chipSegments(threats).map(
    ({ level, count }) => `${String(count)} ${level}`,
  );
  const total = `${String(threats.length)} ${threats.length === 1 ? "threat" : "threats"}`;
  return [`${part}: ${total}`, ...counts].join(", ");
}

/**
 * A part's threats as its chip lists them: worst first, ties in the
 * given (review) order, the dismissed last.
 *
 * @param threats The part's shown threats, in review order.
 * @returns A new list.
 */
export function chipOrder<T extends Chipped>(threats: readonly T[]): T[] {
  const rank = (threat: T): number =>
    (isDismissed(threat) ? SEVERITY_ORDER.length : 0) +
    SEVERITY_ORDER.indexOf(threat.severity);
  return [...threats].sort((a, b) => rank(a) - rank(b));
}

/** A part chip's height, in drawing units. */
export const PART_CHIP_HEIGHT = 18;
/** How far a part chip's right edge sits past its box's right edge. */
export const PART_CHIP_OUT = 5;
/** The chip's middle sits this far above its box's top edge, so its
 * bottom stays clear of a two-line part name. */
export const PART_CHIP_LIFT = 2;
/** Room for the picked chip's 2 px ring, with a 1 px gap, on every side. */
export const PART_CHIP_RING = 3;
/** Rough width of one chip character (11 px, semibold). */
const PART_CHIP_CHAR = 6.2;
/** The chip's padding on each side of its text. */
export const PART_CHIP_PAD = 6;

/**
 * A part chip's width for its text.
 *
 * shortcut: a per-character estimate, as for flow labels; measure the
 * text if a font change makes chips clip.
 */
export function partChipWidth(text: string): number {
  return Math.ceil(text.length * PART_CHIP_CHAR + 2 * PART_CHIP_PAD);
}

/**
 * A part chip's rectangle: on its box's top right edge, right-aligned
 * PART_CHIP_OUT past the box. With `ring`, grown by PART_CHIP_RING for the
 * picked chip's ring: what the fit and the flow labels keep clear of.
 */
export function partChipBounds(
  box: Pick<MapBox, "x" | "y" | "width">,
  width: number,
  ring = false,
): Bounds {
  const chip = {
    x: box.x + box.width + PART_CHIP_OUT - width,
    y: box.y - PART_CHIP_LIFT - PART_CHIP_HEIGHT / 2,
    w: width,
    h: PART_CHIP_HEIGHT,
  };
  return ring ? grow(chip, PART_CHIP_RING) : chip;
}

/** Space between a chip's list and its chip or box. */
const CHIP_LIST_GAP = 2;

/**
 * Where a part chip's list goes, so it never covers its part's box and
 * name: right-aligned to the chip, above the chip and its ring when it
 * fits in `view`, else under the box when it fits there, else on the
 * side with more room. Its left edge stays inside `view`.
 *
 * @param box The part's box.
 * @param width The chip's width.
 * @param size The list's size.
 * @param view The drawing's visible area (the SVG's view box).
 * @returns The list's top left corner.
 */
export function chipListAt(
  box: Pick<MapBox, "x" | "y" | "width" | "height">,
  width: number,
  size: { w: number; h: number },
  view: Bounds,
): { x: number; y: number } {
  const chip = partChipBounds(box, width, true);
  const above = chip.y - CHIP_LIST_GAP - size.h;
  const below = box.y + box.height + CHIP_LIST_GAP;
  const roomAbove = chip.y - CHIP_LIST_GAP - view.y;
  const roomBelow = view.y + view.h - below;
  const y =
    roomAbove >= size.h
      ? above
      : roomBelow >= size.h || roomBelow > roomAbove
        ? below
        : above;
  return { x: Math.max(view.x, chip.x + chip.w - size.w), y };
}

/**
 * Everything a layout draws, with its text: boxes with the band's "+N"
 * badges (inside CORNER_REACH of a box's top right), each part's chip
 * (`chips`: its width by part id, which may reach left of a narrow box),
 * arrows and their labels, and boundaries with their labels.
 *
 * @param layout The layout.
 * @param chips Each chipped part's chip width, by part id.
 * @returns The smallest rectangle that holds all of it.
 */
export function drawnBounds(
  layout: MapLayout,
  chips: ReadonlyMap<string, number> = new Map(),
): Bounds {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (x0: number, y0: number, x1: number, y1: number): void => {
    xs.push(x0, x1);
    ys.push(y0, y1);
  };
  for (const box of layout.boxes) {
    add(
      box.x,
      box.y - CORNER_REACH,
      box.x + box.width + CORNER_REACH,
      box.y + box.height,
    );
    const width = chips.get(box.id);
    if (width !== undefined) {
      const chip = partChipBounds(box, width, true);
      add(chip.x, chip.y, chip.x + chip.w, chip.y + chip.h);
    }
  }
  for (const arrow of layout.arrows) {
    for (const { x, y } of arrow.points) {
      add(x, y, x, y);
    }
    const label = labelBounds(arrow);
    add(label.x, label.y, label.x + label.w, label.y + label.h);
  }
  for (const zone of layout.zones) {
    add(zone.x, zone.y, zone.x + zone.width, zone.y + zone.height);
    add(
      zone.x + 8,
      zone.y + 4,
      zone.x + 8 + zone.name.length * ZONE_CHAR,
      zone.y + 20,
    );
  }
  if (xs.length === 0) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    w: Math.max(1, Math.max(...xs) - x),
    h: Math.max(1, Math.max(...ys) - y),
  };
}

/** Clear space kept around a flow label, in drawing units. */
const LABEL_GAP = 1;

/**
 * Where a flow label's first line sits: one line has its baseline 6
 * above labelAt; more lines stay centered where that one line is, each
 * LABEL_LINE under the last (ThreatMap's LabelText).
 *
 * @param arrow The flow's arrow.
 * @returns The first line's baseline.
 */
export function labelTop(arrow: Pick<MapArrow, "label" | "labelAt">): number {
  const extra = labelLines(arrow.label).length - 1;
  return arrow.labelAt.y - 6 - (extra * LABEL_LINE) / 2;
}

/**
 * A flow label's box as drawn: centered on labelAt, its widest line
 * wide, NAME_SIZE high plus room for descenders per line (labelTop).
 *
 * @param arrow The flow's arrow.
 * @returns The label's box in drawing units.
 */
export function labelBounds(
  arrow: Pick<MapArrow, "label" | "labelAt">,
): Bounds {
  const lines = labelLines(arrow.label);
  const w = widest(lines) * LABEL_CHAR;
  const { x } = arrow.labelAt;
  return {
    x: x - w / 2,
    y: labelTop(arrow) - NAME_SIZE,
    w,
    h: NAME_SIZE + 4 + (lines.length - 1) * LABEL_LINE,
  };
}

const grow = (b: Bounds, by: number): Bounds => ({
  x: b.x - by,
  y: b.y - by,
  w: b.w + 2 * by,
  h: b.h + 2 * by,
});

const meets = (a: Bounds, b: Bounds): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Whether the segment from p to q passes through the box (clipped
 * Liang-Barsky). */
function crosses(
  p: { x: number; y: number },
  q: { x: number; y: number },
  b: Bounds,
): boolean {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  let t0 = 0;
  let t1 = 1;
  const sides: [number, number][] = [
    [-dx, p.x - b.x],
    [dx, b.x + b.w - p.x],
    [-dy, p.y - b.y],
    [dy, b.y + b.h - p.y],
  ];
  for (const [step, room] of sides) {
    if (step === 0) {
      if (room < 0) {
        return false;
      }
      continue;
    }
    const t = room / step;
    if (step < 0) {
      t0 = Math.max(t0, t);
    } else {
      t1 = Math.min(t1, t);
    }
    if (t0 > t1) {
      return false;
    }
  }
  return true;
}

/**
 * Which flow labels show. A label shows only when it is clear of every
 * part box with its "+N" badges and stories chips' corner (CORNER_REACH
 * above and right of the box), every part chip with its ring (`chips`),
 * every boundary label, every flow line (its own too) and every label
 * already shown, in the layout's flow order. The rest are hidden, for the
 * drawing to show on hover or keyboard focus.
 *
 * @param layout The layout.
 * @param chips Each chipped part's chip width, by part id.
 * @returns The ids of the arrows whose label shows.
 */
export function shownLabels(
  layout: Pick<MapLayout, "boxes" | "arrows" | "zones">,
  chips: ReadonlyMap<string, number> = new Map(),
): Set<string> {
  const blocks: Bounds[] = [
    ...layout.boxes.map((box) => ({
      x: box.x,
      y: box.y - CORNER_REACH,
      w: box.width + CORNER_REACH,
      h: box.height + CORNER_REACH,
    })),
    ...layout.boxes.flatMap((box) => {
      const width = chips.get(box.id);
      return width === undefined ? [] : [partChipBounds(box, width, true)];
    }),
    ...layout.zones.map((zone) => ({
      x: zone.x + 8,
      y: zone.y + 4,
      w: zone.name.length * ZONE_CHAR,
      h: 16,
    })),
  ];
  const lines = layout.arrows.flatMap(({ points }) =>
    points.slice(1).map((q, index) => [points[index] ?? q, q] as const),
  );
  const shown = new Set<string>();
  const taken: Bounds[] = [];
  for (const arrow of layout.arrows) {
    const label = grow(labelBounds(arrow), LABEL_GAP);
    const clear =
      !blocks.some((block) => meets(label, block)) &&
      !taken.some((other) => meets(label, other)) &&
      !lines.some(([p, q]) => crosses(p, q, label));
    if (clear) {
      shown.add(arrow.id);
      taken.push(label);
    }
  }
  return shown;
}

/** The band's padding around the focus view, in px. */
export const FOCUS_PAD = 16;

/** The focus view's layout and how the band draws it. */
export interface FocusFit extends BandFit {
  layout: MapLayout;
  /** Fitted whole, part names would show under MIN_NAME_PX: show the
   * flow strip in place of the drawing. */
  strip: boolean;
}

/**
 * Lays out the focus view on its own and fits all of it, with every
 * label whole, in the band with FOCUS_PAD px on every side: never larger
 * than its normal size (BAND_MAX_SCALE), centered, and never cropped or
 * scrolled. When that fit would draw part names under MIN_NAME_PX,
 * `strip` says to show the flow strip instead, at any band width.
 *
 * @param model The focus view's model (focusModel).
 * @param frame The band's frame in px.
 * @param chips Each chipped part's chip width, by part id, kept inside
 *   the padding with the rest.
 * @returns The layout, the SVG's size and view box, and whether to strip.
 */
export function fitFocus(
  model: Pick<SystemModel, "components" | "flows" | "boundaries">,
  frame: Frame,
  chips: ReadonlyMap<string, number> = new Map(),
): FocusFit {
  const room = {
    width: Math.max(1, frame.width - 2 * FOCUS_PAD),
    height: Math.max(1, frame.height - 2 * FOCUS_PAD),
  };
  const layout = layoutToFit(model, room.width / room.height);
  const bounds = drawnBounds(layout, chips);
  const scale = Math.min(
    BAND_MAX_SCALE,
    room.width / bounds.w,
    room.height / bounds.h,
  );
  const w = frame.width / scale;
  const h = frame.height / scale;
  return {
    layout,
    scale,
    width: frame.width,
    height: frame.height,
    box: {
      x: bounds.x + bounds.w / 2 - w / 2,
      y: bounds.y + bounds.h / 2 - h / 2,
      w,
      h,
    },
    strip: scale * NAME_SIZE < MIN_NAME_PX,
  };
}
