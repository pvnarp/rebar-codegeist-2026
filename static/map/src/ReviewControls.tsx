import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  DISMISS_REASONS,
  type DismissReason,
  type ReviewRequest,
  type ReviewedThreat,
  type Severity,
} from "../../../src/api/types";
import { closesList, type KeyLike } from "./keys";
import { WORST_FIRST } from "./summary";

/** How each dismiss reason reads on screen. */
export const DISMISS_LABELS: Record<DismissReason, string> = {
  not_applicable: "Doesn't apply",
  already_handled: "Already handled",
  accepted_risk: "Risk accepted",
  duplicate: "Duplicate",
};

interface Props {
  threat: ReviewedThreat;
  busy: boolean;
  onReview: (request: ReviewRequest) => void;
}

/** Accept or dismiss a draft threat, or reopen a reviewed one. */
export function ReviewControls({
  threat,
  busy,
  onReview,
}: Props): ReactElement {
  const [reason, setReason] = useState<DismissReason>("not_applicable");
  const threatId = threat.id;

  if (threat.review.status !== "draft") {
    return (
      <div className="review-actions">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            onReview({ threatId, decision: "reopen" });
          }}
        >
          Reopen
        </button>
      </div>
    );
  }

  return (
    <div className="review-actions">
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => {
          // The hash of the text on screen, so an accept of text that
          // changed since is refused. A threat without one is refused too.
          onReview({
            threatId,
            decision: "accept",
            bodyHash: threat.bodyHash ?? "",
          });
        }}
      >
        Accept
      </button>
      <label>
        <span className="visually-hidden">Reason to dismiss</span>
        <select
          value={reason}
          disabled={busy}
          onChange={(event) => {
            setReason(event.target.value as DismissReason);
          }}
        >
          {DISMISS_REASONS.map((value) => (
            <option key={value} value={value}>
              {DISMISS_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          onReview({ threatId, decision: "dismiss", reason });
        }}
      >
        Dismiss
      </button>
    </div>
  );
}

/** The review's header and toolbar popovers. */
export type PopoverName = "show" | "more" | "keys";

/** A popover's element id, which its button names in aria-controls. */
export function popoverId(name: PopoverName): string {
  return `review-${name}-popover`;
}

/**
 * Escape closes an open popover and puts focus back on its button.
 *
 * @param event The key press.
 * @param open The open popover, if any.
 * @param root Where to find the button, normally `document`.
 * @returns Whether the key closed a popover; the caller then closes it.
 */
export function escapePopover(
  event: KeyLike,
  open: PopoverName | null,
  root: Pick<Document, "querySelector">,
): boolean {
  if (open === null || !closesList(event)) {
    return false;
  }
  root
    .querySelector<HTMLElement>(`[aria-controls="${popoverId(open)}"]`)
    ?.focus({ preventScroll: true });
  return true;
}

interface PopoverProps {
  name: PopoverName;
  /** The button's text. */
  label: ReactNode;
  /** The button's accessible name, when its text is not enough. */
  title?: string;
  open: PopoverName | null;
  onOpen: (name: PopoverName | null) => void;
  /** A menu of buttons, or a small dialog of text. */
  role: "menu" | "dialog";
  /** Which edge of the button the popover lines up with. */
  align?: "start" | "end";
  children: ReactNode;
}

/**
 * A button that opens a small popover under it. A menu moves focus to
 * its first item and the arrows move between items; a dialog takes focus
 * itself. Escape and a press outside are handled by the review.
 */
