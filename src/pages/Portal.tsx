import { moneyAdd, moneySubtract, formatMoneyExact } from '../lib/money';
// MODULE 13 — Member Portal (separate, mobile-first member experience)
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  LogOut, Home, CreditCard, CalendarCheck, Dumbbell, Ruler, CalendarDays,
  ChevronRight, CheckCircle2, XCircle, Plus, Clock, User, Activity, Bell,
} from 'lucide-react';
import { useStore } from '../store/store';
import { Button, Badge, Avatar, Modal, Field, Input, Select, Textarea, EmptyState, ToastStack, ConfirmDialog } from '../components/ui';
import { AreaChartView } from '../components/charts';
import { memberAccessState, invoiceBalance, canBook, bmi } from '../lib/business';
import { addDays, businessDateOf, businessTimeOf, cn, daysBetween, formatDate, formatDuration, formatTime12, todayISO, uid } from '../lib/utils';
import type { BodyMetric, Member } from '../data/types';

type SectionId = 'home' | 'membership' | 'payments' | 'attendance' | 'workouts' | 'progress' | 'classes' | 'training';

const NAV: Array<{ id: SectionId; label: string; icon: React.ReactNode }> = [
  { id: 'home', label: 'Home', icon: <Home size={16} /> },
  { id: 'membership', label: 'Membership', icon: <CreditCard size={16} /> },
  { id: 'classes', label: 'Classes', icon: <CalendarDays size={16} /> },
  { id: 'training', label: 'Training', icon: <CalendarCheck size={16} /> },
  { id: 'workouts', label: 'Workouts', icon: <Dumbbell size={16} /> },
  { id: 'progress', label: 'Progress', icon: <Ruler size={16} /> },
  { id: 'attendance', label: 'Attendance', icon: <Activity size={16} /> },
  { id: 'payments', label: 'Payments', icon: <CreditCard size={16} /> },
];

