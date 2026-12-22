import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent,
  type ReactElement,
  type RefObject,
  type SetStateAction,
} from "react";
import type { ReviewedThreat } from "../../../src/api/types";
import type { SavedSystemModel, SystemModel } from "../../../src/extract/model";
import {
  LABEL_LINE,
  PART_CHIP_RING,
  STRIP_MAX,
  chipLabel,
  chipListAt,
  chipOrder,
  chipSegments,
  chipText,
  fitBand,
  fitFocus,
  flowStrip,
  flowStripIds,
  focusModel,
  labelLines,
  labelTop,
  layoutToFit,
  partChipBounds,
  partChipWidth,
  partKey,
  placeThreats,
  segmentText,
  CHIP_JOIN,
  shownLabels,
  summarizeZones,
  type FlowStrip as FlowStripModel,
  type Frame,
  type MapArrow,
  type MapBox,
  type MapLayout,
  type ZoneSummary,
} from "./map";
import { SectionPicker } from "./SectionPicker";
import { CHIP_GAP, chipWidth, fitChips, type PartChips } from "./stories-map";

interface Props {
  /** The extracted model, or null before there is one. */
  model: SavedSystemModel | null;
  /** Every threat on the page; each gets a part on the map. */
  threats: readonly ReviewedThreat[];
  /** The threats the parts' chips count, in review order: the ones the
   * Show filter lets the threat list show. The band's "+N" and summary
   * count these too. */
  pinned: readonly ReviewedThreat[];
  /** The picked threat: its part, chip ring and flows take its severity. */
  pickedThreatId: string | null;
  /** Models one section of a page with too many parts; null when the
   * reader can't edit. */
  onPickSection: ((index: number) => void) | null;
  /** Parts changed since review, by partKey; their name says so. */
  changed?: ReadonlySet<string> | undefined;
  /** Picks a threat when its chip, or its part, is clicked. */
  onPickThreat: (threatId: string) => void;
  /** The frame's width over its height, so the layout fills it. */
  aspect: number;
  /** The stories map: each part shows chips (story keys, dismissed,
   * open) in place of severity chips. */
  chips?: ReadonlyMap<string, PartChips> | undefined;
  /** The band above the page in Page and map: fit to its width, names
   * never under 11 px, only the picked part's chip with a neutral "+N"
   * for the threats on each other part, and one "Open full map" link at
   * the top right, outside the drawing, in place of zoom controls. With a threat picked it
   * draws only the focus view: its part and the parts one flow away.
   * The focus view fits whole with 16 px padding, never cropped or
   * scrolled; when that would put names under 11 px, at any width, the
   * band is the flow strip instead. With nothing picked it fits the whole
   * map, or shows a summary per trust boundary when names would go under
   * 11 px. Under 600 px wide it draws no map: a flow strip with a threat
   * picked, the boundary summary as text with nothing picked. */
  band?: boolean | undefined;
  /** Switches the review to Map only, from the band's Open full map. */
  onOpenFullMap?: (() => void) | undefined;
}

/** The band "+N" badge's right edge past its box's right edge. */
const BADGE_OUT = 5;

const KIND_LABELS = {
  external: "outside party",
  process: "process",
  store: "data store",
} as const;

/**
 * The system model as a map: a box per part, an arrow per flow and a
 * dashed outline per trust boundary, with one chip on each part's top
 * right edge that counts its shown threats by severity in words, worst
 * first ("1 crit · 1 high"), so severity is never told by color alone and
 * no threat shows a number. The picked threat's part and flows take its
 * severity, and its chip a focus ring. Every threat sits on a part: one
 * the page's model lacks is added (placeThreats).
 */
