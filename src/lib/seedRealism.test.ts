/**
 * Fix Cycle 2 — Demo Data Realism, Business Logic Consistency & Presentation Quality.
 *
 * Unit-level regression net for the FC2 fixes:
 *   1. Believable fictional gym finances (believable operating band, collected-only
 *      revenue, paid/partial/unpaid mixture, monthly variation — all derived from
 *      the same records the dashboard reads; no hardcoded totals).
 *   2. Historical renewal activity (renewedFromId chains + invoice/payment history).
 *   3. Date-driven maintenance for all 28 assets (mixture of overdue / due soon /
 *      recently completed / not yet due, with history preserved and genuine alerts).
 *   4. One shared calendar-week definition (Monday start, ISO-8601) with explicit
 *      Sunday/Monday boundary tests.
 *
 * All seed-dependent assertions are date-robust (bands and mixtures, never absolute
 * dates or pinned invoice numbers): the seed is relative to `todayISO()`, so exact
 * pins break on day rollover regardless of code changes.
 */
import { describe, expect, it } from 'vitest';
import { buildSeedDatabase } from '../data/seed';
import type { DB, ExpenseCategory, Invoice } from '../data/types';
import { revenueInRange, weekEndOf, weekStartOf, inWeek } from './business';
import { todayISO } from './utils';

