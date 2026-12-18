import { moneySumExceeds, moneyAdd, moneySubtract, moneyCompare } from './money';
// TW Fitness Management — business logic & rules
// Pure functions so they can be unit-tested with vitest.

import type { DB, Member, Subscription, ClassSession, ClassBooking, PTAppointment, Trainer, Payment, Invoice, MembershipPlan } from '../data/types';
import { addDays, addMonths, businessDateOf, businessHourOf, daysBetween, endOfMonthISO, minutesFromHHMM, monthKey, parseISO, startOfMonthISO, toISODate, todayISO } from './utils';

// ---------- subscriptions & membership state ----------

export type MemberAccessState = 'active' | 'expiring' | 'expired' | 'frozen' | 'none';

/** Resolve the membership state of a member as of a date. */
export function memberAccessState(member: Member, subs: Subscription[], today = todayISO(), expiryDays = 7): { state: MemberAccessState; sub: Subscription | null; daysLeft: number } {
  const sub = subs.find((s) => s.id === member.currentSubscriptionId) || null;
  if (!sub) return { state: 'none', sub: null, daysLeft: 0 };
  if (sub.status === 'cancelled') return { state: 'expired', sub, daysLeft: 0 };
  if (sub.status === 'frozen' || (sub.freezeStart && sub.freezeEnd && today >= sub.freezeStart && today <= sub.freezeEnd)) {
    // frozen window active
    if (sub.freezeStart && sub.freezeEnd && today >= sub.freezeStart && today <= sub.freezeEnd) {
      return { state: 'frozen', sub, daysLeft: daysBetween(today, sub.endDate) };
    }
  }
  const daysLeft = daysBetween(today, sub.endDate);
  if (daysLeft < 0) return { state: 'expired', sub, daysLeft };
  if (daysLeft <= expiryDays) return { state: 'expiring', sub, daysLeft };
  return { state: 'active', sub, daysLeft };
}

/** Effective end date accounting for freezes already consumed. */
export function computeEndDate(startDate: string, durationDays: number, freezeDaysUsed = 0): string {
  return addDays(startDate, durationDays + Math.max(0, freezeDaysUsed));
}

export interface CheckInResult {
  ok: boolean;
  reason: string;
}

/** Core check-in rule: only active (optionally frozen per settings) memberships may check in; no duplicate open visits. */
export function canCheckIn(
  member: Member | undefined,
  subs: Subscription[],
  attendance: { memberId: string; checkOutAt: string | null }[],
  today = todayISO(),
  opts: { allowFrozen?: boolean; expiryDays?: number } = {}
): CheckInResult {
  if (!member) return { ok: false, reason: 'Member not found.' };
  const { state, sub } = memberAccessState(member, subs, today, opts.expiryDays ?? 7);
  if (state === 'none') return { ok: false, reason: 'No membership on record. Sell a membership first.' };
  if (state === 'expired') return { ok: false, reason: `Membership expired on ${sub ? sub.endDate : '—'}. Renew to allow check-in.` };
  if (state === 'frozen' && !opts.allowFrozen) return { ok: false, reason: 'Membership is frozen. Unfreeze before check-in.' };
  const open = attendance.find((a) => a.memberId === member.id && !a.checkOutAt);
  if (open) return { ok: false, reason: 'Member already has an open visit. Check them out first.' };
  return { ok: true, reason: 'OK' };
}

export function visitDurationMin(checkInAt: string, checkOutAt: string): number {
  return Math.max(0, Math.round((new Date(checkOutAt).getTime() - new Date(checkInAt).getTime()) / 60000));
}

// ---------- classes ----------

export function bookedCount(bookings: ClassBooking[], sessionId: string): number {
  return bookings.filter((b) => b.sessionId === sessionId && (b.status === 'booked' || b.status === 'waitlist')).length;
}

export function activeBookingCount(bookings: ClassBooking[], sessionId: string): number {
  return bookings.filter((b) => b.sessionId === sessionId && b.status === 'booked').length;
}

export function canBook(session: ClassSession, bookings: ClassBooking[], memberId: string): { ok: boolean; reason: string; waitlist: boolean } {
  const existing = bookings.find((b) => b.sessionId === session.id && b.memberId === memberId && b.status !== 'cancelled');
  if (existing) return { ok: false, reason: 'Member is already booked into this class.', waitlist: false };
  if (session.status === 'cancelled') return { ok: false, reason: 'This class has been cancelled.', waitlist: false };
  const taken = activeBookingCount(bookings, session.id);
  if (taken >= session.capacity) return { ok: true, reason: 'Class is full — member added to waitlist.', waitlist: true };
  return { ok: true, reason: 'Booked', waitlist: false };
}

