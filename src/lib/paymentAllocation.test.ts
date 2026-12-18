// Fix Cycle 1 — P0 payment allocation regression tests.
// Every scenario mirrors the store's mutate semantics (deep-clone → mutate → JSON persist),
// because the original defect was an allocation applied to a render snapshot that the
// store's clone discarded. Post-conditions assert ACTUAL stored state (invoice amountPaid /
// status / balance and the payment records), never toasts.
//
// Seed fixtures — resolved DYNAMICALLY because the seed is date-relative (today's
// `todayISO()`): exact invoice pins break on day rollover regardless of code changes.
//   • partialFixture — a 'partial'-status invoice (allocated by a 'partial'-status
//     payment) with balance ≥ ₨4,000. This class of invoice carried the original
//     P0 defect (TW-INV-1005 on 2026-12-12: 16000/8000; on 2026-12-13: 14400/7200).
//   • cleanUnpaidInvoice — an 'issued' invoice with amountPaid 0 and NO linked
//     payments (the seed's standalone receivables).
import { describe, it, expect } from 'vitest';
import {
  invoiceBalance,
  paymentReceived,
  recomputeInvoiceAllocation,
  exceedsInvoiceAllocation,
} from './business';
import { buildSeedDatabase } from '../data/seed';
import { uid, todayISO } from './utils';
import type { DB, Invoice, Payment } from '../data/types';

/** Mimic store.mutate: deep-clone the db, apply fn to the draft, then persist via JSON. */
function mutate<T>(db: T, fn: (draft: T) => void): T {
  const draft: T = JSON.parse(JSON.stringify(db));
  fn(draft);
  return draft;
}

/** Persist + rehydrate, i.e. what a page refresh reads back from storage. */
function refresh<T>(db: T): T {
  return JSON.parse(JSON.stringify(db));
}

function seed(): DB {
  return buildSeedDatabase(20261212);
}

function findInvoice(db: DB, id: string): Invoice {
  const inv = db.invoices.find((i) => i.id === id || i.invoiceNumber === id);
  if (!inv) throw new Error(`invoice ${id} not found`);
  return inv;
}

/**
 * A partial-status invoice allocated by a 'partial'-status payment with at least
 * `minBalance` outstanding — the fixture class from the original P0 defect.
 */
function defectInvoice(db: DB, minBalance = 4000): Invoice {
  const inv = db.invoices.find((i) =>
    i.status === 'partial' && i.total - i.amountPaid >= minBalance &&
    db.payments.some((p) => p.invoiceId === i.id && p.status === 'partial'));
  if (!inv) throw new Error(`seed fixture: no partial invoice with balance ≥ ${minBalance}`);
  return inv;
}

/** A clean unpaid issued invoice with NO linked payments (optionally of a given total). */
function cleanUnpaidInvoice(db: DB, total?: number): Invoice {
  const inv = db.invoices.find(
    (i) => i.amountPaid === 0 && i.status === 'issued' && (total === undefined || i.total === total) &&
      !db.payments.some((p) => p.invoiceId === i.id),
  );
  if (!inv) throw new Error(`seed fixture: no clean unpaid invoice${total ? ` of ${total}` : ''}`);
  return inv;
}

function addPayment(db: DB, p: Partial<Payment>): Payment {
  const pay: Payment = {
    id: uid('pay'),
    memberId: 'mem_001',
    subscriptionId: null,
    invoiceId: null,
    amount: 1000,
    date: todayISO(),
    method: 'cash',
    reference: '',
    status: 'paid',
    notes: '',
    recordedBy: 'owner',
    createdAt: new Date().toISOString(),
    audit: [],
    ...p,
  };
  db.payments.unshift(pay);
  return pay;
}

/** The full PaymentForm "record new payment" mutation, post-fix. */
function recordPayment(db: DB, opts: { invoiceId?: string | null; amount: number; status?: Payment['status']; memberId?: string }): DB {
  return mutate(db, (d) => {
    const inv = opts.invoiceId ? d.invoices.find((i) => i.id === opts.invoiceId) ?? null : null;
    addPayment(d, {
      amount: opts.amount,
      status: opts.status ?? 'paid',
      invoiceId: inv?.id ?? null,
      memberId: opts.memberId ?? inv?.memberId ?? 'mem_001',
      subscriptionId: inv?.subscriptionId ?? null,
    });
    if (inv) recomputeInvoiceAllocation(d, inv.id);
  });
}

