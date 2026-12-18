// Automated tests — core business rules & demo data integrity
import { describe, it, expect } from 'vitest';
import {
  memberAccessState, canCheckIn, canBook, trainerConflict, computeKPIs,
  invoiceBalance, revenueInRange, validateMemberForm, validateEmail, validatePhone,
  overlaps, nextMaintenanceDue, globalSearch, computeEndDate,
} from './business';
import { buildSeedDatabase } from '../data/seed';
import { validateBackup } from './storage';
import { addDays, todayISO, toISODate, parseISO, daysBetween } from './utils';
import type { DB, Member, Subscription, ClassSession, PTAppointment } from '../data/types';

const db: DB = buildSeedDatabase(20261212);
const today = todayISO();

function member(i = 0): Member {
  return db.members[i];
}
function subOf(m: Member): Subscription {
  return db.subscriptions.find((s) => s.id === m.currentSubscriptionId)!;
}

describe('demo seed data', () => {
  it('is deterministic — two builds with the same seed are identical', () => {
    const a = buildSeedDatabase(20261212);
    const b = buildSeedDatabase(20261212);
    expect(JSON.stringify(a.members) === JSON.stringify(b.members)).toBe(true);
    expect(JSON.stringify(a.payments) === JSON.stringify(b.payments)).toBe(true);
    expect(JSON.stringify(a.attendance) === JSON.stringify(b.attendance)).toBe(true);
  });

  it('produces the expected dataset size', () => {
    expect(db.members.length).toBeGreaterThanOrEqual(50);
    expect(db.members.length).toBeLessThanOrEqual(80);
    expect(db.trainers.length).toBeGreaterThanOrEqual(6);
    expect(db.plans.length).toBeGreaterThanOrEqual(6);
    expect(db.classSessions.length).toBeGreaterThanOrEqual(40);
    expect(db.equipment.length).toBeGreaterThanOrEqual(20);
    expect(db.payments.length).toBeGreaterThanOrEqual(100);
    expect(db.expenses.length).toBeGreaterThanOrEqual(40);
    expect(db.attendance.length).toBeGreaterThan(500);
    expect(db.workoutPlans.length).toBeGreaterThanOrEqual(4);
    expect(db.ptAppointments.length).toBeGreaterThanOrEqual(30);
    expect(db.bodyMetrics.length).toBeGreaterThanOrEqual(50);
  });

  it('maintains referential integrity', () => {
    const memberIds = new Set(db.members.map((m) => m.id));
    const planIds = new Set(db.plans.map((p) => p.id));
    const trainerIds = new Set(db.trainers.map((t) => t.id));
    const sessionIds = new Set(db.classSessions.map((c) => c.id));
    const exerciseIds = new Set(db.exercises.map((e) => e.id));

    for (const s of db.subscriptions) expect(memberIds.has(s.memberId)).toBe(true);
    for (const s of db.subscriptions) expect(planIds.has(s.planId)).toBe(true);
    for (const a of db.attendance) expect(memberIds.has(a.memberId)).toBe(true);
    for (const p of db.payments) expect(memberIds.has(p.memberId)).toBe(true);
    for (const i of db.invoices) expect(memberIds.has(i.memberId)).toBe(true);
    for (const b of db.bookings) expect(sessionIds.has(b.sessionId)).toBe(true);
    for (const b of db.bookings) expect(memberIds.has(b.memberId)).toBe(true);
    for (const c of db.classSessions) expect(trainerIds.has(c.trainerId)).toBe(true);
    for (const p of db.ptAppointments) {
      expect(trainerIds.has(p.trainerId)).toBe(true);
      expect(memberIds.has(p.memberId)).toBe(true);
    }
    for (const w of db.workoutPlans) {
      for (const pe of w.exercises) expect(exerciseIds.has(pe.exerciseId)).toBe(true);
      for (const mid of w.assignedMemberIds) expect(memberIds.has(mid)).toBe(true);
    }
    for (const m of db.members) {
      if (m.currentSubscriptionId) {
        expect(db.subscriptions.some((s) => s.id === m.currentSubscriptionId)).toBe(true);
      }
    }
  });

  it('every member has at least one subscription', () => {
    for (const m of db.members) {
      expect(db.subscriptions.some((s) => s.memberId === m.id)).toBe(true);
    }
  });

  it('passes backup validation', () => {
    const res = validateBackup(JSON.parse(JSON.stringify(db)));
    expect(res.ok).toBe(true);
  });

  it('rejects corrupted backups', () => {
    expect(validateBackup(null).ok).toBe(false);
    expect(validateBackup({ version: 99 }).ok).toBe(false);
    const broken = JSON.parse(JSON.stringify(db));
    broken.members = 'not-an-array';
    expect(validateBackup(broken).ok).toBe(false);
  });

  it('has a realistic mix of membership states', () => {
    const states = db.members.map((m) => memberAccessState(m, db.subscriptions, today, 7).state);
    const counts = states.reduce((acc, s) => ({ ...acc, [s]: (acc[s] || 0) + 1 }), {} as any);
    expect(counts.active || 0).toBeGreaterThan(20);
    expect((counts.expired || 0) + (counts.expiring || 0)).toBeGreaterThan(3);
    expect(counts.frozen || 0).toBeGreaterThanOrEqual(1);
  });
});

