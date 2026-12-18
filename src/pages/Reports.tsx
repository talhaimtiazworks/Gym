import { moneyAdd, moneySubtract, moneyAverage } from '../lib/money';
// MODULE 12 — Reports & business analytics centre
import React, { useMemo, useState } from 'react';
import { Download, Printer, BarChart3 } from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, CardHeader, Button, Badge, Input, Select, EmptyState, Tabs, Th, Section,
} from '../components/ui';
import { AreaChartView, BarChartView, DonutChart } from '../components/charts';
import { addDays, businessDateOf, cn, daysBetween, endOfMonthISO, exportCSV, formatDate, formatMoney, lastNMonths, monthLabel, startOfMonthISO, todayISO } from '../lib/utils';
import { memberAccessState, invoiceBalance, revenueInRange, isInvoiceOverdue } from '../lib/business';

type ReportId =
  | 'growth' | 'expirations' | 'attendance' | 'revenue' | 'expenses'
  | 'profitability' | 'trainers' | 'classes' | 'distribution' | 'outstanding';

const REPORTS: Array<{ id: ReportId; label: string; group: string }> = [
  { id: 'growth', label: 'Member Growth', group: 'Members' },
  { id: 'expirations', label: 'Expirations', group: 'Members' },
  { id: 'distribution', label: 'Membership Distribution', group: 'Members' },
  { id: 'attendance', label: 'Attendance', group: 'Operations' },
  { id: 'classes', label: 'Class Participation', group: 'Operations' },
  { id: 'trainers', label: 'Trainer Performance', group: 'Operations' },
  { id: 'revenue', label: 'Revenue', group: 'Finance' },
  { id: 'expenses', label: 'Expenses', group: 'Finance' },
  { id: 'profitability', label: 'Profitability', group: 'Finance' },
  { id: 'outstanding', label: 'Outstanding Payments', group: 'Finance' },
];

