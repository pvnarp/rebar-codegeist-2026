/**
 * The tab a key moves to in a row of tabs, as the WAI-ARIA tabs pattern
 * has it: Left and Right step and wrap, Home and End jump to the ends.
 *
 * @param current The index of the focused tab.
 * @param key The key pressed, as `KeyboardEvent.key`.
 * @param count How many tabs there are.
 * @returns The index to move to, or null for a key tabs don't handle.
 */
export function tabAfter(
  current: number,
  key: string,
  count: number,
): number | null {
  if (count <= 0) {
    return null;
  }
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