export function Popover({
  name,
  label,
  title,
  open,
  onOpen,
  role,
  align = "start",
  children,
}: PopoverProps): ReactElement {
  const isOpen = open === name;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen || panel.current === null) {
      return;
    }
    const first =
      role === "menu"
        ? panel.current.querySelector<HTMLElement>('[role^="menuitem"]')
        : panel.current;
    first?.focus({ preventScroll: true });
  }, [isOpen, role]);
  return (
    <div className="popover-wrap">
      <button
        type="button"
        className={`${name}-button`}
        aria-haspopup={role}
        aria-expanded={isOpen}
        aria-controls={popoverId(name)}
        aria-label={title}
        onClick={() => {
          onOpen(isOpen ? null : name);
        }}
      >
        {label}
      </button>
      {isOpen ? (
        <div
          ref={panel}
          id={popoverId(name)}
          role={role}
          aria-label={title ?? (typeof label === "string" ? label : undefined)}
          tabIndex={-1}
          className={`popover popover-${align}`}
          onKeyDown={
            role === "menu"
              ? (event): void => {
                  moveInMenu(event.key, event.currentTarget, () => {
                    event.preventDefault();
                  });
                }
              : undefined
          }
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Up and down arrows move focus between a menu's items, round the ends. */
function moveInMenu(key: string, menu: HTMLElement, handled: () => void): void {
  const by = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  if (by === 0) {
    return;
  }
  handled();
  const items = [
    ...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)'),
  ];
  const at = items.indexOf(document.activeElement as HTMLElement);
  items[(at + by + items.length) % items.length]?.focus();
}

/**
 * The counts as one line, worst first, such as "1 critical · 6 high ·
 * 6 medium · 4 low". Severities with none are left out.
 */
export function severityMix(
  counts: readonly { severity: Severity; count: number }[],
): string {
  const parts = counts
    .filter(({ count }) => count > 0)
    .map(({ severity, count }) => `${String(count)} ${severity.toLowerCase()}`);
  return parts.length === 0 ? "No threats" : parts.join(" · ");
}

/**
 * One thin stacked bar, a segment per severity, critical first, and the
 * counts as text beside it. The text is what a screen reader reads.
 */
export function SeverityBar({
  counts,
}: {
  counts: readonly { severity: Severity; count: number }[];
}): ReactElement {
  const total = counts.reduce((sum, { count }) => sum + count, 0);
  // Each segment starts where the ones before it end.
  const starts = counts.map((_, index) =>
    counts.slice(0, index).reduce((sum, { count }) => sum + count, 0),
  );
  return (
    <p className="sev-summary small">
      <svg
        className="sev-bar"
        viewBox={`0 0 ${String(Math.max(1, total))} 1`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {counts.map(({ severity, count }, index) =>
          count === 0 ? null : (
            <rect
              key={severity}
              className={`sev-fill-${severity.toLowerCase()}`}
              x={starts[index]}
              y={0}
              width={count}
              height={1}
            />
          ),
        )}
      </svg>
      <span>{severityMix(counts)}</span>
    </p>
  );
}

/** The review's filter: severities picked (none is all), and status. */
export interface ShowFilter {
  levels: ReadonlySet<Severity>;
  toReview: boolean;
  showDismissed: boolean;
}

/**
 * Whether a threat passes the Show filter: one of the picked severities
 * (any when none is), not dismissed unless dismissed are shown, and still
 * to review when only those are.
 */
export function passesFilter(
  threat: Pick<ReviewedThreat, "severity" | "review">,
  { levels, toReview, showDismissed }: ShowFilter,
): boolean {
  const { status } = threat.review;
  return (
    (levels.size === 0 || levels.has(threat.severity)) &&
    (showDismissed || status !== "dismissed") &&
    (!toReview || status === "draft")
  );
}

/** The Show button's text: what the filter lets through. */
export function showLabel({ levels, toReview }: ShowFilter): string {
  const parts = [
    ...(toReview ? ["To review"] : []),
    ...WORST_FIRST.filter((level) => levels.has(level)),
  ];
  return `Show: ${parts.length === 0 ? "All threats" : parts.join(", ")}`;
}

interface ShowMenuProps {
  filter: ShowFilter;
  /** Each severity's count, worst first. */
  counts: readonly { severity: Severity; count: number }[];
  dismissedCount: number;
  onFilter: (filter: ShowFilter) => void;
}

/**
 * The Show menu's items: All threats, To review only, each severity with
 * its count, and Dismissed when any are. Severities toggle, as the pills
 * did; none picked shows every severity.
 */
export function ShowMenu({
  filter,
  counts,
  dismissedCount,
  onFilter,
}: ShowMenuProps): ReactElement {
  const { levels, toReview, showDismissed } = filter;
  return (
    <>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={levels.size === 0 && !toReview}
        className="menu-item"
        onClick={() => {
          onFilter({ levels: new Set(), toReview: false, showDismissed });
        }}
      >
        All threats
      </button>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={toReview}
        className="menu-item"
        onClick={() => {
          onFilter({ ...filter, toReview: !toReview });
        }}
      >
        To review only
      </button>
      <hr className="menu-rule" />
      {counts.map(({ severity, count }) => (
        <button
          key={severity}
          type="button"
          role="menuitemcheckbox"
          aria-checked={levels.has(severity)}
          className="menu-item"
          onClick={() => {
            const next = new Set(levels);
            if (next.has(severity)) {
              next.delete(severity);
            } else {
              next.add(severity);
            }
            onFilter({ ...filter, levels: next });
          }}
        >
          <span
            className={`pill-mark pill-${severity.toLowerCase()}${severity === "Critical" ? " square" : ""}`}
            aria-hidden="true"
          />
          <span className="menu-label">{severity}</span>
          <span className="menu-count">{count}</span>
        </button>
      ))}
      {dismissedCount > 0 ? (
        <>
          <hr className="menu-rule" />
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={showDismissed}
            className="menu-item"
            onClick={() => {
              onFilter({ ...filter, showDismissed: !showDismissed });
            }}
          >
            <span className="menu-label">Dismissed</span>
            <span className="menu-count">{dismissedCount}</span>
          </button>
        </>
      ) : null}
    </>
  );
}

/** One item of the More menu; a null action leaves it out. */
export interface MoreItem {
  label: string;
  onSelect: (() => void) | null;
  disabled?: boolean;
}

/** The More menu's items, in order, without the ones left out. */
export function MoreMenu({
  items,
}: {
  items: readonly MoreItem[];
}): ReactElement {
  return (
    <>
      {items.map(({ label, onSelect, disabled }) =>
        onSelect === null ? null : (
          <button
            key={label}
            type="button"
            role="menuitem"
            className="menu-item"
            disabled={disabled}
            onClick={onSelect}
          >
            {label}
          </button>
        ),
      )}
    </>
  );
}

/**
 * What the Keys popover lists: the review keys (accept and dismiss only
 * for editors), then the jump list's keys on "N of M".
 */
export function KeysHelp({ canEdit }: { canEdit: boolean }): ReactElement {
  return (
    <>
      <ReviewKeys canEdit={canEdit} />
      <p className="keys-help-head small">
        Jump list: the &quot;N of M&quot; button
      </p>
      <dl className="keys-help small">
        <dt>
          <kbd>Enter</kbd> or <kbd>Space</kbd>
        </dt>
        <dd>opens</dd>
        <dt>arrows</dt>
        <dd>move</dd>
        <dt>
          <kbd>Enter</kbd>
        </dt>
        <dd>picks</dd>
        <dt>
          <kbd>Esc</kbd>
        </dt>
        <dd>closes</dd>
      </dl>
    </>
  );
}

function ReviewKeys({ canEdit }: { canEdit: boolean }): ReactElement {
  return (
    <dl className="keys-help small">
      <dt>
        <kbd>j</kbd> <kbd>k</kbd> or arrows
      </dt>
      <dd>move</dd>
      {canEdit ? (
        <>
          <dt>
            <kbd>a</kbd>
          </dt>
          <dd>accept</dd>
          <dt>
            <kbd>d</kbd>
          </dt>
          <dd>dismiss</dd>
        </>
      ) : null}
      <dt>
        <kbd>Esc</kbd>
      </dt>
      <dd>closes</dd>
    </dl>
  );
}
