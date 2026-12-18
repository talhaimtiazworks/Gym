// MODULE 6 — Classes & Bookings
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, CalendarDays, List, ChevronLeft, ChevronRight, Users, Clock, MapPin,
  CheckCircle2, XCircle, AlertTriangle, UserPlus, Trash2, CalendarClock,
} from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, Button, Badge, Avatar, Modal, Field, Input, Select, Textarea,
  EmptyState, Tabs, IconButton, Th, Section, statusVariant,
} from '../components/ui';
import { canBook, activeBookingCount, weekStartOf } from '../lib/business';
import {
  todayISO, addDays, formatDate, formatTime12, minutesFromHHMM, hhmmFromMinutes,
  uid, cn, parseISO, toISODate,
} from '../lib/utils';
import type { ClassCategory, ClassSession } from '../data/types';

const CATEGORIES: ClassCategory[] = ['Strength', 'Cardio', 'HIIT', 'Yoga', 'Pilates', 'CrossFit', 'Functional Training', 'Other'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function ClassesPage() {
  const { db, mutate, confirm, toast, can } = useStore();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'calendar' | 'list'>('calendar');
  const [weekOffset, setWeekOffset] = useState(0);
  const [catFilter, setCatFilter] = useState('all');
  const [trainerFilter, setTrainerFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const today = todayISO();

  useEffect(() => {
    if (params.get('action') === 'new') { setCreateOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    const hl = params.get('highlight');
    if (hl) { setDetailId(hl); params.delete('highlight'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const baseWeek = addDays(weekStartOf(today), weekOffset * 7);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(baseWeek, i));

  const filtered = useMemo(() => {
    return db.classSessions.filter((c) => {
      if (c.archived) return false;
      if (catFilter !== 'all' && c.category !== catFilter) return false;
      if (trainerFilter !== 'all' && c.trainerId !== trainerFilter) return false;
      return true;
    });
  }, [db.classSessions, catFilter, trainerFilter]);

  const weekSessions = filtered.filter((c) => c.date >= weekDays[0] && c.date <= weekDays[6]);
  const upcoming = filtered.filter((c) => c.date >= today).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  const detail = db.classSessions.find((c) => c.id === detailId) || null;
  const detailBookings = detail ? db.bookings.filter((b) => b.sessionId === detail.id) : [];
  const detailTrainer = detail ? db.trainers.find((t) => t.id === detail.trainerId) : null;

  const cancelClass = async (session: ClassSession) => {
    const active = activeBookingCount(db.bookings, session.id);
    const ok = await confirm({
      title: `Cancel ${session.name}?`,
      message: active > 0
        ? `All ${active} active booking${active === 1 ? '' : 's'} (confirmed and waitlisted) will be marked cancelled and the slot freed. Attended and no-show history is kept — nothing is deleted.`
        : 'The session will be marked cancelled and kept on the schedule for the record. Nothing is deleted.',
      confirmLabel: 'Cancel class',
      tone: 'danger',
    });
    if (!ok) return;
    // F-A2-003: cancel EVERY active booking state — 'booked' AND 'waitlist' — so no
    // booking keeps implying the class is still operating. 'attended'/'no-show' rows
    // are historical facts and are preserved. Released waitlist members are NOT
    // auto-promoted (the class itself is gone — there is no rebooking target).
    // Active capacity resolves to 0 automatically because activeBookingCount
    // counts booked+waitlist only. No class-level notification records exist in
    // this data model (bookings are per-member), so there is nothing to notify.
    const okCancel = mutate((d) => {
      const s = d.classSessions.find((x) => x.id === session.id);
      if (s) s.status = 'cancelled';
      d.bookings.forEach((b) => { if (b.sessionId === session.id && (b.status === 'booked' || b.status === 'waitlist')) b.status = 'cancelled'; });
    }, { action: 'Cancelled class', target: `${session.name} · ${session.date}`, route: '/classes' });
    // F-A2-006: only report the cancellation when it actually persisted.
    if (!okCancel) return;
    toast('warning', 'Class cancelled', active > 0 ? `${active} booking${active === 1 ? '' : 's'} released — members can rebook.` : 'No active bookings were attached.');
    setDetailId(null);
  };

  const deleteClass = async (session: ClassSession) => {
    const hasBookings = db.bookings.some((b) => b.sessionId === session.id);
    const ok = await confirm({
      title: 'Delete this class session?',
      message: hasBookings
        ? 'This session has bookings — they will be removed as well. Prefer cancelling for audit-friendly history.'
        : 'This scheduled session will be permanently removed.',
      confirmLabel: 'Delete session',
      tone: 'danger',
    });
    if (!ok) return;
    const __okW0 = mutate((d) => {
      d.classSessions = d.classSessions.filter((x) => x.id !== session.id);
      d.bookings = d.bookings.filter((b) => b.sessionId !== session.id);
    }, { action: 'Deleted class session', target: session.name, route: '/classes' });
    if (__okW0) toast('success', 'Session deleted');
    setDetailId(null);
  };

  const bookedFor = (sessionId: string) => db.bookings.filter((b) => b.sessionId === sessionId && b.status !== 'cancelled');

  return (
    <>
      <PageHeader
        title="Classes & Bookings"
        desc="Group fitness schedule with capacity control, waitlists and attendance tracking."
        actions={
          <>
            <Tabs
              tabs={[{ id: 'calendar', label: <span className="flex gap-6" style={{ alignItems: 'center' }}><CalendarDays size={13} /> Calendar</span> },
                     { id: 'list', label: <span className="flex gap-6" style={{ alignItems: 'center' }}><List size={13} /> List</span> }]}
              active={view}
              onChange={(v) => setView(v as any)}
            />
            {can('classes:write') && <Button icon={<Plus size={15} />} onClick={() => setCreateOpen(true)}>Create Class</Button>}
          </>
        }
      />

      {/* filters */}
      <div className="toolbar mb-16">
        <Select aria-label="Class category" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} style={{ width: 180 }}>
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
        <Select aria-label="Class instructor" value={trainerFilter} onChange={(e) => setTrainerFilter(e.target.value)} style={{ width: 200 }}>
          <option value="all">All instructors</option>
          {db.trainers.filter((t) => t.status === 'active').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <div className="grow" />
        <span className="text-sm text-muted">{view === 'calendar' ? `${weekSessions.length} classes this week` : `${upcoming.length} upcoming`}</span>
      </div>

      {view === 'calendar' && (
        <Card className="page-enter">
          <div className="card-header">
            <div className="flex gap-10" style={{ alignItems: 'center' }}>
              <IconButton title="Previous week" onClick={() => setWeekOffset((w) => w - 1)}><ChevronLeft size={15} /></IconButton>
              <div>
                <h3>{formatDate(weekDays[0], 'medium')} — {formatDate(weekDays[6], 'medium')}</h3>
                <div className="card-sub">{weekOffset === 0 ? 'Current week' : weekOffset > 0 ? `+${weekOffset} week(s)` : `${weekOffset} week(s)`}</div>
              </div>
              <IconButton title="Next week" onClick={() => setWeekOffset((w) => w + 1)}><ChevronRight size={15} /></IconButton>
            </div>
            <div className="flex gap-8">
              {weekOffset !== 0 && <Button size="sm" variant="ghost" onClick={() => setWeekOffset(0)}>Today</Button>}
            </div>
          </div>
          <div className="card-body">
            <div className="cal-grid">
              {weekDays.map((day) => {
                const sessions = filtered.filter((c) => c.date === day);
                const isToday = day === today;
                const d = parseISO(day);
                return (
                  <div key={day} className={cn('cal-day', isToday && 'today')}>
                    <div className="cal-day-head">
                      <span className="cal-dow">{DOW[(d.getDay() + 6) % 7]}</span>
                      <span className="cal-date">{d.getDate()}</span>
                    </div>
                    {sessions.length === 0 && <div className="text-xs text-muted" style={{ padding: '10px 2px' }}>—</div>}
                    {sessions.map((c) => {
                      const taken = activeBookingCount(db.bookings, c.id);
                      const full = taken >= c.capacity;
                      return (
                        <div
                          key={c.id}
                          className={cn('cal-event', `cat-${c.category}`, full && 'full')}
                          style={c.status === 'cancelled' ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}
                          onClick={() => setDetailId(c.id)}
                          title={`${c.name} · ${formatTime12(c.start)} · ${taken}/${c.capacity}`}
                        >
                          {c.start} {c.name}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {view === 'list' && (
        <Card flush className="page-enter">
          {upcoming.length === 0 ? (
            <EmptyState icon={<CalendarDays />} title="No upcoming classes" message="Create a class to open the schedule." action={can('classes:write') ? <Button onClick={() => setCreateOpen(true)}>Create Class</Button> : undefined} />
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th><th>Time</th><th>Class</th><th>Instructor</th><th>Seats</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {upcoming.slice(0, 60).map((c) => {
                    const taken = activeBookingCount(db.bookings, c.id);
                    const waitlist = db.bookings.filter((b) => b.sessionId === c.id && b.status === 'waitlist').length;
                    const trainer = db.trainers.find((t) => t.id === c.trainerId);
                    const full = taken >= c.capacity;
                    return (
                      <tr key={c.id} className="clickable" onClick={() => setDetailId(c.id)}>
                        <td className="nowrap">{formatDate(c.date)}</td>
                        <td className="nowrap">{formatTime12(c.start)} · {c.durationMin}m</td>
                        <td>
                          <div className="cell-main">{c.name}</div>
                          <div className="cell-sub">{c.category}</div>
                        </td>
                        <td className="nowrap">{trainer?.name || '—'}</td>
                        <td>
                          <span className={cn('seat-pill', full ? 'full' : taken >= c.capacity - 3 ? 'low' : 'ok')}>
                            {taken}/{c.capacity}
                          </span>
                          {waitlist > 0 && <span className="text-xs text-muted" style={{ marginLeft: 6 }}>+{waitlist} waitlist</span>}
                        </td>
                        <td>
                          <Badge variant={c.status === 'cancelled' ? 'danger' : c.status === 'completed' ? 'green' : 'info'}>
                            {c.status}
                          </Badge>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="row-actions">
                            <Button size="sm" variant="secondary" icon={<UserPlus size={13} />} onClick={() => setDetailId(c.id)}>Book</Button>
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
      )}

      <ClassCreateModal open={createOpen} onClose={() => setCreateOpen(false)} defaultDate={weekDays[0]} />
      {detail && (
        <ClassDetailModal
          session={detail}
          bookings={detailBookings}
          trainer={detailTrainer}
          onClose={() => setDetailId(null)}
          onCancelClass={() => cancelClass(detail)}
          onDeleteClass={() => deleteClass(detail)}
        />
      )}
    </>
  );
}

/* ---------- create modal ---------- */
function ClassCreateModal({ open, onClose, defaultDate }: { open: boolean; onClose: () => void; defaultDate: string }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState<any>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [repeat, setRepeat] = useState(1);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setRepeat(1);
    setForm({
      name: '', category: 'HIIT', trainerId: db.trainers.find((t) => t.status === 'active')?.id || '',
      date: todayISO(), start: '18:00', durationMin: '60', capacity: '16', description: '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!form.name?.trim()) errs.name = 'Class name is required.';
    if (!form.trainerId) errs.trainerId = 'Assign an instructor.';
    if (!form.date) errs.date = 'Date is required.';
    if (!form.capacity || Number(form.capacity) < 1) errs.capacity = 'Capacity must be at least 1.';
    setErrors(errs);
    if (Object.keys(errs).length) { toast('error', 'Check the form'); return; }

    const count = Math.max(1, Math.min(12, Number(repeat) || 1));
    const __okW1 = mutate((d) => {
      for (let i = 0; i < count; i++) {
        const date = addDays(form.date, i * 7);
        d.classSessions.push({
          id: uid('cls'),
          name: form.name.trim(),
          category: form.category,
          trainerId: form.trainerId,
          date,
          start: form.start,
          durationMin: Number(form.durationMin) || 60,
          capacity: Number(form.capacity),
          description: form.description,
          status: 'scheduled',
          archived: false,
          createdAt: todayISO(),
        });
      }
    }, { action: count > 1 ? `Scheduled ${count} class sessions` : 'Scheduled class', target: `${form.name} · ${form.date}`, route: '/classes' });
    if (__okW1) toast('success', count > 1 ? 'Recurring classes scheduled' : 'Class scheduled', `${form.name}${count > 1 ? ` × ${count} weeks` : ''}`);
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title="Create Class"
      sub="Schedule a group session and open it for bookings"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{repeat > 1 ? `Schedule ${repeat} weeks` : 'Schedule Class'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Class name" required error={errors.name} className="span-2">
          <Input value={form.name || ''} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Functional HIIT" />
        </Field>
        <Field label="Category">
          <Select value={form.category} onChange={(e) => set('category', e.target.value)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Instructor" required error={errors.trainerId}>
          <Select value={form.trainerId} invalid={!!errors.trainerId} onChange={(e) => set('trainerId', e.target.value)}>
            <option value="">Select trainer…</option>
            {db.trainers.filter((t) => t.status === 'active').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Date" required error={errors.date}>
          <Input type="date" value={form.date} invalid={!!errors.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Start time">
          <Input type="time" value={form.start} onChange={(e) => set('start', e.target.value)} />
        </Field>
        <Field label="Duration (minutes)">
          <Select value={form.durationMin} onChange={(e) => set('durationMin', e.target.value)}>
            {[30, 40, 45, 50, 60, 75, 90].map((d) => <option key={d} value={d}>{d} min</option>)}
          </Select>
        </Field>
        <Field label="Capacity" required error={errors.capacity}>
          <Input type="number" value={form.capacity || ''} invalid={!!errors.capacity} onChange={(e) => set('capacity', e.target.value)} />
        </Field>
        <Field label="Repeat weekly" hint="Creates the same slot on following weeks" className="span-2">
          <div className="flex gap-6">
            {[1, 2, 4, 8].map((n) => (
              <button
                key={n}
                className="chip"
                style={Number(repeat) === n ? { background: 'var(--green-500)', color: '#fff', borderColor: 'var(--green-500)' } : undefined}
                onClick={() => setRepeat(n)}
              >
                {n === 1 ? 'Once' : `${n} weeks`}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Description" className="span-2">
          <Textarea value={form.description || ''} onChange={(e) => set('description', e.target.value)} placeholder="What should members expect?" />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------- detail / booking modal ---------- */
function ClassDetailModal({
  session, bookings, trainer, onClose, onCancelClass, onDeleteClass,
}: {
  session: ClassSession;
  bookings: any[];
  trainer: any;
  onClose: () => void;
  onCancelClass: () => void;
  onDeleteClass: () => void;
}) {
  const { db, mutate, toast, can, confirm } = useStore();
  const [addOpen, setAddOpen] = useState(false);
  const [memberQ, setMemberQ] = useState('');

  const taken = bookings.filter((b) => b.status === 'booked').length;
  const waitlist = bookings.filter((b) => b.status === 'waitlist');
  const full = taken >= session.capacity;

  const memberOf = (id: string) => db.members.find((m) => m.id === id);

  const addMember = (memberId: string) => {
    const res = canBook(session, db.bookings, memberId);
    if (!res.ok) { toast('error', 'Cannot book', res.reason); return; }
    const okBook = mutate((d) => {
      d.bookings.push({
        id: uid('bkg'), sessionId: session.id, memberId,
        status: res.waitlist ? 'waitlist' : 'booked',
        bookedAt: new Date().toISOString(),
      });
    }, { action: res.waitlist ? 'Added to waitlist' : 'Booked member into class', target: `${memberOf(memberId)?.firstName} ${memberOf(memberId)?.lastName} → ${session.name}`, route: '/classes' });
    // F-A2-006: a rejected write must not be reported as a booking.
    if (!okBook) return;
    toast(res.waitlist ? 'warning' : 'success', res.waitlist ? 'Class full — added to waitlist' : 'Booked', res.waitlist ? res.reason : `${session.name} · ${formatDate(session.date)}`);
    setMemberQ('');
    setAddOpen(false);
  };

  const setBookingStatus = (bookingId: string, status: string) => {
    const __okW2 = mutate((d) => {
      const b = d.bookings.find((x) => x.id === bookingId);
      if (!b) return;
      const prev = b.status;
      b.status = status as any;
      // promote waitlist when a seat frees up
      if (['cancelled', 'no-show'].includes(status) || (prev === 'booked' && status !== 'booked')) {
        const takenNow = d.bookings.filter((x) => x.sessionId === session.id && x.status === 'booked').length;
        if (takenNow < session.capacity) {
          const next = d.bookings.find((x) => x.sessionId === session.id && x.status === 'waitlist');
          if (next) next.status = 'booked';
        }
      }
    }, { action: `Booking → ${status}`, target: session.name, route: '/classes' });
    if (__okW2) toast('success', `Marked ${status}`);
  };

  const removeBooking = async (bookingId: string) => {
    const ok = await confirm({ title: 'Remove this booking?', message: 'The member will be removed from the class roster.', confirmLabel: 'Remove', tone: 'danger' });
    if (!ok) return;
    const __okW3 = mutate((d) => {
      d.bookings = d.bookings.filter((x) => x.id !== bookingId);
      const takenNow = d.bookings.filter((x) => x.sessionId === session.id && x.status === 'booked').length;
      if (takenNow < session.capacity) {
        const next = d.bookings.find((x) => x.sessionId === session.id && x.status === 'waitlist');
        if (next) next.status = 'booked';
      }
    }, { action: 'Removed class booking', target: session.name, route: '/classes' });
    if (__okW3) toast('success', 'Booking removed');
  };

  const searchMembers = db.members
    .filter((m) => m.status !== 'expired')
    .filter((m) => !memberQ || `${m.firstName} ${m.lastName}`.toLowerCase().includes(memberQ.toLowerCase()) || m.memberId.toLowerCase().includes(memberQ.toLowerCase()))
    .slice(0, 25);

  const past = session.date < todayISO() || session.status !== 'scheduled';

  return (
    <Modal
      open onClose={onClose}
      title={session.name}
      sub={`${formatDate(session.date, 'long')} · ${formatTime12(session.start)}–${formatTime12(hhmmFromMinutes(minutesFromHHMM(session.start) + session.durationMin))} · ${session.durationMin} min`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          {can('classes:write') && !past && (
            <Button icon={<UserPlus size={15} />} onClick={() => setAddOpen(true)} disabled={session.status === 'cancelled'}>
              Book member
            </Button>
          )}
        </>
      }
    >
      <div className="flex gap-8 wrap mb-16">
        <Badge variant="green">{session.category}</Badge>
        <Badge variant={full ? 'danger' : 'warn'}>{taken}/{session.capacity} seats{waitlist.length ? ` · +${waitlist.length} waitlist` : ''}</Badge>
        <Badge variant={session.status === 'cancelled' ? 'danger' : session.status === 'completed' ? 'green' : 'info'}>{session.status}</Badge>
        {trainer && <Badge variant="outline">{trainer.name}</Badge>}
      </div>

      {session.description && <p className="text-sm text-muted mb-16">{session.description}</p>}

      {session.status === 'cancelled' && (
        <div className="alert alert-danger mb-16"><AlertTriangle /><span>This class has been cancelled. Bookings were released.</span></div>
      )}

      <div className="section-title mb-8">Roster ({bookings.filter((b) => b.status !== 'cancelled').length})</div>
      <div style={{ maxHeight: 300, overflowY: 'auto' }}>
        {bookings.filter((b) => b.status !== 'cancelled').length === 0 && (
          <EmptyState icon={<Users />} title="No bookings yet" message="Book members into this class to fill the roster." />
        )}
        {bookings.map((b) => {
          const m = memberOf(b.memberId);
          if (!m) return null;
          return (
            <div key={b.id} className="list-item">
              <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />
              <div className="grow">
                <div className="li-title">{m.firstName} {m.lastName}</div>
                <div className="li-sub">{m.memberId}</div>
              </div>
              <Badge variant={b.status === 'booked' ? 'green' : b.status === 'waitlist' ? 'warn' : b.status === 'attended' ? 'teal' : 'danger'}>
                {b.status}
              </Badge>
              {can('classes:write') && (
                <div className="flex gap-4">
                  {b.status === 'booked' && (
                    <>
                      <IconButton title="Mark attended" onClick={() => setBookingStatus(b.id, 'attended')}><CheckCircle2 size={14} /></IconButton>
                      <IconButton title="Mark no-show" onClick={() => setBookingStatus(b.id, 'no-show')}><XCircle size={14} /></IconButton>
                    </>
                  )}
                  {b.status === 'waitlist' && <Button size="sm" variant="soft" onClick={() => setBookingStatus(b.id, 'booked')}>Promote</Button>}
                  <IconButton title="Remove booking" tone="danger" onClick={() => removeBooking(b.id)}><Trash2 size={14} /></IconButton>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {can('classes:write') && session.status !== 'cancelled' && (
        <div className="flex gap-8 mt-16" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
          <Button variant="secondary" size="sm" onClick={onCancelClass} icon={<XCircle size={14} />}>Cancel class</Button>
          <Button variant="ghost" size="sm" onClick={onDeleteClass} icon={<Trash2 size={14} />}>Delete session</Button>
        </div>
      )}

      {addOpen && (
        <Modal
          open onClose={() => setAddOpen(false)}
          title={`Book into ${session.name}`}
          sub={full ? 'Class is full — new bookings go to the waitlist' : `${session.capacity - taken} seat(s) available`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAddOpen(false)}>Done</Button>
            </>
          }
        >
          <div className="search mb-12">
            <Input autoFocus value={memberQ} onChange={(e) => setMemberQ(e.target.value)} placeholder="Search member by name or ID…" aria-label="Search members by name or ID" />
          </div>
          <div style={{ maxHeight: 320, overflowY: 'auto' }}>
            {searchMembers.map((m) => {
              const existing = db.bookings.find((b) => b.sessionId === session.id && b.memberId === m.id && b.status !== 'cancelled');
              const st = m.status;
              return (
                <div key={m.id} className="member-result" onClick={() => !existing && st !== 'expired' && addMember(m.id)}
                  style={{ opacity: existing ? 0.55 : 1, cursor: existing ? 'not-allowed' : 'pointer' }}>
                  <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />
                  <div className="grow">
                    <div className="li-title">{m.firstName} {m.lastName}</div>
                    <div className="li-sub">{m.memberId}</div>
                  </div>
                  {existing ? <Badge variant="outline">{existing.status}</Badge>
                    : st === 'expired' ? <Badge variant="danger">Expired</Badge>
                    : <Badge variant="green">Book</Badge>}
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </Modal>
  );
}
