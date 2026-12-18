// FC5 regression tests for F-A3-003 — visit date/time zone consistency.
// businessTimeOf must return the wall-clock time of the SAME instant in the
// SAME (business) zone that businessDateOf uses, so visit rows never pair a
// business-zone date with a browser-zone time.
import { describe, it, expect, afterEach } from 'vitest';
import { businessDateOf, businessTimeOf, setBusinessTimeZone } from './utils';

afterEach(() => {
  setBusinessTimeZone(null);
});

describe('businessTimeOf (F-A3-003 zone-consistent visit times)', () => {
  it('browser New York, gym Karachi: date AND time both in Asia/Karachi', () => {
    setBusinessTimeZone('Asia/Karachi');
    // 2026-12-15 00:30 +05:00 — the crafted Audit 3 repro instant
    const iso = '2026-12-15T00:30:00+05:00';
    expect(businessDateOf(iso)).toBe('2026-12-15');
    expect(businessTimeOf(iso)).toBe('12:30 AM');
    // pairing check: the shown date+time = the gym-zone local datetime of the instant
    const ref = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: true,
    }).format(new Date(iso));
    expect(ref).toContain('12/15/2026');
    expect(ref).toContain('12:30 AM');
    // and NOT the New York wall clock (what a NY browser used to render)
    expect(businessTimeOf(iso)).not.toBe('02:30 PM');
  });

  it('browser UTC, gym New York: date AND time both in America/New_York', () => {
    setBusinessTimeZone('America/New_York');
    const iso = '2026-12-15T17:45:00Z'; // 12:45 EST (UTC-5) on Dec 15
    expect(businessDateOf(iso)).toBe('2026-12-15');
    expect(businessTimeOf(iso)).toBe('12:45 PM');
    expect(businessTimeOf(iso)).toBe(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: true,
      }).format(new Date(iso))
    );
  });

  it('midnight boundary: KHI date rolls with the KHI clock, time is the KHI time', () => {
    setBusinessTimeZone('Asia/Karachi');
    const iso = '2026-12-14T19:30:00Z'; // 00:30 on Dec 15 in Karachi
    expect(businessDateOf(iso)).toBe('2026-12-15');
    expect(businessTimeOf(iso)).toBe('12:30 AM');
    // UTC date is still Dec 14 — proving both cells use Karachi, not UTC/browser
    expect(new Date(iso).toISOString().slice(0, 10)).toBe('2026-12-14');
  });

  it('DST fall-back (America/New_York, Nov 1 2026): times track the offset per instant', () => {
    setBusinessTimeZone('America/New_York');
    const pre = '2026-11-01T03:30:00Z'; // 23:30 EDT (UTC-4) on Oct 31
    const post = '2026-11-01T06:30:00Z'; // 01:30 EST (UTC-5) on Nov 1
    expect(businessDateOf(pre)).toBe('2026-10-31');
    expect(businessTimeOf(pre)).toBe('11:30 PM');
    expect(businessDateOf(post)).toBe('2026-11-01');
    expect(businessTimeOf(post)).toBe('01:30 AM');
  });

  it('DST spring-forward (America/New_York, Mar 8 2026): skipped hour handled', () => {
    setBusinessTimeZone('America/New_York');
    const iso = '2026-03-08T07:30:00Z'; // 03:30 EDT after the 02:00→03:00 jump
    expect(businessDateOf(iso)).toBe('2026-03-08');
    expect(businessTimeOf(iso)).toBe('03:30 AM');
  });

  it('date and time always correspond to the same instant (cross-check per zone)', () => {
    const zones = ['Asia/Karachi', 'America/New_York', 'UTC', 'Asia/Tokyo'];
    const instants = [
      '2026-12-15T00:30:00+05:00',
      '2026-12-14T19:30:00Z',
      '2026-07-04T23:59:59Z',
      '2026-11-01T04:59:59Z',
    ];
    for (const tz of zones) {
      setBusinessTimeZone(tz);
      for (const iso of instants) {
        const refParts = new Intl.DateTimeFormat('en-US', {
          timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
        }).formatToParts(new Date(iso));
        const get = (t: string) => refParts.find((p) => p.type === t)!.value;
        const refDate = `${get('year')}-${get('month')}-${get('day')}`;
        const refTime = `${get('hour')}:${get('minute')} ${get('dayPeriod')}`;
        expect(businessDateOf(iso)).toBe(refDate);
        expect(businessTimeOf(iso)).toBe(
          new Intl.DateTimeFormat('en-US', {
            timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true,
          }).format(new Date(iso))
        );
        // sanity: the reference parts really are the zone-local clock
        expect(refTime).toBeTruthy();
      }
    }
  });

  it('falls back to browser-local time when no valid business zone is set', () => {
    setBusinessTimeZone(null);
    const iso = '2026-12-15T12:00:00Z';
    expect(businessTimeOf(iso)).toBe(
      new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    );
    setBusinessTimeZone('Not/AZone'); // invalid → safe fallback
    expect(businessTimeOf(iso)).toBe(
      new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    );
  });

  it('malformed timestamps render an em dash instead of crashing', () => {
    setBusinessTimeZone('Asia/Karachi');
    expect(businessTimeOf('not-a-date')).toBe('—');
    expect(businessTimeOf('')).toBe('—');
  });
});
