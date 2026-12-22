import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import type {
  DismissReason,
  EditRequest,
  ReviewRequest,
  ReviewedThreat,
  StatusCategory,
  Stride,
} from "../../../src/api/types";
import type { GraphView } from "../../../src/graph/page-context";
import { JiraLink } from "./JiraLink";
import { orderListKey } from "./keys";
import { storyUrl } from "./links";
import { rowLabel, SeverityTag } from "./PageView";
import { DISMISS_LABELS } from "./ReviewControls";
import { STRIDE_WORDS } from "./summary";
import { EditThreatForm } from "./ThreatForm";

/** How each Jira status category reads until Jira names the status. */
const STATUS_LABELS: Record<StatusCategory, string> = {
  new: "To Do",
  indeterminate: "In Progress",
  done: "Done",
};

/** The question each STRIDE category asks, shown on hover. */
const STRIDE_QUESTIONS: Record<Stride, string> = {
  S: "Spoofing: can someone pretend to be someone or something else?",
  T: "Tampering: can someone change data they shouldn't?",
  R: "Repudiation: can someone deny what they did?",
  I: "Information disclosure: can data reach someone who shouldn't see it?",
  D: "Denial of service: can someone stop it working for others?",
  E: "Elevation of privilege: can someone do more than they're allowed?",
};

/** Dismiss reasons on the Dismiss button; Doesn't apply has its own. */
export const OTHER_REASONS: readonly DismissReason[] = [
  "already_handled",
  "accepted_risk",
  "duplicate",
];

/**
 * The accept request for a threat, with the hash of the text on screen,
 * so an accept of text that changed since is refused. A threat without
 * one is refused too.
 */
export function acceptRequest(threat: ReviewedThreat): ReviewRequest {
  return {
    threatId: threat.id,
    decision: "accept",
    bodyHash: threat.bodyHash ?? "",
  };
}

/** Every dismiss reason, in the order the Dismiss form asks. */
const ALL_REASONS: readonly DismissReason[] = [
  "not_applicable",
  ...OTHER_REASONS,
];

/** How each origin reads on its tag. */
const ORIGIN_TAGS: Record<ReviewedThreat["origin"], string> = {
  ai: "AI draft",
  rule: "Rule pack",
  person: "Added by a reviewer",
};

/** One of the threat's sentences: its id, section, and whether it's there. */
export interface QuoteSource {
  sid: string;
  section: string | null;
  /** False when the page no longer has the sentence as quoted. */
  onPage: boolean;
}

/** Another threat named in the panel, as its severity tag and title. */
export interface OtherThreat {
  id: string;
  title: string;
  severity: ReviewedThreat["severity"];
}

/** The list "11 of 17" opens: every shown threat, in review order. */
export interface OrderList {
  /** The threats the previous and next buttons step through, in order. */
  threats: readonly OtherThreat[];
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Opens a threat picked in the list. */
  onPick: (threatId: string) => void;
}

/** The id of the list "11 of 17" opens, for its button's aria-controls. */
export const ORDER_LIST_ID = "threat-order-list";

interface Props {
  threat: ReviewedThreat;
  /** "11 of 17", in page order. */
  position: string;
  /**
   * Makes "11 of 17" a button that opens every shown threat in review
   * order. Without it, "11 of 17" is text.
   */
  order?: OrderList;
  onStep: (by: 1 | -1) => void;
  /** The map part it sits on. */
  part: string;
  /** The trust boundary the part is in, if any. */
  boundary: string | null;
  /** Where each quote sits on the page, by its place in threat.quotes. */
  sources: readonly QuoteSource[];
  onShowInPage: (sid: string) => void;
  /** Other threats on the same part. */
  others: readonly OtherThreat[];
  onPick: (threatId: string) => void;
  canEdit: boolean;
  busy: boolean;
  siteUrl: string | null;
  /** Whether its cited sentence was removed from the page. */
  quoteRemoved: boolean;
  /** Whether the Dismiss form, asking for a reason, is open. */
  dismissing: boolean;
  onDismissing: (open: boolean) => void;
  onReview: (request: ReviewRequest) => void;
  onEdit: (request: EditRequest) => void;
  /** Told when the Edit form opens or closes. */
  onEditing: (open: boolean) => void;
  /**
   * The page's owners from Teamwork Graph, for the Page owners row. No
   * row without it.
   */
  owners?: GraphView;
  /** The collapsed rows open now; the review keeps them across threats. */
  openRows?: ReadonlySet<DetailRow>;
  onToggleRow?: (row: DetailRow) => void;
  /**
   * Draw it as a card under its sentence, for a small screen, with Fix
   * and details closed until opened.
   */
  card?: boolean;
}

