import type { ReactElement } from "react";

/** A loading spinner in the Atlassian style, with a short line beside it. */
export function Spinner({ label }: { label: string }): ReactElement {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span className="muted">{label}</span>
    </div>
  );
}
