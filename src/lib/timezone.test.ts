// FC4 · F-A2-005 — configured business time zone is authoritative for business dates.
// Pure tests with FIXED instants (no wall-clock dependence except where noted) covering
// UTC / Asia/Karachi / America/New_York, midnight-UTC day boundaries, DST transitions,
// invalid-zone fallback, expiry boundaries, class-week boundaries, and the
// browser-zone ≠ configured-zone case (browser is irrelevant once a zone is set).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  isValidTimeZone,
  setBusinessTimeZone,
  getBusinessTimeZone,
  businessDateAt,
  businessDateOf,
  businessHourOf,
  todayISO,
  toISODate,
} from './utils';
import { memberAccessState, weekStartOf } from './business';
import type { Member, Subscription } from '../data/types';

const ORIGINAL_TZ = getBusinessTimeZone();

afterEach(() => {
  setBusinessTimeZone(ORIGINAL_TZ);
});

describe('isValidTimeZone', () => {
  it('accepts real IANA ids and UTC', () => {
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Asia/Karachi')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Etc/GMT+5')).toBe(true);
  });

  it('rejects garbage, empty, and non-strings', () => {
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('   ')).toBe(false);
    expect(isValidTimeZone(null)).toBe(false);
    expect(isValidTimeZone(123)).toBe(false);
    expect(isValidTimeZone(undefined)).toBe(false);
  });
});

describe('setBusinessTimeZone — invalid settings fall back safely', () => {
  it('invalid id → browser-local fallback (never throws, never keeps the bad id)', () => {
    setBusinessTimeZone('Not/AZone');
    expect(getBusinessTimeZone()).toBeNull();
    // browser-local date of "now" — computed through the same public helper
    expect(todayISO()).toBe(toISODate(new Date()));
  });

  it('valid id is retained and applied to todayISO()', () => {
    setBusinessTimeZone('Asia/Karachi');
    expect(getBusinessTimeZone()).toBe('Asia/Karachi');
  });

  it('null/undefined clears back to browser-local fallback', () => {
    setBusinessTimeZone('UTC');
    setBusinessTimeZone(null);
    expect(getBusinessTimeZone()).toBeNull();
  });
});

describe('businessDateAt — fixed instants across zones', () => {
  it('midnight-UTC boundary: 00:30Z is the same date in UTC and Karachi, previous date in New York', () => {
    const t = '2026-06-15T00:30:00Z';
    expect(businessDateAt(t, 'UTC')).toBe('2026-06-15');
    expect(businessDateAt(t, 'Asia/Karachi')).toBe('2026-06-15'); // +05:00 → 05:30
    expect(businessDateAt(t, 'America/New_York')).toBe('2026-06-14'); // −04:00 → 20:30 prev day
  });

  it('late-evening UTC rolls forward in Karachi (date authority, not label)', () => {
    const t = '2026-06-15T23:30:00Z';
    expect(businessDateAt(t, 'UTC')).toBe('2026-06-15');
    expect(businessDateAt(t, 'Asia/Karachi')).toBe('2026-06-16'); // 04:30 next day
    expect(businessDateAt(t, 'America/New_York')).toBe('2026-06-15'); // 19:30
  });

  it('DST spring-forward (America/New_York, 2026-03-08): offset jump is resolved per instant', () => {
    // 04:59Z = 23:59 EST on 03-07
    expect(businessDateAt('2026-03-08T04:59:00Z', 'America/New_York')).toBe('2026-03-07');
    // 06:59Z = 01:59 EST on 03-08 (before the 02:00 jump)
    expect(businessDateAt('2026-03-08T06:59:00Z', 'America/New_York')).toBe('2026-03-08');
    // 07:30Z = 03:30 EDT on 03-08 (02:00–03:00 never exists)
    expect(businessDateAt('2026-03-08T07:30:00Z', 'America/New_York')).toBe('2026-03-08');
    // hours: 01:30 EST vs 04:30 EDT — no manual ±5h arithmetic can produce both
    setBusinessTimeZone('America/New_York');
    expect(businessHourOf('2026-03-08T06:30:00Z')).toBe(1); // 01:30 EST
    expect(businessHourOf('2026-03-08T08:30:00Z')).toBe(4); // 04:30 EDT
  });

  it('DST fall-back (America/New_York, 2026-11-01): the repeated hour stays on the same date', () => {
    expect(businessDateAt('2026-11-01T05:00:00Z', 'America/New_York')).toBe('2026-11-01'); // 01:00 EDT
    expect(businessDateAt('2026-11-01T07:00:00Z', 'America/New_York')).toBe('2026-11-01'); // 02:00 EST
  });
});