export function ThreatMap({
  model,
  threats,
  pinned,
  pickedThreatId,
  onPickSection,
  changed,
  onPickThreat,
  aspect,
  chips,
  band = false,
  onOpenFullMap,
}: Props): ReactElement {
  const ready = model?.status === "ready" ? model.model : null;
  const placement = useMemo(
    () => placeThreats(ready, threats),
    [ready, threats],
  );
  const layout = useMemo(
    () => layoutToFit(placement, aspect),
    [placement, aspect],
  );
  const picked =
    pickedThreatId === null
      ? null
      : (threats.find(({ id }) => id === pickedThreatId) ?? null);
  const pickedNode =
    picked === null ? null : (placement.nodeOf.get(picked.id) ?? null);
  // The band counts only the threats the Show filter lets the list show.
  const zones = band ? summarizeZones(placement, pinned) : [];
  const focus = useMemo(
    () =>
      band && pickedNode !== null ? focusModel(placement, pickedNode) : null,
    [band, pickedNode, placement],
  );
  // Each part's shown threats, in review order.
  const pinsOf = useMemo(() => {
    const of = new Map<string, ReviewedThreat[]>();
    for (const threat of pinned) {
      const node = placement.nodeOf.get(threat.id);
      if (node !== undefined) {
        of.set(node, [...(of.get(node) ?? []), threat]);
      }
    }
    return of;
  }, [pinned, placement]);
  // Each part that shows a chip, with its width: every part with shown
  // threats in Map only, only the picked part on the band. The fit and the
  // flow labels keep clear of them.
  const chipWidths = useMemo(() => {
    const widths = new Map<string, number>();
    for (const [node, pins] of pinsOf) {
      if (!band || node === pickedNode) {
        widths.set(node, partChipWidth(chipText(chipSegments(pins))));
      }
    }
    return widths;
  }, [pinsOf, band, pickedNode]);
  // A new pick redraws the band (band-fade, or a new focus view), which
  // drops the keyboard's focus to the page. Before the redraw, note which
  // band control had it (focusKey), whatever changed the pick; after it,
  // focus that control again, or the picked part's chip when it is gone.
  // Focus anywhere else (a field, the detail panel, a gutter tag) is left
  // alone.
  const figure = useRef<HTMLElement>(null);
  // The band's measured size, kept here so a remounted PanZoom (a new
  // pick in the focus view) starts at it: under STRIP_MAX the first draw
  // is already the flow strip, whose button the focus goes back to.
  const frameState = useState<Frame>(DEFAULT_FRAME);
  const [seenPick, setSeenPick] = useState(pickedThreatId);
  // The flow whose hidden label shows on top (Drawing's tip).
  const [tip, setTip] = useState<string | null>(null);
  // The hovered chip and the keyboard-focused chip: the hovered one's
  // list shows on top, else the focused one's, until Escape.
  const [peek, setPeek] = useState<Peek>(NO_PEEK);
  const listId = useId();
  const [keep, setKeep] = useState<{ key: string } | null>(null);
  if (pickedThreatId !== seenPick) {
    // Set while rendering, so the old drawing still holds the focus.
    setSeenPick(pickedThreatId);
    // The redraw drops any hover or focus, so no label stays on top.
    setTip(null);
    const key = focusKey(document.activeElement);
    setKeep(key === null ? null : { key });
  }
  useEffect(() => {
    const root = figure.current;
    const active = document.activeElement;
    if (
      keep === null ||
      root === null ||
      (active !== null && active !== document.body)
    ) {
      return;
    }
    focusTarget(root, keep.key)?.focus();
  }, [keep]);

  const note =
    model !== null && model.status !== "ready" ? (
      <>
        <p className="note">
          {model.message ?? "Rebar couldn't draw a map of this page."}
        </p>
        {model.status === "too_many" && onPickSection !== null ? (
          <SectionPicker onPick={onPickSection} />
        ) : null}
      </>
    ) : null;
  if (layout.boxes.length === 0) {
    return note ?? <p className="muted">No parts to map yet.</p>;
  }
  // The band's "+N": each part's shown threats, the picked one aside.
  // The picked part shows its chip instead.
  const countOf = new Map<string, number>();
  for (const threat of pinned) {
    const node = placement.nodeOf.get(threat.id);
    if (node !== undefined && threat.id !== picked?.id) {
      countOf.set(node, (countOf.get(node) ?? 0) + 1);
    }
  }
  const touching = new Set(
    placement.flows
      .filter(({ from, to }) => from === pickedNode || to === pickedNode)
      .map(({ id }) => id),
  );
  // A strip name picks its part's first shown threat (pinsOf is in review
  // order and holds only what the Show filter shows).
  const stripTargets = (nodeId: string): FlowStripModel<StripTarget> => {
    const target = (part: string): StripTarget => ({
      part,
      threat: pinsOf.get(part)?.[0]?.id ?? null,
    });
    const ids = flowStripIds(placement, nodeId);
    return {
      upstream: ids.upstream.map(target),
      twoWay: (ids.twoWay ?? []).map(target),
      picked: target(ids.picked),
      downstream: ids.downstream.map(target),
    };
  };
  return (
    <figure className="map full-map" ref={figure}>
      {note}
      <PanZoom
        key={`${String(layout.width)}x${String(layout.height)}:${focus === null ? "" : (pickedNode ?? "")}`}
        layout={layout}
        focus={focus}
        picked={pickedNode}
        pickedThreat={picked?.id ?? null}
        band={band}
        summary={band ? <BandSummary zones={zones} /> : null}
        narrow={
          !band ? null : pickedNode === null ? (
            <BandSummary zones={zones} text />
          ) : (
            <FlowStripView
              strip={flowStrip(placement, pickedNode)}
              targets={stripTargets(pickedNode)}
              onPick={onPickThreat}
            />
          )
        }
        frameState={frameState}
        onOpenFullMap={onOpenFullMap}
        chips={chipWidths}
      >
        {(drawn, view) => (
          <Drawing
            layout={drawn}
            view={view}
            pinsOf={pinsOf}
            chipWidths={chipWidths}
            picked={picked}
            pickedNode={pickedNode}
            touching={touching}
            added={placement.added}
            changed={changed}
            onPickThreat={onPickThreat}
            chips={chips}
            band={band ? countOf : null}
            onPickMore={onPickThreat}
            tip={tip}
            onTip={setTip}
            peek={peekPart(peek)}
            onPeek={(event, part) => {
              setPeek((was) => nextPeek(was, event, part));
            }}
            listId={listId}
          />
        )}
      </PanZoom>
    </figure>
  );
}

/** What a chip's list follows: the mouse entering or leaving the chip,
 * keyboard focus arriving or leaving, or Escape. */
export type PeekEvent = "enter" | "leave" | "focus" | "blur" | "escape";

/** The chip lists' state: the hovered chip's part, the keyboard-focused
 * chip's part, and whether Escape hid the list. */
interface Peek {
  hover: string | null;
  focus: string | null;
  closed: boolean;
}

const NO_PEEK: Peek = { hover: null, focus: null, closed: false };

/** The part whose chip list shows: the hovered one, else the focused
 * one, none after Escape. */
const peekPart = ({ hover, focus, closed }: Peek): string | null =>
  closed ? null : (hover ?? focus);

/**
 * The chip lists' state after `event` on `part`'s chip. Leaving a chip
 * hides its list only when it has no keyboard focus; then a focused
 * chip's list shows again. Escape hides until the mouse enters a chip or
 * a chip takes focus.
 */
function nextPeek(peek: Peek, event: PeekEvent, part: string): Peek {
  switch (event) {
    case "enter":
      return { ...peek, hover: part, closed: false };
    case "leave":
      return peek.hover === part ? { ...peek, hover: null } : peek;
    case "focus":
      return { ...peek, focus: part, closed: false };
    case "blur":
      return peek.focus === part ? { ...peek, focus: null } : peek;
    case "escape":
      return { ...peek, closed: true };
  }
}

/** Whether an element's focus came from the keyboard (:focus-visible);
 * true where the browser cannot tell. */
