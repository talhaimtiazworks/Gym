import { moneyAdd, moneySubtract } from '../lib/money';
// MODULE 1 — Overview dashboard (gym owner command center)
import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Users, UserCheck, UserPlus, CalendarClock, ScanLine, Wallet, CircleDollarSign,
  TrendingUp, ArrowRight, Plus, CreditCard, LogIn, Package, CalendarPlus, Receipt,
  AlertTriangle, CheckCircle2,
} from 'lucide-react';
import { useStore } from '../store/store';
import { PageHeader, Card, CardHeader, Button, Badge, Avatar, EmptyState, AnimatedNumber, Trend, statusVariant, Section } from '../components/ui';
import { AreaChartView, BarChartView, DonutChart, ChartCard, CHART_COLORS } from '../components/charts';
import { computeKPIs, memberAccessState, invoiceBalance } from '../lib/business';
import { addDays, addMonths, businessDateOf, businessHourOf, cn, daysBetween, inBusinessMonth, endOfMonthISO, formatDate, formatDateTime, formatMoney, formatMoneyCompact, formatNumber, groupBy, lastNMonths, monthKey, monthLabel, parseISO, relativeTime, startOfMonthISO, todayISO } from '../lib/utils';
import type { ClassSession, Member, Payment } from '../data/types';

const QUICK = [
  { label: 'Add Member', to: '/members?action=new', icon: <UserPlus size={15} /> },
  { label: 'Record Payment', to: '/payments?action=new', icon: <CreditCard size={15} /> },
  { label: 'Member Check-in', to: '/attendance', icon: <LogIn size={15} /> },
  { label: 'Create Plan', to: '/plans?action=new', icon: <Package size={15} /> },
  { label: 'Schedule Class', to: '/classes?action=new', icon: <CalendarPlus size={15} /> },
  { label: 'Add Expense', to: '/expenses?action=new', icon: <Receipt size={15} /> },
];

