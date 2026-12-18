import { moneyAdd, moneySubtract, parseMoneyInput } from '../lib/money';
// MODULE 10 — Expenses
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Download, Pencil, Trash2, Receipt, TrendingDown, Tags, CalendarRange } from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, CardHeader, Button, Badge, Input, Select, EmptyState, Pagination,
  Th, IconButton, Modal, Field, Textarea, statusVariant,
} from '../components/ui';
import { DonutChart, BarChartView } from '../components/charts';
import {
  todayISO, startOfMonthISO, inBusinessMonth, endOfMonthISO, formatDate, formatMoney, formatMoneyCompact,
  exportCSV, uid, lastNMonths, monthLabel,
} from '../lib/utils';
import { revenueInRange } from '../lib/business';
import type { Expense, ExpenseCategory, PaymentMethod } from '../data/types';

const CATEGORIES: ExpenseCategory[] = ['Rent', 'Utilities', 'Salaries', 'Equipment', 'Maintenance', 'Marketing', 'Supplies', 'Other'];
const CAT_COLORS: Record<string, string> = {
  Rent: '#22A447', Utilities: '#1D6FA5', Salaries: '#6B4FBB', Equipment: '#D98A1F',
  Maintenance: '#0E8C6A', Marketing: '#B23A6B', Supplies: '#8A6D1F', Other: '#718078',
};
const METHODS: PaymentMethod[] = ['cash', 'card', 'bank_transfer', 'jazzcash', 'easypaisa', 'other'];