function keyboardFocus(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}

interface DrawingProps {
  layout: MapLayout;
  /** The drawing's visible area (the SVG's view box); the whole layout
   * when not given. A chip's list stays inside it where it can. */
  view?: Box;
  pinsOf: ReadonlyMap<string, readonly ReviewedThreat[]>;
  /** The parts that show a severity chip, with its width; a part with
   * none shows the band's "+N" instead. */
  chipWidths?: ReadonlyMap<string, number>;
  picked: ReviewedThreat | null;
  pickedNode: string | null;
  touching: ReadonlySet<string>;
  added: ReadonlySet<string>;
  changed: ReadonlySet<string> | undefined;
  onPickThreat: (threatId: string) => void;
  chips: ReadonlyMap<string, PartChips> | undefined;
  /** On the band: the count of other threats per part. Only the picked
   * part's chip shows, with a neutral "+N" on the other parts; null
   * elsewhere. */
  band: ReadonlyMap<string, number> | null;
  /** A band "+N" picked this threat on this part. */
  onPickMore: (threatId: string, part: string) => void;
  /** The flow whose hidden label shows on top: hovered or focused. */
  tip?: string | null;
  /** Sets or clears `tip`. */
  onTip?: (id: string | null) => void;
  /** The part whose chip list shows: its chip hovered or focused. */
  peek?: string | null;
  /** A chip's hover, focus or Escape, for `peek`. */
  onPeek?: (event: PeekEvent, part: string) => void;
  /** The chip list's element id, for the chip's aria-describedby. */
  listId?: string;
}

/**
 * A band control's name that outlives a redraw: "more:<part>" for a "+N",
 * "chip:<part>" for a part's severity chip, "strip:<part>" for a flow
 * strip name, "open-full-map"; null for anything outside a map or not one
 * of these.
 */
export function focusKey(element: Element | null): string | null {
  if (element?.closest(".full-map") == null) {
    return null;
  }
  const badge = element.closest(".more-badge");
  if (badge !== null) {
    return `more:${badge.getAttribute("data-part") ?? ""}`;
  }
  const name = element.closest(".flow-strip-part");
  if (name !== null) {
    return `strip:${name.getAttribute("data-part") ?? ""}`;
  }
  const chip = element.closest(".part-chip");
  if (chip !== null) {
    return `chip:${chip.getAttribute("data-part") ?? ""}`;
  }
  return element.closest(".open-full-map") === null ? null : "open-full-map";
}

/**
 * The control a focusKey names in `root`, else the picked part's chip,
 * else the picked part's flow strip name, else null.
 */
export function focusTarget(
  root: Element,
  key: string,
): HTMLElement | SVGElement | null {
  const [kind = "", part = ""] = key.split(/:(.*)/s);
  const ofPart = (selector: string): HTMLElement | SVGElement | undefined =>
    [...root.querySelectorAll<HTMLElement | SVGElement>(selector)].find(
      (control) => control.getAttribute("data-part") === part,
    );
  const named =
    kind === "more"
      ? ofPart(".more-badge")
      : kind === "chip"
        ? ofPart(".part-chip")
        : kind === "strip"
          ? ofPart(".flow-strip-part")
          : key === "open-full-map"
            ? root.querySelector<HTMLElement>(".open-full-map")
            : null;
  return (
    named ??
    root.querySelector<SVGElement>(".part-chip.picked") ??
    root.querySelector<HTMLElement>(".flow-strip-part[aria-current]")
  );
}

/**
 * The threat a band "+N" or a part chip picks: the one after the picked
 * threat among its part's shown threats, in review order, wrapping to the
 * first; the first when the picked threat is not on the part.
 */
export function nextOnPart(
  pins: readonly ReviewedThreat[],
  pickedId: string | null,
): ReviewedThreat | undefined {
  const at = pins.findIndex(({ id }) => id === pickedId);
  return pins[(at + 1) % pins.length];
}

const NO_CHIPS: ReadonlyMap<string, number> = new Map();

