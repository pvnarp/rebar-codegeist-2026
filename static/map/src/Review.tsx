import { makeInvoke, view as forgeView } from "@forge/bridge";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import type {
  Definitions,
  PageBlock,
  ReviewRequest,
  ReviewedThreat,
  SentenceSection,
  Severity,
} from "../../../src/api/types";
import { touchedParts } from "../../../src/drift/diff";
import type { Actions, ReadyView, ReviewStart } from "./App";
import { useGraphContext } from "./GraphContext";
import { NoticeText } from "./JiraLink";
import { Logo } from "./Logo";
import { placeThreats } from "./map";
import { PageView, countListId } from "./PageView";
import {
  anchors,
  createButton,
  pageOrder,
  pageRows,
  pinsByRow,
  positionText,
  sectionOf,
  stepThreat,
} from "./review-model";
import { sourceSentences } from "./source";
import { StoriesMap } from "./StoriesMap";
import { storiesToCreate } from "./StoriesPanel";
import { WORST_FIRST, reviewProgress } from "./summary";
import {
  ThreatDetail,
  acceptRequest,
  toggleRow,
  type DetailRow,
} from "./ThreatDetail";
import { AddThreatForm } from "./ThreatForm";
import { ThreatMap } from "./ThreatMap";
import { closesList, reviewKey } from "./keys";
import {
  KeysHelp,
  MoreMenu,
  Popover,
  SeverityBar,
  ShowMenu,
  escapePopover,
  passesFilter,
  showLabel,
  type PopoverName,
} from "./ReviewControls";

const invoke = makeInvoke<Definitions>();

interface Props extends Actions {
  view: ReadyView;
  siteUrl: string | null;
  start: ReviewStart;
}

/** What the work area shows. */
export type ReviewMode = "page-and-map" | "map-only" | "page-only";

const MODES: readonly { value: ReviewMode; label: string }[] = [
  { value: "page-and-map", label: "Page and map" },
  { value: "map-only", label: "Map only" },
  { value: "page-only", label: "Page only" },
];

/** The page's blocks and sections for the page area, once loaded. */
interface PageShape {
  blocks: PageBlock[] | null;
  sections: SentenceSection[];
}

/**
 * The small-screen layout's width, the same as the narrow block in
 * styles.css: below it the open threat is a card under its sentence.
 */
export const NARROW_QUERY = "(max-width: 760px)";

/** Calls `onChange` when the window crosses NARROW_QUERY. */
function onNarrowChange(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") {
    return (): void => undefined;
  }
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", onChange);
  return (): void => {
    query.removeEventListener("change", onChange);
  };
}

/** Whether the window is at the small-screen width now. */
function isNarrow(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(NARROW_QUERY).matches
  );
}

/** Whether the person asked the system for less motion. */
function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The full-screen review, in a Forge modal: the page is the threat model.
 * A quiet top bar (severity bar, progress, Create stories, More, Close),
 * a toolbar (modes, the Show filter menu, Keys); a map
 * band and the design page itself, each threat a severity tag or chip,
 * with no number;
 * and the picked threat in a panel on the right. One picked threat
 * drives the gutter, map and panel. On a small screen the header takes
 * two lines, More sits beside the modes, and the picked threat is a card
 * under its sentence instead of a panel. Keys: j, k and the
 * arrows step through the threats in page order, a accepts, d dismisses.
 */