export default function PortalPage() {
  const { db, role, setRole, currentMemberId, setCurrentMemberId, toast } = useStore();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [section, setSection] = useState<SectionId>('home');

  // ?as=<memberId> selects the demo member (deep link). F-A2-004 rules:
  //  · no selection yet → a valid id selects and signs in (deep link works);
  //  · a selection already exists → the URL can never SWITCH or override it
  //    (a member must not reach another member's data by editing the URL);
  //  · invalid/stale ids are stripped; with nothing selected the safe fallback
  //    is the login screen.
  useEffect(() => {
    const as = params.get('as');
    if (!as) return;
    const valid = db.members.some((m) => m.id === as);
    if (valid && !currentMemberId) {
      setCurrentMemberId(as);
      setRole('member');
    }
    params.delete('as');
    setParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const member = db.members.find((m) => m.id === currentMemberId) || null;

  // F-A2-001: leaving the portal must restore the Owner demo role BEFORE navigating —
  // otherwise AdminShell (role === 'member' → /portal) bounces the user back in a loop.
  // setRole persists to sessionStorage (ROLE_STORAGE_KEY), so the role survives the
  // navigation and any subsequent refresh. Shared by every portal exit path.
  const exitToAdmin = () => {
    setCurrentMemberId(null);
    setRole('owner');
    navigate('/overview');
  };

  if (!db.settings.memberPortalEnabled) {
    return (
      <div className="portal-login">
        <div className="portal-login-card center">
          <h2 style={{ color: '#fff' }}>Member Portal disabled</h2>
          <p className="portal-muted mt-8">An administrator has turned the portal off in Settings.</p>
          <Button className="mt-16" onClick={exitToAdmin}>Back to admin</Button>
        </div>
      </div>
    );
  }

  if (!member) {
    return <PortalLogin onPick={(m) => { setCurrentMemberId(m.id); setRole('member'); }} onExit={exitToAdmin} />;
  }

  const exit = exitToAdmin;

  return (
    <div className="portal">
      <header className="portal-top no-print">
        <div className="brand-logo" style={{ width: 32, height: 32 }}>
          <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18"><rect x="1.5" y="8" width="3.4" height="8" rx="1.2" /><rect x="19.1" y="8" width="3.4" height="8" rx="1.2" /><rect x="5.6" y="5.4" width="3" height="13.2" rx="1.2" /><rect x="15.4" y="5.4" width="3" height="13.2" rx="1.2" /><rect x="8.6" y="9.7" width="6.8" height="4.6" rx="1.4" /></svg>
        </div>
        <div>
          <div className="brand-title" style={{ color: '#fff' }}>{db.settings.gymName}</div>
          <div style={{ fontSize: 10, color: '#7E968A', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Member Portal</div>
        </div>
        <nav className="portal-nav">
          {NAV.map((n) => (
            <button key={n.id} className={section === n.id ? 'active' : ''} onClick={() => setSection(n.id)}>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="grow" />
        <div className="flex gap-8">
          <Avatar name={`${member.firstName} ${member.lastName}`} color={member.avatarColor} size="sm" ring />
          <button className="btn btn-ghost btn-sm" style={{ color: '#9DBBAA' }} onClick={exit} title="Exit portal (demo)">
            <LogOut size={14} /> Exit
          </button>
        </div>
      </header>

      <main className="portal-body" key={section}>
        <div className="route-fade">
          {section === 'home' && <PortalHome member={member} go={setSection} />}
          {section === 'membership' && <PortalMembership member={member} />}
          {section === 'payments' && <PortalPayments member={member} />}
          {section === 'attendance' && <PortalAttendance member={member} />}
          {section === 'workouts' && <PortalWorkouts member={member} />}
          {section === 'progress' && <PortalProgress member={member} />}
          {section === 'classes' && <PortalClasses member={member} />}
          {section === 'training' && <PortalTraining member={member} />}
        </div>
      </main>

      {/* mobile section switcher */}
      <nav className="bottom-nav no-print" style={{ background: '#0F1D15', borderColor: 'rgba(255,255,255,0.1)' }}>
        {NAV.slice(0, 5).map((n) => (
          <button
            key={n.id}
            onClick={() => setSection(n.id)}
            style={{
              flex: 1, background: 'none', border: 'none', cursor: 'pointer', padding: '6px 2px',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, fontSize: 10,
              fontWeight: 650, color: section === n.id ? '#4FC273' : '#7E968A', borderRadius: 8,
            }}
          >
            {n.icon} {n.label}
          </button>
        ))}
      </nav>

      <ToastStack />
      <ConfirmDialog />
      {void toast}
    </div>
  );
}

/* ---------- login / member picker ---------- */
function PortalLogin({ onPick, onExit }: { onPick: (m: Member) => void; onExit: () => void }) {
  const { db } = useStore();
  const [q, setQ] = useState('');
  const list = db.members
    .filter((m) => m.portalAccess)
    .filter((m) => !q || `${m.firstName} ${m.lastName}`.toLowerCase().includes(q.toLowerCase()) || m.memberId.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 12);

  return (
    <div className="portal-login">
      <div className="portal-login-card">
        <div className="flex gap-10" style={{ alignItems: 'center' }}>
          <div className="brand-logo" style={{ width: 42, height: 42 }}>
            <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22"><rect x="1.5" y="8" width="3.4" height="8" rx="1.2" /><rect x="19.1" y="8" width="3.4" height="8" rx="1.2" /><rect x="5.6" y="5.4" width="3" height="13.2" rx="1.2" /><rect x="15.4" y="5.4" width="3" height="13.2" rx="1.2" /><rect x="8.6" y="9.7" width="6.8" height="4.6" rx="1.4" /></svg>
          </div>
          <div>
            <h2 style={{ color: '#fff', fontSize: 19 }}>Member Portal</h2>
            <div className="portal-muted" style={{ fontSize: 12.5 }}>{db.settings.gymName}</div>
          </div>
        </div>

        <p className="portal-muted mt-16" style={{ fontSize: 13, lineHeight: 1.6 }}>
          Demo sign-in: pick any member profile to explore the customer experience.
          Production replaces this with secure phone/email authentication.
        </p>

        <div className="mt-16">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your name or member ID…" aria-label="Search your name or member ID" />
        </div>

        <div className="mt-12 flex-col gap-8" style={{ maxHeight: 320, overflowY: 'auto' }}>
          {list.map((m) => (
            <button
              key={m.id}
              onClick={() => onPick(m)}
              className="member-result"
              style={{ width: '100%', background: '#0C1811', borderColor: 'rgba(255,255,255,0.12)' }}
            >
              <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />
              <div className="grow" style={{ textAlign: 'left' }}>
                <div className="li-title" style={{ color: '#E7F2EB' }}>{m.firstName} {m.lastName}</div>
                <div className="li-sub">{m.memberId}</div>
              </div>
              <ChevronRight size={16} color="#7E968A" />
            </button>
          ))}
          {list.length === 0 && <div className="portal-muted center" style={{ padding: 16 }}>No member matches that search.</div>}
        </div>

        <Button variant="ghost" block className="mt-16" style={{ color: '#9DBBAA' }} onClick={onExit}>
          Back to admin dashboard
        </Button>
      </div>
    </div>
  );
}

/* ---------- shared helpers ---------- */
function PortalCard({ title, action, children }: { title?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="portal-card">
      {(title || action) && (
        <div className="flex-between mb-12">
          {title && <h3>{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

function useMemberData(memberId: string) {
  const { db } = useStore();
  const today = todayISO();
  const member = db.members.find((m) => m.id === memberId)!;
  const sub = db.subscriptions.find((s) => s.id === member.currentSubscriptionId) || null;
  const plan = sub ? db.plans.find((p) => p.id === sub.planId) || null : null;
  const st = memberAccessState(member, db.subscriptions, today, db.settings.notifyExpiryDays);
  const payments = db.payments.filter((p) => p.memberId === memberId).sort((a, b) => (a.date < b.date ? 1 : -1));
  const invoices = db.invoices.filter((i) => i.memberId === memberId).sort((a, b) => (a.issuedAt < b.issuedAt ? 1 : -1));
  const visits = db.attendance.filter((a) => a.memberId === memberId).sort((a, b) => (a.checkInAt < b.checkInAt ? 1 : -1));
  const metrics = db.bodyMetrics.filter((m) => m.memberId === memberId).sort((a, b) => a.date.localeCompare(b.date));
  const plans = db.workoutPlans.filter((p) => p.assignedMemberIds.includes(memberId));
  const logs = db.workoutSessions.filter((w) => w.memberId === memberId).sort((a, b) => (a.date < b.date ? 1 : -1));
  const bookings = db.bookings.filter((b) => b.memberId === memberId && b.status !== 'cancelled');
  const appointments = db.ptAppointments.filter((p) => p.memberId === memberId).sort((a, b) => (a.date + a.start < b.date + b.start ? -1 : 1));
  const balance = invoices.filter((i) => i.status !== 'void').reduce((a, i) => moneyAdd(a, invoiceBalance(i)), 0);
  const trainer = db.trainers.find((t) => t.id === member.assignedTrainerId) || null;
  const thisMonthVisits = visits.filter((v) => businessDateOf(v.checkInAt).slice(0, 7) === today.slice(0, 7)).length;
  return { db, today, member, sub, plan, st, payments, invoices, visits, metrics, plans, logs, bookings, appointments, balance, trainer, thisMonthVisits };
}

/* ---------- home ---------- */
function PortalHome({ member, go }: { member: Member; go: (s: SectionId) => void }) {
  const d = useMemberData(member.id);
  const { db, today } = d;
  const fullName = `${member.firstName} ${member.lastName}`;

  const nextClasses = db.classSessions
    .filter((c) => c.date >= today && !c.archived && c.status === 'scheduled')
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .slice(0, 3);

  const myUpcomingBookings = d.bookings
    .filter((b) => {
      const s = db.classSessions.find((c) => c.id === b.sessionId);
      return s && s.date >= today && b.status === 'booked';
    })
    .slice(0, 4);

  const nextPT = d.appointments.find((p) => p.date >= today && p.status === 'scheduled');

  const expiryProgress = d.sub
    ? Math.max(0, Math.min(100, (d.st.daysLeft / Math.max(1, daysBetween(d.sub.startDate, d.sub.endDate))) * 100))
    : 0;

  return (
    <div className="flex-col gap-16">
      <div className="portal-hero anim-fade-up">
        <div className="flex gap-14 wrap" style={{ alignItems: 'center', position: 'relative', zIndex: 1 }}>
          <Avatar name={fullName} color={member.avatarColor} size="xl" ring />
          <div>
            <div className="portal-label">Welcome back</div>
            <h2>{fullName}</h2>
            <div className="portal-muted" style={{ fontSize: 13, marginTop: 4 }}>
              {member.memberId} · {d.plan ? d.plan.name : 'No active plan'}
            </div>
          </div>
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <Badge variant={d.st.state === 'active' ? 'green' : d.st.state === 'expiring' ? 'warn' : d.st.state === 'frozen' ? 'info' : 'danger'}>
              {d.st.state === 'expiring' ? `Expires in ${d.st.daysLeft} days` : d.st.state}
            </Badge>
            {d.sub && <div className="portal-muted" style={{ fontSize: 12.5, marginTop: 6 }}>until {formatDate(d.sub.endDate)}</div>}
          </div>
        </div>
        <div className="mt-16" style={{ position: 'relative', zIndex: 1 }}>
          <div className="flex-between portal-label mb-4">
            <span>Membership period</span>
            <span>{d.sub ? `${d.st.daysLeft} days left` : '—'}</span>
          </div>
          <div className="progress" style={{ background: 'rgba(255,255,255,0.12)' }}>
            <div className="progress-bar" style={{ width: `${expiryProgress}%` }} />
          </div>
        </div>
      </div>

      <div className="grid grid-kpi stagger" style={{ gap: 14 }}>
        <div className="portal-card">
          <div className="portal-label">Days remaining</div>
          <div className="portal-kpi">{d.st.state === 'expired' ? '—' : Math.max(0, d.st.daysLeft)}</div>
        </div>
        <div className="portal-card">
          <div className="portal-label">Balance due</div>
          <div className="portal-kpi" style={{ color: d.balance > 0 ? '#F2C57C' : '#7FE39E' }}>
            {formatMoneyPortal(d.balance, db.settings.currencySymbol)}
          </div>
        </div>
        <div className="portal-card">
          <div className="portal-label">Visits this month</div>
          <div className="portal-kpi">{d.thisMonthVisits}</div>
        </div>
        <div className="portal-card">
          <div className="portal-label">Total visits</div>
          <div className="portal-kpi">{d.visits.length}</div>
        </div>
      </div>

      <div className="grid grid-2" style={{ gap: 14 }}>
        <PortalCard title="Upcoming classes" action={<button className="btn btn-soft btn-sm" onClick={() => go('classes')}>Book <ChevronRight size={13} /></button>}>
          {myUpcomingBookings.length === 0 ? (
            <div className="portal-muted" style={{ fontSize: 13 }}>You have no upcoming bookings — grab a spot in Classes.</div>
          ) : myUpcomingBookings.map((b) => {
            const s = db.classSessions.find((c) => c.id === b.sessionId)!;
            const t = db.trainers.find((x) => x.id === s.trainerId);
            return (
              <div key={b.id} className="list-item">
                <div className="notif-ico payment"><CalendarDays size={15} /></div>
                <div className="grow">
                  <div className="li-title">{s.name}</div>
                  <div className="li-sub">{formatDate(s.date, 'medium')} · {formatTime12(s.start)} · {t?.name}</div>
                </div>
                <Badge variant="green">booked</Badge>
              </div>
            );
          })}
        </PortalCard>

        <PortalCard title="Next PT session">
          {nextPT ? (
            <div className="flex gap-12" style={{ alignItems: 'center' }}>
              <div className="notif-ico pt-upcoming"><Clock size={15} /></div>
              <div className="grow">
                <div className="li-title">{formatDate(nextPT.date, 'long')}</div>
                <div className="li-sub">{formatTime12(nextPT.start)}–{formatTime12(nextPT.end)} · {nextPT.sessionType} with {db.trainers.find((t) => t.id === nextPT.trainerId)?.name}</div>
              </div>
            </div>
          ) : (
            <div className="portal-muted" style={{ fontSize: 13 }}>
              No session scheduled.
              <button className="btn btn-soft btn-sm" style={{ marginLeft: 10 }} onClick={() => go('training')}>Request PT</button>
            </div>
          )}
        </PortalCard>
      </div>

      <div className="grid grid-2" style={{ gap: 14 }}>
        <PortalCard title="Your trainer">
          {d.trainer ? (
            <div className="flex gap-12" style={{ alignItems: 'center' }}>
              <Avatar name={d.trainer.name} color={d.trainer.avatarColor} size="lg" />
              <div>
                <div className="li-title">{d.trainer.name}</div>
                <div className="li-sub">{d.trainer.specializations.join(' · ')}</div>
                <div className="li-sub">{d.trainer.phone}</div>
              </div>
            </div>
          ) : (
            <div className="portal-muted" style={{ fontSize: 13 }}>No trainer assigned yet — ask the front desk!</div>
          )}
        </PortalCard>

        <PortalCard title="Today at the gym" action={<button className="btn btn-ghost btn-sm" style={{ color: '#9DBBAA' }} onClick={() => go('classes')}>All classes</button>}>
          {nextClasses.slice(0, 3).map((c) => {
            const taken = db.bookings.filter((b) => b.sessionId === c.id && b.status === 'booked').length;
            return (
              <div key={c.id} className="list-item">
                <div className="grow">
                  <div className="li-title">{c.name}</div>
                  <div className="li-sub">{c.date === today ? 'Today' : formatDate(c.date)} · {formatTime12(c.start)}</div>
                </div>
                <span className="seat-pill ok">{taken}/{c.capacity}</span>
              </div>
            );
          })}
          {nextClasses.length === 0 && <div className="portal-muted" style={{ fontSize: 13 }}>No upcoming classes scheduled.</div>}
        </PortalCard>
      </div>
    </div>
  );
}

function formatMoneyPortal(amount: number, sym: string) {
  return formatMoneyExact(amount, sym);
}

/* ---------- membership ---------- */
function PortalMembership({ member }: { member: Member }) {
  const d = useMemberData(member.id);
  const subs = d.db.subscriptions.filter((s) => s.memberId === member.id).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));

  return (
    <div className="flex-col gap-16">
      <div className="grid grid-2" style={{ gap: 14 }}>
        <PortalCard title="Current membership">
          {d.plan && d.sub ? (
            <div className="flex-col gap-10">
              <div className="flex-between"><span className="portal-muted">Plan</span><strong style={{ color: '#fff' }}>{d.plan.name}</strong></div>
              <div className="flex-between"><span className="portal-muted">Started</span><strong style={{ color: '#fff' }}>{formatDate(d.sub.startDate)}</strong></div>
              <div className="flex-between"><span className="portal-muted">Expires</span><strong style={{ color: '#fff' }}>{formatDate(d.sub.endDate)}</strong></div>
              <div className="flex-between"><span className="portal-muted">Days left</span><strong style={{ color: '#7FE39E' }}>{Math.max(0, d.st.daysLeft)}</strong></div>
              <div className="flex-between"><span className="portal-muted">Status</span><Badge variant={d.st.state === 'active' ? 'green' : 'warn'}>{d.st.state}</Badge></div>
              <div className="flex-between"><span className="portal-muted">Price paid</span><strong style={{ color: '#fff' }}>{formatMoneyPortal(d.sub.pricePaid, d.db.settings.currencySymbol)}</strong></div>
            </div>
          ) : <div className="portal-muted">No active membership.</div>}
        </PortalCard>

        <PortalCard title="What's included">
          <div className="flex gap-6 wrap">
            {d.plan ? d.plan.services.map((s) => <Badge key={s} variant="green">{s}</Badge>) : <span className="portal-muted">—</span>}
          </div>
          <div className="mt-16">
            <div className="portal-label mb-8">Access areas</div>
            <div className="flex gap-6 wrap">
              {d.plan ? d.plan.access.map((a) => <Badge key={a} variant="outline" style={{ background: 'rgba(255,255,255,0.07)', color: '#C6D8CD', borderColor: 'rgba(255,255,255,0.14)' }}>{a}</Badge>) : <span className="portal-muted">—</span>}
            </div>
          </div>
          {d.plan?.sessionLimit != null && (
            <div className="mt-16 portal-muted" style={{ fontSize: 13 }}>Includes {d.plan.sessionLimit} personal training sessions.</div>
          )}
        </PortalCard>
      </div>

      <PortalCard title="Renewal history">
        {subs.map((s) => {
          const plan = d.db.plans.find((p) => p.id === s.planId);
          return (
            <div key={s.id} className="list-item">
              <div className="grow">
                <div className="li-title">{plan?.name}</div>
                <div className="li-sub">{formatDate(s.startDate)} → {formatDate(s.endDate)}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="li-title">{formatMoneyPortal(s.pricePaid, d.db.settings.currencySymbol)}</div>
                <Badge variant={s.id === member.currentSubscriptionId ? 'green' : 'outline'}>
                  {s.id === member.currentSubscriptionId ? 'current' : 'completed'}
                </Badge>
              </div>
            </div>
          );
        })}
      </PortalCard>
    </div>
  );
}

/* ---------- payments ---------- */
function PortalPayments({ member }: { member: Member }) {
  const d = useMemberData(member.id);
  const sym = d.db.settings.currencySymbol;

  return (
    <div className="flex-col gap-16">
      <div className="grid grid-kpi" style={{ gap: 14 }}>
        <div className="portal-card">
          <div className="portal-label">Outstanding balance</div>
          <div className="portal-kpi" style={{ color: d.balance > 0 ? '#F2C57C' : '#7FE39E' }}>{formatMoneyPortal(d.balance, sym)}</div>
        </div>
        <div className="portal-card">
          <div className="portal-label">Total paid</div>
          <div className="portal-kpi">{formatMoneyPortal(d.payments.filter((p) => p.status === 'paid').reduce((a, p) => moneyAdd(a, p.amount), 0), sym)}</div>
        </div>
        <div className="portal-card">
          <div className="portal-label">Payments made</div>
          <div className="portal-kpi">{d.payments.filter((p) => p.status === 'paid').length}</div>
        </div>
        <div className="portal-card">
          <div className="portal-label">Invoices</div>
          <div className="portal-kpi">{d.invoices.length}</div>
        </div>
      </div>

      <PortalCard title="Invoices">
        {d.invoices.length === 0 ? <div className="portal-muted">No invoices yet.</div> : d.invoices.map((inv) => (
          <div key={inv.id} className="list-item">
            <div className="grow">
              <div className="li-title mono">{inv.invoiceNumber}</div>
              <div className="li-sub">Issued {formatDate(inv.issuedAt)} · due {formatDate(inv.dueAt)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="li-title">{formatMoneyPortal(inv.total, sym)}</div>
              <Badge variant={inv.amountPaid >= inv.total ? 'green' : 'warn'}>
                {inv.amountPaid >= inv.total ? 'paid' : `${formatMoneyPortal(moneySubtract(inv.total, inv.amountPaid), sym)} due`}
              </Badge>
            </div>
          </div>
        ))}
      </PortalCard>

      <PortalCard title="Payment history">
        {d.payments.length === 0 ? <div className="portal-muted">No payments recorded yet.</div> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead>
              <tbody>
                {d.payments.map((p) => (
                  <tr key={p.id}>
                    <td>{formatDate(p.date)}</td>
                    <td className="cell-main">{formatMoneyPortal(p.amount, sym)}</td>
                    <td style={{ textTransform: 'capitalize' }}>{p.method.replace('_', ' ')}</td>
                    <td><Badge variant={p.status === 'paid' ? 'green' : 'warn'}>{p.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PortalCard>
    </div>
  );
}

/* ---------- attendance ---------- */
function PortalAttendance({ member }: { member: Member }) {
  const d = useMemberData(member.id);
  // [today-29, today] inclusive — future-dated visits never count (F-A2-005).
  const last30 = d.visits.filter((v) => {
    const bd = businessDateOf(v.checkInAt);
    return bd >= addDays(d.today, -29) && bd <= d.today;
  }).length;

  return (
    <div className="flex-col gap-16">
      <div className="grid grid-kpi" style={{ gap: 14 }}>
        <div className="portal-card"><div className="portal-label">Total visits</div><div className="portal-kpi">{d.visits.length}</div></div>
        <div className="portal-card"><div className="portal-label">Last 30 days</div><div className="portal-kpi">{last30}</div></div>
        <div className="portal-card"><div className="portal-label">This month</div><div className="portal-kpi">{d.thisMonthVisits}</div></div>
        <div className="portal-card">
          <div className="portal-label">Avg. visit</div>
          <div className="portal-kpi">
            {d.visits.filter((v) => v.durationMin).length
              ? formatDuration(Math.round(d.visits.filter((v) => v.durationMin).reduce((a, v) => a + (v.durationMin || 0), 0) / d.visits.filter((v) => v.durationMin).length))
              : '—'}
          </div>
        </div>
      </div>

      <PortalCard title="Visit history">
        {d.visits.length === 0 ? <div className="portal-muted">No visits recorded yet.</div> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Check-in</th><th>Check-out</th><th>Duration</th></tr></thead>
              <tbody>
                {d.visits.slice(0, 30).map((v) => (
                  <tr key={v.id}>
                    <td>{formatDate(businessDateOf(v.checkInAt), 'medium')}</td>
                    {/* FC5 / F-A3-003 — pair the business-zone date with the business-zone time. */}
                    <td>{businessTimeOf(v.checkInAt)}</td>
                    <td>{v.checkOutAt ? businessTimeOf(v.checkOutAt) : <Badge variant="green">in gym</Badge>}</td>
                    <td>{v.durationMin ? formatDuration(v.durationMin) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PortalCard>
    </div>
  );
}

/* ---------- workouts ---------- */
function PortalWorkouts({ member }: { member: Member }) {
  const d = useMemberData(member.id);
  const { toast, mutate } = useStore();
  const [logOpen, setLogOpen] = useState(false);

  return (
    <div className="flex-col gap-16">
      <div className="flex-between wrap gap-10">
        <div>
          <h3 style={{ color: '#fff', fontSize: 17 }}>Your programs</h3>
          <div className="portal-muted" style={{ fontSize: 13 }}>Designed by your coach</div>
        </div>
        <Button icon={<Plus size={15} />} onClick={() => setLogOpen(true)}>Log Workout</Button>
      </div>

      {d.plans.length === 0 ? (
        <PortalCard><EmptyState title="No program assigned yet" message="Your trainer will assign a workout plan soon." /></PortalCard>
      ) : d.plans.map((p) => (
        <PortalCard key={p.id} title={p.name}
          action={<Badge variant="green">{p.goal}</Badge>}>
          <div className="portal-muted" style={{ fontSize: 13 }}>{p.description}</div>
          <div className="flex gap-12 mt-12 portal-label">
            <span>{p.difficulty}</span><span>·</span><span>{p.daysPerWeek}×/week</span><span>·</span><span>{p.durationWeeks} weeks</span>
          </div>
          <div className="mt-16 flex-col gap-8">
            {p.exercises.map((pe, i) => {
              const ex = d.db.exercises.find((e) => e.id === pe.exerciseId);
              return (
                <div key={i} className="flex-between" style={{ padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                  <span style={{ fontSize: 13.5, color: '#E7F2EB' }}>{i + 1}. {ex?.name}</span>
                  <span className="portal-muted" style={{ fontSize: 12.5 }}>{pe.sets} × {pe.reps} · rest {pe.restSec}s</span>
                </div>
              );
            })}
          </div>
        </PortalCard>
      ))}

      <PortalCard title="Recent sessions">
        {d.logs.length === 0 ? <div className="portal-muted">No workouts logged yet — start with “Log Workout”.</div> : d.logs.slice(0, 10).map((s) => (
          <div key={s.id} className="list-item">
            <div className="grow">
              <div className="li-title">{s.title}</div>
              <div className="li-sub">{formatDate(s.date)} · {s.entries.filter((e) => e.completed).length}/{s.entries.length} exercises</div>
            </div>
            <Badge variant={s.entries.every((e) => e.completed) ? 'green' : 'warn'}>
              {s.entries.every((e) => e.completed) ? 'complete' : 'partial'}
            </Badge>
          </div>
        ))}
      </PortalCard>

      <Modal
        open={logOpen} onClose={() => setLogOpen(false)}
        title="Log a workout"
        sub="Record today's training session"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLogOpen(false)}>Cancel</Button>
            <Button onClick={() => {
              const plan = d.plans[0];
              const __okW0 = mutate((draft) => {
                draft.workoutSessions.unshift({
                  id: uid('wks'), memberId: member.id, planId: plan?.id || null, date: d.today,
                  title: plan?.name || 'Free session',
                  entries: (plan?.exercises || []).map((pe) => ({
                    exerciseId: pe.exerciseId, sets: pe.sets, reps: pe.reps,
                    weightKg: null, durationMin: null, completed: true, notes: '',
                  })),
                  notes: 'Logged from member portal', createdAt: new Date().toISOString(),
                });
              });
              if (__okW0) toast('success', 'Workout logged', 'Nice session — keep it up!');
              setLogOpen(false);
            }}>Save Workout</Button>
          </>
        }
      >
        <div className="alert alert-success">
          <CheckCircle2 />
          <span>
            {d.plans[0]
              ? `This will record every exercise from “${d.plans[0].name}” as completed for today.`
              : 'No program assigned — this records a free session for today.'}
          </span>
        </div>
        <div className="mt-12 portal-muted" style={{ fontSize: 13 }}>
          Full set/rep/weight entry is available to your trainer in the admin application.
        </div>
      </Modal>
    </div>
  );
}

/* ---------- progress ---------- */
function PortalProgress({ member }: { member: Member }) {
  const d = useMemberData(member.id);
  const { mutate, toast } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<any>({});
  const [err, setErr] = useState('');

  const latest = d.metrics[d.metrics.length - 1];
  const first = d.metrics[0];
  const chartData = d.metrics.map((m) => ({
    date: formatDate(m.date).slice(0, 6),
    weight: m.weightKg,
    fat: m.bodyFatPct || 0,
    waist: m.waistCm || 0,
  }));

  useEffect(() => {
    if (open) {
      setForm({
        date: todayISO(),
        weightKg: latest?.weightKg ?? '',
        heightCm: latest?.heightCm ?? '',
        bodyFatPct: latest?.bodyFatPct ?? '',
        chestCm: '', waistCm: latest?.waistCm ?? '', hipsCm: '', notes: '',
      });
      setErr('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = () => {
    if (!form.weightKg || Number(form.weightKg) <= 0) { setErr('Please enter your weight.'); return; }
    const __okW1 = mutate((draft) => {
      draft.bodyMetrics.push({
        id: uid('bmt'), memberId: member.id, date: form.date,
        weightKg: Number(form.weightKg),
        heightCm: form.heightCm !== '' ? Number(form.heightCm) : latest?.heightCm || null,
        bodyFatPct: form.bodyFatPct !== '' ? Number(form.bodyFatPct) : null,
        muscleMassKg: latest?.muscleMassKg ?? null,
        chestCm: form.chestCm !== '' ? Number(form.chestCm) : null,
        waistCm: form.waistCm !== '' ? Number(form.waistCm) : null,
        hipsCm: form.hipsCm !== '' ? Number(form.hipsCm) : null,
        notes: form.notes,
      });
    });
    if (__okW1) toast('success', 'Measurement saved', 'Your progress chart has been updated.');
    setOpen(false);
  };

  return (
    <div className="flex-col gap-16">
      <div className="flex-between wrap gap-10">
        <div>
          <h3 style={{ color: '#fff', fontSize: 17 }}>Fitness progress</h3>
          <div className="portal-muted" style={{ fontSize: 13 }}>{d.metrics.length} checkpoints recorded</div>
        </div>
        <Button icon={<Plus size={15} />} onClick={() => setOpen(true)}>Add Measurement</Button>
      </div>

      {d.metrics.length === 0 ? (
        <PortalCard><EmptyState title="No measurements yet" message="Add your first checkpoint to start the trend." action={<Button onClick={() => setOpen(true)}>Add measurement</Button>} /></PortalCard>
      ) : (
        <>
          <div className="grid grid-kpi" style={{ gap: 14 }}>
            <div className="portal-card">
              <div className="portal-label">Current weight</div>
              <div className="portal-kpi">{latest!.weightKg} kg</div>
              {first && latest && latest.weightKg !== first.weightKg && (
                <div style={{ fontSize: 12, color: latest.weightKg < first.weightKg ? '#7FE39E' : '#F2C57C', marginTop: 4 }}>
                  {(latest.weightKg - first.weightKg > 0 ? '+' : '')}{(latest.weightKg - first.weightKg).toFixed(1)} kg overall
                </div>
              )}
            </div>
            <div className="portal-card">
              <div className="portal-label">BMI</div>
              <div className="portal-kpi">{latest!.heightCm ? bmi(latest!.weightKg, latest!.heightCm) : '—'}</div>
            </div>
            <div className="portal-card">
              <div className="portal-label">Body fat</div>
              <div className="portal-kpi">{latest!.bodyFatPct != null ? `${latest!.bodyFatPct}%` : '—'}</div>
            </div>
            <div className="portal-card">
              <div className="portal-label">Waist</div>
              <div className="portal-kpi">{latest!.waistCm != null ? `${latest!.waistCm}` : '—'}<span style={{ fontSize: 13 }}> cm</span></div>
            </div>
          </div>

          <div className="grid grid-2" style={{ gap: 14 }}>
            <div className="portal-card">
              <h3 className="mb-12">Body weight</h3>
              <div style={{ height: 220 }}>
                <AreaChartView data={chartData} xKey="date" series={[{ key: 'weight', name: 'Weight (kg)', color: '#4FC273' }]} height={210} />
              </div>
            </div>
            <div className="portal-card">
              <h3 className="mb-12">Body fat %</h3>
              <div style={{ height: 220 }}>
                <AreaChartView data={chartData} xKey="date" series={[{ key: 'fat', name: 'Body fat %', color: '#8FA89A' }]} height={210} />
              </div>
            </div>
          </div>

          <PortalCard title="History">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Date</th><th>Weight</th><th>BMI</th><th>Fat %</th><th>Waist</th></tr></thead>
                <tbody>
                  {[...d.metrics].reverse().map((m) => (
                    <tr key={m.id}>
                      <td>{formatDate(m.date)}</td>
                      <td className="cell-main">{m.weightKg} kg</td>
                      <td>{m.heightCm ? bmi(m.weightKg, m.heightCm) : '—'}</td>
                      <td>{m.bodyFatPct != null ? `${m.bodyFatPct}%` : '—'}</td>
                      <td>{m.waistCm != null ? `${m.waistCm} cm` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </PortalCard>
        </>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add measurement" sub="Track your body composition over time"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save}>Save</Button>
          </>
        }>
        <div className="form-grid">
          <Field label="Date"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="Weight (kg)" required error={err}>
            <Input type="number" step="0.1" value={form.weightKg} invalid={!!err} onChange={(e) => { setForm({ ...form, weightKg: e.target.value }); setErr(''); }} />
          </Field>
          <Field label="Height (cm)"><Input type="number" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: e.target.value })} /></Field>
          <Field label="Body fat %"><Input type="number" step="0.1" value={form.bodyFatPct} onChange={(e) => setForm({ ...form, bodyFatPct: e.target.value })} /></Field>
          <Field label="Chest (cm)"><Input type="number" value={form.chestCm} onChange={(e) => setForm({ ...form, chestCm: e.target.value })} /></Field>
          <Field label="Waist (cm)"><Input type="number" value={form.waistCm} onChange={(e) => setForm({ ...form, waistCm: e.target.value })} /></Field>
          <Field label="Hips (cm)"><Input type="number" value={form.hipsCm} onChange={(e) => setForm({ ...form, hipsCm: e.target.value })} /></Field>
          <Field label="Notes" className="span-2"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="How do you feel?" /></Field>
        </div>
      </Modal>
    </div>
  );
}

/* ---------- classes booking ---------- */
function PortalClasses({ member }: { member: Member }) {
  const d = useMemberData(member.id);
  const { mutate, toast, confirm } = useStore();
  const [tab, setTab] = useState<'available' | 'mine'>('available');

  const available = d.db.classSessions
    .filter((c) => c.date >= d.today && !c.archived && c.status === 'scheduled')
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .slice(0, 30);

  const myBookings = d.bookings
    .map((b) => ({ b, s: d.db.classSessions.find((c) => c.id === b.sessionId) }))
    .filter((x) => x.s)
    .sort((a, b) => ((a.s!.date + a.s!.start) < (b.s!.date + b.s!.start) ? 1 : -1));

  const book = (sessionId: string) => {
    const session = d.db.classSessions.find((c) => c.id === sessionId)!;
    const res = canBook(session, d.db.bookings, member.id);
    if (!res.ok) { toast('error', 'Cannot book', res.reason); return; }
    const okBook = mutate((draft) => {
      draft.bookings.push({
        id: uid('bkg'), sessionId, memberId: member.id,
        status: res.waitlist ? 'waitlist' : 'booked',
        bookedAt: new Date().toISOString(),
      });
    });
    // F-A2-006: never report a booking the store failed to persist.
    if (!okBook) return;
    toast(res.waitlist ? 'warning' : 'success', res.waitlist ? 'Added to waitlist' : 'Spot reserved', `${session.name} · ${formatDate(session.date)}`);
  };

  const cancel = async (bookingId: string) => {
    const ok = await confirm({ title: 'Cancel this booking?', message: 'Your spot will be released to the waitlist.', confirmLabel: 'Cancel booking', tone: 'warn' });
    if (!ok) return;
    const __okW2 = mutate((draft) => {
      const b = draft.bookings.find((x) => x.id === bookingId);
      if (b) b.status = 'cancelled';
      const s = draft.classSessions.find((c) => c.id === b?.sessionId);
      if (s) {
        const taken = draft.bookings.filter((x) => x.sessionId === s.id && x.status === 'booked').length;
        if (taken < s.capacity) {
          const next = draft.bookings.find((x) => x.sessionId === s.id && x.status === 'waitlist');
          if (next) next.status = 'booked';
        }
      }
    });
    if (__okW2) toast('success', 'Booking cancelled');
  };

  return (
    <div className="flex-col gap-16">
      <div className="flex-between wrap gap-10">
        <div>
          <h3 style={{ color: '#fff', fontSize: 17 }}>Group classes</h3>
          <div className="portal-muted" style={{ fontSize: 13 }}>Reserve your spot — waitlist kicks in when full</div>
        </div>
        <div className="tabs">
          <button className={cn('tab', tab === 'available' && 'active')} onClick={() => setTab('available')}>Available</button>
          <button className={cn('tab', tab === 'mine' && 'active')} onClick={() => setTab('mine')}>My bookings ({myBookings.length})</button>
        </div>
      </div>

      {tab === 'available' && (
        <div className="grid grid-2" style={{ gap: 14 }}>
          {available.map((c) => {
            const taken = d.db.bookings.filter((b) => b.sessionId === c.id && b.status === 'booked').length;
            const mine = d.db.bookings.find((b) => b.sessionId === c.id && b.memberId === member.id && b.status !== 'cancelled');
            const full = taken >= c.capacity;
            const trainer = d.db.trainers.find((t) => t.id === c.trainerId);
            return (
              <div key={c.id} className="portal-card">
                <div className="flex-between">
                  <div>
                    <div className="li-title" style={{ color: '#fff', fontSize: 14.5 }}>{c.name}</div>
                    <div className="li-sub">{formatDate(c.date, 'medium')} · {formatTime12(c.start)} · {c.durationMin} min</div>
                  </div>
                  <Badge variant="outline" style={{ background: 'rgba(255,255,255,0.08)', color: '#C6D8CD', borderColor: 'rgba(255,255,255,0.15)' }}>{c.category}</Badge>
                </div>
                <div className="flex-between mt-12">
                  <span className="portal-muted" style={{ fontSize: 12.5 }}>{trainer?.name}</span>
                  <span className={cn('seat-pill', full ? 'full' : taken >= c.capacity - 3 ? 'low' : 'ok')}>{taken}/{c.capacity}</span>
                </div>
                <div className="mt-12">
                  {mine ? (
                    <Badge variant="green" dot>{mine.status === 'waitlist' ? 'on waitlist' : 'booked'}</Badge>
                  ) : (
                    <Button size="sm" variant={full ? 'secondary' : 'primary'} block disabled={full && false} onClick={() => book(c.id)}>
                      {full ? 'Join waitlist' : 'Reserve spot'}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          {available.length === 0 && <div style={{ gridColumn: '1 / -1' }}><PortalCard><EmptyState title="No upcoming classes" message="Check back soon — new sessions are added weekly." /></PortalCard></div>}
        </div>
      )}

      {tab === 'mine' && (
        <PortalCard title="Your bookings">
          {myBookings.length === 0 ? <div className="portal-muted">You haven't booked any classes yet.</div> : myBookings.map(({ b, s }) => (
            <div key={b.id} className="list-item">
              <div className="grow">
                <div className="li-title">{s!.name}</div>
                <div className="li-sub">{formatDate(s!.date, 'medium')} · {formatTime12(s!.start)}</div>
              </div>
              <Badge variant={b.status === 'booked' ? 'green' : b.status === 'waitlist' ? 'warn' : b.status === 'attended' ? 'teal' : 'danger'}>
                {b.status}
              </Badge>
              {b.status === 'booked' && s!.date >= d.today && (
                <button className="btn btn-ghost btn-sm" style={{ color: '#F0A0A0' }} onClick={() => cancel(b.id)}>
                  <XCircle size={14} /> Cancel
                </button>
              )}
            </div>
          ))}
        </PortalCard>
      )}
    </div>
  );
}

/* ---------- training requests ---------- */
function PortalTraining({ member }: { member: Member }) {
  const d = useMemberData(member.id);
  const { mutate, toast } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<any>({});
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) {
      setForm({
        trainerId: member.assignedTrainerId || d.db.trainers.find((t) => t.status === 'active')?.id || '',
        date: addDays(todayISO(), 1), start: '17:00', duration: '60',
        sessionType: 'one-on-one', notes: '',
      });
      setErr('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const request = () => {
    const dur = Number(form.duration);
    const total = (Number(form.start.split(':')[0]) * 60) + Number(form.start.split(':')[1]) + dur;
    const end = `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    const conflict = d.db.ptAppointments.some(
      (a) => a.trainerId === form.trainerId && a.date === form.date && a.status !== 'cancelled' &&
        form.start < a.end && a.start < end
    );
    if (conflict) { setErr('That trainer is already busy at the selected time — pick another slot.'); return; }

    const __okW3 = mutate((draft) => {
      draft.ptAppointments.push({
        id: uid('pt'), memberId: member.id, trainerId: form.trainerId,
        date: form.date, start: form.start, end,
        sessionType: form.sessionType, status: 'scheduled',
        notes: form.notes || 'Requested via member portal',
        recurrence: 'none', createdAt: todayISO(),
      });
    });
    if (__okW3) toast('success', 'Session requested', `${form.date} at ${formatTime12(form.start)} — awaiting confirmation.`);
    setOpen(false);
  };

  const upcoming = d.appointments.filter((p) => p.date >= d.today && p.status === 'scheduled');
  const past = d.appointments.filter((p) => p.date < d.today || p.status !== 'scheduled').slice().reverse();

  return (
    <div className="flex-col gap-16">
      <div className="flex-between wrap gap-10">
        <div>
          <h3 style={{ color: '#fff', fontSize: 17 }}>Personal training</h3>
          <div className="portal-muted" style={{ fontSize: 13 }}>Book one-on-one time with your coach</div>
        </div>
        <Button icon={<Plus size={15} />} onClick={() => setOpen(true)}>Request Session</Button>
      </div>

      <div className="grid grid-kpi" style={{ gap: 14 }}>
        <div className="portal-card"><div className="portal-label">Upcoming</div><div className="portal-kpi">{upcoming.length}</div></div>
        <div className="portal-card"><div className="portal-label">Completed</div><div className="portal-kpi">{d.appointments.filter((p) => p.status === 'completed').length}</div></div>
        <div className="portal-card">
          <div className="portal-label">Your coach</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#fff', marginTop: 8 }}>{d.trainer?.name || 'Not assigned'}</div>
        </div>
        <div className="portal-card"><div className="portal-label">Sessions together</div><div className="portal-kpi">{d.appointments.length}</div></div>
      </div>

      <PortalCard title="Upcoming sessions">
        {upcoming.length === 0 ? <div className="portal-muted">No sessions scheduled — request one above.</div> : upcoming.map((p) => (
          <div key={p.id} className="list-item">
            <div className="notif-ico pt-upcoming"><CalendarCheck size={15} /></div>
            <div className="grow">
              <div className="li-title">{formatDate(p.date, 'long')}</div>
              <div className="li-sub">{formatTime12(p.start)}–{formatTime12(p.end)} · {p.sessionType} · {d.db.trainers.find((t) => t.id === p.trainerId)?.name}</div>
            </div>
            <Badge variant="info">scheduled</Badge>
          </div>
        ))}
      </PortalCard>

      <PortalCard title="Booking history">
        {past.length === 0 ? <div className="portal-muted">No past sessions.</div> : past.map((p) => (
          <div key={p.id} className="list-item">
            <div className="grow">
              <div className="li-title">{formatDate(p.date)} · {formatTime12(p.start)}</div>
              <div className="li-sub">{d.db.trainers.find((t) => t.id === p.trainerId)?.name} · {p.sessionType}</div>
            </div>
            <Badge variant={p.status === 'completed' ? 'green' : p.status === 'no-show' ? 'danger' : 'outline'}>{p.status}</Badge>
          </div>
        ))}
      </PortalCard>

      <Modal open={open} onClose={() => setOpen(false)} title="Request a PT session"
        sub="Conflicts are checked instantly against your coach's calendar"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={request}>Send Request</Button>
          </>
        }>
        <div className="form-grid">
          <Field label="Trainer" className="span-2">
            <Select value={form.trainerId} onChange={(e) => setForm({ ...form, trainerId: e.target.value, })}>
              {d.db.trainers.filter((t) => t.status === 'active').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <Field label="Date"><Input type="date" value={form.date} min={todayISO()} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="Start time"><Input type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></Field>
          <Field label="Duration">
            <Select value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })}>
              {[30, 45, 60, 75, 90].map((x) => <option key={x} value={x}>{x} min</option>)}
            </Select>
          </Field>
          <Field label="Session type">
            <Select value={form.sessionType} onChange={(e) => setForm({ ...form, sessionType: e.target.value })}>
              {['one-on-one', 'assessment', 'small-group', 'rehab'].map((t) => <option key={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Notes" className="span-2" error={err}>
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Goals or focus areas…" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