export default function ExpensesPage() {
  const { db, mutate, confirm, toast, can } = useStore();
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const sym = db.settings.currencySymbol;

  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [from, setFrom] = useState(startOfMonthISO(today));
  const [to, setTo] = useState(today);
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const perPage = 12;

  useEffect(() => {
    if (params.get('action') === 'new') { setEditing(null); setFormOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return db.expenses
      .filter((e) => {
        if (query && !e.description.toLowerCase().includes(query) && !e.vendor.toLowerCase().includes(query) && !e.category.toLowerCase().includes(query)) return false;
        if (catFilter !== 'all' && e.category !== catFilter) return false;
        if (from && e.date < from) return false;
        if (to && e.date > to) return false;
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [db.expenses, q, catFilter, from, to]);

  useEffect(() => setPage(1), [q, catFilter, from, to]);

  const rangeTotal = rows.reduce((a, e) => moneyAdd(a, e.amount), 0);
  const monthTotal = db.expenses.filter((e) => inBusinessMonth(e.date, today)).reduce((a, e) => moneyAdd(a, e.amount), 0);
  const rangeRevenue = can('finance:view') ? revenueInRange(db.payments, from, to) : 0;

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((e) => map.set(e.category, moneyAdd(map.get(e.category) || 0, e.amount)));
    return CATEGORIES.map((c) => ({ name: c, value: map.get(c) || 0, color: CAT_COLORS[c] })).filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [rows]);

  const monthly = useMemo(() => lastNMonths(6, today).map((mk) => ({
    month: monthLabel(mk),
    expenses: db.expenses.filter((e) => inBusinessMonth(e.date, `${mk}-01`)).reduce((a, e) => moneyAdd(a, e.amount), 0),
  })), [db.expenses, today]);

  const topCategory = byCategory[0];

  const handleExport = () => {
    exportCSV(`expenses-${from}-to-${to}`, rows.map((e) => ({
      date: e.date, category: e.category, description: e.description, vendor: e.vendor,
      amount: e.amount, method: e.method, recorded_by: e.recordedBy,
    })));
    toast('success', 'Expenses exported', `${rows.length} records → CSV`);
  };

  const handleDelete = async (e: Expense) => {
    const ok = await confirm({
      title: 'Delete this expense?',
      message: `${e.category} · ${formatMoney(e.amount, sym)} — ${e.description}. This permanently removes the record.`,
      confirmLabel: 'Delete expense', tone: 'danger',
    });
    if (!ok) return;
    const __okW0 = mutate((d) => { d.expenses = d.expenses.filter((x) => x.id !== e.id); },
      { action: 'Deleted expense', target: `${e.category} · ${formatMoney(e.amount, sym)}`, route: '/expenses' });
    if (__okW0) toast('success', 'Expense deleted');
  };

  const pageCount = Math.max(1, Math.ceil(rows.length / perPage));
  const pageRows = rows.slice((page - 1) * perPage, page * perPage);
  const net = moneySubtract(rangeRevenue, rangeTotal);

  return (
    <>
      <PageHeader
        title="Expenses"
        desc="Every cost of running the gym — categorised, searchable and reflected in profitability."
        actions={
          <>
            <Button variant="secondary" icon={<Download size={15} />} onClick={handleExport}>Export CSV</Button>
            {can('expenses:write') && <Button icon={<Plus size={15} />} onClick={() => { setEditing(null); setFormOpen(true); }}>Add Expense</Button>}
          </>
        }
      />

      <div className="grid grid-kpi stagger mb-20">
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Expenses in range</span><span className="kpi-icon danger"><TrendingDown size={17} /></span></div>
          <div className="kpi-value">{formatMoney(rangeTotal, sym)}</div>
          <div className="kpi-foot">{rows.length} record(s)</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">This month</span><span className="kpi-icon warn"><CalendarRange size={17} /></span></div>
          <div className="kpi-value">{formatMoney(monthTotal, sym)}</div>
          <div className="kpi-foot">since {formatDate(startOfMonthISO(today))}</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Top category</span><span className="kpi-icon info"><Tags size={17} /></span></div>
          <div className="kpi-value" style={{ fontSize: 20 }}>{topCategory ? topCategory.name : '—'}</div>
          <div className="kpi-foot">{topCategory ? formatMoney(topCategory.value, sym) : 'no data in range'}</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Net operating result</span><span className="kpi-icon violet"><Receipt size={17} /></span></div>
          <div className="kpi-value" style={{ color: net >= 0 ? 'var(--green-600)' : 'var(--danger)' }}>
            {can('finance:view') ? formatMoney(net, sym) : 'Restricted'}
          </div>
          <div className="kpi-foot">{can('finance:view') ? 'revenue − expenses in range' : 'finance permission required'}</div>
        </Card>
      </div>

      <div className="grid grid-2 mb-20">
        <Card className="chart-card">
          <CardHeader title="Monthly expenses" sub="Last 6 months" />
          <div className="card-body" style={{ height: 250 }}>
            <BarChartView data={monthly} xKey="month" series={[{ key: 'expenses', name: 'Expenses', color: '#D98A1F' }]} currency={sym} height={205} />
          </div>
        </Card>
        <Card className="chart-card">
          <CardHeader title="By category" sub="Selected date range" />
          <div className="card-body" style={{ height: 250, display: 'grid', placeItems: 'center' }}>
            {byCategory.length ? <DonutChart data={byCategory} height={200} /> : <EmptyState title="No expenses in range" />}
          </div>
        </Card>
      </div>

      <div className="report-filters">
        <div className="search" style={{ minWidth: 220, flex: '1 1 220px' }}>
          <Search />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search description or vendor…" aria-label="Search expenses by description or vendor" />
        </div>
        <div className="field">
          <label htmlFor="expenses-from">From</label>
          <Input id="expenses-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="expenses-to">To</label>
          <Input id="expenses-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="expenses-category">Category</label>
          <Select id="expenses-category" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
            <option value="all">All categories</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </div>
        <Button variant="ghost" onClick={() => { setQ(''); setCatFilter('all'); setFrom(startOfMonthISO(today)); setTo(today); }}>Reset</Button>
      </div>

      <Card flush>
        {pageRows.length === 0 ? (
          <EmptyState
            icon={<Receipt />}
            title="No expenses match"
            message="Adjust the filters or record an expense."
            action={can('expenses:write') ? <Button onClick={() => { setEditing(null); setFormOpen(true); }}>Add Expense</Button> : undefined}
          />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr><th>Date</th><th>Category</th><th>Description</th><th>Vendor</th><th>Method</th><th>Amount</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
              </thead>
              <tbody>
                {pageRows.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap">{formatDate(e.date)}</td>
                    <td>
                      <span className="badge" style={{ background: `${CAT_COLORS[e.category]}1A`, color: CAT_COLORS[e.category] }}>
                        {e.category}
                      </span>
                    </td>
                    <td className="cell-main">{e.description}</td>
                    <td className="text-sm">{e.vendor}</td>
                    <td className="text-sm" style={{ textTransform: 'capitalize' }}>{e.method.replace('_', ' ')}</td>
                    <td className="cell-main tabular">{formatMoney(e.amount, sym)}</td>
                    <td>
                      <div className="row-actions">
                        {can('expenses:write') && <IconButton title="Edit" onClick={() => { setEditing(e); setFormOpen(true); }}><Pencil size={14} /></IconButton>}
                        {can('expenses:write') && <IconButton title="Delete" tone="danger" onClick={() => handleDelete(e)}><Trash2 size={14} /></IconButton>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Pagination page={page} pageCount={pageCount} total={rows.length} onPage={setPage} label="expenses" />

      <ExpenseForm open={formOpen} onClose={() => setFormOpen(false)} expense={editing} />
    </>
  );
}

function ExpenseForm({ open, onClose, expense }: { open: boolean; onClose: () => void; expense: Expense | null }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState<any>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(expense
      ? { category: expense.category, amount: String(expense.amount), date: expense.date, description: expense.description, vendor: expense.vendor, method: expense.method }
      : { category: 'Utilities', amount: '', date: todayISO(), description: '', vendor: '', method: 'cash' });
  }, [open, expense?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () => {
    const errs: Record<string, string> = {};
    const amount = expense && form.amount === String(expense.amount) ? expense.amount : parseMoneyInput(form.amount || '', db.settings.currency);
    if (amount === null || amount <= 0) errs.amount = 'Enter an amount greater than zero at most 1,000,000,000,000 with valid currency precision.';
    if (!form.date) errs.date = 'Date is required.';
    if (!form.description?.trim()) errs.description = 'Description is required.';
    setErrors(errs);
    if (Object.keys(errs).length) { toast('error', 'Check the form'); return; }

    if (expense) {
      const __okW1 = mutate((d) => {
        const e = d.expenses.find((x) => x.id === expense.id);
        if (!e) return;
        Object.assign(e, { category: form.category, amount: amount, date: form.date, description: form.description.trim(), vendor: form.vendor, method: form.method });
      }, { action: 'Edited expense', target: `${form.category} · ${form.amount}`, route: '/expenses' });
      if (__okW1) toast('success', 'Expense updated');
    } else {
      const __okW2 = mutate((d) => {
        d.expenses.unshift({
          id: uid('exp'), category: form.category, amount: amount, date: form.date,
          description: form.description.trim(), vendor: form.vendor || '—', method: form.method,
          recordedBy: d.staff.find((s) => s.role === 'manager')?.name || 'Demo user',
          createdAt: todayISO(),
        });
      }, { action: 'Recorded expense', target: `${form.category} · ${form.amount}`, route: '/expenses' });
      if (__okW2) toast('success', 'Expense recorded', `${form.category} · ${db.settings.currencySymbol}${amount.toLocaleString()}`);
    }
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={expense ? 'Edit Expense' : 'Add Expense'}
      sub="Costs feed directly into profitability reports"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{expense ? 'Save Changes' : 'Record Expense'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Category" required>
          <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label={`Amount (${db.settings.currencySymbol})`} required error={errors.amount}>
          <Input type="number" value={form.amount || ''} invalid={!!errors.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="25000" />
        </Field>
        <Field label="Date" required error={errors.date}>
          <Input type="date" value={form.date} invalid={!!errors.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </Field>
        <Field label="Paid via">
          <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
            {METHODS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
          </Select>
        </Field>
        <Field label="Description" required error={errors.description} className="span-2">
          <Input value={form.description || ''} invalid={!!errors.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Electricity bill — November" />
        </Field>
        <Field label="Vendor / payee" className="span-2">
          <Input value={form.vendor || ''} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="e.g. LESCO" />
        </Field>
      </div>
    </Modal>
  );
}