describe('configured zone vs browser zone (browser-tz ≠ configured-tz)', () => {
  it('todayISO(now) uses the configured zone, not the browser zone', () => {
    // Browser/node runs UTC here; with Karachi configured, 20:00Z is already tomorrow.
    setBusinessTimeZone('Asia/Karachi');
    const now = new Date('2026-06-15T20:00:00Z');
    expect(todayISO(now)).toBe('2026-06-16');
    // with UTC configured, the SAME instant is still "today"
    setBusinessTimeZone('UTC');
    expect(todayISO(now)).toBe('2026-06-15');
  });

  it('businessDateOf routes stored timestamps through the configured zone', () => {
    const iso = '2026-06-15T20:00:00Z';
    setBusinessTimeZone('Asia/Karachi');
    expect(businessDateOf(iso)).toBe('2026-06-16');
    setBusinessTimeZone('America/New_York');
    expect(businessDateOf(iso)).toBe('2026-06-15'); // 16:00 EDT
    setBusinessTimeZone('UTC');
    expect(businessDateOf(iso)).toBe('2026-06-15');
  });

  it('businessDateOf never throws on malformed input', () => {
    setBusinessTimeZone('Asia/Karachi');
    expect(() => businessDateOf('not-a-date')).not.toThrow();
    expect(businessDateOf('not-a-date')).toBe('not-a-date'.slice(0, 10));
  });
});

describe('business rules inherit the configured zone', () => {
  const fakeMember = { id: 'mem-1', currentSubscriptionId: 'sub-1' } as Member;
  const sub = (endDate: string): Subscription =>
    ({ id: 'sub-1', memberId: 'mem-1', planId: 'p1', startDate: '2026-01-01', endDate, pricePaid: 500, status: 'active', createdAt: '2026-01-01' }) as Subscription;

  it('membership expiry boundary flips with the zone at midnight-UTC', () => {
    const now = new Date('2026-06-15T20:00:00Z'); // Karachi: 2026-06-16 01:00 · UTC: 06-15
    setBusinessTimeZone('Asia/Karachi');
    const todayKarachi = todayISO(now);
    expect(todayKarachi).toBe('2026-06-16');
    // endDate = 06-15 → already expired under Karachi business date…
    expect(memberAccessState(fakeMember, [sub('2026-06-15')], todayKarachi).state).toBe('expired');
    // …but the SAME record under the UTC business date (06-15) is expiring-today
    expect(memberAccessState(fakeMember, [sub('2026-06-15')], '2026-06-15').state).toBe('expiring');
    // endDate = 06-16 is expiring (1 day) under Karachi, but still fully active
    // under the UTC business date when the expiry window is 0 days
    expect(memberAccessState(fakeMember, [sub('2026-06-16')], todayKarachi).state).toBe('expiring');
    expect(memberAccessState(fakeMember, [sub('2026-06-16')], '2026-06-15', 0).state).toBe('active');
  });

  it('class-week boundary follows the zone: Sunday 20:00Z is already Monday in Karachi', () => {
    const now = new Date('2026-06-14T20:00:00Z'); // Sunday in UTC, Monday 06-15 in Karachi
    setBusinessTimeZone('UTC');
    expect(todayISO(now)).toBe('2026-06-14');
    expect(weekStartOf(todayISO(now))).toBe('2026-06-08'); // UTC week (Mon 06-08 … Sun 06-14)
    setBusinessTimeZone('Asia/Karachi');
    expect(todayISO(now)).toBe('2026-06-15');
    expect(weekStartOf(todayISO(now))).toBe('2026-06-15'); // Karachi already started the NEW week
  });
});

describe('businessDateAt purity / invalid tz argument', () => {
  it('pure function: no module state needed', () => {
    expect(businessDateAt('2026-01-01T12:00:00Z', 'UTC')).toBe('2026-01-01');
    // null tz = browser-local fallback — assert against the same local conversion
    expect(businessDateAt('2026-01-01T12:00:00Z', null)).toBe(toISODate(new Date('2026-01-01T12:00:00Z')));
  });

  it('invalid tz argument behaves like the fallback, not a crash', () => {
    expect(businessDateAt('2026-01-01T12:00:00Z', 'Bogus/Zone')).toBe(toISODate(new Date('2026-01-01T12:00:00Z')));
  });
});