/** The boxes, arrows, outlines and chips, as SVG content. */
export function Drawing({
  layout,
  view = { x: 0, y: 0, w: layout.width, h: layout.height },
  pinsOf,
  chipWidths = NO_CHIPS,
  picked,
  pickedNode,
  touching,
  added,
  changed,
  onPickThreat,
  chips,
  band,
  onPickMore,
  tip = null,
  onTip = (): void => undefined,
  peek = null,
  onPeek = (): void => undefined,
  listId = "chip-list",
}: DrawingProps): ReactElement {
  const level = picked?.severity.toLowerCase() ?? "";
  // Flow labels that would touch a box, chip, badge, line or label are
  // hidden; hovering or focusing their flow shows them on top (tip).
  const shown = shownLabels(layout, chipWidths);
  const tipArrow = layout.arrows.find(({ id }) => id === tip && !shown.has(id));
  const nameOf = new Map(layout.boxes.map(({ id, name }) => [id, name]));
  const peekBox = layout.boxes.find(({ id }) => id === peek);
  const peekWidth = peek === null ? undefined : chipWidths.get(peek);
  return (
    <g>
      <defs>
        <marker
          id="rebar-arrow"
          viewBox="0 0 10 10"
          refX="10"
          refY="5"
          markerWidth="8"
          markerHeight="8"
          orient="auto-start-reverse"
        >
          <path d="M0,0 L10,5 L0,10 z" className="arrow-head" />
        </marker>
        {picked === null ? null : (
          <marker
            id="rebar-arrow-picked"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="8"
            markerHeight="8"
            orient="auto-start-reverse"
          >
            <path
              d="M0,0 L10,5 L0,10 z"
              className={`arrow-head sev-fill-${level}`}
            />
          </marker>
        )}
      </defs>
      {layout.zones.map((zone) => (
        <g key={zone.id} className="zone">
          <title>{`Trust boundary: ${zone.name}`}</title>
          <rect
            x={zone.x}
            y={zone.y}
            width={zone.width}
            height={zone.height}
            rx={8}
          />
          <text x={zone.x + 8} y={zone.y + 16}>
            {zone.name}
          </text>
        </g>
      ))}
      {layout.arrows.map((arrow) => (
        <Arrow
          key={arrow.id}
          arrow={arrow}
          from={nameOf.get(arrow.from) ?? ""}
          to={nameOf.get(arrow.to) ?? ""}
          picked={touching.has(arrow.id) ? level : null}
          hidden={!shown.has(arrow.id)}
          onTip={onTip}
        />
      ))}
      {layout.boxes.map((box) => {
        const pins = pinsOf.get(box.id) ?? [];
        const partChips = chips?.get(box.id);
        const isAdded = added.has(box.id);
        const isPicked = box.id === pickedNode;
        const isChanged = changed?.has(partKey(box.name)) === true;
        const classes = [
          "node",
          `node-${box.kind}`,
          isPicked ? `picked sev-${level}` : "",
          isAdded ? "added" : "",
          isChanged ? "changed" : "",
          pins.length > 0 || (partChips?.stories.length ?? 0) > 0
            ? "clickable"
            : "",
        ]
          .filter(Boolean)
          .join(" ");
        const chipWidth = chipWidths.get(box.id);
        const first = pins[0] ?? partChips?.stories[0];
        const pickFirst =
          first === undefined
            ? undefined
            : (): void => {
                onPickThreat(first.id);
              };
        const others = band?.get(box.id) ?? 0;
        const next = nextOnPart(pins, picked?.id ?? null);
        return (
          <g key={box.id} className={classes}>
            <title>
              {`${box.name}, ${KIND_LABELS[box.kind]}${isAdded ? ", named by a threat" : ""}${isChanged ? ", changed since review" : ""}: ${pins.length === 0 ? "no threats" : `${String(pins.length)} ${pins.length === 1 ? "threat" : "threats"}`}`}
            </title>
            <rect
              x={box.x}
              y={box.y}
              width={box.width}
              height={box.height}
              rx={box.kind === "process" ? 12 : 2}
              onClick={pickFirst}
            />
            <text x={box.x + box.width / 2} y={box.y + box.height / 2}>
              {box.lines.map((line, index) => (
                <tspan
                  key={index}
                  x={box.x + box.width / 2}
                  dy={
                    index === 0
                      ? `${String(-0.6 * (box.lines.length - 1))}em`
                      : "1.2em"
                  }
                >
                  {line}
                </tspan>
              ))}
            </text>
            {partChips === undefined ? null : (
              <ChipRow
                chips={partChips}
                x={box.x}
                y={box.y}
                room={box.width + 40}
                picked={picked?.id ?? null}
                onPick={onPickThreat}
              />
            )}
            {chipWidth === undefined || next === undefined ? null : (
              <PartChip
                box={box}
                threats={pins}
                width={chipWidth}
                picked={isPicked && picked !== null}
                listId={peek === box.id ? listId : null}
                onPeek={(event) => {
                  onPeek(event, box.id);
                }}
                onPick={() => {
                  onPickMore(next.id, box.id);
                }}
              />
            )}
            {band !== null &&
            chipWidth === undefined &&
            others > 0 &&
            next !== undefined ? (
              <MoreBadge
                count={others}
                part={box.id}
                label={`${String(others)} ${picked === null ? "" : "more "}${others === 1 ? "threat" : "threats"} on ${box.name}`}
                right={box.x + box.width + BADGE_OUT}
                y={box.y}
                onPick={() => {
                  onPickMore(next.id, box.id);
                }}
              />
            ) : null}
          </g>
        );
      })}
      {peekBox === undefined || peekWidth === undefined ? null : (
        <ChipList
          id={listId}
          box={peekBox}
          chipWidth={peekWidth}
          threats={pinsOf.get(peekBox.id) ?? []}
          view={view}
        />
      )}
      {tipArrow === undefined ? null : (
        <text
          className="flow-tip"
          aria-hidden="true"
          data-flow={tipArrow.id}
          x={tipArrow.labelAt.x}
          y={labelTop(tipArrow)}
        >
          <LabelLines arrow={tipArrow} />
        </text>
      )}
    </g>
  );
}

/** Which severity a chip segment or list row takes its color from. */
const toneOf = (threat: ReviewedThreat): string =>
  threat.review.status === "dismissed"
    ? "dismissed"
    : threat.severity.toLowerCase();

/**
 * A part's severity chip, on its box's top right edge: its shown threats
 * counted by severity in words, worst first, each segment in its
 * severity's token color, then a neutral "N dismissed". One keyboard stop
 * named "<part>: N threats, 2 high, 1 medium". Hovering it or giving it
 * keyboard focus shows the part's list (ChipList); the mouse leaving
 * hides it only while it has no keyboard focus. Escape hides it and keeps
 * focus here.
 * A click, Enter or Space picks the part's next shown threat (nextOnPart).
 * The picked part's chip has a 2 px focused ring.
 */
