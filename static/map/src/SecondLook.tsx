import type { ReactElement } from "react";
import type { SecondLook, SecondLookStatus } from "../../../src/api/types";

interface Props {
  secondLook: SecondLook;
  canEdit: boolean;
  busy: boolean;
  onCheck: () => void;
}

const CHANGE_WORDS = {
  added: "new",
  removed: "removed",
  changed: "changed",
} as const;

/**
 * The banner after a page edit: how many parts changed since review and
 * which, how many threats lost their sentence, and for people who can
 * edit the page, **Check the changed parts**.
 */
export function SecondLookBanner({
  secondLook,
  canEdit,
  busy,
  onCheck,
}: Props): ReactElement {
  const { changes, removedQuotes, pageVersion } = secondLook;
  const parts = changes.length;
  const lost = removedQuotes.length;
  return (
    <div className="notice second-look" role="status">
      <p>
        {parts === 0
          ? `Version ${String(pageVersion)} of the page changed since review, but no parts did.`
          : `${String(parts)} ${parts === 1 ? "part" : "parts"} changed since review: ${changes
              .map(({ name, change }) => `${name} (${CHANGE_WORDS[change]})`)
              .join(", ")}.`}
        {lost === 0
          ? null
          : ` ${String(lost)} ${lost === 1 ? "threat cites a sentence" : "threats cite sentences"} no longer on the page.`}
      </p>
      {canEdit && parts > 0 ? (
        <button type="button" disabled={busy} onClick={onCheck}>
          Check the changed parts
        </button>
      ) : null}
    </div>
  );
}

/**
 * One line for a second look that isn't ready: Rebar is still comparing
 * the edited page, or the saved message of a failed look.
 */
export function SecondLookLine({
  look,
}: {
  look: SecondLookStatus;
}): ReactElement {
  return look.status === "comparing" ? (
    <p className="muted small second-look-line" role="status">
      <span className="spinner small-spinner" aria-hidden="true" />
      Rebar is comparing the edited page with its threat model.
    </p>
  ) : (
    <p className="note small second-look-line" role="status">
      {look.message}
    </p>
  );
}
