// MODULE 5 — Trainers & Staff
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  UserPlus, Pencil, Archive, ArchiveRestore, Users, CalendarDays, Clock, Star,
  Phone, Mail, ShieldCheck, BadgeCheck,
} from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, Button, Badge, Avatar, Tabs, Modal, Field, Input, Select,
  Textarea, EmptyState, Switch, ProgressBar, Section, statusVariant,
} from '../components/ui';
import { addDays, businessDateOf, cn, formatDate, todayISO, uid } from '../lib/utils';
import { trainerUtilization, weekStartOf, weekEndOf } from '../lib/business';
import type { Trainer, TrainerSpecialization, StaffUser, Role } from '../data/types';

const SPECIALIZATIONS: TrainerSpecialization[] = ['Strength', 'Cardio', 'HIIT', 'Yoga', 'Pilates', 'CrossFit', 'Functional Training', 'Weight Loss', 'Rehabilitation', 'Boxing', 'Nutrition'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function TrainersPage() {
  const { db, mutate, confirm, toast, can } = useStore();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<'trainers' | 'staff'>('trainers');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Trainer | null>(null);
  const [assignTrainer, setAssignTrainer] = useState<Trainer | null>(null);
  const [staffFormOpen, setStaffFormOpen] = useState(false);
  const today = todayISO();

  useEffect(() => {
    if (params.get('action') === 'new') { setEditing(null); setFormOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // One shared calendar week (Monday-start) — same definition as Classes & PT.
  const weekStart = weekStartOf(today);
  const weekEnd = weekEndOf(today);
  const next7End = addDays(today, 7);

  const trainerStats = useMemo(() => {
    return db.trainers.map((t) => {
      const assigned = db.members.filter((m) => m.assignedTrainerId === t.id);
      const upcomingClasses = db.classSessions.filter((c) => c.trainerId === t.id && c.date >= today && c.date <= next7End && !c.archived).length;
      const upcomingPT = db.ptAppointments.filter((p) => p.trainerId === t.id && p.date >= today && p.date <= next7End && p.status === 'scheduled').length;
      const completedPT = db.ptAppointments.filter((p) => p.trainerId === t.id && p.status === 'completed').length;
      const load = trainerUtilization(t.id, db.ptAppointments, weekStart, weekEnd);
      return { t, assigned: assigned.length, upcomingClasses, upcomingPT, completedPT, load };
    });
  }, [db, today, weekStart, weekEnd, next7End]);

  const activeTrainers = trainerStats.filter((x) => x.t.status === 'active');
  const archivedTrainers = trainerStats.filter((x) => x.t.status === 'archived');

  const handleArchive = async (t: Trainer) => {
    const ok = await confirm({
      title: t.status === 'archived' ? `Restore ${t.name}?` : `Archive ${t.name}?`,
      message: t.status === 'archived'
        ? 'The trainer returns to the active roster.'
        : 'The trainer is removed from scheduling but past sessions and member assignments remain in history.',
      confirmLabel: t.status === 'archived' ? 'Restore' : 'Archive trainer',
      tone: t.status === 'archived' ? 'info' : 'warn',
    });
    if (!ok) return;
    const __okW0 = mutate((d) => { const tr = d.trainers.find((x) => x.id === t.id); if (tr) tr.status = tr.status === 'active' ? 'archived' : 'active'; },
      { action: t.status === 'archived' ? 'Restored trainer' : 'Archived trainer', target: t.name, route: '/trainers' });
    if (__okW0) toast('success', t.status === 'archived' ? 'Trainer restored' : 'Trainer archived', t.name);
  };

  return (
    <>
      <PageHeader
        title="Trainers & Staff"
        desc="Your coaching team and front-desk accounts — roster, availability, workload and permissions."
        actions={
          <>
            <Tabs
              tabs={[{ id: 'trainers', label: 'Trainers', count: activeTrainers.length }, { id: 'staff', label: 'Staff accounts', count: db.staff.length }]}
              active={tab}
              onChange={(v) => setTab(v as any)}
            />
            {can('staff:write') && tab === 'trainers' && (
              <Button icon={<UserPlus size={15} />} onClick={() => { setEditing(null); setFormOpen(true); }}>Add Trainer</Button>
            )}
            {can('staff:write') && tab === 'staff' && (
              <Button icon={<UserPlus size={15} />} onClick={() => setStaffFormOpen(true)}>Add Staff</Button>
            )}
          </>
        }
      />

      {tab === 'trainers' && (
        <>
          <div className="grid grid-kpi stagger mb-20">
            <Card className="kpi">
              <div className="kpi-top"><span className="kpi-label">Active trainers</span><span className="kpi-icon"><Users size={17} /></span></div>
              <div className="kpi-value">{activeTrainers.length}</div>
              <div className="kpi-foot">{archivedTrainers.length} archived</div>
            </Card>
            <Card className="kpi">
              <div className="kpi-top"><span className="kpi-label">Assigned members</span><span className="kpi-icon info"><Star size={17} /></span></div>
              <div className="kpi-value">{db.members.filter((m) => m.assignedTrainerId).length}</div>
              <div className="kpi-foot">members with a coach</div>
            </Card>
            <Card className="kpi">
              <div className="kpi-top"><span className="kpi-label">Classes this week</span><span className="kpi-icon violet"><CalendarDays size={17} /></span></div>
              <div className="kpi-value">{db.classSessions.filter((c) => c.date >= weekStart && c.date <= weekEnd && !c.archived).length}</div>
              <div className="kpi-foot">Mon–Sun calendar week</div>
            </Card>
            <Card className="kpi">
              <div className="kpi-top"><span className="kpi-label">PT sessions upcoming</span><span className="kpi-icon warn"><Clock size={17} /></span></div>
              <div className="kpi-value">{db.ptAppointments.filter((p) => p.date >= today && p.date <= next7End && p.status === 'scheduled').length}</div>
              <div className="kpi-foot">next 7 days</div>
            </Card>
          </div>

          {activeTrainers.length === 0 && archivedTrainers.length === 0 ? (
            <Card><EmptyState title="No trainers yet" message="Add your coaching team to schedule classes and PT sessions." action={<Button onClick={() => { setEditing(null); setFormOpen(true); }}>Add Trainer</Button>} /></Card>
          ) : (
            <div className="grid grid-3 stagger">
              {activeTrainers.map(({ t, assigned, upcomingClasses, upcomingPT, completedPT, load }) => (
                <Card key={t.id} hover className="flex-col">
                  <div className="card-pad flex-col grow" style={{ gap: 12 }}>
                    <div className="flex gap-12">
                      <Avatar name={t.name} color={t.avatarColor} size="lg" />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="semibold" style={{ fontSize: 15 }}>{t.name}</div>
                        <div className="text-xs text-muted mono">{t.staffId}</div>
                        <div className="flex gap-4 wrap mt-4">
                          <Badge variant="outline" style={{ textTransform: 'capitalize' }}>{t.employment}</Badge>
                          <Badge variant="green">{t.experienceYears} yrs</Badge>
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-4 wrap">
                      {t.specializations.map((s) => <Badge key={s} variant="violet">{s}</Badge>)}
                    </div>

                    <p className="text-sm text-muted" style={{ minHeight: 40 }}>{t.bio}</p>

                    <div className="flex-col gap-6">
                      <div className="flex-between text-sm"><span className="text-muted">Assigned members</span><strong>{assigned}</strong></div>
                      <div className="flex-between text-sm"><span className="text-muted">Next 7 days</span><strong>{upcomingClasses} classes · {upcomingPT} PT</strong></div>
                      <div className="flex-between text-sm"><span className="text-muted">PT completed</span><strong>{completedPT}</strong></div>
                      <div>
                        <div className="flex-between text-sm mb-4"><span className="text-muted">Workload</span><span className="progress-label">{load}%</span></div>
                        <ProgressBar value={load} variant={load > 80 ? 'danger' : load > 55 ? 'warn' : undefined} />
                      </div>
                    </div>

                    <div className="text-sm text-muted flex gap-12 wrap" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                      <span className="flex gap-4" style={{ alignItems: 'center' }}><Phone size={12} /> {t.phone}</span>
                      <span className="flex gap-4 truncate" style={{ alignItems: 'center' }}><Mail size={12} /> {t.email}</span>
                    </div>

                    {can('staff:write') && (
                      <div className="flex gap-8" style={{ marginTop: 'auto' }}>
                        <Button size="sm" variant="secondary" block icon={<Users size={14} />} onClick={() => setAssignTrainer(t)}>Assign members</Button>
                        <Button size="sm" variant="secondary" block icon={<Pencil size={14} />} onClick={() => { setEditing(t); setFormOpen(true); }}>Edit</Button>
                        <Button size="sm" variant="ghost" icon={t.status === 'archived' ? <ArchiveRestore size={14} /> : <Archive size={14} />} onClick={() => handleArchive(t)} />
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}

          {archivedTrainers.length > 0 && (
            <>
              <div className="section-title mt-20 mb-12">Archived trainers</div>
              <div className="grid grid-3">
                {archivedTrainers.map(({ t }) => (
                  <Card key={t.id}>
                    <div className="card-pad flex gap-10" style={{ alignItems: 'center', opacity: 0.75 }}>
                      <Avatar name={t.name} color={t.avatarColor} />
                      <div className="grow">
                        <div className="li-title">{t.name}</div>
                        <div className="li-sub">{t.specializations.join(' · ')}</div>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => handleArchive(t)}><ArchiveRestore size={14} /> Restore</Button>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {tab === 'staff' && (
        <>
          <div className="alert alert-info mb-16">
            <ShieldCheck />
            <span>
              <strong>Demo permission model.</strong> Each role sees only what it needs — receptionists never see P&amp;L,
              trainers never see payment records. In production these rules are enforced on the server.
            </span>
          </div>

          <Card flush>
            {db.staff.length === 0 ? (
              <EmptyState title="No staff accounts" />
            ) : (
              <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                <table className="table">
                  <thead>
                    <tr><th>User</th><th>Role</th><th>Contact</th><th>Linked profile</th><th>Status</th><th>Last active</th></tr>
                  </thead>
                  <tbody>
                    {db.staff.map((s) => {
                      const linkedTrainer = db.trainers.find((t) => t.id === s.linkedTrainerId);
                      const linkedMember = db.members.find((m) => m.id === s.linkedMemberId);
                      return (
                        <tr key={s.id}>
                          <td>
                            <div className="flex gap-10">
                              <Avatar name={s.name} size="sm" color={s.role === 'owner' ? '#0F1D15' : undefined} />
                              <div>
                                <div className="cell-main">{s.name}</div>
                                <div className="cell-sub mono">{s.userId}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <Badge variant={s.role === 'owner' ? 'green' : s.role === 'manager' ? 'info' : s.role === 'trainer' ? 'violet' : 'outline'}>
                              <BadgeCheck size={11} /> {s.role}
                            </Badge>
                          </td>
                          <td>
                            <div className="text-sm">{s.email}</div>
                            <div className="cell-sub">{s.phone}</div>
                          </td>
                          <td className="text-sm">{linkedTrainer ? linkedTrainer.name : linkedMember ? `${linkedMember.firstName} ${linkedMember.lastName}` : '—'}</td>
                          <td><Badge variant={s.status === 'active' ? 'green' : 'danger'} dot>{s.status}</Badge></td>
                          <td className="text-sm text-muted">{s.lastLoginAt ? formatDate(businessDateOf(s.lastLoginAt)) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Section title="Role capabilities" className="mt-16">
            <div className="grid grid-2" style={{ gap: 10 }}>
              {[
                ['Owner', 'Everything: settings, data management, finance, staff.'],
                ['Manager', 'Operations + finance + reports; no data-reset rights.'],
                ['Receptionist', 'Member registration, check-ins, bookings, payments.'],
                ['Trainer', 'Member profiles, classes, workouts, PT — no financials.'],
                ['Member', 'Member Portal only — own data exclusively.'],
              ].map(([role, desc]) => (
                <div key={role} className="list-item" style={{ padding: '9px 0' }}>
                  <Badge variant="outline" style={{ minWidth: 105, justifyContent: 'center' }}>{role}</Badge>
                  <div className="grow li-sub">{desc}</div>
                </div>
              ))}
            </div>
          </Section>
        </>
      )}

      <TrainerForm open={formOpen} onClose={() => setFormOpen(false)} trainer={editing} />
      <AssignMembersModal trainer={assignTrainer} onClose={() => setAssignTrainer(null)} />
      <StaffForm open={staffFormOpen} onClose={() => setStaffFormOpen(false)} />
    </>
  );
}

function TrainerForm({ open, onClose, trainer }: { open: boolean; onClose: () => void; trainer: Trainer | null }) {
  const { mutate, toast, db } = useStore();
  const [form, setForm] = useState<any>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (trainer) {
      setForm({
        name: trainer.name, phone: trainer.phone, email: trainer.email,
        specializations: [...trainer.specializations], experienceYears: String(trainer.experienceYears),
        employment: trainer.employment, bio: trainer.bio, hourlyRate: String(trainer.hourlyRate),
        availability: trainer.availability.map((a) => ({ ...a })),
      });
    } else {
      setForm({
        name: '', phone: '', email: '', specializations: ['Strength'], experienceYears: '3',
        employment: 'full-time', bio: '', hourlyRate: '2000',
        availability: [1, 2, 3, 4, 5].map((day) => ({ day, start: '07:00', end: '18:00' })),
      });
    }
  }, [open, trainer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!form.name?.trim()) errs.name = 'Name is required.';
    if (!form.phone?.trim()) errs.phone = 'Phone is required.';
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Invalid email.';
    setErrors(errs);
    if (Object.keys(errs).length) { toast('error', 'Check the form'); return; }

    if (trainer) {
      const __okW1 = mutate((d) => {
        const t = d.trainers.find((x) => x.id === trainer.id);
        if (!t) return;
        Object.assign(t, {
          name: form.name.trim(), phone: form.phone, email: form.email,
          specializations: form.specializations, experienceYears: Number(form.experienceYears) || 0,
          employment: form.employment, bio: form.bio, hourlyRate: Number(form.hourlyRate) || 0,
          availability: form.availability,
        });
      }, { action: 'Edited trainer', target: form.name, route: '/trainers' });
      if (__okW1) toast('success', 'Trainer updated');
    } else {
      const __okW2 = mutate((d) => {
        d.trainers.push({
          id: uid('tr'), staffId: `TCH-${String(d.trainers.length + 1).padStart(3, '0')}`,
          name: form.name.trim(), phone: form.phone, email: form.email,
          specializations: form.specializations, experienceYears: Number(form.experienceYears) || 0,
          employment: form.employment, status: 'active', joinedAt: todayISO(),
          avatarColor: undefined as any, bio: form.bio, availability: form.availability,
          hourlyRate: Number(form.hourlyRate) || 0,
        });
      }, { action: 'Added trainer', target: form.name, route: '/trainers' });
      if (__okW2) toast('success', 'Trainer added', `${form.name} is now on the roster.`);
    }
    onClose();
  };

  const toggleSpec = (s: TrainerSpecialization) =>
    set('specializations', form.specializations.includes(s) ? form.specializations.filter((x: string) => x !== s) : [...form.specializations, s]);

  const updateAvail = (day: number, key: 'start' | 'end', value: string) =>
    set('availability', form.availability.map((a: any) => (a.day === day ? { ...a, [key]: value } : a)));

  const toggleDay = (day: number) => {
    const exists = form.availability.some((a: any) => a.day === day);
    set('availability', exists ? form.availability.filter((a: any) => a.day !== day) : [...form.availability, { day, start: '07:00', end: '18:00' }]);
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={trainer ? `Edit ${trainer.name}` : 'Add Trainer'}
      sub="Specialization drives class and PT recommendations"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{trainer ? 'Save Changes' : 'Add Trainer'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Full name" required error={errors.name}>
          <Input value={form.name || ''} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Bilal Ahmed" />
        </Field>
        <Field label="Phone" required error={errors.phone}>
          <Input value={form.phone || ''} invalid={!!errors.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Email" error={errors.email}>
          <Input value={form.email || ''} invalid={!!errors.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="Experience (years)">
          <Input type="number" value={form.experienceYears || ''} onChange={(e) => set('experienceYears', e.target.value)} />
        </Field>
        <Field label="Employment type">
          <Select value={form.employment} onChange={(e) => set('employment', e.target.value)}>
            <option value="full-time">Full-time</option>
            <option value="part-time">Part-time</option>
            <option value="contract">Contract</option>
          </Select>
        </Field>
        <Field label={`Hourly rate (${db.settings.currencySymbol})`}>
          <Input type="number" value={form.hourlyRate || ''} onChange={(e) => set('hourlyRate', e.target.value)} />
        </Field>

        <div className="span-2">
          <div className="section-title mb-8">Specializations</div>
          <div className="flex gap-6 wrap">
            {SPECIALIZATIONS.map((s) => (
              <button
                key={s}
                className="chip"
                style={form.specializations?.includes(s) ? { background: 'var(--violet-bg)', borderColor: 'var(--violet)', color: 'var(--violet)' } : undefined}
                onClick={() => toggleSpec(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="span-2">
          <div className="section-title mb-8">Weekly availability</div>
          <div className="flex-col gap-8">
            {DAYS.map((label, day) => {
              const slot = (form.availability || []).find((a: any) => a.day === day);
              return (
                <div key={day} className="flex gap-10" style={{ alignItems: 'center' }}>
                  <label className="check-row" style={{ width: 96 }}>
                    <input type="checkbox" checked={!!slot} onChange={() => toggleDay(day)} />
                    {label}
                  </label>
                  {slot ? (
                    <div className="flex gap-6">
                      <Input type="time" value={slot.start} onChange={(e) => updateAvail(day, 'start', e.target.value)} style={{ width: 130 }} />
                      <span className="text-muted">–</span>
                      <Input type="time" value={slot.end} onChange={(e) => updateAvail(day, 'end', e.target.value)} style={{ width: 130 }} />
                    </div>
                  ) : (
                    <span className="text-sm text-muted">Unavailable</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <Field label="Bio" className="span-2">
          <Textarea value={form.bio || ''} onChange={(e) => set('bio', e.target.value)} placeholder="Coaching style, background, achievements…" />
        </Field>
      </div>
    </Modal>
  );
}

function AssignMembersModal({ trainer, onClose }: { trainer: Trainer | null; onClose: () => void }) {
  const { db, mutate, toast } = useStore();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');

  useEffect(() => {
    if (trainer) {
      setSelected(new Set(db.members.filter((m) => m.assignedTrainerId === trainer.id).map((m) => m.id)));
      setQ('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainer?.id]);

  if (!trainer) return null;

  const list = db.members
    .filter((m) => m.status !== 'expired')
    .filter((m) => !q || `${m.firstName} ${m.lastName}`.toLowerCase().includes(q.toLowerCase()) || m.memberId.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 40);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const save = () => {
    const __okW3 = mutate((d) => {
      d.members.forEach((m) => {
        if (selected.has(m.id)) m.assignedTrainerId = trainer.id;
        else if (m.assignedTrainerId === trainer.id) m.assignedTrainerId = null;
      });
    }, { action: 'Assigned members to trainer', target: `${trainer.name} · ${selected.size} members`, route: '/trainers' });
    if (__okW3) toast('success', 'Assignments updated', `${selected.size} member(s) now work with ${trainer.name}.`);
    onClose();
  };

  return (
    <Modal
      open onClose={onClose}
      title={`Assign members to ${trainer.name}`}
      sub="Members appear in the trainer's client list"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save {selected.size} assignment(s)</Button>
        </>
      }
    >
      <div className="search mb-12">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members…" aria-label="Search members" />
      </div>
      <div style={{ maxHeight: 340, overflowY: 'auto' }}>
        {list.map((m) => (
          <label key={m.id} className="list-item" style={{ cursor: 'pointer' }}>
            <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} style={{ accentColor: 'var(--green-500)' }} />
            <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />
            <div className="grow">
              <div className="li-title">{m.firstName} {m.lastName}</div>
              <div className="li-sub">{m.memberId}</div>
            </div>
            {m.assignedTrainerId && m.assignedTrainerId !== trainer.id && <Badge variant="warn">Assigned elsewhere</Badge>}
          </label>
        ))}
      </div>
    </Modal>
  );
}

function StaffForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: 'receptionist' as Role, linkedTrainerId: '' });
  const [err, setErr] = useState('');

  useEffect(() => { if (open) setForm({ name: '', email: '', phone: '', role: 'receptionist', linkedTrainerId: '' }); }, [open]);

  const submit = () => {
    if (!form.name.trim() || !form.email.trim()) { setErr('Name and email are required.'); return; }
    const __okW4 = mutate((d) => {
      d.staff.push({
        id: uid('st'), userId: form.email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, ''),
        name: form.name.trim(), role: form.role, phone: form.phone, email: form.email.trim(),
        status: 'active',
        linkedTrainerId: form.role === 'trainer' ? form.linkedTrainerId || undefined : undefined,
        createdAt: todayISO(),
      });
    }, { action: 'Created staff account', target: `${form.name} (${form.role})`, route: '/trainers' });
    if (__okW4) toast('success', 'Staff account created', 'Demo accounts are not real logins — production auth is server-side.');
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title="Add Staff Account"
      sub="Foundation for role-based access in production"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Create Account</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Full name" required className="span-2">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Email" required>
          <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Phone">
          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="Role" className="span-2" error={err}>
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            <option value="manager">Manager</option>
            <option value="receptionist">Receptionist</option>
            <option value="trainer">Trainer</option>
            <option value="member">Member (portal)</option>
          </Select>
        </Field>
        {form.role === 'trainer' && (
          <Field label="Link to trainer profile" className="span-2">
            <Select value={form.linkedTrainerId} onChange={(e) => setForm({ ...form, linkedTrainerId: e.target.value })}>
              <option value="">Not linked</option>
              {db.trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
        )}
        <div className="span-2 alert alert-warn">
          <ShieldCheck />
          <span>Demo only: creating an account here does not create real credentials or send emails.</span>
        </div>
      </div>
    </Modal>
  );
}