export function Review({
  view,
  siteUrl,
  start,
  onReview,
  onEdit,
  onAdd,
  onPickSection,
  onCreateStories,
}: Props): ReactElement {
  const { state, busy, message, notice, created } = view;
  const { draft, model, sentences, canEdit, secondLook, jira } = state;
  const threats = useMemo(() => draft?.threats ?? [], [draft]);
  const placement = useMemo(
    () => placeThreats(model?.status === "ready" ? model.model : null, threats),
    [model, threats],
  );

  const page = usePageShape(draft?.pageVersion ?? null);
  const narrow = useSyncExternalStore(onNarrowChange, isNarrow, () => false);
  const graph = useGraphContext();
  const rows = useMemo(
    () => pageRows(page.blocks, sentences, page.sections),
    [page, sentences],
  );
  const anchorOf = useMemo(
    () => anchors(threats, sentences),
    [threats, sentences],
  );
  const ordered = useMemo(
    () => pageOrder(threats, anchorOf),
    [threats, anchorOf],
  );
  const threatOf = useMemo(
    () => new Map(threats.map((threat) => [threat.id, threat])),
    [threats],
  );

  const [levels, setLevels] = useState<ReadonlySet<Severity>>(new Set());
  const [toReview, setToReview] = useState(false);
  const [showDismissed, setShowDismissed] = useState(false);
  useEffect(() => {
    // Start from the site default; a failure keeps dismissed hidden.
    invoke("loadSettings", { askAdmin: false }).then(
      (response) => {
        if (response.ok && response.settings.showDismissed) {
          setShowDismissed(true);
        }
      },
      (error: unknown) => {
        console.error("Couldn't load the Rebar settings", error);
      },
    );
  }, []);

  // A threat opened from the card shows even when a filter would hide it.
  const [pinned, setPinned] = useState(start.threatId ?? null);
  const shown = ordered.filter(
    (threat) =>
      threat.id === pinned ||
      passesFilter(threat, { levels, toReview, showDismissed }),
  );
  const [pickedId, setPickedId] = useState<string | null>(
    start.threatId ?? null,
  );
  const picked =
    shown.find(({ id }) => id === pickedId) ??
    shown.find(({ review }) => review.status === "draft") ??
    shown[0] ??
    null;
  const pickedSids = useMemo(
    () =>
      picked === null ? new Set<string>() : sourceSentences(picked, sentences),
    [picked, sentences],
  );

  const [mode, setMode] = useState<ReviewMode>(
    start.focus === "map" ? "map-only" : "page-and-map",
  );
  // The stories map shows after Create stories makes any, and on demand
  // once there are stories. Set while rendering, as state that follows a
  // prop.
  const [stories, setStories] = useState(start.focus === "stories");
  const [lastCreated, setLastCreated] = useState(created);
  if (created !== lastCreated) {
    setLastCreated(created);
    if ((created?.length ?? 0) > 0) {
      setStories(true);
    }
  }
  const anyStory = threats.some(({ story }) => story !== null);
  const [adding, setAdding] = useState(false);
  // Whether the picked threat's Edit form is open; shortcuts wait for it.
  const [editing, setEditing] = useState(false);
  const onEditing = useCallback((open: boolean) => {
    setEditing(open);
  }, []);
  const [dismissing, setDismissing] = useState(false);
  // The detail panel's open rows. Held here, not in the panel, which is
  // drawn anew for each threat, so they stay open while the review does.
  const [openRows, setOpenRows] = useState<ReadonlySet<DetailRow>>(new Set());
  // The header or toolbar popover that is open: Show, More or Keys.
  const [popover, setPopover] = useState<PopoverName | null>(null);
  // A press anywhere but inside a popover or on its button closes it.
  useEffect(() => {
    if (popover === null) {
      return undefined;
    }
    const away = (event: PointerEvent): void => {
      if (
        !(event.target instanceof Element) ||
        event.target.closest(".popover-wrap") === null
      ) {
        setPopover(null);
      }
    };
    document.addEventListener("pointerdown", away);
    return (): void => {
      document.removeEventListener("pointerdown", away);
    };
  }, [popover]);
  // The sentence whose +N badge's threat list is pinned open.
  const [listSid, setListSid] = useState<string | null>(null);
  // The sentence whose gutter tag or +N is hovered or focused: its list
  // shows until Esc, blur or the mouse leaving.
  const [peekSid, setPeekSid] = useState<string | null>(null);
  // Closing from inside the list puts focus back on its badge.
  const onList = (sid: string | null): void => {
    if (
      sid === null &&
      listSid !== null &&
      document.activeElement?.closest(".count-list") != null
    ) {
      document
        .querySelector<HTMLElement>(`[aria-controls="${countListId(listSid)}"]`)
        ?.focus({ preventScroll: true });
    }
    setListSid(sid);
  };
  // A press anywhere but a list or a +N badge closes the list.
  useEffect(() => {
    if (listSid === null) {
      return undefined;
    }
    const away = (event: PointerEvent): void => {
      if (
        !(event.target instanceof Element) ||
        event.target.closest(".count-list, .gutter-more") === null
      ) {
        setListSid(null);
      }
    };
    document.addEventListener("pointerdown", away);
    return (): void => {
      document.removeEventListener("pointerdown", away);
    };
  }, [listSid]);

  // Whether the list "11 of 17" opens is open; keys wait while it is.
  const [orderOpen, setOrderOpen] = useState(false);
  // A press anywhere but the list or its button closes it.
  useEffect(() => {
    if (!orderOpen) {
      return undefined;
    }
    const away = (event: PointerEvent): void => {
      if (
        !(event.target instanceof Element) ||
        event.target.closest(".order-wrap") === null
      ) {
        setOrderOpen(false);
      }
    };
    document.addEventListener("pointerdown", away);
    return (): void => {
      document.removeEventListener("pointerdown", away);
    };
  }, [orderOpen]);
  // The threat just picked from that list, to show once it is drawn.
  const pickedInOrder = useRef<string | null>(null);

  const showSentence = (sid: string): void => {
    document.getElementById(`sentence-${sid}`)?.scrollIntoView({
      // On a small screen, the top, so its card shows under it.
      block: narrow ? "start" : "center",
      behavior: reducedMotion() ? "auto" : "smooth",
    });
  };
  const pick = (id: string): void => {
    setPickedId(id);
    setDismissing(false);
    const sid = anchorOf.get(id);
    if (sid !== undefined) {
      showSentence(sid);
    }
  };
  // Picked from the list: close it, open the threat, then show its row
  // and put focus back on "11 of 17" once the new panel is drawn.
  const pickInOrder = (id: string): void => {
    setOrderOpen(false);
    setPickedId(id);
    setDismissing(false);
    pickedInOrder.current = id;
  };
  useEffect(() => {
    const id = pickedInOrder.current;
    if (id === null) {
      return;
    }
    pickedInOrder.current = null;
    focusOrderButton();
    const sid = anchorOf.get(id);
    if (sid !== undefined) {
      showRow(sid, narrow);
    }
  });
  const step = (by: 1 | -1): void => {
    const next = stepThreat(shown, picked?.id ?? null, by);
    if (next !== null) {
      pick(next);
    }
  };
  // After a decision, move on to the next threat still to review.
  const decide = (request: ReviewRequest): void => {
    onReview(request);
    if (request.decision === "reopen" || picked === null) {
      return;
    }
    const at = shown.indexOf(picked);
    const next =
      shown.slice(at + 1).find(({ review }) => review.status === "draft") ??
      shown.slice(0, at).find(({ review }) => review.status === "draft");
    if (next !== undefined) {
      setPinned(null);
      pick(next.id);
    }
  };

  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  const onKey = (event: KeyboardEvent): void => {
    // Esc closes the list "11 of 17" opens, not the review.
    if (orderOpen && closesList(event)) {
      event.preventDefault();
      setOrderOpen(false);
      focusOrderButton();
      return;
    }
    if (escapePopover(event, popover, document)) {
      event.preventDefault();
      setPopover(null);
      return;
    }
    if ((listSid !== null || peekSid !== null) && closesList(event)) {
      event.preventDefault();
      if (listSid !== null) {
        onList(null);
      }
      // After onList, whose refocus on +N would show the list again.
      setPeekSid(null);
      return;
    }
    // Keys wait while a form, a popover or the review-order list is open.
    const action = reviewKey(
      event,
      adding ||
        editing ||
        dismissing ||
        stories ||
        popover !== null ||
        orderOpen,
    );
    if (action === null) {
      return;
    }
    event.preventDefault();
    if (action === "next" || action === "previous") {
      step(action === "next" ? 1 : -1);
      return;
    }
    if (
      picked === null ||
      !canEdit ||
      busy ||
      picked.review.status !== "draft"
    ) {
      return;
    }
    if (action === "accept") {
      decide(acceptRequest(picked));
    } else {
      // Dismiss asks for a reason first.
      setDismissing(true);
    }
  };
  // The listener reads the latest render's handler.
  useEffect(() => {
    keys.current = onKey;
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => {
      keys.current(event);
    };
    window.addEventListener("keydown", listener);
    return (): void => {
      window.removeEventListener("keydown", listener);
    };
  }, []);

  // Opened at a threat, bring its sentence into view once the page shows.
  const shownStart = useRef(false);
  useEffect(() => {
    if (shownStart.current || page.loading || picked === null) {
      return;
    }
    shownStart.current = true;
    const sid = anchorOf.get(picked.id);
    if (sid !== undefined && start.threatId !== undefined) {
      document
        .getElementById(`sentence-${sid}`)
        ?.scrollIntoView({ block: "center" });
    }
  }, [page.loading, picked, anchorOf, start.threatId]);

  const progress = reviewProgress(threats);
  const waiting = draft === null ? 0 : storiesToCreate(draft);
  const create = createButton(waiting);
  const removed = new Set(secondLook?.removedQuotes ?? []);
  const shownIds = new Set(shown.map(({ id }) => id));
  const pins = pinsByRow(rows, shown, anchorOf);
  const unplaced = shown
    .filter(({ id }) => !anchorOf.has(id))
    .map(({ id }) => id);
  const citing = citations(shown, sentences);
  const citedBy = new Map(
    [...citing].flatMap(([sid, [worst]]) =>
      worst === undefined ? [] : [[sid, worst] as const],
    ),
  );
  const partOf = (threatId: string): { id: string; name: string } => {
    const id = placement.nodeOf.get(threatId) ?? "";
    return {
      id,
      name: placement.components.find((part) => part.id === id)?.name ?? "",
    };
  };
  const boundaryOf = (partId: string): string | null => {
    const zone = placement.components.find(({ id }) => id === partId)?.boundary;
    return zone == null
      ? null
      : (placement.boundaries.find(({ id }) => id === zone)?.name ?? null);
  };
  const parts = placement.components.filter(({ id }) =>
    threats.some((threat) => placement.nodeOf.get(threat.id) === id),
  );
  const counts = WORST_FIRST.map((severity) => ({
    severity,
    count: threats.filter(
      (threat) =>
        threat.severity === severity &&
        (showDismissed || threat.review.status !== "dismissed"),
    ).length,
  }));
  const dismissedCount = threats.filter(
    ({ review }) => review.status === "dismissed",
  ).length;
  const textOf = new Map(sentences.map(({ sid, text }) => [sid, text]));
  // The More menu: Stories map once there are stories, and Add a threat.
  const more = [
    {
      label: "Stories map",
      onSelect: anyStory
        ? (): void => {
            setPopover(null);
            setStories(true);
          }
        : null,
    },
    {
      label: "Add a threat",
      onSelect:
        canEdit && sentences.length > 0
          ? (): void => {
              setPopover(null);
              setAdding(true);
            }
          : null,
      disabled: busy || adding,
    },
  ];

  const addForm = (
    <AddThreatForm
      sentences={sentences}
      parts={parts.map(({ name }) => name)}
      busy={busy}
      onAdd={(request) => {
        setAdding(false);
        onAdd(request);
      }}
      onCancel={() => {
        setAdding(false);
      }}
    />
  );
  const detail =
    picked === null ? null : (
      <ThreatDetail
        key={picked.id}
        threat={picked}
        position={positionText(shown, picked.id)}
        order={{
          threats: shown.map(({ id, title, severity }) => ({
            id,
            title,
            severity,
          })),
          open: orderOpen,
          onOpen: setOrderOpen,
          onPick: pickInOrder,
        }}
        onStep={step}
        part={partOf(picked.id).name}
        boundary={boundaryOf(partOf(picked.id).id)}
        sources={picked.quotes.map((quote, index) => {
          const sid = picked.source[index] ?? "";
          return {
            sid,
            section: sectionOf(sid, page.sections),
            onPage: textOf.get(sid) === quote,
          };
        })}
        onShowInPage={(sid) => {
          if (mode === "map-only") {
            setMode("page-and-map");
            // Scroll once the page area is drawn.
            setTimeout(() => {
              showSentence(sid);
            }, 0);
          } else {
            showSentence(sid);
          }
        }}
        others={shown
          .filter(
            (other) =>
              other.id !== picked.id &&
              shownIds.has(other.id) &&
              placement.nodeOf.get(other.id) ===
                placement.nodeOf.get(picked.id),
          )
          .map((other) => ({
            id: other.id,
            title: other.title,
            severity: other.severity,
          }))}
        onPick={pick}
        canEdit={canEdit}
        busy={busy}
        siteUrl={siteUrl}
        quoteRemoved={removed.has(picked.id)}
        dismissing={dismissing}
        onDismissing={setDismissing}
        onReview={decide}
        onEdit={onEdit}
        onEditing={onEditing}
        owners={graph}
        openRows={openRows}
        card={narrow}
        onToggleRow={(row) => {
          setOpenRows((open) => toggleRow(open, row));
        }}
      />
    );
  // On a small screen there is no panel: the open threat is a card under
  // its sentence, or under the map in Map only, and Add a threat opens
  // above the map.
  const card = narrow && !(adding && canEdit) ? detail : null;

  return (
    <main className="rebar full review">
      <header className="review-top">
        <Logo size={24} />
        <p className="crumb">
          <span className="muted crumb-lead">Threat model for </span>
          <strong>{draft?.pageTitle ?? "this page"}</strong>
          {draft === null ? null : (
            <span className="muted">
              {" · version "}
              {draft.pageVersion}
            </span>
          )}
        </p>
        {stories ? null : <SeverityBar counts={counts} />}
        <p className="top-progress small">
          <svg
            className="bar-track"
            viewBox={`0 0 ${String(Math.max(1, progress.total))} 1`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <rect
              className="fill-progress"
              x={0}
              y={0}
              width={progress.done}
              height={1}
            />
          </svg>
          {progress.text}
        </p>
        <div className="top-actions">
          {canEdit ? (
            <button
              type="button"
              className="cta"
              disabled={busy || create.disabled || jira === null}
              title={
                jira === null
                  ? "Pick a Jira project on the card first"
                  : create.disabled
                    ? "Accept a threat to make its story"
                    : undefined
              }
              onClick={onCreateStories}
            >
              {create.label}
            </button>
          ) : null}
          {stories ? (
            <button
              type="button"
              onClick={() => {
                setStories(false);
              }}
            >
              Back to review
            </button>
          ) : !narrow && more.some(({ onSelect }) => onSelect !== null) ? (
            <Popover
              name="more"
              label="More"
              open={popover}
              onOpen={setPopover}
              role="menu"
              align="end"
            >
              <MoreMenu items={more} />
            </Popover>
          ) : null}
          <button
            type="button"
            className="subtle"
            onClick={() => {
              forgeView.close().catch((error: unknown) => {
                console.error("Couldn't close the review", error);
              });
            }}
          >
            Close
          </button>
        </div>
      </header>
      {message === null ? null : (
        <p className="error" role="alert">
          {message}
        </p>
      )}
      {notice === null || stories ? null : (
        <p className="notice" role="status">
          <NoticeText
            notice={notice}
            created={created ?? null}
            siteUrl={siteUrl}
          />
        </p>
      )}
      {stories ? (
        <StoriesMap state={state} sections={page.sections} siteUrl={siteUrl} />
      ) : (
        <div className={`review-body mode-${mode}`}>
          <div className="work">
            <div className="work-head">
              <div className="segmented" role="group" aria-label="What to show">
                {MODES.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    data-mode={value}
                    aria-pressed={mode === value}
                    onClick={() => {
                      setMode(value);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {narrow && more.some(({ onSelect }) => onSelect !== null) ? (
                <Popover
                  name="more"
                  label="More"
                  open={popover}
                  onOpen={setPopover}
                  role="menu"
                >
                  <MoreMenu items={more} />
                </Popover>
              ) : null}
              <Popover
                name="show"
                label={showLabel({ levels, toReview, showDismissed })}
                open={popover}
                onOpen={setPopover}
                role="menu"
              >
                <ShowMenu
                  filter={{ levels, toReview, showDismissed }}
                  counts={counts}
                  dismissedCount={dismissedCount}
                  onFilter={(next) => {
                    setPinned(null);
                    setLevels(next.levels);
                    setToReview(next.toReview);
                    setShowDismissed(next.showDismissed);
                  }}
                />
              </Popover>
              <div className="toolbar-end">
                <Popover
                  name="keys"
                  label="Keys"
                  title="Keyboard shortcuts"
                  open={popover}
                  onOpen={setPopover}
                  role="dialog"
                  align="end"
                >
                  <KeysHelp canEdit={canEdit} />
                </Popover>
              </div>
            </div>
            {narrow && adding && canEdit ? (
              <div className="narrow-form">{addForm}</div>
            ) : null}
            {narrow && picked === null && !(adding && canEdit) ? (
              <p className="muted narrow-empty">
                No threats match these filters.
              </p>
            ) : null}
            {mode === "page-only" ? null : (
              <section className="map-band" aria-label="Map">
                <ThreatMap
                  model={model}
                  threats={threats}
                  pinned={shown}
                  pickedThreatId={picked?.id ?? null}
                  onPickSection={canEdit && !busy ? onPickSection : null}
                  changed={
                    secondLook === null
                      ? undefined
                      : touchedParts(secondLook.changes)
                  }
                  onPickThreat={(id) => {
                    setPinned(id);
                    pick(id);
                  }}
                  aspect={mode === "map-only" ? 1.6 : 3.4}
                  band={mode === "page-and-map"}
                  onOpenFullMap={() => {
                    setMode("map-only");
                  }}
                />
              </section>
            )}
            {mode === "map-only" && card !== null ? (
              <div className="page-card">{card}</div>
            ) : null}
            {mode === "map-only" ? null : (
              <div className="page-wrap">
                <PageView
                  rows={rows}
                  sentences={sentences}
                  pins={pins}
                  unplaced={unplaced}
                  threatOf={threatOf}
                  anchorOf={anchorOf}
                  citedBy={citedBy}
                  picked={picked}
                  pickedSids={pickedSids}
                  onPick={pick}
                  listSid={listSid}
                  onList={onList}
                  peekSid={peekSid}
                  onPeek={setPeekSid}
                  card={card}
                />
              </div>
            )}
          </div>
          {narrow ? null : (
            <aside className="panel" aria-label="Picked threat">
              {adding && canEdit ? (
                <div className="detail-scroll">{addForm}</div>
              ) : picked === null ? (
                <p className="muted detail-scroll">
                  No threats match these filters.
                </p>
              ) : (
                detail
              )}
            </aside>
          )}
        </div>
      )}
    </main>
  );
}

/** Puts focus on the panel's or card's "11 of 17" button. */
function focusOrderButton(): void {
  document
    .querySelector<HTMLElement>(".detail-nav .order-button")
    ?.focus({ preventScroll: true });
}

/**
 * Brings a sentence's page row, with its gutter tag, into view. At full
 * width it scrolls the page's own scroll box, so the modal never moves; on
 * a small screen, where the page flows, the row goes to the top so its
 * card shows under it.
 */
function showRow(sid: string, narrow: boolean): void {
  const row = document
    .getElementById(`sentence-${sid}`)
    ?.closest<HTMLElement>(".page-row");
  if (row == null) {
    return;
  }
  const behavior: ScrollBehavior = reducedMotion() ? "auto" : "smooth";
  const box = row.closest<HTMLElement>(".page-view");
  if (narrow || box === null) {
    row.scrollIntoView({ block: "start", behavior });
    return;
  }
  const top =
    row.getBoundingClientRect().top -
    box.getBoundingClientRect().top +
    box.scrollTop;
  box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior });
}

/**
 * The shown threats citing each sentence still on the page, worst first,
 * in shown order within one severity.
 *
 * @param shown The threats shown.
 * @param sentences The saved sentences.
 * @returns The threats by sentence id.
 */
function citations(
  shown: readonly ReviewedThreat[],
  sentences: Parameters<typeof sourceSentences>[1],
): Map<string, ReviewedThreat[]> {
  const found = new Map<string, ReviewedThreat[]>();
  for (const threat of shown) {
    for (const sid of sourceSentences(threat, sentences)) {
      found.set(sid, [...(found.get(sid) ?? []), threat]);
    }
  }
  for (const list of found.values()) {
    list.sort(
      (a, b) =>
        WORST_FIRST.indexOf(a.severity) - WORST_FIRST.indexOf(b.severity),
    );
  }
  return found;
}

/**
 * Loads the page's blocks and sections for the page area, again when a
 * new draft is saved. Until they come, and when they fail, the page area
 * shows one row per sentence.
 */
function usePageShape(version: number | null): PageShape & {
  loading: boolean;
} {
  const [shape, setShape] = useState<PageShape & { loading: boolean }>({
    blocks: null,
    sections: [],
    loading: true,
  });
  useEffect(() => {
    if (version === null) {
      return undefined;
    }
    let stopped = false;
    invoke("pageBlocks").then(
      (response) => {
        if (stopped) {
          return;
        }
        setShape(
          response.ok
            ? {
                blocks: response.blocks,
                sections: response.sections,
                loading: false,
              }
            : { blocks: null, sections: [], loading: false },
        );
      },
      (error: unknown) => {
        console.error("Couldn't read the page's blocks", error);
        if (!stopped) {
          setShape({ blocks: null, sections: [], loading: false });
        }
      },
    );
    return (): void => {
      stopped = true;
    };
  }, [version]);
  return shape;
}