describe('P0 — payment actually reduces invoice balance and status', () => {
  it('₨4,000 against an open partial balance → amountPaid prior+4000, partial, balance−4000; refresh keeps it', () => {
    const db0 = seed();
    const target = defectInvoice(db0); // dynamic: partial invoice, balance > ₨4,000
    const b0 = target.total - target.amountPaid;
    expect(b0).toBeGreaterThan(4000); // fixture precondition

    const db = recordPayment(db0, { invoiceId: target.id, amount: 4000 });

    let inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(target.amountPaid + 4000); // prior allocation preserved
    expect(inv.status).toBe('partial');
    expect(invoiceBalance(inv)).toBe(b0 - 4000);

    // refresh persistence — allocation must still be there when re-read from storage
    inv = findInvoice(refresh(db), target.id);
    expect(inv.amountPaid).toBe(target.amountPaid + 4000);
    expect(invoiceBalance(inv)).toBe(b0 - 4000);

    // the payment record itself is stored with the invoice link
    const stored = db.payments.find((p) => p.invoiceId === target.id && p.amount === 4000);
    expect(stored).toBeTruthy();
    expect(stored!.status).toBe('paid');
  });

  it('paying the remaining balance → amountPaid total, status paid, ₨0 outstanding', () => {
    const db0 = seed();
    const target = defectInvoice(db0);
    const b0 = target.total - target.amountPaid;
    const seedLinked = db0.payments.filter((p) => p.invoiceId === target.id).length;
    let db = recordPayment(db0, { invoiceId: target.id, amount: 4000 });
    expect(invoiceBalance(findInvoice(db, target.id))).toBe(b0 - 4000);

    db = recordPayment(db, { invoiceId: target.id, amount: b0 - 4000 });

    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(target.total);
    expect(inv.status).toBe('paid');
    expect(invoiceBalance(inv)).toBe(0);

    const linked = db.payments.filter((p) => p.invoiceId === target.id);
    expect(linked).toHaveLength(seedLinked + 2); // seed receipt(s) + our two payments
    expect(refresh(db).invoices.find((i) => i.id === target.id)!.amountPaid).toBe(target.total);
  });

  it('full payment in one go → status paid immediately', () => {
    const fresh = seed();
    const target = cleanUnpaidInvoice(fresh);
    const db = recordPayment(fresh, { invoiceId: target.id, amount: target.total });
    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(target.total);
    expect(inv.status).toBe('paid');
    expect(invoiceBalance(inv)).toBe(0);
  });

  it('two separate payments on one invoice → both counted, final status paid, both records stored', () => {
    const fresh = seed();
    const target = cleanUnpaidInvoice(fresh);
    const a1 = Math.round(target.total / 2 / 100) * 100; // rounded half
    const a2 = target.total - a1;
    let db = recordPayment(fresh, { invoiceId: target.id, amount: a1 });
    expect(findInvoice(db, target.id).status).toBe('partial');
    expect(invoiceBalance(findInvoice(db, target.id))).toBe(target.total - a1);

    db = recordPayment(db, { invoiceId: target.id, amount: a2 });

    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(target.total);
    expect(inv.status).toBe('paid');
    const linked = db.payments.filter((p) => p.invoiceId === target.id);
    expect(linked.map((p) => p.amount).sort((a, b) => a - b)).toEqual([a1, a2].sort((a, b) => a - b));
  });

  it('payment on an already-partial invoice keeps the prior allocation (no reset, no double-count)', () => {
    // The seed opens a partial-status invoice with an existing 'partial'-status receipt.
    const fresh = seed();
    const target = defectInvoice(fresh);
    const paid0 = target.amountPaid;
    expect(paid0).toBeGreaterThan(0);

    const db = recordPayment(fresh, { invoiceId: target.id, amount: 1500 });
    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(paid0 + 1500); // not reset to 1500, not double-counted
    expect(inv.status).toBe('partial');
    expect(invoiceBalance(inv)).toBe(target.total - paid0 - 1500);
  });

  it('pending/failed payments never allocate; flipping the row to paid does', () => {
    const fresh = seed();
    const target = cleanUnpaidInvoice(fresh);
    let db = recordPayment(fresh, { invoiceId: target.id, amount: 1500, status: 'pending' });
    expect(findInvoice(db, target.id).amountPaid).toBe(0);
    expect(findInvoice(db, target.id).status).toBe('issued');

    db = recordPayment(db, { invoiceId: target.id, amount: 1000, status: 'failed' });
    expect(findInvoice(db, target.id).amountPaid).toBe(0);

    db = mutate(db, (d) => {
      const p = d.payments.find((x) => x.invoiceId === target.id && x.status === 'pending')!;
      p.status = 'paid';
      recomputeInvoiceAllocation(d, target.id);
    });
    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(1500);
    expect(inv.status).toBe('partial');
  });

  it('payment without an invoice leaves every invoice untouched', () => {
    const before = JSON.stringify(seed().invoices);
    const db = recordPayment(seed(), { invoiceId: null, amount: 4000 });
    expect(JSON.stringify(db.invoices)).toBe(before);
    expect(db.payments[0].invoiceId).toBeNull();
  });

  it('allocation is clamped — never exceeds the invoice total', () => {
    const fresh = seed();
    const target = cleanUnpaidInvoice(fresh);
    const db = recordPayment(fresh, { invoiceId: target.id, amount: target.total + 1500 }); // over the total
    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(target.total);
    expect(inv.status).toBe('paid');
    expect(invoiceBalance(inv)).toBe(0);
  });
});

