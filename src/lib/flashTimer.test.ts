// FC5 regression tests for F-A3-004 — stale visit-flash timer.
// Deterministic: ALL timing uses vitest fake timers (no real browser waits).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createFlashTimer } from './flashTimer';

describe('createFlashTimer (F-A3-004 stale-timer fix)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. a single message expires normally after its full duration', () => {
    const onExpire = vi.fn();
    const t = createFlashTimer(onExpire, 4200);
    t.schedule();
    vi.advanceTimersByTime(4199);
    expect(onExpire).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
    t.dispose();
  });

  it('2+3. a second message scheduled before the first expires keeps its FULL duration', () => {
    const onExpire = vi.fn();
    const t = createFlashTimer(onExpire, 4200);
    t.schedule(); // message 1 at t=0 (would expire at 4200)
    vi.advanceTimersByTime(1300);
    t.schedule(); // message 2 at t=1300 (would expire at 5500)
    // message 1's original deadline passes — must NOT clear message 2
    vi.advanceTimersByTime(2900); // t=4200 (message 1's old deadline)
    expect(onExpire).toHaveBeenCalledTimes(0);
    // message 2 still alive past where the stale timer fired
    vi.advanceTimersByTime(1299); // t=5499
    expect(onExpire).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1); // t=5500 — message 2's own deadline
    expect(onExpire).toHaveBeenCalledTimes(1);
    t.dispose();
  });

  it('4+5. rapid successive messages — only the latest one is cleared, exactly once', () => {
    const onExpire = vi.fn();
    const t = createFlashTimer(onExpire, 4200);
    t.schedule(); // m1
    vi.advanceTimersByTime(100);
    t.schedule(); // m2
    vi.advanceTimersByTime(100);
    t.schedule(); // m3
    vi.advanceTimersByTime(100);
    t.schedule(); // m4 (rapid sequence, all within one deadline window)
    // far past m1..m3 deadlines — only m4's timer exists
    vi.advanceTimersByTime(10000);
    expect(onExpire).toHaveBeenCalledTimes(1);
    t.dispose();
  });

  it('6. no stale timer affects subsequent interactions', () => {
    const onExpire = vi.fn();
    const t = createFlashTimer(onExpire, 4200);
    t.schedule();
    vi.advanceTimersByTime(4200); // expires normally
    expect(onExpire).toHaveBeenCalledTimes(1);
    // next interaction schedules cleanly and fires once more
    t.schedule();
    vi.advanceTimersByTime(4200);
    expect(onExpire).toHaveBeenCalledTimes(2);
    // cancel() prevents firing entirely
    t.schedule();
    t.cancel();
    vi.advanceTimersByTime(10000);
    expect(onExpire).toHaveBeenCalledTimes(2);
    t.dispose();
  });

  it('7a. exact t2 regression sequence (valid → duplicate → invalid flashes) never fires early', () => {
    const onExpire = vi.fn();
    const t = createFlashTimer(onExpire, 4200);
    // Emulates at_invalid_member_id_rejected: flash1 welcome, flash2 rejected
    // ~1.3s later, flash3 unknown ~1.3s after that — the OLD implementation let
    // flash1's timer wipe flash3 before its assertion read at +600ms.
    t.schedule(); // flash1 "Welcome aboard!"
    vi.advanceTimersByTime(1300);
    t.schedule(); // flash2 "Check-in rejected"
    vi.advanceTimersByTime(1300); // t=2600 — flash1's deadline (4200) not yet reached
    t.schedule(); // flash3 "Unknown member"
    // assertion read happens ~600ms after flash3 (t=3200): flash3 must be alive
    vi.advanceTimersByTime(600);
    expect(onExpire).toHaveBeenCalledTimes(0);
    // flash1's stale deadline (t=4200) passes with NO effect on flash3
    vi.advanceTimersByTime(1000); // t=4200
    expect(onExpire).toHaveBeenCalledTimes(0);
    // flash3 lives its full window: expires at t=2600+4200=6800
    vi.advanceTimersByTime(2599); // t=6799
    expect(onExpire).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1); // t=6800
    expect(onExpire).toHaveBeenCalledTimes(1);
    t.dispose();
  });

  it('7b. twenty consecutive schedule/expire cycles each behave identically', () => {
    const onExpire = vi.fn();
    const t = createFlashTimer(onExpire, 4200);
    for (let i = 0; i < 20; i++) {
      onExpire.mockClear();
      t.schedule();
      vi.advanceTimersByTime(4199);
      expect(onExpire).toHaveBeenCalledTimes(0);
      vi.advanceTimersByTime(1);
      expect(onExpire).toHaveBeenCalledTimes(1);
    }
    t.dispose();
  });

  it('dispose() cancels the pending timeout and blocks later schedules', () => {
    const onExpire = vi.fn();
    const t = createFlashTimer(onExpire, 4200);
    t.schedule();
    t.dispose();
    vi.advanceTimersByTime(10000);
    expect(onExpire).toHaveBeenCalledTimes(0);
    t.schedule(); // no-op after dispose
    vi.advanceTimersByTime(10000);
    expect(onExpire).toHaveBeenCalledTimes(0);
  });

  it('a stale callback (if it somehow queued) cannot clear a newer message', () => {
    const onExpire = vi.fn();
    const t = createFlashTimer(onExpire, 4200);
    t.schedule(); // generation G1 timer
    t.cancel(); // invalidates G1 without firing
    t.schedule(); // generation G2
    vi.advanceTimersByTime(10000);
    // only the current generation may have fired — exactly once total
    expect(onExpire).toHaveBeenCalledTimes(1);
    t.dispose();
  });
});