export function PartChip({
  box,
  threats,
  width,
  picked,
  listId,
  onPeek,
  onPick,
}: {
  box: MapBox;
  /** The part's shown threats, in review order. */
  threats: readonly ReviewedThreat[];
  width: number;
  picked: boolean;
  /** The list's id while it shows, else null. */
  listId: string | null;
  /** The chip's hover, keyboard focus or Escape, for its list. */
  onPeek: (event: PeekEvent) => void;
  onPick: () => void;
}): ReactElement {
  const chip = partChipBounds(box, width);
  const segments = chipSegments(threats);
  const ring = PART_CHIP_RING - 1;
  return (
    <g
      className={picked ? "part-chip picked" : "part-chip"}
      role="button"
      tabIndex={0}
      aria-label={chipLabel(box.name, threats)}
      aria-current={picked ? "true" : undefined}
      aria-describedby={listId ?? undefined}
      data-part={box.id}
      onClick={onPick}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onPick();
        } else if (event.key === "Escape" && listId !== null) {
          // Hides the list only; focus stays on the chip.
          event.preventDefault();
          event.stopPropagation();
          onPeek("escape");
        }
      }}
      onMouseEnter={() => {
        onPeek("enter");
      }}
      onMouseLeave={() => {
        onPeek("leave");
      }}
      onFocus={(event) => {
        // A click focuses the chip too; only keyboard focus holds the list.
        if (keyboardFocus(event.currentTarget)) {
          onPeek("focus");
        }
      }}
      onBlur={() => {
        onPeek("blur");
      }}
    >
      {picked ? (
        <rect
          className="part-chip-ring"
          x={chip.x - ring}
          y={chip.y - ring}
          width={chip.w + 2 * ring}
          height={chip.h + 2 * ring}
          rx={(chip.h + 2 * ring) / 2}
        />
      ) : null}
      <rect
        className="part-chip-box"
        x={chip.x}
        y={chip.y}
        width={chip.w}
        height={chip.h}
        rx={chip.h / 2}
      />
      <text x={chip.x + chip.w / 2} y={chip.y + chip.h / 2} aria-hidden="true">
        {segments.map((segment, index) => (
          <Fragment key={segment.level}>
            {index === 0 ? null : (
              <tspan className="part-chip-join">{CHIP_JOIN}</tspan>
            )}
            <tspan className={`part-chip-seg seg-${segment.level}`}>
              {segmentText(segment)}
            </tspan>
          </Fragment>
        ))}
      </text>
    </g>
  );
}

/** One row of a chip's list, in drawing units. */
const LIST_ROW = 16;
const LIST_PAD = 6;
/** Rough width of one list character (11 px). */
const LIST_CHAR = 6.2;
/** The most title characters a list row shows before it is cut. */
const LIST_TITLE_MAX = 60;

/** A list row's severity word: the severity, or "Dismissed". */
const rowWord = (threat: ReviewedThreat): string =>
  threat.review.status === "dismissed" ? "Dismissed" : threat.severity;

const cutTitle = (title: string): string =>
  title.length <= LIST_TITLE_MAX
    ? title
    : `${title.slice(0, LIST_TITLE_MAX - 1)}…`;

/**
 * A part chip's list, drawn on top of the map while the chip is hovered
 * or has keyboard focus: one row per shown threat on the part, worst
 * first, the severity word in its color then the title, no number. Never
 * over its part's box or name: above the chip, right-aligned to it, or
 * under the box when there is no room above in the view (chipListAt).
 * The chip's aria-describedby points here.
 */
function ChipList({
  id,
  box,
  chipWidth,
  threats,
  view,
}: {
  id: string;
  box: MapBox;
  chipWidth: number;
  threats: readonly ReviewedThreat[];
  view: Box;
}): ReactElement {
  const rows = chipOrder(threats);
  const longest = Math.max(
    ...rows.map(
      (threat) => rowWord(threat).length + 1 + cutTitle(threat.title).length,
    ),
  );
  const w = Math.ceil(longest * LIST_CHAR + 2 * LIST_PAD);
  const h = rows.length * LIST_ROW + LIST_PAD;
  const { x, y } = chipListAt(box, chipWidth, { w, h }, view);
  return (
    <g className="chip-list" id={id} role="list">
      <rect x={x} y={y} width={w} height={h} rx={3} />
      {rows.map((threat, index) => (
        <text
          key={threat.id}
          role="listitem"
          x={x + LIST_PAD}
          y={y + LIST_PAD / 2 + LIST_ROW * index + LIST_ROW / 2}
        >
          <tspan className={`chip-list-word seg-${toneOf(threat)}`}>
            {rowWord(threat)}
          </tspan>{" "}
          {cutTitle(threat.title)}
        </text>
      ))}
    </g>
  );
}

/** The band's "+N" badge height. */
const BADGE_HEIGHT = 18;

/**
 * The band's neutral "+N" on a part with no chip: how many shown threats
 * it has. A button for the keyboard, in drawing order, named "N more
 * threats on <part>" ("N threats" with none picked); a click, Enter or
 * Space picks the part's next threat (nextOnPart).
 */
export function MoreBadge({
  count,
  part,
  label,
  right,
  y,
  onPick,
}: {
  count: number;
  /** The part's id, to find this badge again after a pick. */
  part: string;
  label: string;
  /** The badge's right edge. */
  right: number;
  y: number;
  onPick: () => void;
}): ReactElement {
  const text = `+${String(count)}`;
  // shortcut: about 7 px per character at 11 px, fine for "+1" to "+999".
  const width = 10 + text.length * 7;
  return (
    <g
      className="more-badge"
      role="button"
      tabIndex={0}
      aria-label={label}
      data-part={part}
      onClick={onPick}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onPick();
        }
      }}
    >
      <rect
        x={right - width}
        y={y - BADGE_HEIGHT / 2}
        width={width}
        height={BADGE_HEIGHT}
        rx={BADGE_HEIGHT / 2}
      />
      <text x={right - width / 2} y={y}>
        {text}
      </text>
    </g>
  );
}

/** A chip's height on the map. */
const CHIP_HEIGHT = 20;

/**
 * A part's chips on the stories map, along its top edge from the left:
 * a story key per accepted threat in its severity color (a squarer chip
 * for critical), "+N" for keys that don't fit, a dashed "Dismissed" and
 * "N open". A key chip is a button that picks its threat for the trail.
 */