describe('membership expiry rules', () => {
  it('flags expiring memberships within the alert window', () => {
    const endDate = addDays(today, 5);
    const m: Member = { ...member(0), currentSubscriptionId: 's1' };
    const s: Subscription = { id: 's1', memberId: m.id, planId: db.plans[0].id, startDate: addDays(endDate, -30), endDate, pricePaid: 1000, status: 'active', createdAt: today };
    const st = memberAccessState(m, [s], today, 7);
    expect(st.state).toBe('expiring');
    expect(st.daysLeft).toBe(5);
  });

  it('flags expired memberships', () => {
    const endDate = addDays(today, -2);
    const m: Member = { ...member(0), currentSubscriptionId: 's1' };
    const s: Subscription = { id: 's1', memberId: m.id, planId: db.plans[0].id, startDate: addDays(endDate, -30), endDate, pricePaid: 1000, status: 'active', createdAt: today };
    expect(memberAccessState(m, [s], today, 7).state).toBe('expired');
  });

  it('respects freeze windows', () => {
    const m: Member = { ...member(0), currentSubscriptionId: 's1' };
    const s: Subscription = {
      id: 's1', memberId: m.id, planId: db.plans[0].id,
      startDate: addDays(today, -10), endDate: addDays(today, 20),
      pricePaid: 1000, status: 'frozen', createdAt: today,
      freezeStart: addDays(today, -2), freezeEnd: addDays(today, 8), freezeReason: 'Travel',
    };
    expect(memberAccessState(m, [s], today, 7).state).toBe('frozen');
  });

  it('computeEndDate extends by freeze days', () => {
    expect(computeEndDate('2026-01-01', 30, 7)).toBe('2026-02-07');
  });
});

describe('check-in rules', () => {
  const openVisit = { memberId: 'mem_active', checkOutAt: null as string | null };

  it('blocks expired memberships', () => {
    const endDate = addDays(today, -1);
    const m: Member = { ...member(0), id: 'mem_expired', currentSubscriptionId: 's1' };
    const s: Subscription = { id: 's1', memberId: m.id, planId: db.plans[0].id, startDate: addDays(endDate, -30), endDate, pricePaid: 1000, status: 'active', createdAt: today };
    const res = canCheckIn(m, [s], [], today);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('expired');
  });

  it('blocks frozen memberships unless allowed', () => {
    const m: Member = { ...member(0), id: 'mem_frozen', currentSubscriptionId: 's1' };
    const s: Subscription = {
      id: 's1', memberId: m.id, planId: db.plans[0].id, startDate: addDays(today, -5), endDate: addDays(today, 25),
      pricePaid: 1000, status: 'frozen', createdAt: today, freezeStart: addDays(today, -1), freezeEnd: addDays(today, 9), freezeReason: 'Travel',
    };
    expect(canCheckIn(m, [s], [], today).ok).toBe(false);
    expect(canCheckIn(m, [s], [], today, { allowFrozen: true }).ok).toBe(true);
  });

  it('prevents duplicate open check-ins', () => {
    const m: Member = { ...member(0), id: 'mem_active', currentSubscriptionId: 's1' };
    const s: Subscription = { id: 's1', memberId: m.id, planId: db.plans[0].id, startDate: addDays(today, -5), endDate: addDays(today, 25), pricePaid: 1000, status: 'active', createdAt: today };
    expect(canCheckIn(m, [s], [], today).ok).toBe(true);
    const res = canCheckIn(m, [s], [openVisit], today);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('open visit');
  });

  it('blocks members with no membership at all', () => {
    const m: Member = { ...member(0), id: 'mem_none', currentSubscriptionId: null };
    expect(canCheckIn(m, [], [], today).ok).toBe(false);
  });
});

