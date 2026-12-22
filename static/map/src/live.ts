/**
 * Keeps a live change from being lost while the macro is busy. A change
 * that arrives during the person's own action, or before the first load,
 * stays pending; once the view is idle it reloads, and the flag clears
 * only when a fresh load is shown. So an older reply that lands last is
 * always followed by a newer load.
 */
export class LiveReload<T> {
  private pending = false;
  private latest = 0;

  /**
   * @param load Loads the current state; null when the load failed.
   * @param apply Shows a loaded state; false when the view is busy.
   * @param isIdle Whether the view can take a load now.
   */
  constructor(
    private readonly load: () => Promise<T | null>,
    private readonly apply: (state: T) => boolean,
    private readonly isIdle: () => boolean,
  ) {}

  /** A live message arrived. */
  changed(): void {
    this.pending = true;
    if (this.isIdle()) {
      this.reload();
    }
  }

  /**
   * The person's own action started. A load already on its way may be
   * older than the action's reply, so it is dropped; a pending change
   * reloads once the view is idle.
   */
  hold(): void {
    this.latest += 1;
  }

  /** The view became idle: the first load or an action settled. */
  idle(): void {
    if (this.pending) {
      this.reload();
    }
  }

  private reload(): void {
    this.latest += 1;
    const ticket = this.latest;
    this.load().then(
      (state) => {
        // A newer load is on its way, or this one failed: stay pending.
        if (ticket !== this.latest || state === null) {
          return;
        }
        if (this.apply(state)) {
          this.pending = false;
        }
      },
      (error: unknown) => {
        console.error(error);
      },
    );
  }
}