const today = todayISO();
const db: DB = buildSeedDatabase(20261212);

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const monthKey = (iso: string) => iso.slice(0, 7);
const balance = (i: Invoice) => Math.max(0, i.total - i.amountPaid);
const dayDiff = (a: string, b: string) =>
  (Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86_400_000;

describe('FC2 — believable fictional gym finances', () => {
  it('expenses cover rent, salaries, utilities, maintenance, marketing and supplies (≥40 records)', () => {
    expect(db.expenses.length).toBeGreaterThanOrEqual(40);
    const cats = new Set(db.expenses.map((e) => e.category));
    const required: ExpenseCategory[] = ['Rent', 'Salaries', 'Utilities', 'Maintenance', 'Marketing', 'Supplies'];
    for (const c of required) expect(cats.has(c), `missing expense category ${c}`).toBe(true);
    // operating tail is varied, not a single repeated line
    expect(cats.size).toBeGreaterThanOrEqual(6);
  });

  it('monthly expense totals sit in a plausible operating band (not 4.9× revenue)', () => {
    const byMonth = new Map<string, number>();
    for (const e of db.expenses) byMonth.set(monthKey(e.date), (byMonth.get(monthKey(e.date)) ?? 0) + e.amount);
    expect(byMonth.size).toBeGreaterThanOrEqual(6);
    for (const [m, total] of byMonth) {
      expect(total, `month ${m} total ${total}`).toBeGreaterThanOrEqual(100_000);
      expect(total, `month ${m} total ${total}`).toBeLessThanOrEqual(300_000);
    }
  });

  it('90-day books reconcile: collected revenue exceeds expenses (positive, believable margin)', () => {
    const start = new Date(Date.parse(today + 'T00:00:00Z') - 90 * 86_400_000).toISOString().slice(0, 10);
    const revenue = revenueInRange(db.payments, start, today);
    const expenses = sum(db.expenses.filter((e) => e.date >= start && e.date <= today).map((e) => e.amount));
    expect(revenue).toBeGreaterThan(100_000);
    expect(expenses).toBeGreaterThan(0);
    // the original audit found −391% margin / expenses 4.9× revenue — now sane:
    expect(expenses).toBeLessThan(revenue); // positive margin
    const ratio = expenses / revenue;
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(1.3);
  });

  it('revenue is collected (paid) payments only, with a paid/partial/unpaid invoice mixture', () => {
    const start = new Date(Date.parse(today + 'T00:00:00Z') - 90 * 86_400_000).toISOString().slice(0, 10);
    const collectedIndependent = sum(
      db.payments.filter((p) => p.status === 'paid' && p.date >= start && p.date <= today).map((p) => p.amount),
    );
    expect(revenueInRange(db.payments, start, today)).toBe(collectedIndependent);

    const payStatuses = new Set(db.payments.map((p) => p.status));
    expect(payStatuses.has('paid')).toBe(true);
    expect(payStatuses.has('partial')).toBe(true);

    const invStatuses = new Set(db.invoices.map((i) => i.status));
    expect(invStatuses.has('paid')).toBe(true);
    expect(invStatuses.has('partial')).toBe(true);
    expect(invStatuses.has('issued')).toBe(true); // unpaid
  });

  it('outstanding reconciles with invoice records and stays within a believable AR range', () => {
    const outstanding = sum(db.invoices.filter((i) => i.status !== 'void').map(balance));
    expect(outstanding).toBeGreaterThan(0);
    expect(outstanding).toBeLessThan(500_000);
    // every paid rupee is backed by a received payment record (no phantom collections)
    for (const i of db.invoices) {
      if (i.status === 'void') continue;
      const received = sum(
        db.payments
          .filter((p) => p.invoiceId === i.id && (p.status === 'paid' || p.status === 'partial'))
          .map((p) => p.amount),
      );
      expect(received, `${i.invoiceNumber} received=${received} amountPaid=${i.amountPaid}`).toBe(i.amountPaid);
    }
  });

  it('monthly revenue varies month to month (no flat, hardcoded series)', () => {
    const fullMonths: string[] = [];
    const byMonth = new Map<string, number>();
    for (const p of db.payments) {
      if (p.status !== 'paid') continue;
      byMonth.set(monthKey(p.date), (byMonth.get(monthKey(p.date)) ?? 0) + p.amount);
    }
    const months = [...byMonth.keys()].sort();
    // interior months only (first/last are partial windows)
    for (let i = 1; i < months.length - 1; i++) fullMonths.push(months[i]);
    expect(fullMonths.length).toBeGreaterThanOrEqual(3);
    const totals = fullMonths.map((m) => byMonth.get(m)!);
    expect(Math.max(...totals)).toBeGreaterThan(Math.min(...totals) * 1.15);
  });
});

describe('FC2 — historical renewal activity', () => {
  const renewed = db.subscriptions.filter((s) => s.renewedFromId);

  it('multi-period members: renewedFromId chains resolve to earlier subscriptions', () => {
    expect(renewed.length).toBeGreaterThanOrEqual(10);
    const byId = new Map(db.subscriptions.map((s) => [s.id, s]));
    for (const s of renewed) {
      const prev = byId.get(s.renewedFromId!);
      expect(prev, `dangling renewedFromId on ${s.id}`).toBeTruthy();
      // the chain points backwards in time
      expect(prev!.startDate <= s.startDate).toBe(true);
    }
    // at least one member with a depth-≥3 chain (two renewals on the same member)
    const renewalsPerMember = new Map<string, number>();
    for (const s of renewed) renewalsPerMember.set(s.memberId, (renewalsPerMember.get(s.memberId) ?? 0) + 1);
    expect(Math.max(...renewalsPerMember.values())).toBeGreaterThanOrEqual(2);
  });

  it('renewed subscriptions carry invoice/payment history consistent with their status', () => {
    expect(renewed.length).toBeGreaterThan(0);
    let withInvoice = 0;
    const statuses = new Set<string>();
    for (const s of renewed) {
      const invs = db.invoices.filter((i) => i.subscriptionId === s.id);
      if (invs.length > 0) withInvoice++;
      for (const i of invs) {
        expect(i.amountPaid).toBeLessThanOrEqual(i.total);
        statuses.add(i.status);
      }
    }
    // the vast majority of renewals are billed and visible on the member profile
    expect(withInvoice / renewed.length).toBeGreaterThanOrEqual(0.8);
    // history is varied — not every renewal is instantly fully paid
    expect(statuses.size).toBeGreaterThanOrEqual(2);
  });
});

describe('FC2 — date-driven equipment maintenance (all 28 assets)', () => {
  it('every asset has a maintenance record within its lifetime, and history is preserved', () => {
    expect(db.equipment.length).toBe(28);
    expect(db.maintenance.length).toBeGreaterThanOrEqual(28);
    let withHistory = 0;
    for (const e of db.equipment) {
      const records = db.maintenance.filter((m) => m.equipmentId === e.id);
      expect(records.length, `${e.name} has no maintenance record`).toBeGreaterThanOrEqual(1);
      if (records.length >= 2) withHistory++;
      const sortedDates = records.map((r) => r.date).sort();
      const latest = sortedDates[sortedDates.length - 1];
      expect(latest).toBe(e.lastMaintenance);
      expect(dayDiff(latest, e.purchaseDate)).toBeGreaterThanOrEqual(0); // never pre-dates the asset
      expect(dayDiff(latest, today)).toBeLessThanOrEqual(0); // not in the future
      if (e.nextMaintenance) expect(dayDiff(e.nextMaintenance, latest)).toBeGreaterThan(0);
    }
    // multi-record history exists (older scheduled services kept, not wiped)
    expect(withHistory).toBeGreaterThanOrEqual(5);
  });

  it('the fleet shows a believable mixture: overdue / due soon / recently completed / not yet due', () => {
    const overdue = db.equipment.filter((e) => e.nextMaintenance && e.nextMaintenance < today);
    const soon = db.equipment.filter(
      (e) => e.nextMaintenance && e.nextMaintenance >= today && dayDiff(e.nextMaintenance, today) <= 14,
    );
    const recentlyDone = db.equipment.filter(
      (e) => e.lastMaintenance && dayDiff(today, e.lastMaintenance) <= 30 && dayDiff(today, e.lastMaintenance) >= 0,
    );
    const notYetDue = db.equipment.filter(
      (e) => e.nextMaintenance && dayDiff(e.nextMaintenance, today) > 14,
    );
    expect(overdue.length).toBeGreaterThanOrEqual(3);
    expect(soon.length).toBeGreaterThanOrEqual(3);
    expect(recentlyDone.length).toBeGreaterThanOrEqual(3);
    expect(notYetDue.length).toBeGreaterThanOrEqual(3);
    // not everything is red, not everything is green — and nothing was hidden
    expect(overdue.length).toBeLessThan(db.equipment.length);
    expect(overdue.length + soon.length + notYetDue.length + recentlyDone.length).toBeGreaterThanOrEqual(28);
  });

  it('genuine overdue alerts remain visible from the records (not suppressed for looks)', () => {
    const overdue = db.equipment.filter((e) => e.nextMaintenance && e.nextMaintenance < today);
    expect(overdue.length).toBeGreaterThanOrEqual(1);
    // and they are genuinely late: at least 3 days past due
    for (const e of overdue) expect(dayDiff(today, e.nextMaintenance!)).toBeGreaterThanOrEqual(3);
  });
});

describe('FC2 — one shared calendar week (ISO-8601, Monday start)', () => {
  /** Independent oracle: Monday of the ISO week containing `iso` (UTC Date math). */
  const oracleMonday = (iso: string): string => {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  };

  it('weekStartOf maps every weekday to its Monday (cross-checked against Date math)', () => {
    const anchors = [
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13',
      '2026-12-14', // Monday
      '2026-01-01', '2026-06-30', '2026-09-27', '2026-10-04',
    ];
    for (const iso of anchors) expect(weekStartOf(iso), iso).toBe(oracleMonday(iso));
    // concrete pins (2026-12-07 is a Monday; 2026-12-13 is that week's Sunday)
    expect(weekStartOf('2026-12-07')).toBe('2026-12-07');
    expect(weekStartOf('2026-12-13')).toBe('2026-12-07');
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14');
  });

  it('weekEndOf is start+6 (Sunday) and the window is always 7 days', () => {
    expect(weekEndOf('2026-12-07')).toBe('2026-12-13');
    expect(weekEndOf('2026-12-13')).toBe('2026-12-13'); // a Sunday ends its own week
    for (const iso of ['2026-12-07', '2026-12-13', '2026-07-04', '2026-03-01']) {
      const start = weekStartOf(iso);
      const end = weekEndOf(iso);
      expect(dayDiff(end, start)).toBe(6);
      expect(start <= iso && iso <= end).toBe(true);
    }
  });

  it('Sunday/Monday boundary: the Sunday and the following Monday sit in DIFFERENT weeks', () => {
    const sunday = '2026-12-13';
    const monday = '2026-12-14';
    expect(weekStartOf(sunday)).toBe('2026-12-07');
    expect(weekStartOf(monday)).toBe('2026-12-14');
    expect(weekStartOf(sunday)).not.toBe(weekStartOf(monday));
    // inWeek boundary semantics
    expect(inWeek('2026-12-07', '2026-12-07')).toBe(true); // week-start Monday included
    expect(inWeek(sunday, '2026-12-07')).toBe(true); // week-end Sunday included
    expect(inWeek('2026-12-06', '2026-12-07')).toBe(false); // previous Sunday excluded
    expect(inWeek(monday, '2026-12-07')).toBe(false); // next Monday excluded
    expect(inWeek(sunday, weekStartOf(sunday))).toBe(true);
    expect(inWeek(monday, weekStartOf(monday))).toBe(true);
  });
});