// ---------- personal training ----------

export function overlaps(startA: string, endA: string, startB: string, endB: string): boolean {
  return minutesFromHHMM(startA) < minutesFromHHMM(endB) && minutesFromHHMM(startB) < minutesFromHHMM(endA);
}

/** Trainer must not have two overlapping non-cancelled appointments on the same day. */
export function trainerConflict(
  trainerId: string,
  date: string,
  start: string,
  end: string,
  appointments: PTAppointment[],
  excludeId?: string
): PTAppointment | null {
  for (const ap of appointments) {
    if (ap.trainerId !== trainerId || ap.date !== date) continue;
    if (ap.id === excludeId) continue;
    if (ap.status === 'cancelled') continue;
    if (overlaps(start, end, ap.start, ap.end)) return ap;
  }
  return null;
}

/**
 * App-wide calendar-week convention: **Monday-start** (ISO-8601, matching the
 * Pakistan working week and the Classes/PT calendars). The gym settings expose no
 * week-start preference, so this single definition is used by every module that
 * shows "this week" figures (Trainers, Classes, PT).
 */
export function weekStartOf(iso: string): string {
  const dow = (parseISO(iso).getDay() + 6) % 7; // Monday = 0 … Sunday = 6
  return addDays(iso, -dow);
}

/** Sunday ending the calendar week that contains `iso`. */
export function weekEndOf(iso: string): string {
  return addDays(weekStartOf(iso), 6);
}

/** True when `dateISO` falls inside the Monday-start calendar week containing `weekOfISO`. */
export function inWeek(dateISO: string, weekOfISO: string): boolean {
  const start = weekStartOf(weekOfISO);
  return dateISO >= start && dateISO <= addDays(start, 6);
}

export function trainerUtilization(trainerId: string, appointments: PTAppointment[], fromISO: string, toISO: string): number {
  const inRange = appointments.filter((a) => a.trainerId === trainerId && a.date >= fromISO && a.date <= toISO && a.status !== 'cancelled');
  const mins = inRange.reduce((acc, a) => acc + (minutesFromHHMM(a.end) - minutesFromHHMM(a.start)), 0);
  const totalSlotMins = 8 * 60 * Math.max(1, daysBetween(fromISO, toISO) + 1) * 0.6; // heuristic capacity
  return Math.min(100, Math.round((mins / totalSlotMins) * 100));
}

// ---------- finance ----------

export function invoiceBalance(inv: Invoice): number {
  return Math.max(0, moneySubtract(inv.total, inv.amountPaid));
}

/**
 * Payment statuses that represent money actually received against an invoice.
 * The seed records partial receipts with status 'partial', so both count —
 * counting only 'paid' silently zeroes seeded partial allocations.
 */
export function paymentReceived(p: { status: string; amount: number }): boolean {
  return p.status === 'paid' || p.status === 'partial';
}

/**
 * Recompute an invoice's amountPaid/status from its linked payments.
 * MUST be called INSIDE store.mutate() on the cloned draft so the payment row
 * and the invoice allocation commit as one consistent state (calling it on a
 * render-snapshot invoice is discarded by the store's deep clone).
 * Allocation never exceeds the invoice total. Void (written-off) invoices are skipped.
 */
export function recomputeInvoiceAllocation(
  d: { invoices: Invoice[]; payments: Payment[] },
  invoiceId: string,
): void {
  const inv = d.invoices.find((i) => i.id === invoiceId);
  if (!inv || inv.status === 'void') return;
  const received = d.payments
    .filter((p) => p.invoiceId === invoiceId && paymentReceived(p))
    .reduce((a, p) => moneyAdd(a, p.amount), 0);
  inv.amountPaid = Math.min(inv.total, received);
  inv.status = inv.amountPaid <= 0 ? 'issued' : inv.amountPaid >= inv.total ? 'paid' : 'partial';
}

/**
 * True when adding `amount` (received) would push this invoice's linked payments past its
 * total — i.e. the payment would allocate beyond the remaining balance. `excludePaymentId`
 * lets an edit count every OTHER payment first (the amount may grow; others must still fit).
 */