export default function ReportsPage() {
  const { db, toast } = useStore();
  const today = todayISO();
  const sym = db.settings.currencySymbol;

  const [report, setReport] = useState<ReportId>('growth');
  const [from, setFrom] = useState(startOfMonthISO(addDays(today, -89)));
  const [to, setTo] = useState(today);

  const monthsInRange = useMemo(() => {
    const out: string[] = [];
    let cur = startOfMonthISO(from);
    while (cur <= to && out.length < 24) {
      out.push(cur.slice(0, 7));
      cur = startOfMonthISO(addDays(endOfMonthISO(cur), 1));
    }
    return out;
  }, [from, to]);

  const inRange = (iso: string) => iso >= from && iso <= to;

  /* ---------------- report: growth ---------------- */
  const growth = useMemo(() => {
    let cumulative = db.members.filter((m) => m.joinedAt < from).length;
    return monthsInRange.map((mk) => {
      const s = `${mk}-01`;
      const e = endOfMonthISO(s);
      const joined = db.members.filter((m) => m.joinedAt >= s && m.joinedAt <= e && inRange(m.joinedAt)).length;
      cumulative += joined;
      const churned = db.subscriptions.filter((sub) => sub.endDate >= s && sub.endDate <= e && sub.status !== 'active').length;
      return { period: monthLabel(mk), joined, churned, cumulative };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, from, to, monthsInRange]);

  const growthTable = growth;

  /* ---------------- report: expirations ---------------- */
  const expirations = useMemo(() => {
    return db.subscriptions
      .filter((s) => inRange(s.endDate))
      .map((s) => {
        const m = db.members.find((x) => x.id === s.memberId);
        const plan = db.plans.find((p) => p.id === s.planId);
        return { s, m, plan };
      })
      .filter((x) => x.m)
      .sort((a, b) => a.s.endDate.localeCompare(b.s.endDate));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, from, to]);

  /* ---------------- report: attendance ---------------- */
  const attendance = useMemo(() => {
    const days = db.attendance.filter((a) => inRange(businessDateOf(a.checkInAt)));
    const unique = new Set(days.map((a) => a.memberId)).size;
    const dayCount = Math.max(1, daysBetween(from, to) + 1);
    const byDay = Array.from({ length: Math.min(dayCount, 62) }, (_, i) => {
      const d = addDays(from, i);
      return { period: d.slice(5), visits: days.filter((a) => businessDateOf(a.checkInAt) === d).length };
    });
    const durations = days.filter((a) => a.durationMin).map((a) => a.durationMin!);
    return {
      total: days.length, unique, perDay: Math.round((days.length / dayCount) * 10) / 10,
      avgDuration: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0,
      byDay,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, from, to]);

  /* ---------------- report: profitability ---------------- */
  const profitReport = useMemo(() => {
    const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
    const validDate = (date: string) => /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(date);
    const first = monthIndex(from);
    const last = monthIndex(to);
    // Bound rendering cost for pathological inputs; never generate a partial export.
    const error = !validDate(from) || !validDate(to) || from > to
      ? 'Choose a valid profitability date range.'
      : last - first + 1 > 1200 ? 'Profitability supports up to 1,200 months per report. Choose a shorter range.' : '';
    const rows = new Map<string, { period: string; revenue: number; expenses: number; net: number }>();
    if (!error) {
      for (let i = first; i <= last; i++) {
        const key = `${String(Math.floor(i / 12)).padStart(4, '0')}-${String(i % 12 + 1).padStart(2, '0')}`;
        rows.set(key, { period: key, revenue: 0, expenses: 0, net: 0 });
      }
      // Dates are gym-local ledger date keys. Count only signed, collected ledger
      // entries; invoice balances are not revenue and failed adjustments are excluded.
      for (const p of db.payments) {
        if (p.status !== 'paid' || p.date < from || p.date > to) continue;
        const row = rows.get(p.date.slice(0, 7));
        if (row) row.revenue = moneyAdd(row.revenue, p.amount);
      }
      for (const e of db.expenses) {
        if (e.date < from || e.date > to) continue;
        const row = rows.get(e.date.slice(0, 7));
        if (row) row.expenses = moneyAdd(row.expenses, e.amount);
      }
    }
    const months = [...rows.values()];
    for (const row of months) row.net = moneySubtract(row.revenue, row.expenses);
    const totals = months.reduce((sum, row) => ({
      revenue: moneyAdd(sum.revenue, row.revenue), expenses: moneyAdd(sum.expenses, row.expenses), net: moneyAdd(sum.net, row.net),
    }), { revenue: 0, expenses: 0, net: 0 });
    return { months, totals, error };
  }, [db.payments, db.expenses, from, to]);
  const { revenue: profitRevenue, expenses: profitExpenses, net: netTotal } = profitReport.totals;
  const profitMoney = (value: number) => formatMoney(value, sym);

  /* ---------------- report: revenue ---------------- */
  const revenue = useMemo(() => {
    const payments = db.payments.filter((p) => p.status === 'paid' && inRange(p.date));
    const total = payments.reduce((a, p) => moneyAdd(a, p.amount), 0);
    const byMonth = profitReport.months.map(({ period, revenue }) => ({ period, revenue }));
    const byMethod = ['cash', 'card', 'bank_transfer', 'jazzcash', 'easypaisa', 'other'].map((m) => ({
      method: m.replace('_', ' '), amount: payments.filter((p) => p.method === m).reduce((a, p) => moneyAdd(a, p.amount), 0),
      count: payments.filter((p) => p.method === m).length,
    })).filter((r) => r.amount > 0);
    return { total, count: payments.length, byMonth, byMethod };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, from, to, profitReport]);

  /* ---------------- report: expenses ---------------- */
  const expenses = useMemo(() => {
    const list = db.expenses.filter((e) => inRange(e.date));
    const total = list.reduce((a, e) => moneyAdd(a, e.amount), 0);
    const byMonth = profitReport.months.map(({ period, expenses }) => ({ period, expenses }));
    const byCat = new Map<string, number>();
    list.forEach((e) => byCat.set(e.category, moneyAdd(byCat.get(e.category) || 0, e.amount)));
    return { total, count: list.length, byMonth, byCat: Array.from(byCat.entries()).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, from, to, profitReport]);

  /* ---------------- report: trainer performance ---------------- */
  const trainers = useMemo(() => {
    return db.trainers.filter((t) => t.status === 'active').map((t) => {
      const classes = db.classSessions.filter((c) => c.trainerId === t.id && inRange(c.date) && !c.archived);
      const classIds = new Set(classes.map((c) => c.id));
      const bookings = db.bookings.filter((b) => classIds.has(b.sessionId));
      const attended = bookings.filter((b) => b.status === 'attended').length;
      const ptDone = db.ptAppointments.filter((p) => p.trainerId === t.id && p.status === 'completed' && inRange(p.date)).length;
      const ptAll = db.ptAppointments.filter((p) => p.trainerId === t.id && p.status !== 'cancelled' && inRange(p.date)).length;
      const assigned = db.members.filter((m) => m.assignedTrainerId === t.id).length;
      const fill = bookings.length ? Math.round((bookings.filter((b) => b.status !== 'waitlist').length / Math.max(1, classes.length * 14)) * 100) : 0;
      return {
        t, classes: classes.length, bookings: bookings.length, attended,
        attendanceRate: bookings.length ? Math.round((attended / bookings.length) * 100) : 0,
        ptDone, ptAll, assigned, fill: Math.min(100, fill),
      };
    }).sort((a, b) => (b.ptDone + b.classes) - (a.ptDone + a.classes));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, from, to]);

  /* ---------------- report: class participation ---------------- */
  const classes = useMemo(() => {
    const map = new Map<string, { name: string; category: string; sessions: number; bookings: number; attended: number; capacityTotal: number }>();
    db.classSessions.filter((c) => inRange(c.date) && !c.archived).forEach((c) => {
      const key = c.name;
      const entry = map.get(key) || { name: c.name, category: c.category, sessions: 0, bookings: 0, attended: 0, capacityTotal: 0 };
      entry.sessions += 1;
      entry.capacityTotal += c.capacity;
      const bs = db.bookings.filter((b) => b.sessionId === c.id);
      entry.bookings += bs.filter((b) => b.status !== 'cancelled' && b.status !== 'waitlist').length;
      entry.attended += bs.filter((b) => b.status === 'attended').length;
      map.set(key, entry);
    });
    return Array.from(map.values()).map((e) => ({
      ...e,
      fillRate: e.capacityTotal ? Math.round((e.bookings / e.capacityTotal) * 100) : 0,
      showRate: e.bookings ? Math.round((e.attended / e.bookings) * 100) : 0,
    })).sort((a, b) => b.bookings - a.bookings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, from, to]);

  /* ---------------- report: distribution ---------------- */
  const distribution = useMemo(() => {
    const states = db.members.map((m) => ({ m, st: memberAccessState(m, db.subscriptions, today, db.settings.notifyExpiryDays) }));
    const byPlan = db.plans.map((p) => ({
      plan: p.name,
      count: states.filter(({ m }) => {
        const sub = db.subscriptions.find((s) => s.id === m.currentSubscriptionId);
        return sub && sub.planId === p.id && sub.endDate >= today;
      }).length,
      color: p.color,
    })).filter((p) => p.count > 0);
    const byStatus = [
      { name: 'Active', value: states.filter((s) => s.st.state === 'active').length, color: '#22A447' },
      { name: 'Expiring', value: states.filter((s) => s.st.state === 'expiring').length, color: '#D98A1F' },
      { name: 'Frozen', value: states.filter((s) => s.st.state === 'frozen').length, color: '#1D6FA5' },
      { name: 'Expired', value: states.filter((s) => s.st.state === 'expired' || s.st.state === 'none').length, color: '#D64545' },
    ].filter((s) => s.value > 0);
    const byGender = [
      { name: 'Male', value: db.members.filter((m) => m.gender === 'male').length },
      { name: 'Female', value: db.members.filter((m) => m.gender === 'female').length },
      { name: 'Other', value: db.members.filter((m) => m.gender === 'other').length },
    ].filter((g) => g.value > 0);
    return {
      byPlan,
      byPlanChart: byPlan.map((p) => ({ name: p.plan, value: p.count, color: p.color })),
      byStatus, byGender, total: db.members.length,
    };
  }, [db, today]);

  /* ---------------- report: outstanding ---------------- */
  const outstanding = useMemo(() => {
    return db.invoices
      .filter((i) => i.status !== 'void' && invoiceBalance(i) > 0)
      .map((i) => ({
        inv: i,
        m: db.members.find((x) => x.id === i.memberId),
        balance: invoiceBalance(i),
        overdue: isInvoiceOverdue(i, today),
        ageDays: daysBetween(i.dueAt, today),
      }))
      .sort((a, b) => a.inv.dueAt.localeCompare(b.inv.dueAt));
  }, [db, today]);
  const outstandingTotal = outstanding.reduce((a, o) => moneyAdd(a, o.balance), 0);

  /* ---------------- export current report ---------------- */
  const exportCurrent = () => {
    if (['revenue', 'expenses', 'profitability'].includes(report) && profitReport.error) {
      toast('error', 'Report not exported', profitReport.error);
      return;
    }
    let rows: any[] = [];
    let name = report;
    if (report === 'growth') rows = growthTable;
    else if (report === 'expirations') rows = expirations.map(({ s, m, plan }) => ({ member: `${m!.firstName} ${m!.lastName}`, member_id: m!.memberId, plan: plan?.name, start: s.startDate, expiry: s.endDate, status: s.status }));
    else if (report === 'attendance') rows = attendance.byDay;
    else if (report === 'revenue') rows = revenue.byMonth;
    else if (report === 'expenses') { rows = [...expenses.byMonth.map((m) => ({ ...m, metric: 'expenses' })), ...expenses.byCat.map((c) => ({ period: c.name, expenses: c.value, metric: 'category' }))]; name = 'expenses'; }
    else if (report === 'profitability') rows = profitReport.months;
    else if (report === 'trainers') rows = trainers.map((t) => ({ trainer: t.t.name, classes: t.classes, bookings: t.bookings, attended: t.attended, attendance_rate: `${t.attendanceRate}%`, pt_completed: t.ptDone, assigned_members: t.assigned }));
    else if (report === 'classes') rows = classes;
    else if (report === 'distribution') rows = distribution.byPlan.map((p) => ({ plan: p.plan, members: p.count }));
    else if (report === 'outstanding') rows = outstanding.map((o) => ({ invoice: o.inv.invoiceNumber, member: o.m ? `${o.m.firstName} ${o.m.lastName}` : '', total: o.inv.total, paid: o.inv.amountPaid, balance: o.balance, due: o.inv.dueAt, overdue: o.overdue }));
    exportCSV(`tw-report-${name}-${from}-to-${to}`, rows);
    toast('success', 'Report exported', `${rows.length} rows → CSV`);
  };

  const table = (headers: string[], rows: any[][], empty = 'No data in the selected range.') =>
    rows.length === 0 ? <EmptyState title={empty} /> : (
      <div className="table-wrap">
        <table className="table">
          <thead><tr>{headers.map((h, i) => <Th key={h} style={i > 0 ? { textAlign: 'right' } : undefined}>{h}</Th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j} className={j === 0 ? 'cell-main' : 'tabular'} style={j > 0 ? { textAlign: 'right' } : undefined}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  const kpi = (label: string, value: React.ReactNode, foot?: string) => (
    <Card className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={{ fontSize: 24 }}>{value}</div>
      {foot && <div className="kpi-foot">{foot}</div>}
    </Card>
  );

  const groups = ['Members', 'Operations', 'Finance'];

  return (
    <>
      <PageHeader
        title="Reports"
        desc="Every calculation below is derived from live application records within your selected date range."
        actions={
          <>
            <Button variant="secondary" icon={<Printer size={15} />} onClick={() => window.print()}>Print</Button>
            <Button icon={<Download size={15} />} onClick={exportCurrent}>Export CSV</Button>
          </>
        }
      />

      <div className="report-filters">
        <div className="field">
          <label htmlFor="reports-from">From date</label>
          <Input id="reports-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="reports-to">To date</label>
          <Input id="reports-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="reports-range">Quick range</label>
          <Select id="reports-range"
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v === '7') { setFrom(addDays(today, -6)); setTo(today); }
              if (v === '30') { setFrom(addDays(today, -29)); setTo(today); }
              if (v === '90') { setFrom(addDays(today, -89)); setTo(today); }
              if (v === '180') { setFrom(addDays(today, -179)); setTo(today); }
              if (v === 'ytd') { setFrom(`${today.slice(0, 4)}-01-01`); setTo(today); }
            }}
          >
            <option value="">Choose…</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="180">Last 6 months</option>
            <option value="ytd">Year to date</option>
          </Select>
        </div>
        <div className="grow" />
        <div className="flex gap-6 wrap" style={{ alignSelf: 'center' }}>
          {groups.map((g) => (
            <Badge key={g} variant="outline">{g}</Badge>
          ))}
        </div>
      </div>

      {/* report selector */}
      <div className="flex gap-6 wrap mb-20 no-print">
        {REPORTS.map((r) => (
          <button
            key={r.id}
            className="chip"
            style={report === r.id ? { background: 'var(--green-500)', color: '#fff', borderColor: 'var(--green-500)' } : undefined}
            onClick={() => setReport(r.id)}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div className="page-enter" key={report}>
        <div className="flex-between mb-16 wrap gap-8">
          <div>
            <h3 style={{ fontSize: 17 }}>{REPORTS.find((r) => r.id === report)?.label}</h3>
            <div className="text-sm text-muted">Range: {formatDate(from, 'medium')} → {formatDate(to, 'medium')}</div>
          </div>
        </div>

        {report === 'growth' && (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('New members', growth.reduce((a, g) => a + g.joined, 0), 'in selected range')}
              {kpi('Expiring / churned', growth.reduce((a, g) => a + g.churned, 0), 'subscriptions ended')}
              {kpi('Net growth', growth.reduce((a, g) => a + g.joined - g.churned, 0), 'joined minus ended')}
              {kpi('Total members', db.members.length, 'all time')}
            </div>
            <Card className="chart-card">
              <CardHeader title="Membership growth" sub="Cumulative members by month" />
              <div className="card-body" style={{ height: 270 }}>
                <AreaChartView data={growth} xKey="period" series={[{ key: 'cumulative', name: 'Total members', color: '#22A447' }]} height={225} />
              </div>
            </Card>
            <Card flush>
              <CardHeader title="Growth detail" />
              {table(['Period', 'Joined', 'Ended', 'Cumulative'], growthTable.map((g) => [g.period, g.joined, g.churned, g.cumulative]))}
            </Card>
          </div>
        )}

        {report === 'expirations' && (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('Expiring in range', expirations.length, formatDate(from) + ' → ' + formatDate(to))}
              {kpi('Within 7 days', expirations.filter((e) => e.s.endDate >= today && daysBetween(today, e.s.endDate) <= 7).length, 'urgent renewals')}
              {kpi('Already lapsed', expirations.filter((e) => e.s.endDate < today).length, 'expired in range')}
              {kpi('Renewal value', formatMoney(expirations.reduce((a, e) => moneyAdd(a, (e.plan?.price || 0)), 0), sym), 'potential at plan price')}
            </div>
            <Card flush>
              <CardHeader title="Expiration schedule" />
              {expirations.length === 0 ? <EmptyState title="No expirations in this range" /> : (
                <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="table">
                    <thead><tr><th>Member</th><th>Plan</th><th>Expires</th><th>Days left</th><th>Status</th></tr></thead>
                    <tbody>
                      {expirations.map(({ s, m, plan }) => {
                        const days = daysBetween(today, s.endDate);
                        return (
                          <tr key={s.id}>
                            <td className="cell-main">{m!.firstName} {m!.lastName} <span className="cell-sub">{m!.memberId}</span></td>
                            <td>{plan?.name}</td>
                            <td>{formatDate(s.endDate)}</td>
                            <td className="tabular">{days}</td>
                            <td>
                              <Badge variant={days < 0 ? 'danger' : days <= 7 ? 'warn' : 'green'}>
                                {days < 0 ? 'Expired' : days <= 7 ? 'Urgent' : 'Scheduled'}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}

        {report === 'attendance' && (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('Total visits', attendance.total, 'in range')}
              {kpi('Unique members', attendance.unique, 'visited at least once')}
              {kpi('Visits / day', attendance.perDay, 'daily average')}
              {kpi('Avg visit length', `${attendance.avgDuration} min`, 'check-in to check-out')}
            </div>
            <Card className="chart-card">
              <CardHeader title="Daily visits" sub={daysBetween(from, to) + 1 > 62 ? 'first 62 days of range' : 'full range'} />
              <div className="card-body" style={{ height: 270 }}>
                <BarChartView data={attendance.byDay} xKey="period" series={[{ key: 'visits', name: 'Visits', color: '#22A447' }]} height={225} />
              </div>
            </Card>
            <Card flush>
              <CardHeader title="Daily breakdown" />
              {table(['Date', 'Visits'], attendance.byDay.map((d) => [d.period, d.visits]))}
            </Card>
          </div>
        )}

        {report === 'revenue' && profitReport.error && <EmptyState title={profitReport.error} />}
        {report === 'revenue' && !profitReport.error && (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('Collected', formatMoney(revenue.total, sym), 'successful payments')}
              {kpi('Transactions', revenue.count, 'in range')}
              {kpi('Monthly average', formatMoney(moneyAverage(revenue.total, Math.max(1, profitReport.months.length), db.settings.currency), sym), `${profitReport.months.length} month(s)`)}
              {kpi('Largest month', formatMoney(Math.max(0, ...revenue.byMonth.map((m) => m.revenue)), sym), 'best month in range')}
            </div>
            <Card className="chart-card">
              <CardHeader title="Revenue by month" />
              <div className="card-body" style={{ height: 270 }}>
                <BarChartView data={revenue.byMonth} xKey="period" series={[{ key: 'revenue', name: 'Revenue', color: '#22A447' }]} currency={sym} height={225} />
              </div>
            </Card>
            <div className="grid grid-2">
              <Card flush>
                <CardHeader title="By month" />
                {table(['Month', 'Collected'], revenue.byMonth.map((m) => [m.period, formatMoney(m.revenue, sym)]))}
              </Card>
              <Card flush>
                <CardHeader title="By method" />
                {table(['Method', 'Amount', 'Count'], revenue.byMethod.map((m) => [m.method, formatMoney(m.amount, sym), m.count]))}
              </Card>
            </div>
          </div>
        )}

        {report === 'expenses' && profitReport.error && <EmptyState title={profitReport.error} />}
        {report === 'expenses' && !profitReport.error && (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('Total expenses', formatMoney(expenses.total, sym), `${expenses.count} records`)}
              {kpi('Monthly average', formatMoney(moneyAverage(expenses.total, Math.max(1, profitReport.months.length), db.settings.currency), sym))}
              {kpi('Top category', expenses.byCat[0]?.name || '—', expenses.byCat[0] ? formatMoney(expenses.byCat[0].value, sym) : '')}
              {kpi('Categories used', expenses.byCat.length, 'in range')}
            </div>
            <div className="grid grid-2">
              <Card className="chart-card">
                <CardHeader title="Monthly expenses" />
                <div className="card-body" style={{ height: 260 }}>
                  <BarChartView data={expenses.byMonth} xKey="period" series={[{ key: 'expenses', name: 'Expenses', color: '#D98A1F' }]} currency={sym} height={215} />
                </div>
              </Card>
              <Card className="chart-card">
                <CardHeader title="By category" />
                <div className="card-body" style={{ height: 260, display: 'grid', placeItems: 'center' }}>
                  {expenses.byCat.length ? <DonutChart data={expenses.byCat} height={210} /> : <EmptyState title="No expenses in range" />}
                </div>
              </Card>
            </div>
            <Card flush>
              <CardHeader title="Category detail" />
              {table(['Category', 'Amount'], expenses.byCat.map((c) => [c.name, formatMoney(c.value, sym)]))}
            </Card>
          </div>
        )}

        {report === 'profitability' && (profitReport.error ? <EmptyState title={profitReport.error} /> : (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('Revenue', profitMoney(profitRevenue))}
              {kpi('Expenses', profitMoney(profitExpenses))}
              {kpi('Net result', profitMoney(netTotal), netTotal >= 0 ? 'profitable' : 'operating at a loss')}
              {kpi('Margin', `${profitRevenue ? Math.round((netTotal / profitRevenue) * 100) : 0}%`, 'net / revenue')}
            </div>
            <Card className="chart-card">
              <CardHeader title="Revenue vs expenses" />
              <div className="card-body" style={{ height: 280 }}>
                <BarChartView
                  data={profitReport.months}
                  xKey="period"
                  series={[{ key: 'revenue', name: 'Revenue', color: '#22A447' }, { key: 'expenses', name: 'Expenses', color: '#D98A1F' }]}
                  currency={sym}
                  height={235}
                />
              </div>
            </Card>
            <Card flush>
              <CardHeader title="Monthly P&L" />
              {table(
                ['Month', 'Revenue', 'Expenses', 'Net'],
                profitReport.months.map((r) => [
                  r.period,
                  profitMoney(r.revenue),
                  profitMoney(r.expenses),
                  <span style={{ color: r.net >= 0 ? 'var(--green-600)' : 'var(--danger)', fontWeight: 650 }}>{profitMoney(r.net)}</span>,
                ])
              )}
            </Card>
          </div>
        ))}

        {report === 'trainers' && (
          <div className="flex-col gap-16">
            <Card flush>
              <CardHeader title="Trainer scorecard" sub="Classes, PT sessions and attendance within range" />
              {table(
                ['Trainer', 'Classes', 'Bookings', 'Attended', 'Show rate', 'PT done', 'Clients'],
                trainers.map((t) => [
                  t.t.name,
                  t.classes,
                  t.bookings,
                  t.attended,
                  `${t.attendanceRate}%`,
                  `${t.ptDone}/${t.ptAll}`,
                  t.assigned,
                ])
              )}
            </Card>
            <Card className="chart-card">
              <CardHeader title="Sessions delivered per trainer" />
              <div className="card-body" style={{ height: 260 }}>
                <BarChartView
                  data={trainers.map((t) => ({ name: t.t.name.split(' ')[0], classes: t.classes, pt: t.ptDone }))}
                  xKey="name"
                  series={[{ key: 'classes', name: 'Classes', color: '#22A447' }, { key: 'pt', name: 'PT completed', color: '#6B4FBB' }]}
                  height={215}
                />
              </div>
            </Card>
          </div>
        )}

        {report === 'classes' && (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('Class types', classes.length, 'active in range')}
              {kpi('Sessions held', classes.reduce((a, c) => a + c.sessions, 0))}
              {kpi('Total bookings', classes.reduce((a, c) => a + c.bookings, 0))}
              {kpi('Avg show rate', `${classes.length ? Math.round(classes.reduce((a, c) => a + c.showRate, 0) / classes.length) : 0}%`, 'attended / booked')}
            </div>
            <Card flush>
              <CardHeader title="Participation detail" />
              {table(
                ['Class', 'Sessions', 'Bookings', 'Attended', 'Fill rate', 'Show rate'],
                classes.map((c) => [c.name, c.sessions, c.bookings, c.attended, `${c.fillRate}%`, `${c.showRate}%`])
              )}
            </Card>
          </div>
        )}

        {report === 'distribution' && (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('Total members', distribution.total)}
              {kpi('Plans sold', distribution.byPlan.length, 'active plan types')}
              {kpi('Female share', `${distribution.total ? Math.round((db.members.filter((m) => m.gender === 'female').length / distribution.total) * 100) : 0}%`)}
              {kpi('Active rate', `${distribution.total ? Math.round(((distribution.byStatus.find((s) => s.name === 'Active')?.value || 0) / distribution.total) * 100) : 0}%`)}
            </div>
            <div className="grid grid-3">
              <Card className="chart-card">
                <CardHeader title="By plan" />
                <div className="card-body" style={{ height: 250, display: 'grid', placeItems: 'center' }}>
                  {distribution.byPlanChart.length ? <DonutChart data={distribution.byPlanChart} height={205} /> : <EmptyState title="No data" />}
                </div>
              </Card>
              <Card className="chart-card">
                <CardHeader title="By status" />
                <div className="card-body" style={{ height: 250, display: 'grid', placeItems: 'center' }}>
                  {distribution.byStatus.length ? <DonutChart data={distribution.byStatus} height={205} /> : <EmptyState title="No data" />}
                </div>
              </Card>
              <Card className="chart-card">
                <CardHeader title="By gender" />
                <div className="card-body" style={{ height: 250, display: 'grid', placeItems: 'center' }}>
                  {distribution.byGender.length ? <DonutChart data={distribution.byGender} height={205} /> : <EmptyState title="No data" />}
                </div>
              </Card>
            </div>
            <Card flush>
              <CardHeader title="Plan breakdown" />
              {table(['Plan', 'Members'], distribution.byPlan.map((p) => [p.plan, p.count]))}
            </Card>
          </div>
        )}

        {report === 'outstanding' && (
          <div className="flex-col gap-16">
            <div className="grid grid-kpi">
              {kpi('Total outstanding', formatMoney(outstandingTotal, sym))}
              {kpi('Open invoices', outstanding.length)}
              {kpi('Overdue', outstanding.filter((o) => o.overdue).length, 'past due date')}
              {kpi('Avg age', outstanding.length ? `${Math.round(outstanding.reduce((a, o) => a + Math.max(0, o.ageDays), 0) / outstanding.length)}` : '0', 'days past due')}
            </div>
            <Card flush>
              <CardHeader title="Receivables ageing" />
              {outstanding.length === 0 ? <EmptyState title="Nothing outstanding" message="All invoices are settled." /> : (
                <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="table">
                    <thead><tr><th>Invoice</th><th>Member</th><th>Total</th><th>Balance</th><th>Due date</th><th>Ageing</th></tr></thead>
                    <tbody>
                      {outstanding.map((o) => (
                        <tr key={o.inv.id}>
                          <td className="cell-main mono">{o.inv.invoiceNumber}</td>
                          <td>{o.m ? `${o.m.firstName} ${o.m.lastName}` : '—'}</td>
                          <td className="tabular">{formatMoney(o.inv.total, sym)}</td>
                          <td className="cell-main tabular" style={{ color: o.overdue ? 'var(--danger)' : undefined }}>{formatMoney(o.balance, sym)}</td>
                          <td>{formatDate(o.inv.dueAt)}</td>
                          <td>
                            <Badge variant={o.ageDays > 30 ? 'danger' : o.ageDays > 0 ? 'warn' : 'green'}>
                              {o.ageDays > 0 ? `${o.ageDays}d overdue` : `due in ${Math.abs(o.ageDays)}d`}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      <div className="text-xs text-muted mt-20 no-print flex gap-6" style={{ alignItems: 'center' }}>
        <BarChart3 size={13} /> All figures are computed from stored records — nothing on this page is hardcoded.
      </div>
    </>
  );
}