describe('P0 — edit and reverse per existing rules', () => {
  it('editing the payment amount recomputes the invoice (p1 → p1+1000 ⇒ amountPaid p1+1000 partial)', () => {
    const fresh = seed();
    const target = cleanUnpaidInvoice(fresh);
    const p1 = Math.min(1500, Math.floor(target.total / 3));
    const p2 = p1 + 1000;
    let db = recordPayment(fresh, { invoiceId: target.id, amount: p1 });

    db = mutate(db, (d) => {
      const p = d.payments.find((x) => x.invoiceId === target.id && x.amount === p1)!;
      p.amount = p2;
      p.audit.push({ at: new Date().toISOString(), field: 'amount', from: String(p1), to: String(p2), by: 'owner' });
      recomputeInvoiceAllocation(d, target.id);
    });

    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(p2);
    expect(inv.status).toBe('partial');
    expect(invoiceBalance(inv)).toBe(target.total - p2);
    // audit history preserved
    expect(db.payments.find((x) => x.invoiceId === target.id && x.amount === p2)!.audit).toHaveLength(1);
    // refresh keeps it
    expect(findInvoice(refresh(db), target.id).amountPaid).toBe(p2);
  });

  it('reversing a payment (status → pending) drops its allocation; the record itself is preserved', () => {
    const fresh = seed();
    const target = cleanUnpaidInvoice(fresh);
    const p1 = Math.min(1500, Math.floor(target.total / 3));
    let db = recordPayment(fresh, { invoiceId: target.id, amount: p1 });
    expect(findInvoice(db, target.id).amountPaid).toBe(p1);

    db = mutate(db, (d) => {
      const p = d.payments.find((x) => x.invoiceId === target.id && x.amount === p1)!;
      p.status = 'pending';
      recomputeInvoiceAllocation(d, target.id);
    });

    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(0);
    expect(inv.status).toBe('issued');
    expect(invoiceBalance(inv)).toBe(target.total);
    // payment row still exists (preserved, not deleted)
    const row = db.payments.find((x) => x.invoiceId === target.id && x.amount === p1)!;
    expect(row).toBeTruthy();
    expect(row.status).toBe('pending');
  });

  it('editing the payment on a seed partial invoice (allocated by a "partial" status payment) preserves the allocation', () => {
    const fresh = seed();
    const target = defectInvoice(fresh);
    const seedRow = fresh.payments.find((p) => p.invoiceId === target.id)!;
    expect(seedRow.status).toBe('partial'); // fixture: the old paid-only filter would zero this

    const db = mutate(fresh, (d) => {
      const p = d.payments.find((x) => x.id === seedRow.id)!;
      p.notes = 'touched by edit'; // amount unchanged — old paid-only filter would zero amountPaid
      recomputeInvoiceAllocation(d, target.id);
    });

    const inv = findInvoice(db, target.id);
    expect(inv.amountPaid).toBe(target.amountPaid); // unchanged
    expect(inv.status).toBe('partial');
    expect(invoiceBalance(inv)).toBe(target.total - target.amountPaid);
  });

  it('void (written-off) invoices are never re-opened by recompute', () => {
    const fresh = seed();
    const target = fresh.invoices.find((i) => i.status === 'paid')!;
    const db = mutate(fresh, (d) => {
      const inv = d.invoices.find((i) => i.id === target.id)!;
      inv.status = 'void';
      inv.amountPaid = inv.total;
      recomputeInvoiceAllocation(d, target.id);
    });
    const inv = findInvoice(db, target.id);
    expect(inv.status).toBe('void');
    expect(inv.amountPaid).toBe(inv.total);
  });
});

