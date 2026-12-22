import { describe, expect, it } from "vitest";
import { LiveReload } from "../static/map/src/live";

/** A load whose reply the test releases by hand. */
function loads(): {
  load: () => Promise<string | null>;
  reply: (state: string | null) => Promise<void>;
  count: () => number;
} {
  const waiting: ((state: string | null) => void)[] = [];
  let started = 0;
  return {
    load: (): Promise<string | null> => {
      started += 1;
      return new Promise((resolve) => waiting.push(resolve));
    },
    reply: async (state): Promise<void> => {
      waiting.shift()?.(state);
      await Promise.resolve();
      await Promise.resolve();
    },
    count: (): number => started,
  };
}

describe("LiveReload", () => {
  it("reloads after an older action reply lands last", async () => {
    // A reviews; while A's action runs, B's review arrives live.
    let busy = true;
    let shown = "before";
    const { load, reply, count } = loads();
    const live = new LiveReload<string>(
      load,
      (state) => {
        if (busy) {
          return false;
        }
        shown = state;
        return true;
      },
      () => !busy,
    );

    live.changed();
    expect(count()).toBe(0);
    expect(shown).toBe("before");

    // A's reply, read before B saved, lands after B's message.
    shown = "A only";
    busy = false;
    live.idle();
    expect(count()).toBe(1);
    await reply("A+B");
    expect(shown).toBe("A+B");

    // Nothing is left pending once the fresh load is shown.
    live.idle();
    expect(count()).toBe(1);
  });

  it("keeps the change pending when its load lands during an action", async () => {
    let busy = false;
    let shown = "before";
    const { load, reply, count } = loads();
    const live = new LiveReload<string>(
      load,
      (state) => {
        if (busy) {
          return false;
        }
        shown = state;
        return true;
      },
      () => !busy,
    );

    live.changed();
    busy = true;
    await reply("A+B");
    expect(shown).toBe("before");

    shown = "A only";
    busy = false;
    live.idle();
    expect(count()).toBe(2);
    await reply("A+B");
    expect(shown).toBe("A+B");
  });

  it("drops a load that was on its way when an action started", async () => {
    let busy = false;
    let shown = "before";
    const { load, reply, count } = loads();
    const live = new LiveReload<string>(
      load,
      (state) => {
        if (busy) {
          return false;
        }
        shown = state;
        return true;
      },
      () => !busy,
    );

    live.changed();
    expect(shown).toBe("before");
    busy = true;
    live.hold();
    shown = "A+B";
    busy = false;
    await reply("B only");
    expect(shown).toBe("A+B");

    live.idle();
    expect(count()).toBe(2);
    await reply("A+B");
    expect(shown).toBe("A+B");
  });

  it("stays pending when the load fails", async () => {
    const { load, reply, count } = loads();
    const live = new LiveReload<string>(
      load,
      () => true,
      () => true,
    );
    live.changed();
    await reply(null);
    live.idle();
    expect(count()).toBe(2);
  });
});