describe('class booking rules', () => {
  const baseSession: ClassSession = {
    id: 'cls1', name: 'HIIT', category: 'HIIT', trainerId: db.trainers[0].id,
    date: addDays(today, 1), start: '07:00', durationMin: 45, capacity: 2,
    description: '', status: 'scheduled', archived: false, createdAt: today,
  };

  it('books when seats remain', () => {
    const res = canBook(baseSession, [], 'mem_a');
    expect(res.ok).toBe(true);
    expect(res.waitlist).toBe(false);
  });

  it('refuses double booking', () => {
    const bookings = [{ id: 'b1', sessionId: 'cls1', memberId: 'mem_a', status: 'booked' as const, bookedAt: today }];
    const res = canBook(baseSession, bookings, 'mem_a');
    expect(res.ok).toBe(false);
  });

  it('routes to waitlist when full', () => {
    const bookings = [
      { id: 'b1', sessionId: 'cls1', memberId: 'mem_a', status: 'booked' as const, bookedAt: today },
      { id: 'b2', sessionId: 'cls1', memberId: 'mem_b', status: 'booked' as const, bookedAt: today },
    ];
    const res = canBook(baseSession, bookings, 'mem_c');
    expect(res.ok).toBe(true);
    expect(res.waitlist).toBe(true);
  });

  it('refuses booking into cancelled classes', () => {
    const res = canBook({ ...baseSession, status: 'cancelled' }, [], 'mem_a');
    expect(res.ok).toBe(false);
  });
});

describe('trainer scheduling conflicts', () => {
  const appt: PTAppointment = {
    id: 'pt1', memberId: 'mem_a', trainerId: 'tr_1', date: '2026-12-20',
    start: '17:00', end: '18:00', sessionType: 'one-on-one', status: 'scheduled',
    notes: '', recurrence: 'none', createdAt: today,
  };

  it('detects overlapping bookings', () => {
    expect(trainerConflict('tr_1', '2026-12-20', '17:30', '18:30', [appt])).toBe(appt);
    expect(trainerConflict('tr_1', '2026-12-20', '16:00', '17:30', [appt])).toBe(appt);
    expect(overlaps('17:00', '18:00', '17:30', '18:30')).toBe(true);
  });

  it('allows adjacent bookings', () => {
    expect(trainerConflict('tr_1', '2026-12-20', '18:00', '19:00', [appt])).toBeNull();
  });

  it('ignores cancelled sessions and other days/trainers', () => {
    expect(trainerConflict('tr_1', '2026-12-20', '17:00', '18:00', [{ ...appt, status: 'cancelled' }])).toBeNull();
    expect(trainerConflict('tr_2', '2026-12-20', '17:00', '18:00', [appt])).toBeNull();
    expect(trainerConflict('tr_1', '2026-12-21', '17:00', '18:00', [appt])).toBeNull();
  });

  it('excludes the appointment being edited', () => {
    expect(trainerConflict('tr_1', '2026-12-20', '17:00', '18:00', [appt], 'pt1')).toBeNull();
  });
});