function ChipRow({
  chips,
  x,
  y,
  room,
  picked,
  onPick,
}: {
  chips: PartChips;
  x: number;
  y: number;
  room: number;
  picked: string | null;
  onPick: (threatId: string) => void;
}): ReactElement {
  const { keys, more } = fitChips(chips, room);
  const items: ReactElement[] = [];
  let at = x;
  const top = y - CHIP_HEIGHT / 2;
  const plain = (key: string, label: string, className: string): void => {
    const width = chipWidth(label);
    items.push(
      <g key={key} className={`chip ${className}`}>
        <rect
          x={at}
          y={top}
          width={width}
          height={CHIP_HEIGHT}
          rx={CHIP_HEIGHT / 2}
        />
        <text x={at + width / 2} y={y}>
          {label}
        </text>
      </g>,
    );
    at += width + CHIP_GAP;
  };
  for (const threat of keys) {
    const label = threat.story?.key ?? "";
    const width = chipWidth(label);
    const level = threat.severity.toLowerCase();
    const pick = (): void => {
      onPick(threat.id);
    };
    items.push(
      <g
        key={threat.id}
        className={`chip chip-key sev-${level}${threat.id === picked ? " picked" : ""}`}
        role="button"
        tabIndex={0}
        aria-label={`${label}, ${threat.severity}: ${threat.title}`}
        aria-pressed={threat.id === picked}
        onClick={pick}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            pick();
          }
        }}
      >
        <rect
          x={at}
          y={top}
          width={width}
          height={CHIP_HEIGHT}
          rx={threat.severity === "Critical" ? 4 : CHIP_HEIGHT / 2}
        />
        <text x={at + width / 2} y={y}>
          {label}
        </text>
      </g>,
    );
    at += width + CHIP_GAP;
  }
  if (more > 0) {
    plain("more", `+${String(more)}`, "chip-more");
  }
  if (chips.dismissed > 0) {
    plain("dismissed", "Dismissed", "chip-dismissed");
  }
  if (chips.open > 0) {
    plain("open", `${String(chips.open)} open`, "chip-open");
  }
  return <g className="chips">{items}</g>;
}

const count = (n: number, one: string): string =>
  `${String(n)} ${one}${n === 1 ? "" : "s"}`;

/**
 * The band as a summary, when the whole map would draw names under
 * 11 px: one box per trust boundary with its part and threat counts. As
 * `text`, under 600 px wide, one line per boundary in place of a box.
 */
