// FC5 / F-A3-004 — auto-clear timer with stale-timer protection.
//
// The attendance station's visit-flash previously scheduled
// `setTimeout(() => setFlash(null), 4200)` on every show WITHOUT cancelling
// the previous timer, so an older timer could erase a newer message before
// its own deadline (confirmed by Audit 3 finding F-A3-004). This module keeps
// exactly one active timeout, cancels it whenever a new message is scheduled,
// and guards the callback with a generation token so a stale callback can
// never clear a message it was not created for.

export type FlashTimer = {
  /** (Re)schedule the auto-clear for the message shown right now. Cancels any pending timeout first. */
  schedule: () => void;
  /** Cancel the pending timeout without firing it. */
  cancel: () => void;
  /** Owner unmount/dispose: cancel permanently; later schedule() calls become no-ops. */
  dispose: () => void;
};

export function createFlashTimer(onExpire: () => void, durationMs = 4200): FlashTimer {
  let handle: ReturnType<typeof setTimeout> | null = null;
  let generation = 0;
  let disposed = false;

  const cancel = () => {
    if (handle !== null) {
      clearTimeout(handle);
      handle = null;
    }
    generation += 1; // invalidate any callback that might already be queued
  };

  return {
    schedule() {
      if (disposed) return;
      cancel();
      const mine = generation;
      handle = setTimeout(() => {
        handle = null;
        // Only the timer generation that is still current may clear the message.
        if (!disposed && mine === generation) onExpire();
      }, durationMs);
    },
    cancel,
    dispose() {
      cancel();
      disposed = true;
    },
  };
}