export function exceedsInvoiceAllocation(
  inv: Invoice,
  payments: Payment[],
  amount: number,
  excludePaymentId?: string,
): boolean {
  const others = payments
    .filter((p) => p.invoiceId === inv.id && p.id !== excludePaymentId && paymentReceived(p))
    .map((p) => p.amount);
  return moneySumExceeds([...others, amount], inv.total);
}

export function isInvoiceOverdue(inv: Invoice, today = todayISO()): boolean {
  return invoiceBalance(inv) > 0 && inv.status !== 'void' && inv.dueAt < today;
}

export function outstandingBalance(memberId: string, invoices: Invoice[], today = todayISO()): number {
  return invoices
    .filter((i) => i.memberId === memberId && i.status !== 'void')
    .reduce((acc, i) => moneyAdd(acc, invoiceBalance(i)), 0);
}

export function memberOutstanding(memberId: string, invoices: Invoice[]): number {
  return invoices.filter((i) => i.memberId === memberId && i.status !== 'void').reduce((a, i) => moneyAdd(a, invoiceBalance(i)), 0);
}

export function paymentStatusForInvoice(inv: Invoice): Invoice['status'] {
  if (inv.status === 'void') return 'void';
  if (inv.amountPaid <= 0) return inv.dueAt < todayISO() ? 'issued' : 'issued';
  if (inv.amountPaid >= inv.total) return 'paid';
  return 'partial';
}

/** Revenue = sum of successfully recorded payments in range (pending/failed excluded). */
export function revenueInRange(payments: Payment[], fromISO: string, toISO: string): number {
  return payments
    .filter((p) => p.status === 'paid' && p.date >= fromISO && p.date <= toISO)
    .reduce((a, p) => moneyAdd(a, p.amount), 0);
}

export function paymentsInRange(payments: Payment[], fromISO: string, toISO: string): Payment[] {
  return payments.filter((p) => p.date >= fromISO && p.date <= toISO);
}

// ---------- KPIs ----------

export interface DashboardKPIs {
  totalMembers: number;
  activeMembers: number;
  newThisMonth: number;
  expiringSoon: number;
  todayAttendance: number;
  monthlyRevenue: number;
  outstanding: number;
  retentionRate: number;
}

export function computeKPIs(db: DB, today = todayISO()): DashboardKPIs {
  const monthStart = startOfMonthISO(today);
  const prevMonthStart = startOfMonthISO(addMonths(monthStart, -1));
  const prevMonthEnd = endOfMonthISO(prevMonthStart);

  const states = db.members.map((m) => memberAccessState(m, db.subscriptions, today, db.settings.notifyExpiryDays));
  const activeMembers = states.filter((s) => s.state === 'active' || s.state === 'expiring').length;
  const expiringSoon = states.filter((s) => s.state === 'expiring').length;
  const newThisMonth = db.members.filter((m) => m.joinedAt >= monthStart && m.joinedAt <= today).length;

  const todayAttendance = db.attendance.filter((a) => businessDateOf(a.checkInAt) === today).length;
  const monthlyRevenue = revenueInRange(db.payments, monthStart, today);

  const outstanding = db.invoices
    .filter((i) => i.status !== 'void')
    .reduce((acc, i) => moneyAdd(acc, invoiceBalance(i)), 0);

  // retention: members whose subscription was active at start of month and still active now
  const activeNowIds = new Set(
    db.members.filter((m) => {
      const st = memberAccessState(m, db.subscriptions, today, db.settings.notifyExpiryDays);
      return st.state === 'active' || st.state === 'expiring';
    }).map((m) => m.id)
  );
  const activeAtPrevStart = db.subscriptions.filter((s) => s.startDate <= prevMonthStart && s.endDate >= prevMonthStart);
  const retained = activeAtPrevStart.filter((s) => activeNowIds.has(s.memberId)).length;
  const retentionRate = activeAtPrevStart.length ? (retained / activeAtPrevStart.length) * 100 : 100;

  return {
    totalMembers: db.members.length,
    activeMembers,
    newThisMonth,
    expiringSoon,
    todayAttendance,
    monthlyRevenue,
    outstanding,
    retentionRate: Math.round(retentionRate * 10) / 10,
  };
}

// ---------- validation ----------

export interface FieldErrors {
  [field: string]: string;
}

export function validateEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