export default function OverviewPage() {
  const { db, can, toast } = useStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [actionDone, setActionDone] = useState(false);

  const today = todayISO();
  const sym = db.settings.currencySymbol;
  const showFinance = can('finance:view');

  const kpis = useMemo(() => computeKPIs(db, today), [db, today]);
  const prevMonthKey = monthKey(addMonths(startOfMonthISO(today), -1));

  const prevStats = useMemo(() => {
    const start = startOfMonthISO(addMonths(today, 0));
    void start;
    const pmStart = startOfMonthISO(addMonths(today, -1));
    const pmEnd = endOfMonthISO(pmStart);
    const newLastMonth = db.members.filter((m) => m.joinedAt >= pmStart && m.joinedAt <= pmEnd).length;
    const revLastMonth = db.payments.filter((p) => p.status === 'paid' && p.date >= pmStart && p.date <= pmEnd).reduce((a, p) => moneyAdd(a, p.amount), 0);
    const attLastMonth = db.attendance.filter((a) => businessDateOf(a.checkInAt) === pmEnd).length;
    return { newLastMonth, revLastMonth, attLastMonth };
  }, [db, today]);

  const yesterday = addDays(today, -1);
  const todayAtt = db.attendance.filter((a) => businessDateOf(a.checkInAt) === today).length;
  const yesterdayAtt = db.attendance.filter((a) => businessDateOf(a.checkInAt) === yesterday).length;
  const thisMonthStart = startOfMonthISO(today);
  const newThisMonth = db.members.filter((m) => m.joinedAt >= thisMonthStart).length;

  // ---- chart data ----
  const growthData = useMemo(() => {
    const months = lastNMonths(12, today);
    let count = 0;
    return months.map((mk) => {
      const end = endOfMonthISO(`${mk}-01`);
      count = db.members.filter((m) => m.joinedAt <= end).length;
      return { month: monthLabel(mk), members: count };
    });
  }, [db, today]);

  const revenueData = useMemo(() => {
    const months = lastNMonths(12, today);
    return months.map((mk) => {
      const s = `${mk}-01`;
      const e = endOfMonthISO(s);
      const revenue = db.payments.filter((p) => p.status === 'paid' && p.date >= s && p.date <= e).reduce((a, p) => moneyAdd(a, p.amount), 0);
      return { month: monthLabel(mk), revenue };
    });
  }, [db, today]);

  const attendanceData = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
    return days.map((d) => ({
      day: d.slice(5),
      visits: db.attendance.filter((a) => businessDateOf(a.checkInAt) === d).length,
    }));
  }, [db, today]);

  const planDistData = useMemo(() => {
    const activeSubs = db.subscriptions.filter((s) => {
      const m = db.members.find((x) => x.id === s.memberId);
      return m && m.currentSubscriptionId === s.id && s.endDate >= today && s.status !== 'cancelled';
    });
    const byPlan = groupBy(activeSubs, (s) => s.planId);
    return db.plans
      .map((p) => ({ name: p.name, value: (byPlan[p.id] || []).length, color: p.color }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [db, today]);

  const revExpData = useMemo(() => {
    const months = lastNMonths(6, today);
    return months.map((mk) => {
      const s = `${mk}-01`;
      const e = endOfMonthISO(s);
      return {
        month: monthLabel(mk),
        revenue: db.payments.filter((p) => p.status === 'paid' && p.date >= s && p.date <= e).reduce((a, p) => moneyAdd(a, p.amount), 0),
        expenses: db.expenses.filter((x) => inBusinessMonth(x.date, s)).reduce((a, x) => moneyAdd(a, x.amount), 0),
      };
    });
  }, [db, today]);

  const newVsReturnData = useMemo(() => {
    const months = lastNMonths(12, today);
    return months.map((mk) => {
      const s = `${mk}-01`;
      const e = endOfMonthISO(s);
      const newMembers = db.members.filter((m) => m.joinedAt >= s && m.joinedAt <= e).length;
      const visitors = new Set(db.attendance.filter((a) => businessDateOf(a.checkInAt) >= s && businessDateOf(a.checkInAt) <= e).map((a) => a.memberId));
      const returning = Math.max(0, visitors.size - newMembers);
      return { month: monthLabel(mk), 'New members': newMembers, 'Returning visits': returning };
    });
  }, [db, today]);

  // ---- widgets ----
  const recentMembers = useMemo(
    () => [...db.members].sort((a, b) => (a.joinedAt < b.joinedAt ? 1 : -1)).slice(0, 6),
    [db.members]
  );

  const expiring = useMemo(() => {
    return db.members
      .map((m) => ({ m, st: memberAccessState(m, db.subscriptions, today, db.settings.notifyExpiryDays) }))
      .filter((x) => x.st.state === 'expiring' || x.st.state === 'frozen')
      .sort((a, b) => a.st.daysLeft - b.st.daysLeft)
      .slice(0, 6);
  }, [db, today]);

  const recentPayments = useMemo(
    () => [...db.payments].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 6),
    [db.payments]
  );

  const todaysClasses: ClassSession[] = useMemo(
    () => db.classSessions.filter((c) => c.date === today && !c.archived).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 5),
    [db.classSessions, today]
  );

  const hourly = useMemo(() => {
    const buckets = new Array(24).fill(0);
    for (let d = 6; d >= 0; d--) {
      const day = addDays(today, -d);
      db.attendance.filter((a) => businessDateOf(a.checkInAt) === day).forEach((a) => {
        buckets[businessHourOf(a.checkInAt)]++;
      });
    }
    return buckets;
  }, [db.attendance, today]);
  const peakHour = hourly.indexOf(Math.max(...hourly));

  const outstanding = useMemo(
    () => db.invoices.filter((i) => i.status !== 'void' && invoiceBalance(i) > 0)
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt)).slice(0, 6),
    [db.invoices]
  );

  const trainerLoad = useMemo(() => {
    const next7 = [today, addDays(today, 6)];
    return db.trainers.filter((t) => t.status === 'active').map((t) => {
      const classes = db.classSessions.filter((c) => c.trainerId === t.id && c.date >= next7[0] && c.date <= next7[1] && !c.archived).length;
      const pts = db.ptAppointments.filter((p) => p.trainerId === t.id && p.date >= next7[0] && p.date <= next7[1] && p.status !== 'cancelled').length;
      return { t, classes, pts };
    }).sort((a, b) => (b.classes + b.pts) - (a.classes + a.pts)).slice(0, 5);
  }, [db, today]);

  const memberName = (id: string) => {
    const m = db.members.find((x) => x.id === id);
    return m ? `${m.firstName} ${m.lastName}` : 'Unknown';
  };

  const attendanceTrend = yesterdayAtt ? ((todayAtt - yesterdayAtt) / yesterdayAtt) * 100 : null;
  const newTrend = prevStats.newLastMonth ? ((newThisMonth - prevStats.newLastMonth) / prevStats.newLastMonth) * 100 : null;
  const revTrend = prevStats.revLastMonth ? (moneySubtract(kpis.monthlyRevenue, prevStats.revLastMonth) / prevStats.revLastMonth) * 100 : null;

  const kpiCards = [
    { label: 'Total Members', value: kpis.totalMembers, icon: <Users size={17} />, tone: '', trend: <Trend value={null} />, foot: `${kpis.activeMembers} active right now` },
    { label: 'Active Members', value: kpis.activeMembers, icon: <UserCheck size={17} />, tone: '', trend: <Trend value={kpis.totalMembers ? (kpis.activeMembers / kpis.totalMembers) * 100 : 0} label="of total" />, foot: 'Valid memberships' },
    { label: 'New This Month', value: kpis.newThisMonth, icon: <UserPlus size={17} />, tone: 'info', trend: <Trend value={newTrend} label="vs last month" />, foot: `${prevStats.newLastMonth} joined last month` },
    { label: 'Expiring Soon', value: kpis.expiringSoon, icon: <CalendarClock size={17} />, tone: 'warn', trend: <Trend value={null} />, foot: `Next ${db.settings.notifyExpiryDays} days · renewals needed` },
    { label: "Today's Attendance", value: todayAtt, icon: <ScanLine size={17} />, tone: '', trend: <Trend value={attendanceTrend} label="vs yesterday" />, foot: `${yesterdayAtt} yesterday` },
    ...(showFinance ? [
      { label: 'Monthly Revenue', value: kpis.monthlyRevenue, icon: <Wallet size={17} />, tone: '', money: true, trend: <Trend value={revTrend} label="vs last month" />, foot: `Collected in ${monthKey(today)}` },
      { label: 'Outstanding Payments', value: kpis.outstanding, icon: <CircleDollarSign size={17} />, tone: 'danger', money: true, trend: <Trend value={null} />, foot: `${outstanding.length} open invoices` },
    ] : []),
    { label: 'Member Retention', value: kpis.retentionRate, icon: <TrendingUp size={17} />, tone: 'violet', pct: true, trend: <Trend value={null} />, foot: 'Active vs last month cohort' },
  ];

  return (
    <>
      <PageHeader
        title={`Welcome back, ${db.staff[0]?.name.split(' ')[0] || 'Owner'} 👋`}
        desc="Real-time performance of your fitness business — all figures update across the app."
        actions={
          <>
            <Button variant="secondary" icon={<LogIn size={15} />} onClick={() => navigate('/attendance')}>Check-in Station</Button>
            <Button icon={<Plus size={15} />} onClick={() => navigate('/members?action=new')}>Add Member</Button>
          </>
        }
      />

      {/* KPI grid */}
      <div className="grid grid-kpi stagger mb-20">
        {kpiCards.map((k) => (
          <Card key={k.label} hover className="kpi">
            <div className="kpi-top">
              <span className="kpi-label">{k.label}</span>
              <span className={cn('kpi-icon', k.tone)}>{k.icon}</span>
            </div>
            <div className="kpi-value">
              {k.money ? formatMoney(k.value, sym) : <AnimatedNumber
                value={k.value}
                format={(n) => (k.pct ? `${n.toFixed(1)}%` : formatNumber(Math.round(n)))}
              />}
            </div>
            <div className="kpi-foot">
              {k.trend}
              <span>{k.foot}</span>
            </div>
          </Card>
        ))}
      </div>

      {/* Charts row 1 */}
      <div className="grid grid-2 mb-20">
        <ChartCard title="Membership Growth" sub="Cumulative member count over the last 12 months" height={280}>
          <AreaChartView data={growthData} xKey="month" series={[{ key: 'members', name: 'Members' }]} height={230} />
        </ChartCard>
        {showFinance ? (
          <ChartCard title="Monthly Revenue" sub="Successfully collected payments per month" height={280}>
            <BarChartView data={revenueData} xKey="month" series={[{ key: 'revenue', name: 'Revenue', color: '#22A447' }]} currency={sym} height={230} />
          </ChartCard>
        ) : (
          <ChartCard title="Attendance Momentum" sub="Visits per day, last 14 days" height={280}>
            <AreaChartView data={attendanceData} xKey="day" series={[{ key: 'visits', name: 'Visits', color: '#1D6FA5' }]} height={230} />
          </ChartCard>
        )}
      </div>

      {/* Charts row 2 */}
      <div className="grid grid-3 mb-20">
        <ChartCard title="Daily Attendance" sub="Last 14 days" height={260}>
          <AreaChartView data={attendanceData} xKey="day" series={[{ key: 'visits', name: 'Visits', color: '#137A35' }]} height={205} />
        </ChartCard>
        <ChartCard title="Plan Distribution" sub="Active memberships by plan" height={260}>
          {planDistData.length ? (
            <DonutChart data={planDistData} height={200} centerLabel={String(kpis.activeMembers)} centerSub="active" />
          ) : (
            <EmptyState title="No active plans" message="Sell a membership to see distribution." />
          )}
        </ChartCard>
        {showFinance ? (
          <ChartCard title="Revenue vs Expenses" sub="Last 6 months" height={260}>
            <BarChartView
              data={revExpData}
              xKey="month"
              series={[{ key: 'revenue', name: 'Revenue', color: '#22A447' }, { key: 'expenses', name: 'Expenses', color: '#D98A1F' }]}
              currency={sym}
              height={205}
            />
          </ChartCard>
        ) : (
          <ChartCard title="New vs Returning" sub="Member acquisition vs visit activity" height={260}>
            <BarChartView
              data={newVsReturnData.slice(-6)}
              xKey="month"
              series={[{ key: 'New members', name: 'New members', color: '#22A447' }, { key: 'Returning visits', name: 'Returning visits', color: '#1D6FA5' }]}
              height={205}
              stacked
            />
          </ChartCard>
        )}
      </div>

      {showFinance && (
        <div className="grid grid-2 mb-20">
          <ChartCard title="New vs Returning Members" sub="Acquisition vs engagement, last 12 months" height={260}>
            <BarChartView
              data={newVsReturnData}
              xKey="month"
              series={[{ key: 'New members', name: 'New members', color: '#22A447' }, { key: 'Returning visits', name: 'Returning visits', color: '#1D6FA5' }]}
              height={210}
              stacked
            />
          </ChartCard>

          <Section
            title="Quick Actions"
            sub="One-click access to everyday tasks"
          >
            <div className="quick-actions">
              {QUICK.map((q) => (
                <button key={q.label} className="quick-action" onClick={() => navigate(q.to)}>
                  <span className="qa-ico">{q.icon}</span>
                  {q.label}
                </button>
              ))}
            </div>

            <div className="mt-16">
              <div className="section-title mb-8">Attendance activity</div>
              <div className="hourly-bars">
                {hourly.map((count, h) => (
                  <div key={h} className="hour-bar" style={{ height: `${Math.max(4, (count / Math.max(...hourly, 1)) * 100)}%`, animationDelay: `${h * 22}ms` }}>
                    <span className="tip-pop">{h}:00 · {count} visits</span>
                  </div>
                ))}
              </div>
              <div className="hourly-labels">
                <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span>
              </div>
              <div className="text-sm text-muted mt-8">
                Peak hour: <strong style={{ color: 'var(--green-600)' }}>{String(peakHour).padStart(2, '0')}:00–{String((peakHour + 1) % 24).padStart(2, '0')}:00</strong> · last 7 days
              </div>
            </div>
          </Section>
        </div>
      )}

      {/* Widget grid */}
      <div className="grid grid-3">
        <Card>
          <CardHeader
            title="Recent Registrations"
            action={<Button size="sm" variant="ghost" onClick={() => navigate('/members')}>View all <ArrowRight size={13} /></Button>}
          />
          <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {recentMembers.map((m) => (
              <div key={m.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => navigate(`/members/${m.id}`)}>
                <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} />
                <div className="grow">
                  <div className="li-title truncate">{m.firstName} {m.lastName}</div>
                  <div className="li-sub">{db.plans.find((p) => p.id === (db.subscriptions.find((s) => s.id === m.currentSubscriptionId) || ({} as any).planId))?.name || 'No plan'} · joined {formatDate(m.joinedAt)}</div>
                </div>
                <Badge variant={m.status === 'active' ? 'green' : m.status === 'frozen' ? 'warn' : 'danger'}>{m.status}</Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Upcoming Expirations"
            action={<Button size="sm" variant="ghost" onClick={() => navigate('/members?filter=expiring')}>Manage <ArrowRight size={13} /></Button>}
          />
          <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {expiring.length === 0 && <EmptyState title="Nothing expiring" message="All memberships are valid beyond the alert window." />}
            {expiring.map(({ m, st }) => (
              <div key={m.id} className="list-item">
                <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />
                <div className="grow" style={{ cursor: 'pointer' }} onClick={() => navigate(`/members/${m.id}`)}>
                  <div className="li-title truncate">{m.firstName} {m.lastName}</div>
                  <div className="li-sub">
                    {db.plans.find((p) => p.id === st.sub?.planId)?.name} · expires {formatDate(st.sub?.endDate)}
                  </div>
                </div>
                <Badge variant={st.state === 'frozen' ? 'warn' : 'warn'}>
                  {st.state === 'frozen' ? 'Frozen' : `${st.daysLeft}d left`}
                </Badge>
                <Button size="sm" variant="soft" onClick={() => navigate(`/members/${m.id}?action=renew`)}>Renew</Button>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Today's Classes"
            action={<Button size="sm" variant="ghost" onClick={() => navigate('/classes')}>All classes <ArrowRight size={13} /></Button>}
          />
          <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {todaysClasses.length === 0 && <EmptyState title="No classes today" message="Schedule a class to fill the board." action={<Button size="sm" onClick={() => navigate('/classes?action=new')}>Schedule class</Button>} />}
            {todaysClasses.map((c) => {
              const booked = db.bookings.filter((b) => b.sessionId === c.id && (b.status === 'booked' || b.status === 'waitlist')).length;
              const full = booked >= c.capacity;
              return (
                <div key={c.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => navigate('/classes')}>
                  <div className="notif-ico" style={{ background: 'var(--green-100)', color: 'var(--green-600)' }}>
                    <CalendarPlus size={15} />
                  </div>
                  <div className="grow">
                    <div className="li-title truncate">{c.name}</div>
                    <div className="li-sub">{c.start} · {db.trainers.find((t) => t.id === c.trainerId)?.name.split(' ')[0] && `Coach ${db.trainers.find((t) => t.id === c.trainerId)?.name.split(' ')[0]}`}</div>
                  </div>
                  <span className={cn('seat-pill', full ? 'full' : booked >= c.capacity - 3 ? 'low' : 'ok')}>{booked}/{c.capacity}</span>
                </div>
              );
            })}
          </div>
        </Card>

        {showFinance && (
          <Card>
            <CardHeader
              title="Recent Payments"
              action={<Button size="sm" variant="ghost" onClick={() => navigate('/payments')}>View all <ArrowRight size={13} /></Button>}
            />
            <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
              {recentPayments.map((p: Payment) => (
                <div key={p.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => navigate('/payments')}>
                  <div className="grow">
                    <div className="li-title truncate">{memberName(p.memberId)}</div>
                    <div className="li-sub">{formatDate(p.date)} · {p.method.replace('_', ' ')}</div>
                  </div>
                  <div className="right">
                    <div className="li-title tabular">{formatMoney(p.amount, sym)}</div>
                    <Badge variant={statusVariant(p.status)}>{p.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card>
          <CardHeader
            title="Trainer Availability"
            action={<Button size="sm" variant="ghost" onClick={() => navigate('/trainers')}>Roster <ArrowRight size={13} /></Button>}
          />
          <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {trainerLoad.map(({ t, classes, pts }) => (
              <div key={t.id} className="list-item">
                <Avatar name={t.name} color={t.avatarColor} size="sm" />
                <div className="grow">
                  <div className="li-title truncate">{t.name}</div>
                  <div className="li-sub">{t.specializations.slice(0, 2).join(' · ')}</div>
                </div>
                <div className="right text-sm">
                  <div className="semibold" style={{ color: 'var(--text)' }}>{classes} classes</div>
                  <div className="text-xs text-muted">{pts} PT · next 7d</div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {showFinance && (
          <Card>
            <CardHeader
              title="Outstanding Dues"
              action={<Button size="sm" variant="ghost" onClick={() => navigate('/payments')}>Collect <ArrowRight size={13} /></Button>}
            />
            <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
              {outstanding.length === 0 && <EmptyState icon={<CheckCircle2 />} title="All clear" message="Every invoice has been settled." />}
              {outstanding.map((inv) => {
                const bal = invoiceBalance(inv);
                const overdue = inv.dueAt < today;
                return (
                  <div key={inv.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => navigate('/payments')}>
                    <div className={`notif-ico ${overdue ? 'overdue' : 'expiry'}`}>
                      {overdue ? <AlertTriangle size={15} /> : <CircleDollarSign size={15} />}
                    </div>
                    <div className="grow">
                      <div className="li-title truncate">{memberName(inv.memberId)}</div>
                      <div className="li-sub">{inv.invoiceNumber} · due {formatDate(inv.dueAt)}</div>
                    </div>
                    <div className="right">
                      <div className="li-title tabular" style={{ color: overdue ? 'var(--danger)' : 'var(--text)' }}>{formatMoney(bal, sym)}</div>
                      <div className="text-xs" style={{ color: overdue ? 'var(--danger)' : 'var(--muted)' }}>{overdue ? `${daysBetween(inv.dueAt, today)}d overdue` : 'open'}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>

      {/* activity strip */}
      <Card className="mt-20">
        <CardHeader title="Recent Activity" sub="Audit trail of demo actions in this session" />
        <div className="card-body" style={{ paddingTop: 6, paddingBottom: 10 }}>
          {(db.activity || []).slice(0, 5).map((a) => (
            <div key={a.id} className="list-item">
              <div className="notif-ico system"><CheckCircle2 size={15} /></div>
              <div className="grow">
                <div className="li-title"><strong>{a.actor}</strong> — {a.action}</div>
                <div className="li-sub">{a.target}</div>
              </div>
              <span className="text-xs text-muted nowrap">{relativeTime(a.at)}</span>
            </div>
          ))}
          {(db.activity || []).length === 0 && <EmptyState title="No activity yet" message="Actions you take in the demo will appear here." />}
        </div>
      </Card>

      {/* hidden state used by quick action confirmations */}
      {actionDone && <span hidden onClick={() => setActionDone(false)} />}
      {void params}
    </>
  );
}
