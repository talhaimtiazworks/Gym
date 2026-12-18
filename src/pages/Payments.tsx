import { moneyAdd, moneySubtract } from '../lib/money';
// MODULE 9 — Payments & Invoices
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, Search, Download, Printer, Pencil, CreditCard, Wallet, AlertTriangle,
  CircleDollarSign, Receipt, Eye, X,
} from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, CardHeader, Button, Badge, Avatar, Input, Select, EmptyState,
  Pagination, Th, IconButton, Modal, statusVariant, Section,
} from '../components/ui';
import { DonutChart, BarChartView } from '../components/charts';
import PaymentForm from '../components/PaymentForm';
import { invoiceBalance, isInvoiceOverdue, revenueInRange } from '../lib/business';
import {
  todayISO, addDays, startOfMonthISO, endOfMonthISO, formatDate, formatMoney,
  monthKey, monthLabel, lastNMonths, exportCSV, cn, uid,
} from '../lib/utils';
import type { Payment, Invoice, PaymentMethod } from '../data/types';

const METHODS: PaymentMethod[] = ['cash', 'card', 'bank_transfer', 'jazzcash', 'easypaisa', 'other'];

export default function PaymentsPage() {
  const { db, mutate, confirm, toast, can } = useStore();
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const sym = db.settings.currencySymbol;

  const [q, setQ] = useState('');
  const [methodFilter, setMethodFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [from, setFrom] = useState(startOfMonthISO(today));
  const [to, setTo] = useState(today);
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Payment | null>(null);
  const [collectInv, setCollectInv] = useState<Invoice | null>(null);
  const [invoiceView, setInvoiceView] = useState<Invoice | null>(null);
  const perPage = 12;

  useEffect(() => {
    if (params.get('action') === 'new') { setEditing(null); setFormOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    const hl = params.get('highlight');
    if (hl) { const p = db.payments.find((x) => x.id === hl); if (p) setEditing(p); params.delete('highlight'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return db.payments
      .filter((p) => {
        const m = db.members.find((x) => x.id === p.memberId);
        const name = m ? `${m.firstName} ${m.lastName}`.toLowerCase() : '';
        if (query && !name.includes(query) && !(p.reference || '').toLowerCase().includes(query) && !p.amount.toString().includes(query)) return false;
        if (methodFilter !== 'all' && p.method !== methodFilter) return false;
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (from && p.date < from) return false;
        if (to && p.date > to) return false;
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [db.payments, db.members, q, methodFilter, statusFilter, from, to]);

  useEffect(() => setPage(1), [q, methodFilter, statusFilter, from, to]);

  const monthStart = startOfMonthISO(today);
  const collectedMonth = revenueInRange(db.payments, monthStart, today);
  const prevMonthRev = (() => {
    const ps = startOfMonthISO(addDays(monthStart, -1));
    return revenueInRange(db.payments, ps, endOfMonthISO(ps));
  })();
  const outstanding = db.invoices.filter((i) => i.status !== 'void').reduce((a, i) => moneyAdd(a, invoiceBalance(i)), 0);
  const overdueInvoices = db.invoices.filter((i) => isInvoiceOverdue(i, today) && invoiceBalance(i) > 0);
  const pendingCount = db.payments.filter((p) => p.status === 'pending').length;

  const methodData = useMemo(() => {
    const counts = new Map<string, number>();
    rows.filter((p) => p.status === 'paid').forEach((p) => counts.set(p.method, moneyAdd(counts.get(p.method) || 0, p.amount)));
    return METHODS.map((m) => ({ name: m.replace('_', ' '), value: counts.get(m) || 0 })).filter((d) => d.value > 0);
  }, [rows]);

  const monthlyData = useMemo(() => lastNMonths(6, today).map((mk) => ({
    month: monthLabel(mk),
    collected: revenueInRange(db.payments, `${mk}-01`, endOfMonthISO(`${mk}-01`)),
  })), [db.payments, today]);

  const memberOf = (id: string) => db.members.find((m) => m.id === id);

  const handleExport = () => {
    exportCSV(`payments-${from}-to-${to}`, rows.map((p) => {
      const m = memberOf(p.memberId);
      const inv = db.invoices.find((i) => i.id === p.invoiceId);
      return {
        date: p.date, member: m ? `${m.firstName} ${m.lastName}` : '', amount: p.amount,
        method: p.method, reference: p.reference, status: p.status,
        invoice: inv?.invoiceNumber || '', recorded_by: p.recordedBy,
      };
    }));
    toast('success', 'Payments exported', `${rows.length} records → CSV`);
  };

  const openInvoices = db.invoices
    .filter((i) => i.status !== 'void' && invoiceBalance(i) > 0)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  const markOverdue = async (inv: Invoice) => {
    const ok = await confirm({
      title: `Write off ${inv.invoiceNumber}?`,
      message: 'The remaining balance will be cleared as a loss. The invoice stays in history — this does not create revenue.',
      confirmLabel: 'Write off balance',
      tone: 'danger',
    });
    if (!ok) return;
    const okWriteOff = mutate((d) => {
      const i = d.invoices.find((x) => x.id === inv.id);
      if (i) { i.amountPaid = i.total; i.status = 'void'; i.notes = (i.notes ? i.notes + ' · ' : '') + 'Written off by demo user'; }
    }, { action: 'Wrote off invoice', target: inv.invoiceNumber, route: '/payments' });
    // F-A2-006: only report the write-off when it persisted.
    if (!okWriteOff) return;
    toast('warning', 'Invoice written off', 'Balance cleared — no revenue recorded.');
  };

  const pageCount = Math.max(1, Math.ceil(rows.length / perPage));
  const pageRows = rows.slice((page - 1) * perPage, page * perPage);

  return (
    <>
      <PageHeader
        title="Payments"
        desc="Collect dues, track partial payments and issue invoices — revenue counts only when money is recorded."
        actions={
          <>
            <Button variant="secondary" icon={<Download size={15} />} onClick={handleExport}>Export CSV</Button>
            {can('finance:write') && <Button icon={<Plus size={15} />} onClick={() => { setEditing(null); setFormOpen(true); }}>Record Payment</Button>}
          </>
        }
      />

      <div className="grid grid-kpi stagger mb-20">
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Collected this month</span><span className="kpi-icon"><Wallet size={17} /></span></div>
          <div className="kpi-value">{formatMoney(collectedMonth, sym)}</div>
          <div className="kpi-foot">
            {prevMonthRev ? `${(moneySubtract(collectedMonth, prevMonthRev) / prevMonthRev * 100).toFixed(1)}% vs last month` : 'first month tracked'}
          </div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Outstanding</span><span className="kpi-icon warn"><CircleDollarSign size={17} /></span></div>
          <div className="kpi-value">{formatMoney(outstanding, sym)}</div>
          <div className="kpi-foot">{openInvoices.length} open invoice(s)</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Overdue invoices</span><span className="kpi-icon danger"><AlertTriangle size={17} /></span></div>
          <div className="kpi-value">{overdueInvoices.length}</div>
          <div className="kpi-foot">{formatMoney(overdueInvoices.reduce((a, i) => moneyAdd(a, invoiceBalance(i)), 0), sym)} at risk</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Pending entries</span><span className="kpi-icon info"><Receipt size={17} /></span></div>
          <div className="kpi-value">{pendingCount}</div>
          <div className="kpi-foot">not counted as revenue</div>
        </Card>
      </div>

      <div className="grid grid-sidebar mb-20">
        <Card className="chart-card">
          <CardHeader title="Collections by month" sub="Successfully recorded payments" />
          <div className="card-body" style={{ height: 250 }}>
            <BarChartView data={monthlyData} xKey="month" series={[{ key: 'collected', name: 'Collected', color: '#22A447' }]} currency={sym} height={205} />
          </div>
        </Card>
        <Card className="chart-card">
          <CardHeader title="Payment methods" sub="Share of collected value in range" />
          <div className="card-body" style={{ height: 250, display: 'grid', placeItems: 'center' }}>
            {methodData.length ? <DonutChart data={methodData} height={200} /> : <EmptyState title="No payments in range" />}
          </div>
        </Card>
      </div>

      {/* filters */}
      <div className="report-filters">
        <div className="search" style={{ minWidth: 220, flex: '1 1 220px' }}>
          <Search />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search member, reference…" aria-label="Search payments by member or reference" />
        </div>
        <div className="field">
          <label>From</label>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Payments from date" />
        </div>
        <div className="field">
          <label>To</label>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Payments to date" />
        </div>
        <div className="field">
          <label>Method</label>
          <Select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} aria-label="Filter by payment method">
            <option value="all">All methods</option>
            {METHODS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
          </Select>
        </div>
        <div className="field">
          <label>Status</label>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by payment status">
            <option value="all">All statuses</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="partial">Partial</option>
            <option value="failed">Failed</option>
          </Select>
        </div>
        <Button variant="ghost" onClick={() => { setQ(''); setMethodFilter('all'); setStatusFilter('all'); setFrom(startOfMonthISO(today)); setTo(today); }}>Reset</Button>
      </div>

      <Card flush>
        {pageRows.length === 0 ? (
          <EmptyState
            icon={<CreditCard />}
            title="No payments match"
            message="Adjust the filters or record a new payment."
            action={can('finance:write') ? <Button onClick={() => { setEditing(null); setFormOpen(true); }}>Record Payment</Button> : undefined}
          />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th><th>Member</th><th>Amount</th><th>Method</th><th>Reference</th><th>Invoice</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((p) => {
                  const m = memberOf(p.memberId);
                  const inv = db.invoices.find((i) => i.id === p.invoiceId);
                  return (
                    <tr key={p.id}>
                      <td className="nowrap">{formatDate(p.date)}</td>
                      <td>
                        <div className="flex gap-8">
                          {m && <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />}
                          <div>
                            <div className="cell-main">{m ? `${m.firstName} ${m.lastName}` : 'Deleted member'}</div>
                            <div className="cell-sub">{m?.memberId || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="cell-main tabular">{formatMoney(p.amount, sym)}</td>
                      <td style={{ textTransform: 'capitalize' }}>{p.method.replace('_', ' ')}</td>
                      <td className="mono text-sm">{p.reference || '—'}</td>
                      <td className="text-sm">
                        {inv ? (
                          <button className="btn btn-ghost btn-sm" style={{ padding: 0, height: 'auto', color: 'var(--info)' }} onClick={() => setInvoiceView(inv)}>
                            {inv.invoiceNumber}
                          </button>
                        ) : '—'}
                      </td>
                      <td><Badge variant={statusVariant(p.status)}>{p.status}</Badge></td>
                      <td>
                        <div className="row-actions">
                          {inv && <IconButton title="View invoice" onClick={() => setInvoiceView(inv)}><Eye size={14} /></IconButton>}
                          {can('finance:write') && <IconButton title="Edit payment (audit)" onClick={() => { setEditing(p); }}><Pencil size={14} /></IconButton>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Pagination page={page} pageCount={pageCount} total={rows.length} onPage={setPage} label="payments" />

      {/* outstanding invoices */}
      <Card className="mt-20" flush>
        <CardHeader title="Open invoices" sub="Balances due — generate revenue only by recording payments" />
        {openInvoices.length === 0 ? (
          <EmptyState title="No open invoices" message="Every invoice has been settled. Great work!" />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr><th>Invoice</th><th>Member</th><th>Total</th><th>Paid</th><th>Balance</th><th>Due</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
              </thead>
              <tbody>
                {openInvoices.slice(0, 20).map((inv) => {
                  const m = memberOf(inv.memberId);
                  const bal = invoiceBalance(inv);
                  const overdue = isInvoiceOverdue(inv, today);
                  return (
                    <tr key={inv.id}>
                      <td className="cell-main mono">{inv.invoiceNumber}</td>
                      <td>{m ? `${m.firstName} ${m.lastName}` : '—'}</td>
                      <td>{formatMoney(inv.total, sym)}</td>
                      <td>{formatMoney(inv.amountPaid, sym)}</td>
                      <td className="cell-main" style={{ color: overdue ? 'var(--danger)' : undefined }}>{formatMoney(bal, sym)}</td>
                      <td className="nowrap">
                        <Badge variant={overdue ? 'danger' : 'warn'}>{overdue ? `Overdue · ${formatDate(inv.dueAt)}` : `due ${formatDate(inv.dueAt)}`}</Badge>
                      </td>
                      <td>
                        <div className="row-actions">
                          <IconButton title="View invoice" onClick={() => setInvoiceView(inv)}><Eye size={14} /></IconButton>
                          {can('finance:write') && (
                            <Button size="sm" variant="soft" onClick={() => { setEditing(null); setCollectInv(inv); setFormOpen(true); }}>
                              <Plus size={13} /> Collect
                            </Button>
                          )}
                          {can('finance:write') && <IconButton title="Write off" tone="danger" onClick={() => markOverdue(inv)}><X size={14} /></IconButton>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <PaymentForm
        open={formOpen || !!editing}
        onClose={() => { setFormOpen(false); setEditing(null); setCollectInv(null); }}
        payment={editing}
        presetInvoiceId={collectInv?.id || undefined}
        presetMemberId={collectInv?.memberId || undefined}
      />

      {invoiceView && <InvoiceModal invoice={invoiceView} onClose={() => setInvoiceView(null)} />}
    </>
  );
}

/* ---------- invoice sheet ---------- */
function InvoiceModal({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { db } = useStore();
  const sym = db.settings.currencySymbol;
  const member = db.members.find((m) => m.id === invoice.memberId);
  const sub = db.subscriptions.find((s) => s.id === invoice.subscriptionId);
  const plan = sub ? db.plans.find((p) => p.id === sub.planId) : null;
  const balance = invoiceBalance(invoice);
  const payments = db.payments.filter((p) => p.invoiceId === invoice.id);

  return (
    <Modal
      open onClose={onClose}
      title="Invoice"
      sub={invoice.invoiceNumber}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button icon={<Printer size={15} />} onClick={() => window.print()}>Print / Save PDF</Button>
        </>
      }
    >
      <div className="invoice-sheet print-area">
        <div className="invoice-head">
          <div>
            <div className="flex gap-8" style={{ alignItems: 'center' }}>
              <div className="brand-logo" style={{ width: 34, height: 34 }}>
                <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18"><rect x="1.5" y="8" width="3.4" height="8" rx="1.2" /><rect x="19.1" y="8" width="3.4" height="8" rx="1.2" /><rect x="5.6" y="5.4" width="3" height="13.2" rx="1.2" /><rect x="15.4" y="5.4" width="3" height="13.2" rx="1.2" /><rect x="8.6" y="9.7" width="6.8" height="4.6" rx="1.4" /></svg>
              </div>
              <div>
                <div className="semibold">{db.settings.gymName}</div>
                <div className="text-xs text-muted">{db.settings.address}</div>
                <div className="text-xs text-muted">{db.settings.phone} · {db.settings.email}</div>
              </div>
            </div>
          </div>
          <div className="right">
            <div className="invoice-num">{invoice.invoiceNumber}</div>
            <div className="text-sm text-muted">Issued {formatDate(invoice.issuedAt)}</div>
            <div className="text-sm text-muted">Due {formatDate(invoice.dueAt)}</div>
            <Badge variant={invoice.status === 'paid' ? 'green' : balance > 0 && invoice.dueAt < todayISO() ? 'danger' : 'warn'}>
              {invoice.status === 'paid' ? 'Paid in full' : balance > 0 && invoice.dueAt < todayISO() ? 'Overdue' : `${invoice.status} · ${formatMoney(balance, sym)} due`}
            </Badge>
          </div>
        </div>

        <div className="flex-between mt-16 wrap gap-16">
          <div>
            <div className="section-title mb-4">Billed to</div>
            <div className="semibold">{member ? `${member.firstName} ${member.lastName}` : 'Member'}</div>
            <div className="text-sm text-muted">{member?.memberId} · {member?.phone}</div>
            <div className="text-sm text-muted">{member?.email}</div>
          </div>
          <div>
            <div className="section-title mb-4">Membership</div>
            <div className="semibold">{plan?.name || '—'}</div>
            {sub && <div className="text-sm text-muted">{formatDate(sub.startDate)} → {formatDate(sub.endDate)}</div>}
          </div>
        </div>

        <table className="invoice-table">
          <thead>
            <tr><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th></tr>
          </thead>
          <tbody>
            {invoice.items.map((it, i) => (
              <tr key={i}>
                <td>{it.label}</td>
                <td className="right tabular">{formatMoney(it.amount, sym)}</td>
              </tr>
            ))}
            {invoice.discount > 0 && (
              <tr><td>Discount applied</td><td className="right tabular">−{formatMoney(invoice.discount, sym)}</td></tr>
            )}
          </tbody>
        </table>

        <div className="invoice-total">
          <div className="rows">
            <div className="row"><span className="text-muted">Subtotal</span><span>{formatMoney(invoice.subtotal, sym)}</span></div>
            <div className="row"><span className="text-muted">Paid</span><span>−{formatMoney(invoice.amountPaid, sym)}</span></div>
            <div className="row grand"><span>Balance due</span><span>{formatMoney(balance, sym)}</span></div>
          </div>
        </div>

        {payments.length > 0 && (
          <div className="mt-16">
            <div className="section-title mb-8">Payments applied</div>
            {payments.map((p) => (
              <div key={p.id} className="flex-between text-sm" style={{ padding: '5px 0', borderTop: '1px dashed var(--border)' }}>
                <span className="text-muted">{formatDate(p.date)} · {p.method.replace('_', ' ')} · {p.reference || '—'}</span>
                <strong>{formatMoney(p.amount, sym)}</strong>
              </div>
            ))}
          </div>
        )}

        <div className="mt-20 text-xs text-muted" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          {db.settings.invoiceNotes}
        </div>
        <div className="text-xs text-muted mt-4">
          Generated by TW Fitness Management · TalhaImtiazWorks
        </div>
      </div>
    </Modal>
  );
}