export function validatePhone(v: string): boolean {
  const digits = v.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export function required(value: unknown, label: string): string | undefined {
  if (value === null || value === undefined) return `${label} is required.`;
  if (typeof value === 'string' && !value.trim()) return `${label} is required.`;
  if (Array.isArray(value) && value.length === 0) return `${label} is required.`;
  return undefined;
}

export function validateMemberForm(form: any): FieldErrors {
  const errs: FieldErrors = {};
  const req = (v: any, l: string, f: string) => { const e = required(v, l); if (e) errs[f] = e; };
  req(form.firstName, 'First name', 'firstName');
  req(form.lastName, 'Last name', 'lastName');
  req(form.phone, 'Phone', 'phone');
  if (form.email && !validateEmail(form.email)) errs.email = 'Enter a valid email address.';
  if (form.phone && !validatePhone(form.phone)) errs.phone = 'Enter a valid phone number (10–15 digits).';
  req(form.planId, 'Membership plan', 'planId');
  return errs;
}

// ---------- reports helpers ----------

export function attendanceRate(attendanceCount: number, possibleVisits: number): number {
  if (possibleVisits <= 0) return 0;
  return Math.min(100, (attendanceCount / possibleVisits) * 100);
}

export function peakHours(attendance: { checkInAt: string }[]): { hour: number; count: number }[] {
  const buckets = new Array(24).fill(0);
  for (const a of attendance) {
    const h = businessHourOf(a.checkInAt);
    buckets[h]++;
  }
  return buckets.map((count, hour) => ({ hour, count }));
}

export function bmi(weightKg: number, heightCm: number): number | null {
  if (!heightCm || heightCm <= 0) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export function nextMaintenanceDue(equipment: { nextMaintenance: string | null }, today = todayISO()): 'overdue' | 'soon' | 'ok' | 'none' {
  if (!equipment.nextMaintenance) return 'none';
  const d = daysBetween(today, equipment.nextMaintenance);
  if (d < 0) return 'overdue';
  if (d <= 14) return 'soon';
  return 'ok';
}

/** Search across entities for the global command palette. */
export interface SearchHit {
  id: string;
  type: 'member' | 'trainer' | 'class' | 'payment' | 'equipment' | 'plan' | 'expense';
  title: string;
  subtitle: string;
  route: string;
}

export function globalSearch(db: DB, query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  const match = (...vals: string[]) => vals.some((v) => v && v.toLowerCase().includes(q));

  for (const m of db.members) {
    const name = `${m.firstName} ${m.lastName}`;
    if (match(name, m.memberId, m.phone, m.email)) {
      hits.push({ id: m.id, type: 'member', title: name, subtitle: `${m.memberId} · ${m.phone}`, route: `/members/${m.id}` });
    }
  }
  for (const t of db.trainers) {
    if (match(t.name, t.staffId, t.phone, t.specializations.join(' '))) {
      hits.push({ id: t.id, type: 'trainer', title: t.name, subtitle: `${t.staffId} · ${t.specializations.join(', ')}`, route: `/trainers?highlight=${t.id}` });
    }
  }
  for (const c of db.classSessions) {
    if (match(c.name, c.category)) {
      hits.push({ id: c.id, type: 'class', title: c.name, subtitle: `${c.date} ${c.start} · ${c.category}`, route: `/classes?highlight=${c.id}` });
    }
  }
  for (const p of db.payments) {
    if (match(p.reference, p.id)) {
      const mem = db.members.find((m) => m.id === p.memberId);
      hits.push({ id: p.id, type: 'payment', title: `${p.reference || 'Payment'} · ${p.amount}`, subtitle: mem ? `${mem.firstName} ${mem.lastName} · ${p.date}` : p.date, route: `/payments?highlight=${p.id}` });
    }
  }
  for (const e of db.equipment) {
    if (match(e.name, e.assetCode, e.brand)) {
      hits.push({ id: e.id, type: 'equipment', title: e.name, subtitle: `${e.assetCode} · ${e.brand}`, route: `/equipment?highlight=${e.id}` });
    }
  }
  for (const pl of db.plans) {
    if (match(pl.name, pl.code)) {
      hits.push({ id: pl.id, type: 'plan', title: pl.name, subtitle: `${pl.durationDays} days · plan`, route: `/plans?highlight=${pl.id}` });
    }
  }
  for (const ex of db.expenses) {
    if (match(ex.description, ex.vendor, ex.category)) {
      hits.push({ id: ex.id, type: 'expense', title: `${ex.category} · ${ex.amount}`, subtitle: ex.description, route: `/expenses?highlight=${ex.id}` });
    }
  }
  return hits.slice(0, 12);
}
