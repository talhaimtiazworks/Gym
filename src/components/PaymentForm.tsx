import { moneyAdd, moneySubtract, parseMoneyInput } from '../lib/money';
// Shared payment form — record new payments & edit existing with audit history
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Button, Field, Input, Select, Textarea, Badge } from './ui';
import { useStore } from '../store/store';
import { invoiceBalance, exceedsInvoiceAllocation, recomputeInvoiceAllocation, paymentReceived } from '../lib/business';
import { businessDateOf, formatDate, formatMoney, todayISO, uid } from '../lib/utils';
import type { Payment, PaymentMethod } from '../data/types';

interface Props {
  open: boolean;
  onClose: () => void;
  payment?: Payment | null;       // edit mode
  presetMemberId?: string;        // preselect member
  presetInvoiceId?: string;       // preselect invoice
  onSaved?: () => void;
}

const METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'other', label: 'Other' },
];

export default function PaymentForm({ open, onClose, payment, presetMemberId, presetInvoiceId, onSaved }: Props) {
  const { db, mutate, toast, role } = useStore();
  const [memberId, setMemberId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [status, setStatus] = useState<'paid' | 'pending' | 'failed'>('paid');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const openInvoices = useMemo(() => {
    if (!memberId) return [];
    return db.invoices.filter((i) => i.memberId === memberId && i.status !== 'void' && invoiceBalance(i) > 0);
  }, [db.invoices, memberId]);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (payment) {
      setMemberId(payment.memberId);
      setInvoiceId(payment.invoiceId || '');
      setAmount(String(payment.amount));
      setDate(payment.date);
      setMethod(payment.method);
      setReference(payment.reference);
      setStatus(payment.status === 'paid' ? 'paid' : payment.status === 'failed' ? 'failed' : 'pending');
      setNotes(payment.notes);
    } else {
      const firstMember = presetMemberId || db.members[0]?.id || '';
      setMemberId(firstMember);
      setInvoiceId(presetInvoiceId || '');
      const inv = presetInvoiceId ? db.invoices.find((i) => i.id === presetInvoiceId) : null;
      setAmount(inv ? String(invoiceBalance(inv)) : '');
      setDate(todayISO());
      setMethod('cash');
      setReference('');
      setStatus('paid');
      setNotes('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, payment?.id, presetMemberId, presetInvoiceId]);

  useEffect(() => {
    if (open && !payment && invoiceId) {
      const inv = db.invoices.find((i) => i.id === invoiceId);
      if (inv) setAmount(String(invoiceBalance(inv)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId]);

  const member = db.members.find((m) => m.id === memberId);
  const planName = (() => {
    const sub = db.subscriptions.find((s) => s.id === member?.currentSubscriptionId);
    return sub ? db.plans.find((p) => p.id === sub.planId)?.name : null;
  })();

  const submit = () => {
    const errs: Record<string, string> = {};
    const amt = payment && amount === String(payment.amount) ? payment.amount : parseMoneyInput(amount, db.settings.currency);
    if (!memberId) errs.member = 'Select a member.';
    if (amt === null || amt <= 0) errs.amount = 'Enter a positive amount at most 1,000,000,000,000 with valid currency precision.';
    if (!date) errs.date = 'Payment date is required.';
    if (payment && amt !== payment.amount && !notes.trim()) errs.notes = 'Explain the change — it is stored in the audit history.';
    // A received payment may never allocate beyond the invoice's remaining balance.
    const allocTargetId = payment ? payment.invoiceId : invoiceId;
    if (allocTargetId && amt !== null && paymentReceived({ status, amount: amt })) {
      const target = db.invoices.find((i) => i.id === allocTargetId);
      if (target && target.status !== 'void' && exceedsInvoiceAllocation(target, db.payments, amt, payment?.id)) {
        const others = db.payments
          .filter((p) => p.invoiceId === target.id && p.id !== payment?.id && paymentReceived(p))
          .reduce((a, p) => moneyAdd(a, p.amount), 0);
        errs.amount = `Payment exceeds this invoice's remaining balance — ${formatMoney(Math.max(0, moneySubtract(target.total, others)), db.settings.currencySymbol)} still due.`;
      }
    }
    setErrors(errs);
    if (Object.keys(errs).length) { toast('error', 'Check the form', 'Some payment fields need attention.'); return; }

    setSaving(true);
    window.setTimeout(() => {
      // F-A2-006: the store persists BEFORE publishing; okWrite gates every
      // success report so a rejected storage write is never shown as saved.
      let okWrite = false;
      if (payment) {
        okWrite = mutate((d) => {
          const p = d.payments.find((x) => x.id === payment.id);
          if (!p) return;
          const changes: Array<[string, string, string]> = [];
          if (String(p.amount) !== String(amt)) changes.push(['amount', String(p.amount), String(amt)]);
          if (p.date !== date) changes.push(['date', p.date, date]);
          if (p.method !== method) changes.push(['method', p.method, method]);
          if (p.reference !== reference) changes.push(['reference', p.reference, reference]);
          const newStatus = status === 'paid' ? 'paid' : status === 'failed' ? 'failed' : 'pending';
          if (p.status !== newStatus) changes.push(['status', p.status, newStatus]);
          p.amount = amt; p.date = date; p.method = method; p.reference = reference;
          p.status = newStatus; p.notes = notes;
          changes.forEach(([field, from, to]) => p.audit.push({ at: new Date().toISOString(), field, from, to, by: role }));
          // Re-derive the invoice allocation from ALL linked payments inside this same
          // mutation — counts 'paid' + 'partial' receipts so seeded partials are preserved.
          if (p.invoiceId) recomputeInvoiceAllocation(d, p.invoiceId);
        }, { action: 'Edited payment record', target: `${formatMoney(amt, db.settings.currencySymbol)} · ${member ? `${member.firstName} ${member.lastName}` : ''}`, route: '/payments' });
        if (okWrite) toast('success', 'Payment updated', 'Changes were written to the audit history.');
      } else {
        // Resolve the invoice INSIDE the mutation (on the store's cloned draft) and commit
        // the payment + its allocation as one consistent state. Resolving it outside here
        // and mutating afterwards was discarded by the store's deep clone (P0 defect).
        okWrite = mutate((d) => {
          const inv = invoiceId ? d.invoices.find((i) => i.id === invoiceId) ?? null : null;
          const pay: Payment = {
            id: uid('pay'),
            memberId,
            subscriptionId: inv?.subscriptionId || member?.currentSubscriptionId || null,
            invoiceId: inv?.id || null,
            amount: amt,
            date,
            method,
            reference: reference || (method === 'cash' ? `CASH-${Math.floor(1000 + Math.random() * 9000)}` : ''),
            status,
            notes,
            recordedBy: role,
            createdAt: new Date().toISOString(),
            audit: [],
          };
          d.payments.unshift(pay);
          if (inv) recomputeInvoiceAllocation(d, inv.id);
          d.notifications.unshift({
            id: uid('ntf'),
            type: 'payment',
            title: status === 'paid' ? 'Payment received' : 'Payment recorded',
            message: `${formatMoney(amt, d.settings.currencySymbol)} from ${member?.firstName} ${member?.lastName} via ${method.replace('_', ' ')}.`,
            createdAt: new Date().toISOString(),
            read: false,
            route: '/payments',
          });
        }, { action: status === 'paid' ? 'Recorded payment' : 'Recorded pending payment', target: `${formatMoney(amt, db.settings.currencySymbol)} · ${member ? `${member.firstName} ${member.lastName}` : ''}`, route: '/payments' });
        if (okWrite) toast('success', status === 'paid' ? 'Payment recorded' : 'Payment saved as pending', `${formatMoney(amt, db.settings.currencySymbol)} · ${member?.firstName} ${member?.lastName}`);
      }
      setSaving(false);
      // F-A2-006: failed write → keep the form open with the input intact; the
      // store already raised the readable error toast. Never fake success.
      if (!okWrite) return;
      onClose();
      onSaved?.();
    }, 240);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={payment ? 'Edit Payment' : 'Record Payment'}
      sub={payment ? 'Edits are stored in the payment audit history' : 'Collected revenue only changes when a payment is recorded'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{payment ? 'Save Changes' : 'Record Payment'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Member" required error={errors.member} className="span-2">
          <Select
            value={memberId}
            invalid={!!errors.member}
            disabled={!!payment}
            onChange={(e) => { setMemberId(e.target.value); setInvoiceId(''); }}
          >
            {!payment && <option value="">Select member…</option>}
            {db.members.map((m) => (
              <option key={m.id} value={m.id}>{m.firstName} {m.lastName} — {m.memberId}</option>
            ))}
          </Select>
        </Field>

        {member && (
          <div className="span-2 flex gap-8 wrap" style={{ marginTop: -4 }}>
            <Badge variant="green">{planName || 'No plan'}</Badge>
            <Badge variant={openInvoices.length ? 'warn' : 'green'}>
              {openInvoices.length ? `${openInvoices.length} open invoice(s)` : 'No open invoices'}
            </Badge>
          </div>
        )}

        <Field label="Apply to invoice" hint="Optional — partial payments reduce the balance">
          <Select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} disabled={!!payment}>
            <option value="">No invoice (manual entry)</option>
            {openInvoices.map((i) => (
              <option key={i.id} value={i.id}>
                {i.invoiceNumber} — due {formatMoney(invoiceBalance(i), db.settings.currencySymbol)}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Amount" required error={errors.amount}>
          <Input
            type="number" min="0" value={amount} invalid={!!errors.amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={db.settings.currencySymbol + ' 0'}
          />
        </Field>
        <Field label="Payment date" required error={errors.date}>
          <Input type="date" value={date} invalid={!!errors.date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
        </Field>
        <Field label="Transaction reference">
          <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. TRX-88213 / receipt no." />
        </Field>
        <Field label="Status" hint="Pending/failed payments do not count as collected revenue">
          <Select value={status} onChange={(e) => setStatus(e.target.value as any)}>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </Select>
        </Field>
        <Field label="Notes" className="span-2" error={errors.notes}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Reason for the change or extra context…" style={{ minHeight: 70 }} />
        </Field>
      </div>

      {payment && payment.audit.length > 0 && (
        <div className="mt-16">
          <div className="section-title mb-8">Audit history</div>
          {payment.audit.map((a, i) => (
            <div key={i} className="list-item" style={{ padding: '8px 0' }}>
              <div className="grow">
                <div className="li-title" style={{ fontSize: 12.5 }}>
                  {a.field}: <span className="text-muted">{a.from || '—'}</span> → <strong>{a.to || '—'}</strong>
                </div>
                <div className="li-sub">by {a.by}</div>
              </div>
              <span className="text-xs text-muted">{formatDate(businessDateOf(a.at))}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