export function BandSummary({
  zones,
  text = false,
}: {
  zones: readonly ZoneSummary[];
  text?: boolean;
}): ReactElement {
  return (
    <ul
      className={text ? "band-summary band-summary-text" : "band-summary"}
      aria-label="Map summary by trust boundary"
    >
      {zones.map((zone) => (
        <li key={zone.id ?? ""} className="band-zone">
          <span className="band-zone-name">{zone.name}</span>
          {text ? ": " : null}
          <span className="band-zone-counts">
            {`${count(zone.parts, "part")}, ${count(zone.threats, "threat")}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What a flow strip name picks: its part, and the part's first shown
 * threat in review order, or null when the Show filter shows none. */
export interface StripTarget {
  part: string;
  threat: string | null;
}

/** One arrow in the flow strip, read as "flows to". */
const stripArrow = (
  <span className="flow-strip-arrow" role="img" aria-label="flows to">
    →
  </span>
);

/** The two-way arrow between a part that both feeds and reads the picked
 * part and the picked part. */
const twoWayArrow = (
  <span className="flow-strip-arrow" role="img" aria-label="feeds and reads">
    ↔
  </span>
);

/**
 * The band with a threat picked, under 600 px wide or wherever the focus
 * view would not fit with names at 11 px: the parts that only flow into
 * its part, then " · " and the parts that flow both ways with a two-way
 * arrow, its part in bold, and the parts it only flows to, joined by
 * arrows, as text that wraps, so nothing is cut and names keep the body
 * size. Each part shows once. A name whose part has a shown threat (`targets`) is a button that
 * picks that threat; the picked part's is aria-current. A part with no
 * shown threat stays plain text.
 */
export function FlowStripView({
  strip,
  targets,
  onPick,
}: {
  strip: FlowStripModel;
  targets?: FlowStripModel<StripTarget>;
  onPick?: (threatId: string) => void;
}): ReactElement {
  const name = (
    text: string,
    target: StripTarget | undefined,
    picked: boolean,
  ): ReactElement | string => {
    if (target?.threat == null || onPick === undefined) {
      return picked ? (
        <strong className="flow-strip-picked">{text}</strong>
      ) : (
        text
      );
    }
    const threatId = target.threat;
    return (
      <button
        type="button"
        className={
          picked ? "flow-strip-part flow-strip-picked" : "flow-strip-part"
        }
        data-part={target.part}
        aria-current={picked ? "true" : undefined}
        onClick={() => {
          onPick(threatId);
        }}
      >
        {text}
      </button>
    );
  };
  const side = (
    names: readonly string[],
    sideTargets: readonly StripTarget[] | undefined,
  ): ReactElement => (
    <span className="flow-strip-side">
      {names.map((text, index) => (
        <Fragment key={index}>
          {index === 0 ? null : ", "}
          {name(text, sideTargets?.[index], false)}
        </Fragment>
      ))}
    </span>
  );
  const twoWay = strip.twoWay ?? [];
  return (
    <p
      className="flow-strip"
      role="group"
      aria-label={`${strip.picked} and the parts one flow away`}
    >
      {strip.upstream.length === 0 ? null : (
        <>
          {side(strip.upstream, targets?.upstream)} {stripArrow}{" "}
        </>
      )}
      {strip.upstream.length === 0 || twoWay.length === 0 ? null : (
        <>
          <span className="flow-strip-sep" aria-hidden="true">
            ·
          </span>{" "}
        </>
      )}
      {twoWay.length === 0 ? null : (
        <>
          {side(twoWay, targets?.twoWay)} {twoWayArrow}{" "}
        </>
      )}
      {name(strip.picked, targets?.picked, true)}
      {strip.downstream.length === 0 ? null : (
        <>
          {" "}
          {stripArrow} {side(strip.downstream, targets?.downstream)}
        </>
      )}
    </p>
  );
}

/**
 * Over the band, outside its frame, in every band state: "Open full map"
 * at the right, which switches the review to Map only, and on the
 * summary a note on the left saying why it is a summary.
 */
export function BandHead({
  summary,
  onOpenFullMap,
}: {
  summary: boolean;
  onOpenFullMap: (() => void) | undefined;
}): ReactElement {
  return (
    <div className="band-head">
      {summary ? (
        <p className="band-head-note">Too small to read here.</p>
      ) : null}
      {onOpenFullMap === undefined ? null : (
        <button
          type="button"
          className="link-button open-full-map"
          onClick={onOpenFullMap}
        >
          Open full map
        </button>
      )}
    </div>
  );
}

/** A view box: the part of the drawing that shows. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ZOOM_STEP = 1.25;
const MIN_SCALE = 0.25;
const MAX_SCALE = 4;

/** The band's frame before it is measured: 1440 wide less the panel. */
export const DEFAULT_FRAME: Frame = { width: 960, height: 250 };

/**
 * The band frame's size in px, kept current with a ResizeObserver, which
 * also reports the first size. DEFAULT_FRAME until then, or off the band.
 * While the frame holds text (`band-text`) only its width is taken: the
 * height stays the drawing's. The state is the caller's, so it outlives a
 * remount.
 */
function useFrame(
  ref: RefObject<HTMLDivElement | null>,
  on: boolean,
  [frame, setFrame]: [Frame, Dispatch<SetStateAction<Frame>>],
): Frame {
  useEffect(() => {
    const element = ref.current;
    if (!on || element === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: measured } = element;
      if (width > 0 && measured > 0) {
        setFrame((current) => {
          // Text in the frame (band-text: the flow strip or the summary
          // lines) sizes it to its lines. Keep the drawing's height, or a
          // short strip would make every later focus view a strip too.
          const height = element.classList.contains("band-text")
            ? current.height
            : measured;
          return current.width === width && current.height === height
            ? current
            : { width, height };
        });
      }
    });
    observer.observe(element);
    return (): void => {
      observer.disconnect();
    };
  }, [ref, on, setFrame]);
  return frame;
}

/**
 * The full map with pan (drag), zoom (buttons) and fit. It moves the SVG
 * view box, so it needs no inline styles, which Forge's CSP blocks. On
 * the band it has no zoom buttons and no drag, only "Open full map" over
 * the frame (BandHead); it fits the band (fitBand) through the SVG's
 * width and height attributes, which are the frame's, so nothing
 * scrolls. Given a focus model on the band, it lays that out on its own
 * and fits it whole to the measured frame (fitFocus) in place of the
 * whole map. Under STRIP_MAX px, or where the focus view would draw
 * names under 11 px, it shows `narrow` (text) in the same measured
 * frame, so a wider band brings the drawing back.
 */
function PanZoom({
  layout: whole,
  focus,
  picked,
  pickedThreat,
  band,
  summary,
  narrow,
  frameState,
  onOpenFullMap,
  chips,
  children,
}: {
  layout: MapLayout;
  /** The focus view's model, or null to draw the whole map. */
  focus: Pick<SystemModel, "components" | "flows" | "boundaries"> | null;
  picked: string | null;
  /** The picked threat's id. On the band a new one remounts the drawing's
   * band-fade group, which fades it in (styles.css). */
  pickedThreat: string | null;
  band: boolean;
  /** The band's summary, shown in place of the drawing when the whole
   * map would draw names under 11 px; null off the band. */
  summary: ReactElement | null;
  /** The band under STRIP_MAX px wide, or a focus view too large to fit:
   * the flow strip, or the summary as text; null off the band. */
  narrow: ReactElement | null;
  /** The measured frame's state, held by ThreatMap across remounts. */
  frameState: [Frame, Dispatch<SetStateAction<Frame>>];
  onOpenFullMap: (() => void) | undefined;
  /** The parts that show a chip, with its width: the fit keeps them in. */
  chips: ReadonlyMap<string, number>;
  /** Draws a layout, given the view box that shows. */
  children: (layout: MapLayout, view: Box) => ReactElement;
}): ReactElement {
  const frameRef = useRef<HTMLDivElement>(null);
  const frame = useFrame(frameRef, band, frameState);
  const focused = useMemo(
    () =>
      band && focus !== null && frame.width >= STRIP_MAX
        ? fitFocus(focus, frame, chips)
        : null,
    [band, focus, frame, chips],
  );
  // The flow strip in place of a focus view that won't fit, at any width.
  const narrowed =
    band &&
    narrow !== null &&
    (frame.width < STRIP_MAX || focused?.strip === true);
  const layout = focused?.layout ?? whole;
  const { width, height, boxes } = layout;
  const label = `Map of ${String(boxes.length)} parts and ${String(layout.arrows.length)} flows`;
  const wholeFit =
    band && !narrowed && focused === null ? fitBand(layout, frame) : null;
  const fitted = focused ?? wholeFit;
  const summarized = wholeFit?.summary === true && summary !== null;
  // null is the fit view; zooming or dragging sets a view box of its own.
  const [view, setView] = useState<Box | null>(null);
  const box = view ?? fitted?.box ?? { x: 0, y: 0, w: width, h: height };
  const drag = useRef<{ x: number; y: number; box: Box } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const fit = (): void => {
    setView(null);
  };
  // Zoomed in, bring a newly picked part to the middle. Set while
  // rendering, React's pattern for state that follows a prop.
  const [lastPicked, setLastPicked] = useState(picked);
  if (picked !== lastPicked) {
    setLastPicked(picked);
    const node = boxes.find(({ id }) => id === picked);
    if (node !== undefined && box.w < width) {
      setView({
        ...box,
        x: node.x + node.width / 2 - box.w / 2,
        y: node.y + node.height / 2 - box.h / 2,
      });
    }
  }
  const zoom = (factor: number): void => {
    const w = box.w / factor;
    const h = box.h / factor;
    const relative = width / w;
    if (relative < MIN_SCALE || relative > MAX_SCALE) {
      return;
    }
    // Zoom on the picked part when there is one, else on the middle.
    const node = boxes.find(({ id }) => id === picked);
    const cx = node === undefined ? box.x + box.w / 2 : node.x + node.width / 2;
    const cy =
      node === undefined ? box.y + box.h / 2 : node.y + node.height / 2;
    setView({ x: cx - w / 2, y: cy - h / 2, w, h });
  };
  const onDown = (event: PointerEvent<SVGSVGElement>): void => {
    drag.current = { x: event.clientX, y: event.clientY, box };
  };
  const onMove = (event: PointerEvent<SVGSVGElement>): void => {
    const start = drag.current;
    const rect = svg.current?.getBoundingClientRect();
    if (start === null || rect === undefined || rect.width === 0) {
      return;
    }
    const per = Math.max(start.box.w / rect.width, start.box.h / rect.height);
    setView({
      ...start.box,
      x: start.box.x - (event.clientX - start.x) * per,
      y: start.box.y - (event.clientY - start.y) * per,
    });
  };
  const onUp = (): void => {
    drag.current = null;
  };
  return (
    <div className={band ? "pan-zoom fit-band" : "pan-zoom"}>
      {band ? (
        <BandHead
          summary={summarized || (narrowed && picked === null)}
          onOpenFullMap={onOpenFullMap}
        />
      ) : (
        <div className="map-tools" role="toolbar" aria-label="Map view">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => {
              zoom(ZOOM_STEP);
            }}
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => {
              zoom(1 / ZOOM_STEP);
            }}
          >
            −
          </button>
          <button type="button" onClick={fit}>
            Fit
          </button>
        </div>
      )}
      <div
        className={narrowed ? "map-scroll band-text" : "map-scroll"}
        ref={frameRef}
      >
        {narrowed ? (
          narrow
        ) : summarized ? (
          summary
        ) : (
          <svg
            ref={svg}
            className={fitted === null ? "pannable" : "pannable fit-width"}
            width={fitted?.width}
            height={fitted?.height}
            viewBox={`${String(box.x)} ${String(box.y)} ${String(box.w)} ${String(box.h)}`}
            preserveAspectRatio="xMidYMid meet"
            role="group"
            aria-label={band ? label : `${label}. Drag to pan.`}
            {...(band
              ? {}
              : {
                  onPointerDown: onDown,
                  onPointerMove: onMove,
                  onPointerUp: onUp,
                  onPointerLeave: onUp,
                  onPointerCancel: onUp,
                })}
          >
            {band ? (
              <g key={pickedThreat ?? ""} className="band-fade">
                {children(layout, box)}
              </g>
            ) : (
              children(layout, box)
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

/**
 * One flow: its line, arrowhead and label. A label `hidden` because it
 * would touch something (shownLabels) stays in the drawing, see-through,
 * for screen readers; the flow is then a keyboard stop named "Flow: <from>
 * to <to>: <data>", and hovering or focusing it shows the label on top of
 * the drawing (onTip).
 */
function Arrow({
  arrow,
  from,
  to,
  picked,
  hidden,
  onTip,
}: {
  arrow: MapArrow;
  /** The names of the parts it flows from and to. */
  from: string;
  to: string;
  /** The picked threat's severity when the flow touches its part. */
  picked: string | null;
  /** Its label would touch something, so it shows on hover or focus. */
  hidden: boolean;
  /** Shows (an id) or clears (null) a hidden label on top. */
  onTip: (id: string | null) => void;
}): ReactElement {
  const d = arrow.points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x},${y}`)
    .join(" ");
  const classes = [
    "flow",
    arrow.crossesBoundary ? "crosses" : "",
    picked === null ? "" : `picked-flow sev-stroke-${picked}`,
    hidden ? "label-off" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const show = (): void => {
    onTip(arrow.id);
  };
  const clear = (): void => {
    onTip(null);
  };
  return (
    <g
      className={classes}
      role="group"
      aria-label={`Flow: ${from} to ${to}: ${arrow.data}`}
      data-flow={arrow.id}
      {...(hidden
        ? {
            tabIndex: 0,
            onMouseEnter: show,
            onMouseLeave: clear,
            onFocus: show,
            onBlur: clear,
          }
        : {})}
    >
      <title>
        {arrow.crossesBoundary
          ? `${arrow.data} (crosses a trust boundary)`
          : arrow.data}
      </title>
      <path
        d={d}
        markerEnd={
          picked === null ? "url(#rebar-arrow)" : "url(#rebar-arrow-picked)"
        }
      />
      {hidden ? <path className="flow-hit" d={d} /> : null}
      <text
        className={hidden ? "flow-label label-hidden" : "flow-label"}
        x={arrow.labelAt.x}
        y={labelTop(arrow)}
      >
        <LabelLines arrow={arrow} />
      </text>
    </g>
  );
}

/**
 * A flow label's text, wrapped (labelLines): one tspan per line, each
 * LABEL_LINE under the last, from the text's own x and y (labelTop). The
 * lines keep their spaces, so the text reads as the whole label.
 */
function LabelLines({
  arrow,
}: {
  arrow: Pick<MapArrow, "label" | "labelAt">;
}): ReactElement {
  return (
    <>
      {labelLines(arrow.label).map((line, index) => (
        <tspan
          key={index}
          x={arrow.labelAt.x}
          dy={index === 0 ? undefined : LABEL_LINE}
        >
          {line}
        </tspan>
      ))}
    </>
  );
}
