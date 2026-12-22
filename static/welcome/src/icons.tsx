import type { ReactElement } from "react";
import { Logo } from "../../map/src/Logo";

/** Line icons for the welcome, drawn in the text color. Decorative. */
function Icon({ d }: { d: string }): ReactElement {
  return (
    <svg
      className="icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  );
}

/** A page with lines: read the design. */
export const ReadIcon = (): ReactElement => (
  <Icon d="M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 14h7M9 17h5" />
);

/** A crack through a beam: draft the threats. */
export const CrackIcon = (): ReactElement => (
  <Icon d="M3 8h18v8H3zM12.5 8l-2 3 3 1.5-2.5 3.5" />
);

/** A crate with an arrow: ship the stories. */
export const ShipIcon = (): ReactElement => (
  <Icon d="M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9" />
);

/** An arrow to the next step. */
export const ArrowIcon = (): ReactElement => <Icon d="M4 12h15M14 7l5 5-5 5" />;

/** An "i" in a circle: a note to read. */
export const InfoIcon = (): ReactElement => (
  <Icon d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18M12 11v6M12 7.5v.5" />
);

const SAMPLE_ICONS: Record<string, string> = {
  // A receipt.
  refunds: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  // A key.
  sso: "M8 15a4 4 0 1 1 0-.01M11 13l9-9M16 8l3 3M14 10l2 2",
  // A paperclip.
  "file-sharing":
    "M16 7l-7.5 7.5a2 2 0 0 0 3 3L19 10a4 4 0 0 0-6-6l-7.5 7.5a6 6 0 0 0 8.5 8.5L20 14",
  // A note with a scribble.
  "event-pipeline": "M5 4h14v16H5zM8 9c2-2 3 2 5 0s3 2 3 0M8 14h5",
  // A container box.
  "kep-277": "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5l9 4",
};

/** The icon for a sample card, by sample id; Rebar's own sample gets the logo. */
export function SampleIcon({ id }: { id: string }): ReactElement {
  if (id === "rebar") {
    return <Logo size={24} />;
  }
  return <Icon d={SAMPLE_ICONS[id] ?? "M6 3h9l4 4v14H6zM15 3v4h4"} />;
}