/** No rows open, for a panel shown without the review around it. */
const NO_ROWS: ReadonlySet<DetailRow> = new Set();

/**
 * The detail panel, decision first. A bar that stays in view holds Accept
 * and Dismiss (Dismiss asks for a reason), or the status and Reopen, then
 * "11 of 17" with previous and next. Under it: the severity, STRIDE and
 * origin; the title; one line with the part, its boundary, likelihood and
 * impact; the quotes with where they sit; why it matters; the fix. Then
 * three collapsed rows (how it goes wrong, done when, page owners), the
 * other threats on its part as severity tags with titles, and Edit this
 * threat last. No threat shows a number, only "11 of 17", which in the
 * review is a button opening every shown threat in review order. As a
 * card on a small screen: the tags, title and why it matters, then the
 * decision, then Fix and details, which opens the rest in place, beside
 * Show in page, so jumping to the sentence takes one tap.
 */
export function ThreatDetail({
  threat,
  position,
  order,
  onStep,
  part,
  boundary,
  sources,
  onShowInPage,
  others,
  onPick,
  canEdit,
  busy,
  siteUrl,
  quoteRemoved,
  dismissing,
  onDismissing,
  onReview,
  onEdit,
  onEditing,
  owners,
  openRows = NO_ROWS,
  onToggleRow = (): void => undefined,
  card = false,
}: Props): ReactElement {
  const [editing, setEditing] = useState(false);
  const editable =
    canEdit && threat.review.status !== "dismissed" && threat.story === null;
  const formOpen = editing && editable;
  useEffect(() => {
    onEditing(formOpen);
    return (): void => {
      onEditing(false);
    };
  }, [formOpen, onEditing]);
  if (editing && editable) {
    return (
      <article className="detail">
        <div className="detail-scroll">
          <EditThreatForm
            text={threat}
            busy={busy}
            onSave={(text) => {
              setEditing(false);
              onEdit({ threatId: threat.id, ...text });
            }}
            onCancel={() => {
              setEditing(false);
            }}
          />
        </div>
      </article>
    );
  }
  const threatId = threat.id;
  const level = threat.severity.toLowerCase();
  const deciding = canEdit && threat.review.status === "draft";
  const decision =
    deciding && dismissing ? (
      <DismissForm
        busy={busy}
        onDismiss={(reason) => {
          onDismissing(false);
          onReview({ threatId, decision: "dismiss", reason });
        }}
        onCancel={() => {
          onDismissing(false);
        }}
      />
    ) : deciding ? (
      <div className="detail-actions">
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => {
            onReview(acceptRequest(threat));
          }}
        >
          Accept
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            onDismissing(true);
          }}
        >
          Dismiss
        </button>
      </div>
    ) : (
      <div className="detail-actions">
        {canEdit ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onReview({ threatId, decision: "reopen" });
            }}
          >
            Reopen
          </button>
        ) : null}
        <span className="small">
          <span className="status">{statusLabel(threat)}</span>
          {threat.story === null ? null : (
            <>
              {" · "}
              <StoryLink
                issueId={threat.story.id}
                issueKey={threat.story.key}
                siteUrl={siteUrl}
              />{" "}
              <span className={`story-status story-${threat.story.status}`}>
                {threat.story.statusName ?? STATUS_LABELS[threat.story.status]}
              </span>
            </>
          )}
        </span>
      </div>
    );
  const nav = (
    <div className="detail-nav">
      {order === undefined ? (
        <span className="small" aria-live="polite">
          {position}
        </span>
      ) : (
        <OrderListButton
          order={order}
          position={position}
          currentId={threat.id}
        />
      )}
      <button
        type="button"
        aria-label="Previous threat"
        onClick={() => {
          onStep(-1);
        }}
      >
        ‹
      </button>
      <button
        type="button"
        aria-label="Next threat"
        onClick={() => {
          onStep(1);
        }}
      >
        ›
      </button>
    </div>
  );
  const head = (
    <div className="detail-head">
      <span className={`severity severity-${level}`}>{threat.severity}</span>
      <span className="stride" title={STRIDE_QUESTIONS[threat.stride]}>
        {STRIDE_WORDS[threat.stride]}
      </span>
      <span className="origin-text small">{ORIGIN_TAGS[threat.origin]}</span>
    </div>
  );
  const title = <h3 id="detail-title">{threat.title}</h3>;
  const where = (
    <>
      <p className="part">{partLine(threat, part, boundary)}</p>
      {threat.current ? null : (
        <p className="note small">Not in the latest draft.</p>
      )}
      {quoteRemoved ? (
        <p className="note small">Its sentence was removed from the page.</p>
      ) : null}
      {threat.quotes.map((quote, index) => {
        const source = sources[index];
        return (
          <figure key={`${String(index)}-${quote}`} className="panel-quote">
            <blockquote className={`quote quote-${level}`}>{quote}</blockquote>
            {source === undefined ? null : (
              <figcaption className="muted small">
                {source.sid}
                {source.section === null ? "" : ` in ${source.section}`}
                {source.onPage ? (
                  // The card has its own Show in page, so not again here.
                  card ? null : (
                    <>
                      {" · "}
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => {
                          onShowInPage(source.sid);
                        }}
                      >
                        Show in page
                      </button>
                    </>
                  )
                ) : (
                  " · no longer on the page as quoted"
                )}
              </figcaption>
            )}
          </figure>
        );
      })}
    </>
  );
  const why = (
    <>
      <h4>Why it matters</h4>
      <p>{threat.impact.why}</p>
      <p className="muted">{threat.likelihood.why}</p>
    </>
  );
  const rest = (
    <>
      <h4>Fix</h4>
      <p>{threat.mitigation}</p>
      <div className="detail-rows">
        <DetailRowToggle
          row="steps"
          label="How it goes wrong"
          count={counted(threat.attackStory.length, "step")}
          open={openRows.has("steps")}
          onToggle={onToggleRow}
        >
          <ol className="steps">
            {threat.attackStory.map((step, index) => (
              <li key={`${String(index)}-${step}`}>{step}</li>
            ))}
          </ol>
        </DetailRowToggle>
        <DetailRowToggle
          row="done"
          label="Done when"
          count={counted(threat.acceptanceCriteria.length, "check")}
          open={openRows.has("done")}
          onToggle={onToggleRow}
        >
          <ul className="done-when">
            {threat.acceptanceCriteria.map((criterion, index) => (
              <li key={`${String(index)}-${criterion}`}>{criterion}</li>
            ))}
          </ul>
        </DetailRowToggle>
        {owners === undefined ? null : (
          <DetailRowToggle
            row="owners"
            label="Page owners"
            count={ownersCount(owners)}
            open={openRows.has("owners")}
            onToggle={onToggleRow}
          >
            <PageOwners view={owners} />
          </DetailRowToggle>
        )}
      </div>
      {others.length === 0 ? null : (
        <p className="others">
          Also on {part}:{" "}
          {others.map((other) => (
            <button
              key={other.id}
              type="button"
              className="other-threat"
              aria-label={rowLabel(other)}
              onClick={() => {
                onPick(other.id);
              }}
            >
              <SeverityTag severity={other.severity} />
              <span>{other.title}</span>
            </button>
          ))}
        </p>
      )}
      {editable ? (
        <button
          type="button"
          className="link-button detail-edit"
          disabled={busy}
          onClick={() => {
            setEditing(true);
          }}
        >
          Edit this threat
        </button>
      ) : null}
    </>
  );
  if (card) {
    // On a small screen: a card under its sentence. Why it matters and
    // the decision show; Fix and details opens the rest in place.
    const detailsOpen = openRows.has("details");
    // shortcut: one button, to the first quoted sentence still on the
    // page; a threat quoting two sentences can't jump to the second from
    // the card. Upgrade to one button per sentence if that comes up.
    const shown = sources.find(({ onPage }) => onPage);
    return (
      <article
        className={`detail threat-card status-${threat.review.status}`}
        aria-labelledby="detail-title"
      >
        {head}
        {title}
        {why}
        <div className="card-bar">
          {decision}
          {nav}
        </div>
        <div className="card-links">
          <button
            type="button"
            className="card-details-toggle"
            aria-expanded={detailsOpen}
            aria-controls="card-details"
            onClick={() => {
              onToggleRow("details");
            }}
          >
            Fix and details
          </button>
          {shown === undefined ? null : (
            <button
              type="button"
              className="card-show"
              onClick={() => {
                onShowInPage(shown.sid);
              }}
            >
              Show in page
            </button>
          )}
        </div>
        <div id="card-details" className="card-details" hidden={!detailsOpen}>
          {where}
          {rest}
        </div>
      </article>
    );
  }
  return (
    <article
      className={`detail status-${threat.review.status}`}
      aria-labelledby="detail-title"
    >
      <div className="detail-bar">
        {decision}
        {nav}
      </div>
      <div className="detail-scroll">
        {head}
        {title}
        {where}
        {why}
        {rest}
      </div>
    </article>
  );
}