describe('P0 — seed integrity under the new allocation rules', () => {
  it('every non-void seed invoice: amountPaid equals Σ received (paid + partial) linked payments', () => {
    const db = seed();
    for (const inv of db.invoices) {
      if (inv.status === 'void') continue;
      const received = db.payments
        .filter((p) => p.invoiceId === inv.id && paymentReceived(p))
        .reduce((a, p) => a + p.amount, 0);
      expect(received, `${inv.invoiceNumber} amountPaid=${inv.amountPaid} Σreceived=${received}`).toBe(inv.amountPaid);
    }
  });

  it('recompute from a pristine seed is a no-op (no invoice drift)', () => {
    const db0 = seed();
    const before = JSON.stringify(db0.invoices);
    const db = mutate(db0, (d) => {
      for (const inv of [...d.invoices]) recomputeInvoiceAllocation(d, inv.id);
    });
    expect(JSON.stringify(db.invoices)).toBe(before);
  });
});

describe('P1 — allocation may never exceed the remaining balance (exceedsInvoiceAllocation)', () => {
  it('exactly the remaining balance is allowed; one rupee over is blocked', () => {
    const db = seed();
    const target = defectInvoice(db);
    const bal = target.total - target.amountPaid;
    expect(exceedsInvoiceAllocation(target, db.payments, bal)).toBe(false);
    expect(exceedsInvoiceAllocation(target, db.payments, bal + 1)).toBe(true);
  });

  it('accounts for payments already received (after ₨4,000: remaining allowed, one rupee over blocked)', () => {
    const fresh = seed();
    const target = defectInvoice(fresh);
    const b0 = target.total - target.amountPaid;
    const db = recordPayment(fresh, { invoiceId: target.id, amount: 4000 });
    const after = findInvoice(db, target.id);
    const remaining = b0 - 4000;
    expect(exceedsInvoiceAllocation(after, db.payments, remaining)).toBe(false);
    expect(exceedsInvoiceAllocation(after, db.payments, remaining + 1)).toBe(true);
    expect(exceedsInvoiceAllocation(after, db.payments, 1)).toBe(false);
  });

  it('an edit counts every OTHER payment first (its own current row is excluded)', () => {
    const fresh = seed();
    const target = cleanUnpaidInvoice(fresh);
    const a = Math.floor(target.total / 3 / 100) * 100;
    let db2 = recordPayment(fresh, { invoiceId: target.id, amount: a }); // other payment
    db2 = recordPayment(db2, { invoiceId: target.id, amount: a });        // the row being edited
    const row = db2.payments.find((p) => p.invoiceId === target.id)!; // latest (unshifted)
    // others (excluding this row) = a → a + (total − a) = total → allowed
    expect(exceedsInvoiceAllocation(target, db2.payments, target.total - a, row.id)).toBe(false);
    // one rupee more → blocked
    expect(exceedsInvoiceAllocation(target, db2.payments, target.total - a + 1, row.id)).toBe(true);
  });

  it('pending/failed payments do not consume the balance', () => {
    const db = seed();
    const target = cleanUnpaidInvoice(db);
    addPayment(db, { invoiceId: target.id, amount: Math.floor(target.total / 2), status: 'pending' });
    addPayment(db, { invoiceId: target.id, amount: Math.floor(target.total / 2), status: 'failed' });
    expect(exceedsInvoiceAllocation(target, db.payments, target.total)).toBe(false);
    expect(exceedsInvoiceAllocation(target, db.payments, target.total + 1)).toBe(true);
  });

  it('fully paid seed invoice allows nothing more', () => {
    const db = seed();
    const paid = db.invoices.find((i) => i.status === 'paid')!;
    expect(exceedsInvoiceAllocation(paid, db.payments, 1)).toBe(true);
  });
});
