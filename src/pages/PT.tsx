// MODULE 8 — Personal Training appointments
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, ChevronLeft, ChevronRight, CalendarClock, CheckCircle2, XCircle, UserX,
  Clock, AlertTriangle, Repeat, Users,
} from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, CardHeader, Button, Badge, Avatar, Tabs, Modal, Field, Input,
  Select, Textarea, EmptyState, IconButton, Section, ProgressBar, statusVariant,
} from '../components/ui';
import { trainerConflict, weekStartOf } from '../lib/business';
import { todayISO, addDays, formatDate, formatTime12, minutesFromHHMM, uid, cn, parseISO } from '../lib/utils';
import type { PTAppointment, PTStatus } from '../data/types';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TYPES: Array<{ value: PTAppointment['sessionType']; label: string }> = [
  { value: 'one-on-one', label: 'One-on-one' },
  { value: 'assessment', label: 'Assessment' },
  { value: 'small-group', label: 'Small group' },
  { value: 'rehab', label: 'Rehab' },
];

export default function PTPage() {
  const { db, mutate, confirm, toast, can } = useStore();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'schedule' | 'list' | 'workload'>('schedule');
  const [weekOffset, setWeekOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<PTAppointment | null>(null);
  const today = todayISO();

  useEffect(() => {
    if (params.get('action') === 'new') { setCreateOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const weekStart = useMemo(() => addDays(weekStartOf(today), weekOffset * 7), [today, weekOffset]);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const inWeek = db.ptAppointments.filter((a) => a.date >= weekDays[0] && a.date <= weekDays[6]);
  const list = useMemo(() => {
    let l = [...db.ptAppointments].sort((a, b) => (a.date + a.start < b.date + b.start ? 1 : -1));
    if (statusFilter !== 'all') l = l.filter((a) => a.status === statusFilter);
    return l;
  }, [db.ptAppointments, statusFilter]);

  const upcoming = db.ptAppointments
    .filter((a) => a.date >= today && a.status === 'scheduled')
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  const workload = db.trainers.filter((t) => t.status === 'active').map((t) => {
    const sessions = inWeek.filter((a) => a.trainerId === t.id && a.status !== 'cancelled');
    const mins = sessions.reduce((acc, a) => acc + (minutesFromHHMM(a.end) - minutesFromHHMM(a.start)), 0);
    return { t, count: sessions.length, hours: Math.round((mins / 60) * 10) / 10 };
  }).sort((a, b) => b.count - a.count);

  const setStatus = (appt: PTAppointment, status: PTStatus) => {
    const __okW0 = mutate((d) => {
      const a = d.ptAppointments.find((x) => x.id === appt.id);
      if (a) a.status = status;
    }, { action: `PT session ${status}`, target: `${db.members.find((m) => m.id === appt.memberId)?.firstName || ''} with ${db.trainers.find((t) => t.id === appt.trainerId)?.name || ''}`, route: '/pt' });
    if (__okW0) toast('success', `Session marked ${status}`);
  };

  const remove = async (appt: PTAppointment) => {
    const ok = await confirm({ title: 'Delete this appointment?', message: 'The session record will be removed permanently.', confirmLabel: 'Delete', tone: 'danger' });
    if (!ok) return;
    const __okW1 = mutate((d) => { d.ptAppointments = d.ptAppointments.filter((x) => x.id !== appt.id); });
    if (__okW1) toast('success', 'Appointment deleted');
  };

  const memberOf = (id: string) => db.members.find((m) => m.id === id);
  const trainerOf = (id: string) => db.trainers.find((t) => t.id === id);

  const statusBadge = (s: PTStatus) => (
    <Badge variant={s === 'completed' ? 'green' : s === 'scheduled' ? 'info' : s === 'no-show' ? 'danger' : 'warn'}>{s}</Badge>
  );

  return (
    <>
      <PageHeader
        title="Personal Training"
        desc="Coach calendar with conflict prevention, recurring sessions and workload tracking."
        actions={
          <>
            <Tabs
              tabs={[
                { id: 'schedule', label: 'Schedule' },
                { id: 'list', label: 'All sessions', count: db.ptAppointments.length },
                { id: 'workload', label: 'Trainer workload' },
              ]}
              active={view}
              onChange={(v) => setView(v as any)}
            />
            {can('pt:write') && <Button icon={<Plus size={15} />} onClick={() => { setEditing(null); setCreateOpen(true); }}>Book Session</Button>}
          </>
        }
      />

      <div className="grid grid-kpi stagger mb-20">
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Upcoming sessions</span><span className="kpi-icon"><CalendarClock size={17} /></span></div>
          <div className="kpi-value">{upcoming.length}</div>
          <div className="kpi-foot">scheduled &amp; not started</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">This week</span><span className="kpi-icon info"><Clock size={17} /></span></div>
          <div className="kpi-value">{inWeek.filter((a) => a.status !== 'cancelled').length}</div>
          <div className="kpi-foot">appointments on the board</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Completed (all time)</span><span className="kpi-icon violet"><CheckCircle2 size={17} /></span></div>
          <div className="kpi-value">{db.ptAppointments.filter((a) => a.status === 'completed').length}</div>
          <div className="kpi-foot">{db.ptAppointments.filter((a) => a.status === 'no-show').length} no-shows</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Completion rate</span><span className="kpi-icon warn"><Repeat size={17} /></span></div>
          <div className="kpi-value">
            {(() => {
              const finished = db.ptAppointments.filter((a) => ['completed', 'no-show', 'cancelled'].includes(a.status)).length;
              const done = db.ptAppointments.filter((a) => a.status === 'completed').length;
              return finished ? Math.round((done / finished) * 100) : 0;
            })()}%
          </div>
          <div className="kpi-foot">of concluded sessions</div>
        </Card>
      </div>

      {view === 'schedule' && (
        <Card className="page-enter">
          <div className="card-header">
            <div className="flex gap-10" style={{ alignItems: 'center' }}>
              <IconButton title="Previous week" onClick={() => setWeekOffset((w) => w - 1)}><ChevronLeft size={15} /></IconButton>
              <div>
                <h3>{formatDate(weekDays[0], 'medium')} — {formatDate(weekDays[6], 'medium')}</h3>
                <div className="card-sub">{inWeek.length} appointments</div>
              </div>
              <IconButton title="Next week" onClick={() => setWeekOffset((w) => w + 1)}><ChevronRight size={15} /></IconButton>
            </div>
            {weekOffset !== 0 && <Button size="sm" variant="ghost" onClick={() => setWeekOffset(0)}>Today</Button>}
          </div>
          <div className="card-body">
            <div className="cal-grid">
              {weekDays.map((day) => {
                const dayAppts = inWeek.filter((a) => a.date === day).sort((a, b) => a.start.localeCompare(b.start));
                const d = parseISO(day);
                return (
                  <div key={day} className={cn('cal-day', day === today && 'today')}>
                    <div className="cal-day-head">
                      <span className="cal-dow">{DOW[(d.getDay() + 6) % 7]}</span>
                      <span className="cal-date">{d.getDate()}</span>
                    </div>
                    {dayAppts.length === 0 && <div className="text-xs text-muted" style={{ padding: '10px 2px' }}>—</div>}
                    {dayAppts.map((a) => {
                      const m = memberOf(a.memberId);
                      const t = trainerOf(a.trainerId);
                      return (
                        <div
                          key={a.id}
                          className="cal-event"
                          style={{
                            borderLeftColor: a.status === 'completed' ? 'var(--green-500)' : a.status === 'cancelled' ? 'var(--danger)' : a.status === 'no-show' ? 'var(--warn)' : 'var(--info)',
                            background: a.status === 'cancelled' ? 'var(--danger-bg)' : a.status === 'completed' ? 'var(--green-100)' : 'var(--info-bg)',
                            color: a.status === 'cancelled' ? 'var(--danger)' : a.status === 'completed' ? 'var(--green-700)' : 'var(--info)',
                            opacity: a.status === 'cancelled' ? 0.7 : 1,
                            cursor: 'pointer',
                          }}
                          onClick={() => { setEditing(a); }}
                          title={`${a.start} ${m?.firstName} with ${t?.name}`}
                        >
                          {a.start} {m?.firstName} {m?.lastName?.[0]}.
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
        <div className="flex-col gap-16 page-enter">
          <div className="toolbar">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: 190 }}>
              <option value="all">All statuses</option>
              {(['scheduled', 'completed', 'cancelled', 'no-show'] as PTStatus[]).map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
            <div className="grow" />
            <span className="text-sm text-muted">{list.length} sessions</span>
          </div>

          <Card flush>
            {list.length === 0 ? (
              <EmptyState icon={<CalendarClock />} title="No sessions match" action={<Button onClick={() => setCreateOpen(true)}>Book Session</Button>} />
            ) : (
              <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                <table className="table">
                  <thead>
                    <tr><th>Date &amp; time</th><th>Member</th><th>Trainer</th><th>Type</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
                  </thead>
                  <tbody>
                    {list.slice(0, 60).map((a) => {
                      const m = memberOf(a.memberId);
                      const t = trainerOf(a.trainerId);
                      return (
                        <tr key={a.id}>
                          <td>
                            <div className="cell-main">{formatDate(a.date)}</div>
                            <div className="cell-sub">{formatTime12(a.start)} – {formatTime12(a.end)}</div>
                          </td>
                          <td>
                            {m && (
                              <div className="flex gap-8">
                                <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />
                                <div>
                                  <div className="cell-main">{m.firstName} {m.lastName}</div>
                                  <div className="cell-sub">{m.memberId}</div>
                                </div>
                              </div>
                            )}
                          </td>
                          <td>{t?.name || '—'}</td>
                          <td><Badge variant="outline">{a.sessionType}</Badge></td>
                          <td>{statusBadge(a.status)}</td>
                          <td>
                            <div className="row-actions">
                              {a.status === 'scheduled' && can('pt:write') && (
                                <>
                                  <IconButton title="Mark completed" onClick={() => setStatus(a, 'completed')}><CheckCircle2 size={14} /></IconButton>
                                  <IconButton title="Mark no-show" onClick={() => setStatus(a, 'no-show')}><UserX size={14} /></IconButton>
                                  <IconButton title="Cancel" tone="danger" onClick={() => setStatus(a, 'cancelled')}><XCircle size={14} /></IconButton>
                                </>
                              )}
                              {can('pt:write') && <IconButton title="Edit" onClick={() => { setEditing(a); }}><Clock size={14} /></IconButton>}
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
        </div>
      )}

      {view === 'workload' && (
        <div className="page-enter flex-col gap-16">
          <div className="grid grid-3 stagger">
            {workload.map(({ t, count, hours }) => (
              <Card key={t.id} hover>
                <div className="card-pad">
                  <div className="flex gap-10">
                    <Avatar name={t.name} color={t.avatarColor} />
                    <div className="grow">
                      <div className="li-title">{t.name}</div>
                      <div className="li-sub">{t.specializations.slice(0, 2).join(' · ')}</div>
                    </div>
                    <Badge variant={count > 8 ? 'warn' : 'green'}>{count} this week</Badge>
                  </div>
                  <div className="mt-16">
                    <div className="flex-between text-sm mb-4">
                      <span className="text-muted">Coaching hours</span>
                      <strong>{hours}h</strong>
                    </div>
                    <ProgressBar value={Math.min(100, (hours / 30) * 100)} variant={hours > 24 ? 'warn' : undefined} />
                  </div>
                  <div className="text-sm text-muted mt-12">
                    {db.ptAppointments.filter((a) => a.trainerId === t.id && a.status === 'completed').length} sessions completed all-time
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Section title="Upcoming sessions" sub="Next appointments across the team">
            {upcoming.slice(0, 8).map((a) => {
              const m = memberOf(a.memberId);
              const t = trainerOf(a.trainerId);
              return (
                <div key={a.id} className="list-item">
                  <div className="notif-ico pt-upcoming"><CalendarClock size={15} /></div>
                  <div className="grow">
                    <div className="li-title">{m?.firstName} {m?.lastName} with {t?.name}</div>
                    <div className="li-sub">{formatDate(a.date, 'medium')} · {formatTime12(a.start)}–{formatTime12(a.end)} · {a.sessionType}</div>
                  </div>
                  <Badge variant="info">scheduled</Badge>
                </div>
              );
            })}
            {upcoming.length === 0 && <EmptyState title="No upcoming sessions" message="Book a session to fill the calendar." />}
          </Section>
        </div>
      )}

      <PTForm open={createOpen || !!editing} appointment={editing} onClose={() => { setCreateOpen(false); setEditing(null); }} />
    </>
  );
}

function PTForm({ open, appointment, onClose }: { open: boolean; appointment: PTAppointment | null; onClose: () => void }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState<any>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (appointment) {
      setForm({
        memberId: appointment.memberId, trainerId: appointment.trainerId, date: appointment.date,
        start: appointment.start, duration: String(minutesFromHHMM(appointment.end) - minutesFromHHMM(appointment.start)),
        sessionType: appointment.sessionType, recurrence: appointment.recurrence, notes: appointment.notes,
      });
    } else {
      setForm({
        memberId: db.members.find((m) => m.status !== 'expired')?.id || '',
        trainerId: db.trainers.find((t) => t.status === 'active')?.id || '',
        date: todayISO(), start: '17:00', duration: '60',
        sessionType: 'one-on-one', recurrence: 'none', notes: '',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, appointment?.id]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const endFromStart = (start: string, dur: number) => {
    const total = minutesFromHHMM(start) + dur;
    const h = Math.floor(total / 60) % 24;
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!form.memberId) errs.memberId = 'Select a member.';
    if (!form.trainerId) errs.trainerId = 'Select a trainer.';
    if (!form.date) errs.date = 'Date is required.';
    if (!form.start) errs.start = 'Start time is required.';
    const dur = Number(form.duration);
    if (!dur || dur < 15 || dur > 480) errs.duration = 'Duration must be 15–480 minutes.';

    if (!Object.keys(errs).length) {
      const end = endFromStart(form.start, dur);
      const conflict = trainerConflict(form.trainerId, form.date, form.start, end, db.ptAppointments, appointment?.id);
      if (conflict) {
        const m = db.members.find((x) => x.id === conflict.memberId);
        errs.trainerId = `Trainer already booked ${formatTime12(conflict.start)}–${formatTime12(conflict.end)} with ${m ? `${m.firstName} ${m.lastName}` : 'another client'} on this date.`;
      }
    }
    setErrors(errs);
    if (Object.keys(errs).length) { toast('error', 'Scheduling conflict', errs.trainerId || 'Check the form.'); return; }

    const end = endFromStart(form.start, dur);

    if (appointment) {
      const __okW2 = mutate((d) => {
        const a = d.ptAppointments.find((x) => x.id === appointment.id);
        if (!a) return;
        Object.assign(a, {
          memberId: form.memberId, trainerId: form.trainerId, date: form.date,
          start: form.start, end, sessionType: form.sessionType, recurrence: form.recurrence, notes: form.notes,
        });
      }, { action: 'Rescheduled PT session', target: `${form.date} ${form.start}`, route: '/pt' });
      if (__okW2) toast('success', 'Session updated');
    } else {
      const make = (date: string) => ({
        id: uid('pt'), memberId: form.memberId, trainerId: form.trainerId, date,
        start: form.start, end, sessionType: form.sessionType, status: 'scheduled' as PTStatus,
        notes: form.notes, recurrence: form.recurrence, createdAt: todayISO(),
      });
      const repeat = form.recurrence === 'weekly' ? 4 : form.recurrence === 'biweekly' ? 4 : 1;
      const __okW3 = mutate((d) => {
        for (let i = 0; i < repeat; i++) {
          const date = addDays(form.date, i * (form.recurrence === 'biweekly' ? 14 : 7));
          // guard each recurrence against conflicts
          const conflict = trainerConflict(form.trainerId, date, form.start, end, d.ptAppointments);
          if (!conflict) d.ptAppointments.push(make(date));
        }
      }, { action: repeat > 1 ? `Booked ${repeat} recurring PT sessions` : 'Booked PT session', target: `${form.date} ${form.start}`, route: '/pt' });
      if (__okW3) toast('success', repeat > 1 ? 'Recurring sessions booked' : 'Session booked', repeat > 1 ? `${repeat} dates scheduled without conflicts.` : undefined);
    }
    onClose();
  };

  const member = db.members.find((m) => m.id === form.memberId);
  const trainer = db.trainers.find((t) => t.id === form.trainerId);

  return (
    <Modal
      open={open} onClose={onClose}
      title={appointment ? 'Edit PT Session' : 'Book Personal Training Session'}
      sub="Overlapping bookings for the same trainer are blocked automatically"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{appointment ? 'Save Changes' : 'Book Session'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Member" required error={errors.memberId} className="span-2">
          <Select value={form.memberId} invalid={!!errors.memberId} onChange={(e) => set('memberId', e.target.value)}>
            {db.members.filter((m) => m.status !== 'expired').map((m) => (
              <option key={m.id} value={m.id}>{m.firstName} {m.lastName} — {m.memberId}</option>
            ))}
          </Select>
        </Field>
        <Field label="Trainer" required error={errors.trainerId} className="span-2">
          <Select value={form.trainerId} invalid={!!errors.trainerId} onChange={(e) => set('trainerId', e.target.value)}>
            {db.trainers.filter((t) => t.status === 'active').map((t) => (
              <option key={t.id} value={t.id}>{t.name} — {t.specializations.join(', ')}</option>
            ))}
          </Select>
        </Field>
        <Field label="Date" required error={errors.date}>
          <Input type="date" value={form.date} invalid={!!errors.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Start time" required>
          <Input type="time" value={form.start} onChange={(e) => set('start', e.target.value)} />
        </Field>
        <Field label="Duration" required error={errors.duration}>
          <Select value={form.duration} invalid={!!errors.duration} onChange={(e) => set('duration', e.target.value)}>
            {[30, 45, 60, 75, 90, 120].map((d) => <option key={d} value={d}>{d} minutes</option>)}
          </Select>
        </Field>
        <Field label="Ends at">
          <Input value={form.start && form.duration ? endFromStart(form.start, Number(form.duration)) : ''} disabled />
        </Field>
        <Field label="Session type">
          <Select value={form.sessionType} onChange={(e) => set('sessionType', e.target.value)}>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </Field>
        <Field label="Recurrence" hint="Conflicts are checked for every generated date">
          <Select value={form.recurrence} onChange={(e) => set('recurrence', e.target.value)}>
            <option value="none">One-off session</option>
            <option value="weekly">Weekly × 4</option>
            <option value="biweekly">Every 2 weeks × 4</option>
          </Select>
        </Field>
        <Field label="Notes" className="span-2">
          <Textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} placeholder="Focus areas, goals, restrictions…" />
        </Field>

        {member && trainer && (
          <div className="span-2 flex gap-8 wrap">
            <Badge variant="green">{member.firstName} {member.lastName}</Badge>
            <Badge variant="violet">{trainer.name}</Badge>
            <Badge variant="outline"><Users size={11} /> {db.ptAppointments.filter((a) => a.memberId === member.id && a.status !== 'cancelled').length} sessions together</Badge>
          </div>
        )}
        {errors.trainerId && errors.trainerId.includes('already booked') && (
          <div className="span-2 alert alert-danger"><AlertTriangle /><span>{errors.trainerId}</span></div>
        )}
      </div>
    </Modal>
  );
}