describe('finance rules', () => {
  it('revenue only counts paid payments in range', () => {
    const payments = [
      { id: 'p1', memberId: 'm', subscriptionId: null, invoiceId: null, amount: 100, date: '2026-12-01', method: 'cash' as const, reference: '', status: 'paid' as const, notes: '', recordedBy: 'x', createdAt: '', audit: [] },
      { id: 'p2', memberId: 'm', subscriptionId: null, invoiceId: null, amount: 500, date: '2026-12-02', method: 'cash' as const, reference: '', status: 'pending' as const, notes: '', recordedBy: 'x', createdAt: '', audit: [] },
      { id: 'p3', memberId: 'm', subscriptionId: null, invoiceId: null, amount: 300, date: '2026-11-30', method: 'cash' as const, reference: '', status: 'paid' as const, notes: '', recordedBy: 'x', createdAt: '', audit: [] },
    ];
    expect(revenueInRange(payments as any, '2026-12-01', '2026-12-31')).toBe(100);
  });

  it('invoice balance = total − paid', () => {
    expect(invoiceBalance({ total: 1000, amountPaid: 400 } as any)).toBe(600);
    expect(invoiceBalance({ total: 1000, amountPaid: 1500 } as any)).toBe(0);
  });

  it('seed invoices never over-pay', () => {
    for (const inv of db.invoices) {
      expect(inv.amountPaid).toBeLessThanOrEqual(inv.total);
      expect(inv.amountPaid).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('KPI computation', () => {
  it('produces sane dashboard numbers from seed data', () => {
    const k = computeKPIs(db, today);
    expect(k.totalMembers).toBe(db.members.length);
    expect(k.activeMembers).toBeGreaterThan(0);
    expect(k.activeMembers).toBeLessThanOrEqual(k.totalMembers);
    expect(k.retentionRate).toBeGreaterThanOrEqual(0);
    expect(k.retentionRate).toBeLessThanOrEqual(100);
    expect(k.monthlyRevenue).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(k.outstanding)).toBe(true);
  });
});

describe('validation', () => {
  it('validates emails and phones', () => {
    expect(validateEmail('a@b.com')).toBe(true);
    expect(validateEmail('nope')).toBe(false);
    expect(validatePhone('+92 300 1234567')).toBe(true);
    expect(validatePhone('123')).toBe(false);
  });

  it('member form requires name, phone and plan', () => {
    const errs = validateMemberForm({ firstName: '', lastName: '', phone: '', planId: '' });
    expect(errs.firstName).toBeTruthy();
    expect(errs.lastName).toBeTruthy();
    expect(errs.phone).toBeTruthy();
    expect(errs.planId).toBeTruthy();
    expect(Object.keys(validateMemberForm({
      firstName: 'A', lastName: 'B', phone: '+92 300 1234567', planId: 'plan_01', email: 'a@b.com',
    })).length).toBe(0);
  });
});

describe('equipment maintenance', () => {
  it('classifies due dates', () => {
    expect(nextMaintenanceDue({ nextMaintenance: addDays(today, -3) }, today)).toBe('overdue');
    expect(nextMaintenanceDue({ nextMaintenance: addDays(today, 5) }, today)).toBe('soon');
    expect(nextMaintenanceDue({ nextMaintenance: addDays(today, 60) }, today)).toBe('ok');
    expect(nextMaintenanceDue({ nextMaintenance: null }, today)).toBe('none');
  });
});

describe('global search', () => {
  it('finds members by name and phone', () => {
    const target = db.members[0];
    const hits = globalSearch(db, target.firstName);
    expect(hits.some((h) => h.type === 'member' && h.id === target.id)).toBe(true);
  });

  it('returns nothing for short queries', () => {
    expect(globalSearch(db, 'a')).toHaveLength(0);
  });

  it('finds equipment by asset code', () => {
    const eq = db.equipment[0];
    const hits = globalSearch(db, eq.assetCode);
    expect(hits.some((h) => h.type === 'equipment')).toBe(true);
  });
});

describe('date helpers', () => {
  it('round-trips ISO dates', () => {
    expect(toISODate(parseISO('2026-12-12'))).toBe('2026-12-12');
  });
  it('computes day differences', () => {
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10);
  });
});
