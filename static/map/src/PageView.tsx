import { Fragment, type ReactElement } from "react";
import type { ReviewedThreat, Sentence } from "../../../src/api/types";
import { closesList } from "./keys";
import type { PageRow } from "./review-model";
import { WORST_FIRST } from "./summary";

/** The word a severity tag shows: CRITICAL, HIGH, MEDIUM or LOW. */
export function tagWord(severity: ReviewedThreat["severity"]): string {
  return severity.toUpperCase();
}

/**
 * A severity tag: the severity's word in a small lozenge in its token
 * colors, bold for critical and subtle for the rest. No number: the
 * number on a pin was only page order and read as an id.
 */
export function SeverityTag({
  severity,
  picked = false,
}: {
  severity: ReviewedThreat["severity"];
  picked?: boolean;
}): ReactElement {
  return (
    <span
      className={`sev-tag sev-tag-${severity.toLowerCase()}${picked ? " picked" : ""}`}
      aria-hidden="true"
    >
      {tagWord(severity)}
    </span>
  );
}

/**
 * A gutter tag's screen reader label: its worst threat's severity and
 * title, then how many more the sentence has, when it has more.
 */
export function tagLabel(
  threats: readonly Pick<ReviewedThreat, "title" | "severity">[],
): string {
  const [worst] = threats;
  if (worst === undefined) {
    return "";
  }
  const more = threats.length - 1;
  const rest = more > 0 ? `, ${String(more)} more on this sentence` : "";
  return `${worst.severity} threat: ${worst.title}${rest}`;
}

/** A +N button's screen reader label, from the sentence's threat count. */
export function moreLabel(count: number): string {
  return `${String(count)} threats on this sentence, show list`;
}

/** A list row's screen reader label: severity and title, no number. */
export function rowLabel({
  title,
  severity,
}: Pick<ReviewedThreat, "title" | "severity">): string {
  return `${severity} threat: ${title}`;
}

/** The line under the page for threats whose sentence has gone. */
export function unplacedText(count: number): string {
  return count === 1
    ? "1 threat has no sentence left on the page"
    : `${String(count)} threats have no sentence left on the page`;
}

/**
 * The threat the "no sentence left" line opens next: the one after the
 * picked one, around to the first.
 */
export function nextUnplaced(
  unplaced: readonly string[],
  pickedId: string | null,
): string | undefined {
  const at = pickedId === null ? -1 : unplaced.indexOf(pickedId);
  return unplaced[(at + 1) % unplaced.length];
}

/** Threats worst first; the sort is stable, so ties keep their order. */
const bySeverity = (threats: readonly ReviewedThreat[]): ReviewedThreat[] =>
  [...threats].sort(
    (a, b) => WORST_FIRST.indexOf(a.severity) - WORST_FIRST.indexOf(b.severity),
  );

/** A row's threats grouped by their sentence, in order, each worst first. */
function bySentence(
  ids: readonly string[],
  anchorOf: ReadonlyMap<string, string>,
  threatOf: ReadonlyMap<string, ReviewedThreat>,
): ReviewedThreat[][] {
  const groups = new Map<string, ReviewedThreat[]>();
  for (const id of ids) {
    const threat = threatOf.get(id);
    if (threat === undefined) {
      continue;
    }
    const key = anchorOf.get(id) ?? `#${id}`;
    groups.set(key, [...(groups.get(key) ?? []), threat]);
  }
  return [...groups.values()].map(bySeverity);
}

interface Props {
  rows: readonly PageRow[];
  sentences: readonly Sentence[];
  /** Each row's threats, by row index, from pinsByRow. */
  pins: readonly (readonly string[])[];
  /** Shown threats with no sentence left on the page, in page order. */
  unplaced: readonly string[];
  threatOf: ReadonlyMap<string, ReviewedThreat>;
  anchorOf: ReadonlyMap<string, string>;
  /** The worst severity of the shown threats citing each sentence. */
  citedBy: ReadonlyMap<string, ReviewedThreat>;
  picked: ReviewedThreat | null;
  /** The picked threat's sentences still on the page. */
  pickedSids: ReadonlySet<string>;
  onPick: (threatId: string) => void;
  /** The sentence whose +N badge's list is open, if any. */
  listSid?: string | null;
  /** Opens a sentence's list, or closes it with null. */
  onList?: (sid: string | null) => void;
  /** The sentence whose tag or +N is hovered or focused, if any. */
  peekSid?: string | null;
  /** Shows a sentence's list while hovered or focused, or hides it. */
  onPeek?: (sid: string | null) => void;
  /**
   * On a small screen, the picked threat as a card, shown right under its
   * sentence's row, or under the page when it has no sentence left.
   */
  card?: ReactElement | null;
}