/**
 * "11 of 17" as a button that opens every shown threat in review order,
 * each row its severity tag and title, the current one selected. Opening
 * puts focus on the current row; the arrows, Home and End move; Enter,
 * Space or a click picks. A press inside never closes it; Tab out does.
 * Esc and a press outside are the review's, which also holds whether it
 * is open.
 */
function OrderListButton({
  order,
  position,
  currentId,
}: {
  order: OrderList;
  position: string;
  currentId: string;
}): ReactElement {
  const list = useRef<HTMLUListElement>(null);
  const { open } = order;
  useEffect(() => {
    const box = list.current;
    if (!open || box === null) {
      return;
    }
    const row =
      box.querySelector<HTMLElement>('[aria-selected="true"]') ??
      box.querySelector<HTMLElement>('[role="option"]');
    if (row !== null) {
      focusRow(box, row);
    }
  }, [open]);
  return (
    <span
      className="order-wrap"
      onBlur={(event) => {
        // Only focus moving to another control (Tab) closes it. Focus
        // dropping to nowhere, as a press on the list's scrollbar can do,
        // does not; a press outside is the review's.
        if (
          open &&
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          order.onOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="order-button"
        aria-label={`Threat ${position}, open the list`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? ORDER_LIST_ID : undefined}
        onClick={() => {
          order.onOpen(!open);
        }}
      >
        <span className="small" aria-live="polite">
          {position}
        </span>
        <span className="order-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <ul
          ref={list}
          id={ORDER_LIST_ID}
          className="order-list"
          role="listbox"
          aria-label="Threats in review order"
          onMouseDown={(event) => {
            // A press on the list but not on a row (its padding, the gaps,
            // its scrollbar) keeps focus on the row, so the arrows still
            // move. A row press focuses that row as usual.
            if (
              !(event.target instanceof Element) ||
              event.target.closest('[role="option"]') === null
            ) {
              event.preventDefault();
            }
          }}
          onKeyDown={(event) => {
            const action = orderListKey(event);
            const box = event.currentTarget;
            const rows = [
              ...box.querySelectorAll<HTMLElement>('[role="option"]'),
            ];
            const at = rows.findIndex((row) => row === document.activeElement);
            if (action === null || rows.length === 0) {
              return;
            }
            event.preventDefault();
            if (action === "pick") {
              const id = rows[at]?.dataset.threat;
              if (id !== undefined) {
                order.onPick(id);
              }
              return;
            }
            const to =
              action === "first"
                ? 0
                : action === "last"
                  ? rows.length - 1
                  : Math.min(
                      rows.length - 1,
                      Math.max(0, at + (action === "next" ? 1 : -1)),
                    );
            const row = rows[to];
            if (row !== undefined) {
              focusRow(box, row);
            }
          }}
        >
          {order.threats.map((other) => (
            <li
              key={other.id}
              role="option"
              tabIndex={-1}
              className="order-option"
              data-threat={other.id}
              aria-selected={other.id === currentId}
              aria-label={rowLabel(other)}
              onClick={() => {
                order.onPick(other.id);
              }}
            >
              <SeverityTag severity={other.severity} />
              <span className="entry-title">{other.title}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </span>
  );
}

/**
 * Focuses a list row and scrolls the list, only, to show it, so the panel
 * and the modal around it never move.
 */
function focusRow(box: HTMLElement, row: HTMLElement): void {
  row.focus({ preventScroll: true });
  const bottom = row.offsetTop + row.offsetHeight;
  if (row.offsetTop < box.scrollTop) {
    box.scrollTop = row.offsetTop;
  } else if (bottom > box.scrollTop + box.clientHeight) {
    box.scrollTop = bottom - box.clientHeight;
  }
}

/**
 * The line under the title: the part, the trust boundary it is in, and
 * the likelihood and impact in words, such as "Refunds API inside Acme
 * cloud · likelihood medium, impact high".
 */
export function partLine(
  threat: Pick<ReviewedThreat, "likelihood" | "impact">,
  part: string,
  boundary: string | null,
): string {
  const where = boundary === null ? part : `${part} inside ${boundary}`;
  return `${where} · likelihood ${threat.likelihood.level}, impact ${threat.impact.level}`;
}

/** "1 step", "3 steps". */
function counted(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? "" : "s"}`;
}

/** The Page owners row's count: how many, or that none were found. */
export function ownersCount(view: GraphView): string {
  switch (view.kind) {
    case "loading":
      return "looking";
    case "found":
      return view.people.length === 1
        ? "1 person"
        : `${String(view.people.length)} people`;
    default:
      return "none found";
  }
}

/**
 * The people Teamwork Graph found owning or updating the design page, as
 * plain text. An empty list and an error read alike.
 */
function PageOwners({ view }: { view: GraphView }): ReactElement {
  if (view.kind === "loading") {
    return <p className="muted small">Looking for page owners and editors…</p>;
  }
  if (view.kind !== "found") {
    return <p className="muted small">No page owners or editors found</p>;
  }
  return (
    <ul
      className="graph-people small"
      aria-label="Owners and editors of this page"
    >
      {view.people.map(({ accountId, name }) => (
        <li key={accountId}>{name}</li>
      ))}
    </ul>
  );
}

/**
 * One collapsed row of the panel: a button with its count that shows or
 * hides what is under it. Which rows are open lives in the review, so it
 * holds while the reviewer moves between threats.
 */
function DetailRowToggle({
  row,
  label,
  count,
  open,
  onToggle,
  children,
}: {
  row: DetailRow;
  label: string;
  count: string;
  open: boolean;
  onToggle: (row: DetailRow) => void;
  children: ReactNode;
}): ReactElement {
  const id = `detail-row-${row}`;
  return (
    <section className="detail-row">
      <button
        type="button"
        className="detail-row-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          onToggle(row);
        }}
      >
        <span className="detail-row-label">{label}</span>
        <span className="detail-row-count small">{count}</span>
      </button>
      <div id={id} className="detail-row-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/**
 * The panel's collapsed rows, and on a small screen the card's Fix and
 * details.
 */
export type DetailRow = "steps" | "done" | "owners" | "details";

/**
 * The open rows with `row` opened, or closed if it was open.
 *
 * @param open The rows open now.
 * @param row The row pressed.
 */
export function toggleRow(
  open: ReadonlySet<DetailRow>,
  row: DetailRow,
): ReadonlySet<DetailRow> {
  const next = new Set(open);
  if (!next.delete(row)) {
    next.add(row);
  }
  return next;
}

/** The Dismiss form: why the threat doesn't need a story. */
function DismissForm({
  busy,
  onDismiss,
  onCancel,
}: {
  busy: boolean;
  onDismiss: (reason: DismissReason) => void;
  onCancel: () => void;
}): ReactElement {
  const [reason, setReason] = useState<DismissReason>("not_applicable");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  return (
    <form
      className="dismiss-form"
      onSubmit={(event) => {
        event.preventDefault();
        onDismiss(reason);
      }}
    >
      <fieldset>
        <legend>Why dismiss it?</legend>
        {ALL_REASONS.map((value, index) => (
          <label key={value} className="check">
            <input
              ref={index === 0 ? first : undefined}
              type="radio"
              name="dismiss-reason"
              value={value}
              checked={reason === value}
              onChange={() => {
                setReason(value);
              }}
            />
            {DISMISS_LABELS[value]}
          </label>
        ))}
      </fieldset>
      <div className="dismiss-buttons">
        <button type="submit" className="primary" disabled={busy}>
          Dismiss
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * The key of a threat's story, linked to the issue by its id once the
 * site is known, so the link still works after the story moves project.
 */
function StoryLink({
  issueId,
  issueKey,
  siteUrl,
}: {
  issueId: string;
  issueKey: string;
  siteUrl: string | null;
}): ReactElement {
  if (siteUrl === null) {
    return <span>{issueKey}</span>;
  }
  return <JiraLink href={storyUrl(siteUrl, issueId)}>{issueKey}</JiraLink>;
}

/** How a threat's review reads. */
export function statusLabel({
  review,
}: Pick<ReviewedThreat, "review">): string {
  switch (review.status) {
    case "draft":
      return "To review";
    case "accepted":
      return "Accepted";
    case "edited":
      return "Accepted, edited";
    case "dismissed":
      return review.dismissReason === null
        ? "Dismissed"
        : `Dismissed: ${DISMISS_LABELS[review.dismissReason]}`;
  }
}
