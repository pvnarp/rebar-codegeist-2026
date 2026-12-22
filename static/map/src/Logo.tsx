import type { ReactElement } from "react";

/**
 * Rebar's mark: a grid of reinforcing bars tied where they cross. Inline
 * SVG, colored by the stylesheet, so it needs no file, fetch or style
 * attribute. Decorative: the words beside it name the app.
 */
export function Logo({ size = 24 }: { size?: number }): ReactElement {
  return (
    <svg
      className="logo"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path className="logo-bar" d="M7.5 3v18M16.5 3v18M3 7.5h18M3 16.5h18" />
      <path
        className="logo-tie"
        d="M5.6 5.6l3.8 3.8M14.6 5.6l3.8 3.8M5.6 14.6l3.8 3.8M14.6 14.6l3.8 3.8"
      />
    </svg>
  );
}