/** The id of a sentence's threat list, for its +N's aria-controls. */
export const countListId = (sid: string): string => `count-list-${sid}`;

/**
 * The page as the threat model, in one column: each block of the design
 * page in a row, with a gutter on its left. The gutter has one severity
 * tag per sentence, its worst threat, and a neutral +N button when the
 * sentence has more. A sentence holding the picked threat, as its own or
 * as a quote, shows the picked threat's own tag instead, outlined, with
 * +N for the rest; a quoted sentence with no tag gets it only while that
 * threat is picked. No other tag is outlined. A row's tags go worst
 * severity first by the tag shown, ties in sentence order. Hovering or focusing a tag or +N
 * shows the sentence's list of threats; a click on +N pins it open.
 * Cited sentences get a thin neutral underline; the picked threat's
 * sentences get a tint and a line in its severity. Threats whose
 * sentence has gone get one line under the page that opens them one by
 * one. On a small screen the picked threat shows as a card right under
 * its sentence's row. Page text is drawn as React text, never as HTML.
 */
export function PageView({
  rows,
  sentences,
  pins,
  unplaced,
  threatOf,
  anchorOf,
  citedBy,
  picked,
  pickedSids,
  onPick,
  listSid = null,
  onList,
  peekSid = null,
  onPeek,
  card = null,
}: Props): ReactElement {
  const pickedSid = picked === null ? undefined : anchorOf.get(picked.id);
  const cardAt =
    pickedSid === undefined
      ? -1
      : rows.findIndex(({ sids }) => sids.includes(pickedSid));
  const cardRow =
    card === null ? null : (
      <div className="page-row row-card">
        <div className="page-card">{card}</div>
      </div>
    );
  const textOf = new Map(sentences.map(({ sid, text }) => [sid, text]));
  // A sentence's tag, its +N and its list. The tag is the first threat's:
  // the picked one when the sentence holds it, else the worst.
  const gutterGroup = (
    sid: string,
    threats: readonly ReviewedThreat[],
  ): ReactElement | null => {
    const [lead] = threats;
    if (lead === undefined) {
      return null;
    }
    const more = threats.length - 1;
    // Pinned by a click on +N; shown while it is pinned or peeked at.
    const pinned = more > 0 && sid !== "" && sid === listSid;
    const open = pinned || (sid !== "" && sid === peekSid);
    const peek = (): void => {
      if (sid !== "") {
        onPeek?.(sid);
      }
    };
    const unpeek = (): void => {
      if (sid !== "" && sid === peekSid) {
        onPeek?.(null);
      }
    };
    // Hides a list shown by hover or focus. Focus on a row, which goes
    // with the list, moves to the tag rather than falling to the page.
    const hide = (group: Element | null): void => {
      if (
        group
          ?.querySelector(".count-list")
          ?.contains(document.activeElement) === true
      ) {
        group
          .querySelector<HTMLElement>(".gutter-tag")
          ?.focus({ preventScroll: true });
      }
      // After the focus, whose peek would show the list again.
      onPeek?.(null);
    };
    return (
      <span
        key={sid}
        className="gutter-group"
        // Focus on the tag, the +N or a row shows the list; focus moving
        // out of the group hides it. Focus itself is never moved, except
        // from a row when Esc or a click hides the list.
        onFocus={peek}
        // Esc hides a hover or focus list. A pinned one is the review's:
        // its Esc puts focus on the +N.
        onKeyDown={(event) => {
          if (open && !pinned && closesList(event)) {
            event.preventDefault();
            hide(event.currentTarget);
          }
        }}
        onBlur={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          ) {
            unpeek();
          }
        }}
        // The list sits inside the group, so moving onto it keeps it open.
        onMouseLeave={unpeek}
      >
        <button
          type="button"
          className="gutter-tag"
          aria-label={tagLabel(threats)}
          aria-current={picked?.id === lead.id ? "true" : undefined}
          onMouseEnter={peek}
          onClick={() => {
            onPick(lead.id);
          }}
        >
          {/* Ringed only as the picked threat's own tag, never another
              severity's. */}
          <SeverityTag
            severity={lead.severity}
            picked={picked?.id === lead.id}
          />
        </button>
        {more === 0 ? null : (
          <button
            type="button"
            className="gutter-more"
            aria-label={moreLabel(threats.length)}
            aria-haspopup="true"
            aria-expanded={open}
            aria-controls={open ? countListId(sid) : undefined}
            onMouseEnter={peek}
            onClick={() => {
              onList?.(pinned ? null : sid);
              if (pinned) {
                onPeek?.(null);
              }
            }}
          >
            {`+${String(more)}`}
          </button>
        )}
        {open ? (
          <ul
            id={countListId(sid)}
            className="count-list"
            aria-label="Threats on this sentence"
          >
            {/* The list stays worst first, the picked one marked. */}
            {bySeverity(threats).map((threat) => {
              const isPicked = picked?.id === threat.id;
              return (
                <li key={threat.id}>
                  <button
                    type="button"
                    className="count-entry"
                    aria-current={isPicked ? "true" : undefined}
                    aria-label={rowLabel(threat)}
                    onClick={(event) => {
                      onPick(threat.id);
                      // A pinned list's row puts focus on its +N (Review).
                      if (!pinned) {
                        hide(event.currentTarget.closest(".gutter-group"));
                      }
                      onList?.(null);
                      onPeek?.(null);
                    }}
                  >
                    <SeverityTag severity={threat.severity} />
                    <span className="entry-title">{threat.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </span>
    );
  };
  const unplacedAt = picked === null ? -1 : unplaced.indexOf(picked.id);
  return (
    <section className="page-view" aria-label="The design page">
      {rows.map((row, index) => {
        if (row.kind === "heading") {
          const Heading = (row.level ?? 1) <= 2 ? "h3" : "h4";
          return (
            <div key={`h-${String(index)}`} className="page-row row-heading">
              <div className="gutter" />
              <Heading className="page-heading">{row.text}</Heading>
            </div>
          );
        }
        const groups = bySentence(pins[index] ?? [], anchorOf, threatOf);
        // One tag per sentence: its own threats' tag, or the picked threat's
        // when it quotes a sentence with none. A sentence holding the picked
        // threat, as its own or as a quote, leads with the picked threat's
        // tag and +N for the rest. Worst severity first by the tag shown;
        // the sort is stable, so ties stay in sentence order.
        const tags = row.sids
          .flatMap((sid) => {
            const group = groups.find(
              ([worst]) =>
                worst !== undefined && anchorOf.get(worst.id) === sid,
            );
            const held =
              picked !== null &&
              (pickedSids.has(sid) ||
                group?.some(({ id }) => id === picked.id) === true)
                ? picked
                : null;
            const shown =
              group === undefined || held === null
                ? group
                : [held, ...group.filter(({ id }) => id !== held.id)];
            const lead = shown?.[0];
            if (shown !== undefined && lead !== undefined) {
              return [
                { severity: lead.severity, tag: gutterGroup(sid, shown) },
              ];
            }
            return picked !== null && pickedSids.has(sid)
              ? [
                  {
                    severity: picked.severity,
                    tag: (
                      <span key={`quote-${sid}`} className="gutter-group">
                        <SeverityTag severity={picked.severity} picked />
                      </span>
                    ),
                  },
                ]
              : [];
          })
          .sort(
            (a, b) =>
              WORST_FIRST.indexOf(a.severity) - WORST_FIRST.indexOf(b.severity),
          )
          .map(({ tag }) => tag);
        return (
          <Fragment key={row.sids[0] ?? `r-${String(index)}`}>
            <div className={`page-row row-${row.kind}`}>
              <div className="gutter">{tags}</div>
              <p className="page-text">
                {row.label === undefined ? null : (
                  <span className="row-label">{row.label}</span>
                )}
                {row.sids.map((sid) => {
                  const cited = citedBy.get(sid);
                  const isPicked = picked !== null && pickedSids.has(sid);
                  // Color lives in the gutter tag: only the picked sentence
                  // takes its severity's tint and line.
                  const classes = [
                    "sentence",
                    cited === undefined ? "" : "cite",
                    isPicked
                      ? `cite-${picked.severity.toLowerCase()} picked`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <span
                      key={sid}
                      id={`sentence-${sid}`}
                      className={classes}
                      onClick={
                        cited === undefined
                          ? undefined
                          : (): void => {
                              onPick(cited.id);
                            }
                      }
                    >
                      {textOf.get(sid) ?? ""}{" "}
                    </span>
                  );
                })}
              </p>
            </div>
            {index === cardAt ? cardRow : null}
          </Fragment>
        );
      })}
      {unplaced.length === 0 ? null : (
        <div className="page-row row-unplaced">
          <div className="gutter" />
          <p className="page-text small">
            <button
              type="button"
              className="unplaced-open"
              onClick={() => {
                const next = nextUnplaced(unplaced, picked?.id ?? null);
                if (next !== undefined) {
                  onPick(next);
                }
              }}
            >
              {unplacedText(unplaced.length)}
            </button>
            {unplacedAt === -1 ? null : (
              <span className="muted">
                {` · showing ${String(unplacedAt + 1)} of ${String(unplaced.length)}`}
              </span>
            )}
          </p>
        </div>
      )}
      {cardAt === -1 ? cardRow : null}
    </section>
  );
}
