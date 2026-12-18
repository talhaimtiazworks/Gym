import { moneyAdd, moneyCompare, parseMoneyInput } from '../lib/money';
// MODULE 2b — Member profile (full 360° view)
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Pencil, CalendarPlus, Snowflake, Unlock, LogIn, Trash2, Phone, Mail,
  ShieldAlert, Printer, Plus, CheckCircle2, Activity, Weight, Ruler, TrendingUp, CreditCard,
} from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, CardHeader, Button, Badge, Avatar, Tabs, Modal, Field, Input, Select,
  Textarea, EmptyState, Th, statusVariant, IconButton, Section, Switch,
} from '../components/ui';
import MemberForm from '../components/MemberForm';
import PaymentForm from '../components/PaymentForm';
import { AreaChartView } from '../components/charts';
import { memberAccessState, invoiceBalance, canCheckIn, bmi } from '../lib/business';
import { addDays, avatarColorFor, businessDateOf, businessTimeOf, cn, daysBetween, formatDate, formatDateTime, formatDuration, formatMoney, todayISO, uid } from '../lib/utils';
import type { BodyMetric, WorkoutPlan } from '../data/types';

export default function MemberProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { db, mutate, confirm, toast, can } = useStore();
  const today = todayISO();

  const [tab, setTab] = useState('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [freezeOpen, setFreezeOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [measureOpen, setMeasureOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [notesDirty, setNotesDirty] = useState(false);

  const member = db.members.find((m) => m.id === id);

  useEffect(() => {
    if (params.get('action') === 'renew') { setRenewOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    if (member) { setNotes(member.notes || ''); setNotesDirty(false); }
  }, [member?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const sub = useMemo(() => db.subscriptions.find((s) => s.id === member?.currentSubscriptionId) || null, [db, member]);
  const plan = sub ? db.plans.find((p) => p.id === sub.planId) || null : null;
  const st = useMemo(() => member ? memberAccessState(member, db.subscriptions, today, db.settings.notifyExpiryDays) : null, [member, db, today]);
  const trainer = db.trainers.find((t) => t.id === member?.assignedTrainerId) || null;

  const visits = useMemo(() => db.attendance.filter((a) => a.memberId === id).sort((a, b) => (a.checkInAt < b.checkInAt ? 1 : -1)), [db.attendance, id]);
  const payments = useMemo(() => db.payments.filter((p) => p.memberId === id).sort((a, b) => (a.date < b.date ? 1 : -1)), [db.payments, id]);
  const invoices = useMemo(() => db.invoices.filter((i) => i.memberId === id).sort((a, b) => (a.issuedAt < b.issuedAt ? 1 : -1)), [db.invoices, id]);
  const metrics = useMemo(() => db.bodyMetrics.filter((m) => m.memberId === id).sort((a, b) => a.date.localeCompare(b.date)), [db.bodyMetrics, id]);
  const sessions = useMemo(() => db.workoutSessions.filter((w) => w.memberId === id).sort((a, b) => (a.date < b.date ? 1 : -1)), [db.workoutSessions, id]);
  const assignedPlans = useMemo(() => db.workoutPlans.filter((p) => p.assignedMemberIds.includes(id || '')), [db.workoutPlans, id]);
  const subs = useMemo(() => db.subscriptions.filter((s) => s.memberId === id).sort((a, b) => (a.startDate < b.startDate ? 1 : -1)), [db.subscriptions, id]);
  const balance = invoices.filter((i) => i.status !== 'void').reduce((a, i) => moneyAdd(a, invoiceBalance(i)), 0);

  if (!member || !st) {
    return (
      <div className="card card-pad" style={{ maxWidth: 520, margin: '8vh auto' }}>
        <EmptyState
          title="Member not found"
          message="This member may have been deleted in the demo."
          action={<Button onClick={() => navigate('/members')}>Back to Members</Button>}
        />
      </div>
    );
  }

  const fullName = `${member.firstName} ${member.lastName}`;
  const thisMonthVisits = visits.filter((v) => businessDateOf(v.checkInAt).slice(0, 7) === today.slice(0, 7)).length;
  const avgDuration = visits.filter((v) => v.durationMin).length
    ? Math.round(visits.filter((v) => v.durationMin).reduce((a, v) => a + (v.durationMin || 0), 0) / visits.filter((v) => v.durationMin).length)
    : 0;

  const statusBadge = st.state === 'active' ? <Badge variant="green" dot>Active</Badge>
    : st.state === 'expiring' ? <Badge variant="warn" dot>Expires in {st.daysLeft} days</Badge>
    : st.state === 'frozen' ? <Badge variant="info" dot>Frozen</Badge>
    : <Badge variant="danger" dot>Expired</Badge>;

  const handleFreeze = (start: string, end: string, reason: string) => {
    const okFreeze = mutate((d) => {
      const s = d.subscriptions.find((x) => x.id === member.currentSubscriptionId);
      if (!s) return;
      s.status = 'frozen';
      s.freezeStart = start;
      s.freezeEnd = end;
      s.freezeReason = reason;
      const m = d.members.find((x) => x.id === member.id);
      if (m) m.status = 'frozen';
    }, { action: 'Froze membership', target: `${fullName} · ${start} → ${end}`, route: `/members/${member.id}` });
    // F-A2-006: only report success when the write persisted (store raised the error otherwise).
    if (!okFreeze) return;
    setFreezeOpen(false);
    toast('success', 'Membership frozen', 'Check-in is blocked until the membership is unfrozen.');
  };

  const handleUnfreeze = async () => {
    const ok = await confirm({
      title: 'Unfreeze membership?',
      message: 'The freeze window will end today and the expiry date will be extended by the number of days frozen.',
      confirmLabel: 'Unfreeze',
      tone: 'info',
    });
    if (!ok || !sub) return;
    const frozenDays = sub.freezeStart && sub.freezeEnd ? Math.max(0, daysBetween(sub.freezeStart, sub.freezeEnd)) : 0;
    const __okW0 = mutate((d) => {
      const s = d.subscriptions.find((x) => x.id === member.currentSubscriptionId);
      if (!s) return;
      delete s.freezeStart; delete s.freezeEnd; delete s.freezeReason;
      s.status = s.endDate >= today ? 'active' : 'expired';
      s.endDate = addDays(s.endDate, frozenDays);
      const m = d.members.find((x) => x.id === member.id);
      if (m) m.status = s.status === 'active' ? 'active' : 'expired';
    }, { action: 'Unfroze membership', target: `${fullName} (+${frozenDays}d extension)`, route: `/members/${member.id}` });
    if (__okW0) toast('success', 'Membership unfrozen', `Expiry extended by ${frozenDays} day${frozenDays === 1 ? '' : 's'}.`);
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: `Delete ${fullName}?`,
      message: 'Attendance, bookings and workout data for this member will be removed. Financial records are retained for audit.',
      confirmLabel: 'Delete member',
      tone: 'danger',
    });
    if (!ok) return;
    const okDelM = mutate((d) => {
      d.members = d.members.filter((x) => x.id !== member.id);
      d.subscriptions = d.subscriptions.filter((s) => s.memberId !== member.id);
      d.attendance = d.attendance.filter((a) => a.memberId !== member.id);
      d.bookings = d.bookings.filter((b) => b.memberId !== member.id);
      d.ptAppointments = d.ptAppointments.filter((p) => p.memberId !== member.id);
      d.workoutSessions = d.workoutSessions.filter((w) => w.memberId !== member.id);
      d.bodyMetrics = d.bodyMetrics.filter((b) => b.memberId !== member.id);
    }, { action: 'Deleted member', target: fullName });
    // F-A2-006: a failed write must not claim the member was deleted.
    if (!okDelM) return;
    toast('warning', 'Member deleted', 'Financial history was kept.');
    navigate('/members');
  };

  const quickCheckIn = () => {
    const res = canCheckIn(member, db.subscriptions, db.attendance, today, { allowFrozen: db.settings.allowFrozenCheckIn });
    if (!res.ok) { toast('error', 'Check-in blocked', res.reason); return; }
    const __okW1 = mutate((d) => {
      d.attendance.unshift({
        id: uid('att'),
        memberId: member.id,
        checkInAt: new Date().toISOString(),
        checkOutAt: null,
        durationMin: null,
        method: 'manual',
        note: 'Quick check-in from profile',
      });
    }, { action: 'Checked in member', target: fullName, route: '/attendance' });
    if (__okW1) toast('success', 'Checked in', `${fullName} · ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`);
  };

  const weightData = metrics.map((m) => ({ date: formatDate(m.date).slice(0, 6), weight: m.weightKg, fat: m.bodyFatPct || 0, waist: m.waistCm || 0 }));
  const latest = metrics[metrics.length - 1];
  const first = metrics[0];
  const latestBmi = latest ? bmi(latest.weightKg, latest.heightCm || 0) : null;

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'payments', label: 'Payments', count: payments.length },
    { id: 'attendance', label: 'Attendance', count: visits.length },
    { id: 'workouts', label: 'Workouts', count: sessions.length },
    { id: 'progress', label: 'Progress', count: metrics.length },
  ];

  return (
    <>
      <button className="btn btn-ghost btn-sm mb-12" onClick={() => navigate('/members')}>
        <ArrowLeft size={14} /> All members
      </button>

      {/* hero */}
      <div className="profile-hero anim-fade-up">
        <Avatar name={fullName} color={member.avatarColor} size="xl" />
        <div style={{ minWidth: 0 }}>
          <div className="flex gap-8 wrap" style={{ alignItems: 'center' }}>
            <h2>{fullName}</h2>
            {statusBadge}
          </div>
          <div className="meta">
            <span className="mono">{member.memberId}</span>
            <span><Phone size={13} /> {member.phone}</span>
            {member.email && <span><Mail size={13} /> {member.email}</span>}
            <span>Joined {formatDate(member.joinedAt)}</span>
          </div>
        </div>
        <div className="actions">
          {can('attendance:check') && (
            <Button variant="soft" icon={<LogIn size={15} />} onClick={quickCheckIn}>Quick check-in</Button>
          )}
          {can('members:write') && (
            <>
              <Button variant="secondary" icon={<CalendarPlus size={15} />} onClick={() => setRenewOpen(true)}>Renew</Button>
              <Button variant="secondary" icon={<Pencil size={15} />} onClick={() => setEditOpen(true)}>Edit</Button>
              <Dropdownish
                items={[
                  ...(sub && (st.state === 'frozen')
                    ? [{ label: 'Unfreeze membership', icon: <Unlock size={15} />, onClick: handleUnfreeze }]
                    : [{ label: 'Freeze membership', icon: <Snowflake size={15} />, onClick: () => setFreezeOpen(true) }]),
                  ...(can('finance:write') ? [{ label: 'Record payment', icon: <CreditCard size={15} />, onClick: () => setPayOpen(true) }] : []),
                  ...(can('members:delete') ? [{ label: 'Delete member', icon: <Trash2 size={15} />, danger: true, onClick: handleDelete }] : []),
                ]}
              />
            </>
          )}
        </div>
      </div>

      {/* quick stats */}
      <div className="grid grid-kpi stagger mt-16 mb-20">
        <Card hover className="kpi">
          <div className="kpi-top"><span className="kpi-label">Membership</span><span className="kpi-icon"><Activity size={17} /></span></div>
          <div className="kpi-value" style={{ fontSize: 20 }}>{plan?.name || '—'}</div>
          <div className="kpi-foot">{sub ? <>Ends {formatDate(sub.endDate)}</> : 'No subscription'}</div>
        </Card>
        <Card hover className="kpi">
          <div className="kpi-top"><span className="kpi-label">Days remaining</span><span className="kpi-icon info"><CalendarPlus size={17} /></span></div>
          <div className="kpi-value">{st.state === 'expired' ? '—' : Math.max(0, st.daysLeft)}</div>
          <div className="kpi-foot">{st.state === 'expired' ? `ended ${formatDate(sub?.endDate)}` : `of ${sub ? daysBetween(sub.startDate, sub.endDate) : 0} day term`}</div>
        </Card>
        <Card hover className="kpi">
          <div className="kpi-top"><span className="kpi-label">Visits this month</span><span className="kpi-icon violet"><LogIn size={17} /></span></div>
          <div className="kpi-value">{thisMonthVisits}</div>
          <div className="kpi-foot">{visits.length} total · avg {formatDuration(avgDuration)} per visit</div>
        </Card>
        <Card hover className="kpi">
          <div className="kpi-top"><span className="kpi-label">Outstanding balance</span><span className={cn('kpi-icon', balance > 0 ? 'danger' : '')}><CreditCard size={17} /></span></div>
          <div className="kpi-value">{formatMoney(balance, db.settings.currencySymbol)}</div>
          <div className="kpi-foot">{balance > 0 ? `${invoices.filter((i) => invoiceBalance(i) > 0).length} open invoice(s)` : 'All invoices settled'}</div>
        </Card>
      </div>

      <Tabs tabs={tabs} active={tab} onChange={setTab} className="mb-16" />

      {tab === 'overview' && (
        <div className="grid grid-sidebar page-enter">
          <div className="flex-col gap-16">
            <Section title="Personal information">
              <div className="info-grid">
                <div className="info-item"><div className="k">Full name</div><div className="v">{fullName}</div></div>
                <div className="info-item"><div className="k">Member ID</div><div className="v mono">{member.memberId}</div></div>
                <div className="info-item"><div className="k">Phone</div><div className="v">{member.phone}</div></div>
                <div className="info-item"><div className="k">Email</div><div className="v">{member.email || '—'}</div></div>
                <div className="info-item"><div className="k">Gender</div><div className="v" style={{ textTransform: 'capitalize' }}>{member.gender}</div></div>
                <div className="info-item"><div className="k">Date of birth</div><div className="v">{member.dob ? formatDate(member.dob) : '—'}</div></div>
                <div className="info-item" style={{ gridColumn: '1 / -1' }}><div className="k">Address</div><div className="v">{member.address || '—'}</div></div>
              </div>
            </Section>

            <Section title="Emergency contact" action={<ShieldAlert size={16} className="text-muted" />}>
              <div className="info-grid">
                <div className="info-item"><div className="k">Contact name</div><div className="v">{member.emergency.name || '—'}</div></div>
                <div className="info-item"><div className="k">Relation</div><div className="v">{member.emergency.relation || '—'}</div></div>
                <div className="info-item"><div className="k">Phone</div><div className="v">{member.emergency.phone || '—'}</div></div>
                <div className="info-item"><div className="k">Portal access</div><div className="v">{member.portalAccess ? 'Enabled' : 'Disabled'}</div></div>
              </div>
            </Section>

            <Section title="Internal notes" sub="Visible to staff only — never shown in the member portal">
              <Textarea
                value={notes}
                onChange={(e) => { setNotes(e.target.value); setNotesDirty(true); }}
                placeholder="Preferences, medical considerations, goals…"
                disabled={!can('members:write')}
              />
              {notesDirty && (
                <div className="flex-between mt-12">
                  <span className="text-sm text-muted">Unsaved changes</span>
                  <div className="flex gap-8">
                    <Button size="sm" variant="ghost" onClick={() => { setNotes(member.notes || ''); setNotesDirty(false); }}>Discard</Button>
                    <Button size="sm" onClick={() => {
                      const okNotes = mutate((d) => { const m = d.members.find((x) => x.id === member.id); if (m) m.notes = notes; },
                        { action: 'Updated member notes', target: fullName });
                      // F-A2-006: keep the editor dirty on a failed write — input preserved.
                      if (!okNotes) return;
                      setNotesDirty(false);
                      toast('success', 'Notes saved');
                    }}>Save notes</Button>
                  </div>
                </div>
              )}
            </Section>

            <Section title="Membership renewal history" sub="Previous purchases are preserved forever">
              <div className="timeline">
                {subs.map((s, i) => {
                  const pl = db.plans.find((p) => p.id === s.planId);
                  return (
                    <div key={s.id} className={cn('timeline-item', i > 0 && 'muted-dot')}>
                      <div className="flex-between wrap gap-8">
                        <div>
                          <div className="li-title">{pl?.name || 'Plan'} · {formatMoney(s.pricePaid, db.settings.currencySymbol)}</div>
                          <div className="li-sub">{formatDate(s.startDate)} → {formatDate(s.endDate)} ({daysBetween(s.startDate, s.endDate)} days)</div>
                          {s.freezeReason && <div className="li-sub">❄ Frozen: {s.freezeReason} ({s.freezeStart} → {s.freezeEnd})</div>}
                          {s.renewedFromId && <div className="li-sub">Renewed from a previous membership</div>}
                        </div>
                        <Badge variant={s.id === member.currentSubscriptionId ? 'green' : s.status === 'frozen' ? 'info' : 'danger'}>
                          {s.id === member.currentSubscriptionId ? 'Current' : s.status}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
                {subs.length === 0 && <EmptyState title="No memberships yet" />}
              </div>
            </Section>
          </div>

          <div className="flex-col gap-16">
            <Section title="Assigned trainer">
              {trainer ? (
                <div className="flex gap-12">
                  <Avatar name={trainer.name} color={trainer.avatarColor} size="lg" />
                  <div>
                    <div className="li-title">{trainer.name}</div>
                    <div className="li-sub">{trainer.specializations.join(' · ')}</div>
                    <div className="li-sub">{trainer.phone}</div>
                    <Button size="sm" variant="ghost" className="mt-8" onClick={() => navigate('/trainers')}>View trainer</Button>
                  </div>
                </div>
              ) : (
                <EmptyState title="No trainer assigned" message="Assign a trainer from the member edit form." />
              )}
            </Section>

            <Section title="Membership details">
              {sub && plan ? (
                <div className="flex-col gap-12">
                  <div className="flex-between"><span className="text-sm text-muted">Plan</span><strong>{plan.name}</strong></div>
                  <div className="flex-between"><span className="text-sm text-muted">Price paid</span><strong>{formatMoney(sub.pricePaid, db.settings.currencySymbol)}</strong></div>
                  <div className="flex-between"><span className="text-sm text-muted">Started</span><strong>{formatDate(sub.startDate)}</strong></div>
                  <div className="flex-between"><span className="text-sm text-muted">Expires</span><strong>{formatDate(sub.endDate)}</strong></div>
                  <div className="flex-between"><span className="text-sm text-muted">Status</span>{statusBadge}</div>
                  {plan.sessionLimit != null && (
                    <div className="flex-between"><span className="text-sm text-muted">PT sessions included</span><strong>{plan.sessionLimit}</strong></div>
                  )}
                  <div>
                    <div className="text-sm text-muted mb-4">Included services</div>
                    <div className="flex gap-6 wrap">
                      {plan.services.map((s) => <Badge key={s} variant="green">{s}</Badge>)}
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState title="No active membership" action={can('members:write') ? <Button size="sm" onClick={() => setRenewOpen(true)}>Sell membership</Button> : undefined} />
              )}
            </Section>

            <Section title="Workout plan">
              {assignedPlans.length ? assignedPlans.map((p: WorkoutPlan) => (
                <div key={p.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => navigate('/workouts')}>
                  <div className="grow">
                    <div className="li-title">{p.name}</div>
                    <div className="li-sub">{p.difficulty} · {p.daysPerWeek}×/week · {p.exercises.length} exercises</div>
                  </div>
                  <Badge variant="green">{p.goal}</Badge>
                </div>
              )) : <EmptyState title="No workout plan" message="Assign one from Workout Plans." />}
            </Section>
          </div>
        </div>
      )}

      {tab === 'payments' && (
        <div className="page-enter flex-col gap-16">
          <div className="flex-between wrap gap-12">
            <div className="flex gap-8 wrap">
              <Badge variant={balance > 0 ? 'warn' : 'green'}>{balance > 0 ? `${formatMoney(balance, db.settings.currencySymbol)} outstanding` : 'All settled'}</Badge>
              <Badge variant="outline">{payments.filter((p) => p.status === 'paid').length} payments recorded</Badge>
            </div>
            {can('finance:write') && <Button icon={<Plus size={15} />} onClick={() => setPayOpen(true)}>Record Payment</Button>}
          </div>

          <Card flush>
            {payments.length === 0 ? (
              <EmptyState title="No payments yet" message="Record the first payment for this member." />
            ) : (
              <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                <table className="table">
                  <thead>
                    <tr><th>Date</th><th>Amount</th><th>Method</th><th>Reference</th><th>Status</th><th>Recorded by</th></tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td>{formatDate(p.date)}</td>
                        <td className="cell-main tabular">{formatMoney(p.amount, db.settings.currencySymbol)}</td>
                        <td style={{ textTransform: 'capitalize' }}>{p.method.replace('_', ' ')}</td>
                        <td className="mono text-sm">{p.reference || '—'}</td>
                        <td><Badge variant={statusVariant(p.status)}>{p.status}</Badge></td>
                        <td className="text-sm">{p.recordedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Invoices" sub="Generated when a membership is sold — payment is tracked separately" />
            <div className="card-body" style={{ paddingTop: 8, paddingBottom: 8 }}>
              {invoices.length === 0 && <EmptyState title="No invoices" />}
              {invoices.map((inv) => (
                <div key={inv.id} className="list-item">
                  <div className="grow">
                    <div className="li-title mono">{inv.invoiceNumber}</div>
                    <div className="li-sub">Issued {formatDate(inv.issuedAt)} · due {formatDate(inv.dueAt)}</div>
                  </div>
                  <div className="right">
                    <div className="li-title tabular">{formatMoney(inv.total, db.settings.currencySymbol)}</div>
                    <div className="text-xs text-muted">paid {formatMoney(inv.amountPaid, db.settings.currencySymbol)}</div>
                  </div>
                  <Badge variant={inv.status === 'paid' ? 'green' : invoiceBalance(inv) > 0 && inv.dueAt < today ? 'danger' : 'warn'}>
                    {inv.status === 'paid' ? 'Paid' : invoiceBalance(inv) > 0 && inv.dueAt < today ? 'Overdue' : inv.status}
                  </Badge>
                  <IconButton title="Print invoice" onClick={() => window.print()}><Printer size={14} /></IconButton>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="page-enter flex-col gap-16">
          <div className="grid grid-kpi">
            <Card className="kpi"><div className="kpi-label">Total visits</div><div className="kpi-value">{visits.length}</div></Card>
            <Card className="kpi"><div className="kpi-label">This month</div><div className="kpi-value">{thisMonthVisits}</div></Card>
            <Card className="kpi"><div className="kpi-label">Average duration</div><div className="kpi-value" style={{ fontSize: 22 }}>{formatDuration(avgDuration)}</div></Card>
            <Card className="kpi"><div className="kpi-label">Last visit</div><div className="kpi-value" style={{ fontSize: 17 }}>{visits[0] ? formatDate(businessDateOf(visits[0].checkInAt)) : '—'}</div></Card>
          </div>

          <Card flush>
            <CardHeader title="Visit history" sub="Most recent first" />
            {visits.length === 0 ? (
              <EmptyState title="No visits recorded" message="Check-ins from the attendance station appear here." />
            ) : (
              <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                <table className="table">
                  <thead>
                    <tr><th>Date</th><th>Check-in</th><th>Check-out</th><th>Duration</th><th>Method</th></tr>
                  </thead>
                  <tbody>
                    {visits.slice(0, 40).map((v) => (
                      <tr key={v.id}>
                        <td>{formatDate(businessDateOf(v.checkInAt), 'medium')}</td>
                        {/* FC5 / F-A3-003 — date AND time both from the business time zone so a row always pairs one zone. */}
                        <td className="mono text-sm">{businessTimeOf(v.checkInAt)}</td>
                        <td className="mono text-sm">{v.checkOutAt ? businessTimeOf(v.checkOutAt) : <Badge variant="green">In gym</Badge>}</td>
                        <td>{v.durationMin ? formatDuration(v.durationMin) : '—'}</td>
                        <td style={{ textTransform: 'capitalize' }}>{v.method}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'workouts' && (
        <div className="page-enter flex-col gap-16">
          <div className="flex-between wrap gap-12">
            <div>
              <div className="section-title">Assigned programs</div>
            </div>
            {can('workouts:write') && <Button icon={<Plus size={15} />} onClick={() => setLogOpen(true)}>Log Workout</Button>}
          </div>

          <div className="grid grid-3">
            {assignedPlans.map((p) => (
              <Card key={p.id} hover>
                <div className="card-pad">
                  <div className="flex-between">
                    <Badge variant="green">{p.goal}</Badge>
                    <span className="text-xs text-muted">{p.difficulty}</span>
                  </div>
                  <h4 className="mt-8" style={{ fontSize: 15 }}>{p.name}</h4>
                  <p className="text-sm text-muted mt-4">{p.description}</p>
                  <div className="flex gap-12 mt-12 text-sm">
                    <span>{p.daysPerWeek} days/wk</span>
                    <span>·</span>
                    <span>{p.durationWeeks} weeks</span>
                    <span>·</span>
                    <span>{p.exercises.length} exercises</span>
                  </div>
                </div>
              </Card>
            ))}
            {assignedPlans.length === 0 && (
              <div style={{ gridColumn: '1 / -1' }}>
                <Card><EmptyState title="No workout plan assigned" message="Assign a program from the Workout Plans module." action={<Button variant="secondary" onClick={() => navigate('/workouts')}>Open Workout Plans</Button>} /></Card>
              </div>
            )}
          </div>

          <Card flush>
            <CardHeader title="Workout log" sub="Sessions recorded by the member or their trainer" />
            {sessions.length === 0 ? (
              <EmptyState title="No workouts logged yet" />
            ) : (
              <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                <table className="table">
                  <thead><tr><th>Date</th><th>Session</th><th>Exercises completed</th><th>Notes</th></tr></thead>
                  <tbody>
                    {sessions.slice(0, 25).map((s) => (
                      <tr key={s.id}>
                        <td>{formatDate(s.date)}</td>
                        <td className="cell-main">{s.title}</td>
                        <td>{s.entries.filter((e) => e.completed).length}/{s.entries.length}</td>
                        <td className="text-sm text-muted">{s.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'progress' && (
        <div className="page-enter flex-col gap-16">
          <div className="flex-between wrap gap-12">
            <div className="flex gap-8 wrap">
              {latest && <Badge variant="green">{latest.weightKg} kg</Badge>}
              {latestBmi && <Badge variant="info">BMI {latestBmi}</Badge>}
              {latest?.bodyFatPct != null && <Badge variant="violet">{latest.bodyFatPct}% body fat</Badge>}
              {first && latest && latest.weightKg !== first.weightKg && (
                <Badge variant={latest.weightKg < first.weightKg ? 'green' : 'warn'}>
                  {(latest.weightKg - first.weightKg > 0 ? '+' : '')}{(latest.weightKg - first.weightKg).toFixed(1)} kg since start
                </Badge>
              )}
            </div>
            {can('members:write') && <Button icon={<Plus size={15} />} onClick={() => setMeasureOpen(true)}>Add Measurement</Button>}
          </div>

          {metrics.length === 0 ? (
            <Card><EmptyState icon={<Weight />} title="No measurements yet" message="Track weight, body fat and measurements over time." action={<Button onClick={() => setMeasureOpen(true)}>Add first measurement</Button>} /></Card>
          ) : (
            <>
              <div className="grid grid-2">
                <Card className="chart-card">
                  <CardHeader title="Body weight" sub="Kilograms over time" />
                  <div className="card-body" style={{ height: 240 }}>
                    <AreaChartView data={weightData} xKey="date" series={[{ key: 'weight', name: 'Weight (kg)', color: '#22A447' }]} height={195} />
                  </div>
                </Card>
                <Card className="chart-card">
                  <CardHeader title="Body fat %" sub="Trend across checkpoints" />
                  <div className="card-body" style={{ height: 240 }}>
                    <AreaChartView data={weightData} xKey="date" series={[{ key: 'fat', name: 'Body fat %', color: '#6B4FBB' }]} height={195} />
                  </div>
                </Card>
              </div>

              <Card flush>
                <CardHeader title="Measurement history" />
                <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="table">
                    <thead>
                      <tr><th>Date</th><th>Weight</th><th>BMI</th><th>Body fat</th><th>Muscle mass</th><th>Chest</th><th>Waist</th><th>Hips</th></tr>
                    </thead>
                    <tbody>
                      {[...metrics].reverse().map((m) => (
                        <tr key={m.id}>
                          <td>{formatDate(m.date)}</td>
                          <td className="cell-main">{m.weightKg} kg</td>
                          <td>{bmi(m.weightKg, m.heightCm || 0) || '—'}</td>
                          <td>{m.bodyFatPct != null ? `${m.bodyFatPct}%` : '—'}</td>
                          <td>{m.muscleMassKg != null ? `${m.muscleMassKg} kg` : '—'}</td>
                          <td>{m.chestCm != null ? `${m.chestCm} cm` : '—'}</td>
                          <td>{m.waistCm != null ? `${m.waistCm} cm` : '—'}</td>
                          <td>{m.hipsCm != null ? `${m.hipsCm} cm` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ---------- modals ---------- */}
      <MemberForm open={editOpen} onClose={() => setEditOpen(false)} member={member} />
      <PaymentForm open={payOpen} onClose={() => setPayOpen(false)} presetMemberId={member.id} />
      <RenewModal open={renewOpen} onClose={() => setRenewOpen(false)} memberId={member.id} />
      <FreezeModal open={freezeOpen} onClose={() => setFreezeOpen(false)} memberName={fullName} onSubmit={handleFreeze} />
      <LogWorkoutModal open={logOpen} onClose={() => setLogOpen(false)} memberId={member.id} planId={assignedPlans[0]?.id || null} />
      <MeasurementModal open={measureOpen} onClose={() => setMeasureOpen(false)} memberId={member.id} preset={latest} />
    </>
  );
}

/* ---------- small dropdown used in hero ---------- */
function Dropdownish({ items }: { items: Array<{ label: string; icon: React.ReactNode; onClick: () => void; danger?: boolean }> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="dropdown">
      <button className="btn btn-secondary btn-icon" onClick={() => setOpen((o) => !o)} aria-label="More actions" title="More actions">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 55 }} onClick={() => setOpen(false)} />
          <div className="dropdown-menu" style={{ zIndex: 56 }}>
            {items.map((it) => (
              <button key={it.label} className={cn('dropdown-item', it.danger && 'danger')} onClick={() => { setOpen(false); it.onClick(); }}>
                {it.icon} {it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- renew modal ---------- */
function RenewModal({ open, onClose, memberId }: { open: boolean; onClose: () => void; memberId: string }) {
  const { db, mutate, toast } = useStore();
  const member = db.members.find((m) => m.id === memberId);
  const currentSub = db.subscriptions.find((s) => s.id === member?.currentSubscriptionId);
  const [planId, setPlanId] = useState('');
  const [start, setStart] = useState(todayISO());
  const [collect, setCollect] = useState<'full' | 'partial' | 'none'>('full');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'cash' | 'card' | 'bank_transfer' | 'jazzcash' | 'easypaisa'>('cash');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const def = db.plans.find((p) => !p.archived);
    setPlanId(currentSub?.planId || def?.id || '');
    setStart(currentSub && currentSub.endDate >= todayISO() ? addDays(currentSub.endDate, 1) : todayISO());
    setCollect('full');
    setAmount('');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const plan = db.plans.find((p) => p.id === planId);
  useEffect(() => { if (open && plan && collect === 'full') setAmount(String(plan.price)); }, [open, plan?.id, collect]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!member) return null;
  const fullName = `${member.firstName} ${member.lastName}`;

  const submit = () => {
    if (!plan) { toast('error', 'Select a plan'); return; }
    const amt = collect === 'none' ? 0 : collect === 'full' && amount === String(plan.price) ? plan.price : parseMoneyInput(amount, db.settings.currency);
    if (amt === null || amt < 0 || moneyCompare(amt, plan.price) > 0) {
      toast('error', 'Invalid renewal amount', 'Enter a valid currency amount no greater than the invoice total or 1,000,000,000,000.');
      return;
    }
    setSaving(true);
    setTimeout(() => {
      const newSubId = uid('sub');
      const invId = uid('inv');
      const okRenew = mutate((d) => {
        const prev = d.subscriptions.find((s) => s.id === member.currentSubscriptionId);
        if (prev && prev.status === 'active') prev.status = 'expired';
        const sub = {
          id: newSubId, memberId: member.id, planId: plan.id, startDate: start,
          endDate: addDays(start, plan.durationDays), pricePaid: plan.price,
          status: 'active' as const, createdAt: todayISO(),
          renewedFromId: prev?.id,
        };
        d.subscriptions.push(sub);
        const m = d.members.find((x) => x.id === member.id);
        if (m) { m.currentSubscriptionId = newSubId; m.status = 'active'; }
        const invNum = 1000 + d.invoices.length + 1;
        d.invoices.unshift({
          id: invId, invoiceNumber: `${d.settings.invoicePrefix}-${invNum}`,
          memberId: member.id, subscriptionId: newSubId,
          items: [{ label: `${plan.name} renewal (${plan.durationDays} days)`, amount: plan.price }],
          subtotal: plan.price, discount: 0, total: plan.price,
          amountPaid: 0, status: 'issued', issuedAt: todayISO(),
          dueAt: addDays(todayISO(), 7), notes: '',
        });
        if (collect !== 'none' && amt > 0) {
          d.payments.unshift({
            id: uid('pay'), memberId: member.id, subscriptionId: newSubId, invoiceId: invId,
            amount: amt, date: todayISO(), method,
            reference: method === 'cash' ? `CASH-${Math.floor(1000 + Math.random() * 9000)}` : '',
            status: 'paid', notes: 'Collected at renewal', recordedBy: 'demo', createdAt: new Date().toISOString(), audit: [],
          });
          const inv = d.invoices.find((x) => x.id === invId)!;
          inv.amountPaid = amt;
          inv.status = amt >= plan.price ? 'paid' : 'partial';
        }
      }, { action: 'Renewed membership', target: `${fullName} → ${plan.name}`, route: `/members/${member.id}` });
      setSaving(false);
      // F-A2-006: failed write → keep the renewal dialog open with input intact.
      if (!okRenew) return;
      onClose();
      toast('success', 'Membership renewed', `${plan.name} · valid until ${addDays(start, plan.durationDays)}`);
    }, 240);
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={`Renew ${fullName}'s membership`}
      sub="The previous membership is preserved in history"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>Complete Renewal</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Membership plan" required className="span-2">
          <Select value={planId} onChange={(e) => setPlanId(e.target.value)}>
            {db.plans.filter((p) => !p.archived).map((p) => (
              <option key={p.id} value={p.id}>{p.name} — {db.settings.currencySymbol}{p.price.toLocaleString()} / {p.durationDays}d</option>
            ))}
          </Select>
        </Field>
        <Field label="New start date">
          <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="New expiry" hint={plan ? `+${plan.durationDays} days` : undefined}>
          <Input value={plan ? addDays(start, plan.durationDays) : ''} disabled />
        </Field>
        <Field label="Collect payment" className="span-2">
          <div className="flex gap-8 wrap">
            {(['full', 'partial', 'none'] as const).map((c) => (
              <button
                key={c}
                className="chip"
                style={collect === c ? { background: 'var(--green-500)', color: '#fff', borderColor: 'var(--green-500)' } : undefined}
                onClick={() => setCollect(c)}
              >
                {c === 'full' ? 'Full amount' : c === 'partial' ? 'Partial' : 'Invoice only'}
              </button>
            ))}
          </div>
        </Field>
        {collect !== 'none' && (
          <>
            <Field label="Amount collected">
              <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Method">
              <Select value={method} onChange={(e) => setMethod(e.target.value as any)}>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="jazzcash">JazzCash</option>
                <option value="easypaisa">Easypaisa</option>
              </Select>
            </Field>
          </>
        )}
        <div className="span-2 alert alert-info">
          <CheckCircle2 />
          <span>An invoice is always generated. Revenue is only counted when a payment is actually recorded.</span>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- freeze modal ---------- */
function FreezeModal({ open, onClose, memberName, onSubmit }: { open: boolean; onClose: () => void; memberName: string; onSubmit: (s: string, e: string, r: string) => void }) {
  const [start, setStart] = useState(todayISO());
  const [end, setEnd] = useState(addDays(todayISO(), 14));
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => { if (open) { setStart(todayISO()); setEnd(addDays(todayISO(), 14)); setReason(''); setErr(''); } }, [open]);

  const submit = () => {
    if (!reason.trim()) { setErr('A reason is required for the audit trail.'); return; }
    if (end <= start) { setErr('End date must be after the start date.'); return; }
    onSubmit(start, end, reason.trim());
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={`Freeze ${memberName}'s membership`}
      sub="Frozen members cannot check in until unfrozen"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Freeze Membership</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Freeze from" required><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Freeze until" required><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        <Field label="Reason" required error={err} className="span-2">
          <Select value={reason} invalid={!!err && !reason} onChange={(e) => { setReason(e.target.value); setErr(''); }}>
            <option value="">Select a reason…</option>
            {['Travel', 'Medical leave', 'Injury rehabilitation', 'Exams', 'Other'].map((r) => <option key={r}>{r}</option>)}
          </Select>
        </Field>
        <div className="span-2 alert alert-warn">
          <Snowflake />
          <span>On unfreeze, the expiry date is extended by the number of days frozen so members never lose paid time.</span>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- log workout modal ---------- */
function LogWorkoutModal({ open, onClose, memberId, planId }: { open: boolean; onClose: () => void; memberId: string; planId: string | null }) {
  const { db, mutate, toast } = useStore();
  const [selectedPlan, setSelectedPlan] = useState<string>(planId || '');
  const [title, setTitle] = useState('');
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    const p = db.workoutPlans.find((x) => x.id === planId) || db.workoutPlans.find((x) => x.assignedMemberIds.includes(memberId));
    setSelectedPlan(p?.id || '');
    setTitle(p?.name || 'Free session');
    setDone({}); setNotes('');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const plan = db.workoutPlans.find((p) => p.id === selectedPlan);

  const submit = () => {
    if (!title.trim()) { toast('error', 'Title required'); return; }
    const __okW2 = mutate((d) => {
      d.workoutSessions.unshift({
        id: uid('wks'), memberId, planId: plan?.id || null, date: todayISO(),
        title: title.trim(),
        entries: (plan?.exercises || []).map((pe) => ({
          exerciseId: pe.exerciseId, sets: pe.sets, reps: pe.reps,
          weightKg: null, durationMin: null, completed: !!done[pe.exerciseId], notes: '',
        })),
        notes, createdAt: new Date().toISOString(),
      });
    }, { action: 'Logged workout', target: title, route: '/workouts' });
    if (__okW2) toast('success', 'Workout logged');
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title="Log a workout"
      sub="Record a training session against an assigned program"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Save Workout</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Workout plan" className="span-2">
          <Select value={selectedPlan} onChange={(e) => { setSelectedPlan(e.target.value); setTitle(db.workoutPlans.find((p) => p.id === e.target.value)?.name || 'Free session'); }}>
            <option value="">No plan (free session)</option>
            {db.workoutPlans.filter((p) => p.assignedMemberIds.includes(memberId) || !p.archived).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Session title" required className="span-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Push day" />
        </Field>
        {plan && plan.exercises.length > 0 && (
          <div className="span-2">
            <div className="section-title mb-8">Exercises</div>
            {plan.exercises.map((pe) => {
              const ex = db.exercises.find((e) => e.id === pe.exerciseId);
              return (
                <label key={pe.exerciseId} className="list-item" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={!!done[pe.exerciseId]}
                    onChange={(e) => setDone((d) => ({ ...d, [pe.exerciseId]: e.target.checked }))}
                    style={{ accentColor: 'var(--green-500)' }}
                  />
                  <div className="grow">
                    <div className="li-title">{ex?.name || 'Exercise'}</div>
                    <div className="li-sub">{pe.sets} × {pe.reps} · rest {pe.restSec}s</div>
                  </div>
                </label>
              );
            })}
          </div>
        )}
        <Field label="Notes" className="span-2">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did it feel?" style={{ minHeight: 64 }} />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------- measurement modal ---------- */
function MeasurementModal({ open, onClose, memberId, preset }: { open: boolean; onClose: () => void; memberId: string; preset?: BodyMetric }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState<any>({});
  useEffect(() => {
    if (!open) return;
    setForm({
      date: todayISO(), weightKg: preset?.weightKg ?? '', heightCm: preset?.heightCm ?? '',
      bodyFatPct: preset?.bodyFatPct ?? '', muscleMassKg: preset?.muscleMassKg ?? '',
      chestCm: preset?.chestCm ?? '', waistCm: preset?.waistCm ?? '', hipsCm: preset?.hipsCm ?? '', notes: '',
    });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const submit = () => {
    if (!form.weightKg || Number(form.weightKg) <= 0) { toast('error', 'Weight is required'); return; }
    const __okW3 = mutate((d) => {
      const rec: BodyMetric = {
        id: uid('bmt'), memberId, date: form.date,
        weightKg: Number(form.weightKg),
        heightCm: form.heightCm ? Number(form.heightCm) : null,
        bodyFatPct: form.bodyFatPct !== '' ? Number(form.bodyFatPct) : null,
        muscleMassKg: form.muscleMassKg !== '' ? Number(form.muscleMassKg) : null,
        chestCm: form.chestCm !== '' ? Number(form.chestCm) : null,
        waistCm: form.waistCm !== '' ? Number(form.waistCm) : null,
        hipsCm: form.hipsCm !== '' ? Number(form.hipsCm) : null,
        notes: form.notes || '',
      };
      d.bodyMetrics.push(rec);
    }, { action: 'Added body measurement', target: `${form.weightKg} kg`, route: `/members/${memberId}` });
    if (__okW3) toast('success', 'Measurement saved');
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title="Add measurement"
      sub="Body composition checkpoint"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Save Measurement</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Date" required><Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Weight (kg)" required><Input type="number" step="0.1" value={form.weightKg} onChange={(e) => set('weightKg', e.target.value)} /></Field>
        <Field label="Height (cm)"><Input type="number" value={form.heightCm} onChange={(e) => set('heightCm', e.target.value)} /></Field>
        <Field label="Body fat %"><Input type="number" step="0.1" value={form.bodyFatPct} onChange={(e) => set('bodyFatPct', e.target.value)} /></Field>
        <Field label="Muscle mass (kg)"><Input type="number" step="0.1" value={form.muscleMassKg} onChange={(e) => set('muscleMassKg', e.target.value)} /></Field>
        <Field label="Chest (cm)"><Input type="number" value={form.chestCm} onChange={(e) => set('chestCm', e.target.value)} /></Field>
        <Field label="Waist (cm)"><Input type="number" value={form.waistCm} onChange={(e) => set('waistCm', e.target.value)} /></Field>
        <Field label="Hips (cm)"><Input type="number" value={form.hipsCm} onChange={(e) => set('hipsCm', e.target.value)} /></Field>
        <Field label="Notes" className="span-2"><Input value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Optional context" /></Field>
      </div>
    </Modal>
  );
}
