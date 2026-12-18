// MODULE 7 — Workout Plans, Exercise Library & Logging
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, Pencil, Trash2, Archive, ArchiveRestore, Users, Dumbbell, ClipboardList,
  ChevronUp, ChevronDown, X, CheckCircle2, Activity,
} from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, Button, Badge, Avatar, Tabs, Modal, Field, Input, Select,
  Textarea, EmptyState, Section, IconButton, Th,
} from '../components/ui';
import { todayISO, formatDate, uid, cn } from '../lib/utils';
import type { WorkoutPlan, Exercise, PlanExercise } from '../data/types';

const GOALS = ['Fat Loss', 'Muscle Gain', 'Strength', 'Endurance', 'General Fitness'];
const DIFFS = ['Beginner', 'Intermediate', 'Advanced'] as const;
const MUSCLE_GROUPS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Glutes', 'Hamstrings', 'Cardio', 'Full Body', 'Flexibility', 'Plyometrics'];

export default function WorkoutsPage() {
  const { db, mutate, confirm, toast, can } = useStore();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<'plans' | 'exercises' | 'logs'>('plans');
  const [planFormOpen, setPlanFormOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<WorkoutPlan | null>(null);
  const [assignPlan, setAssignPlan] = useState<WorkoutPlan | null>(null);
  const [exFormOpen, setExFormOpen] = useState(false);
  const [editingEx, setEditingEx] = useState<Exercise | null>(null);
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => {
    if (params.get('action') === 'new') { setEditingPlan(null); setPlanFormOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const activePlans = db.workoutPlans.filter((p) => !p.archived);
  const archivedPlans = db.workoutPlans.filter((p) => p.archived);

  const handleArchive = async (p: WorkoutPlan) => {
    const ok = await confirm({
      title: p.archived ? `Restore ${p.name}?` : `Archive ${p.name}?`,
      message: p.archived ? 'The plan becomes available for assignment again.' : 'Assigned members keep their history; the plan hides from new assignments.',
      confirmLabel: p.archived ? 'Restore' : 'Archive',
      tone: 'warn',
    });
    if (!ok) return;
    const __okW0 = mutate((d) => { const pl = d.workoutPlans.find((x) => x.id === p.id); if (pl) pl.archived = !pl.archived; },
      { action: p.archived ? 'Restored workout plan' : 'Archived workout plan', target: p.name, route: '/workouts' });
    if (__okW0) toast('success', p.archived ? 'Plan restored' : 'Plan archived');
  };

  const handleDeletePlan = async (p: WorkoutPlan) => {
    const ok = await confirm({
      title: `Delete ${p.name}?`,
      message: 'Workout logs already recorded keep their own entries. This removes the template only.',
      confirmLabel: 'Delete plan', tone: 'danger',
    });
    if (!ok) return;
    const __okW1 = mutate((d) => { d.workoutPlans = d.workoutPlans.filter((x) => x.id !== p.id); },
      { action: 'Deleted workout plan', target: p.name, route: '/workouts' });
    if (__okW1) toast('success', 'Plan deleted');
  };

  const exName = (id: string) => db.exercises.find((e) => e.id === id)?.name || 'Exercise';

  return (
    <>
      <PageHeader
        title="Workout Plans"
        desc="Program design, exercise library and training logs — coach-built, member-ready."
        actions={
          <>
            <Tabs
              tabs={[
                { id: 'plans', label: 'Plans', count: activePlans.length },
                { id: 'exercises', label: 'Exercise Library', count: db.exercises.length },
                { id: 'logs', label: 'Training Logs', count: db.workoutSessions.length },
              ]}
              active={tab}
              onChange={(v) => setTab(v as any)}
            />
            {tab === 'plans' && can('workouts:write') && (
              <Button icon={<Plus size={15} />} onClick={() => { setEditingPlan(null); setPlanFormOpen(true); }}>Create Plan</Button>
            )}
            {tab === 'exercises' && can('workouts:write') && (
              <Button icon={<Plus size={15} />} onClick={() => { setEditingEx(null); setExFormOpen(true); }}>Add Exercise</Button>
            )}
            {tab === 'logs' && (
              <Button icon={<Plus size={15} />} onClick={() => setLogOpen(true)}>Log Workout</Button>
            )}
          </>
        }
      />

      {tab === 'plans' && (
        <>
          {activePlans.length === 0 ? (
            <Card><EmptyState icon={<ClipboardList />} title="No workout plans" message="Build your first training program." action={<Button onClick={() => { setEditingPlan(null); setPlanFormOpen(true); }}>Create Plan</Button>} /></Card>
          ) : (
            <div className="grid grid-3 stagger">
              {activePlans.map((p) => (
                <Card key={p.id} hover className="flex-col">
                  <div className="card-pad flex-col grow" style={{ gap: 10 }}>
                    <div className="flex-between">
                      <Badge variant="green">{p.goal}</Badge>
                      <Badge variant="outline">{p.difficulty}</Badge>
                    </div>
                    <div>
                      <div className="semibold" style={{ fontSize: 15 }}>{p.name}</div>
                      <p className="text-sm text-muted mt-4">{p.description}</p>
                    </div>
                    <div className="flex gap-12 text-sm text-muted">
                      <span>{p.durationWeeks} weeks</span>
                      <span>·</span>
                      <span>{p.daysPerWeek}×/week</span>
                      <span>·</span>
                      <span>{p.exercises.length} exercises</span>
                    </div>

                    <div className="flex-col gap-4">
                      {p.exercises.slice(0, 4).map((pe, i) => (
                        <div key={i} className="flex-between text-sm" style={{ padding: '3px 0' }}>
                          <span className="truncate" style={{ maxWidth: 190 }}>{i + 1}. {exName(pe.exerciseId)}</span>
                          <span className="text-muted nowrap">{pe.sets} × {pe.reps}</span>
                        </div>
                      ))}
                      {p.exercises.length > 4 && <div className="text-xs text-muted">+{p.exercises.length - 4} more…</div>}
                    </div>

                    <div className="flex-between" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                      <div className="flex gap-6">
                        <div className="avatar-stack flex" style={{ marginLeft: 4 }}>
                          {p.assignedMemberIds.slice(0, 4).map((mid) => {
                            const m = db.members.find((x) => x.id === mid);
                            return m ? <Avatar key={mid} name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" /> : null;
                          })}
                        </div>
                        <span className="text-sm text-muted" style={{ alignSelf: 'center' }}>{p.assignedMemberIds.length} assigned</span>
                      </div>
                    </div>

                    {can('workouts:write') && (
                      <div className="flex gap-6" style={{ marginTop: 'auto' }}>
                        <Button size="sm" variant="secondary" block icon={<Pencil size={13} />} onClick={() => { setEditingPlan(p); setPlanFormOpen(true); }}>Edit</Button>
                        <Button size="sm" variant="secondary" block icon={<Users size={13} />} onClick={() => setAssignPlan(p)}>Assign</Button>
                        <IconButton title={p.archived ? 'Restore' : 'Archive'} onClick={() => handleArchive(p)}>{p.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}</IconButton>
                        <IconButton title="Delete" tone="danger" onClick={() => handleDeletePlan(p)}><Trash2 size={14} /></IconButton>
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}

          {archivedPlans.length > 0 && (
            <>
              <div className="section-title mt-20 mb-12">Archived</div>
              <div className="grid grid-3">
                {archivedPlans.map((p) => (
                  <Card key={p.id}>
                    <div className="card-pad flex-between">
                      <div>
                        <div className="li-title">{p.name}</div>
                        <div className="li-sub">{p.goal} · {p.exercises.length} exercises</div>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => handleArchive(p)}><ArchiveRestore size={14} /> Restore</Button>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {tab === 'exercises' && (
        <Card flush>
          {db.exercises.length === 0 ? (
            <EmptyState title="No exercises" action={<Button onClick={() => { setEditingEx(null); setExFormOpen(true); }}>Add Exercise</Button>} />
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table">
                <thead>
                  <tr><th>Exercise</th><th>Muscle group</th><th>Equipment</th><th>Difficulty</th><th>Instructions</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
                </thead>
                <tbody>
                  {db.exercises.map((e) => (
                    <tr key={e.id}>
                      <td className="cell-main">{e.name}</td>
                      <td><Badge variant="outline">{e.muscleGroup}</Badge></td>
                      <td>{e.equipment}</td>
                      <td><Badge variant={e.difficulty === 'Advanced' ? 'warn' : e.difficulty === 'Intermediate' ? 'info' : 'green'}>{e.difficulty}</Badge></td>
                      <td className="text-sm text-muted" style={{ maxWidth: 340 }}>{e.instructions}</td>
                      <td>
                        <div className="row-actions">
                          {can('workouts:write') && <IconButton title="Edit" onClick={() => { setEditingEx(e); setExFormOpen(true); }}><Pencil size={14} /></IconButton>}
                          {can('workouts:write') && <IconButton title="Delete" tone="danger" onClick={async () => {
                            const used = db.workoutPlans.some((p) => p.exercises.some((x) => x.exerciseId === e.id));
                            if (used) { toast('warning', 'Exercise in use', 'Remove it from workout plans before deleting.'); return; }
                            const ok = await confirm({ title: `Delete ${e.name}?`, message: 'This cannot be undone.', confirmLabel: 'Delete', tone: 'danger' });
                            if (!ok) return;
                            const __okW2 = mutate((d) => { d.exercises = d.exercises.filter((x) => x.id !== e.id); });
                            if (__okW2) toast('success', 'Exercise deleted');
                          }}><Trash2 size={14} /></IconButton>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'logs' && (
        <Card flush>
          {db.workoutSessions.length === 0 ? (
            <EmptyState icon={<Activity />} title="No training logs" message="Record the first workout session." action={<Button onClick={() => setLogOpen(true)}>Log Workout</Button>} />
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table">
                <thead>
                  <tr><th>Date</th><th>Member</th><th>Session</th><th>Plan</th><th>Completion</th><th>Notes</th></tr>
                </thead>
                <tbody>
                  {[...db.workoutSessions].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 50).map((s) => {
                    const m = db.members.find((x) => x.id === s.memberId);
                    const plan = db.workoutPlans.find((p) => p.id === s.planId);
                    const done = s.entries.filter((e) => e.completed).length;
                    return (
                      <tr key={s.id}>
                        <td className="nowrap">{formatDate(s.date)}</td>
                        <td>
                          {m ? (
                            <div className="flex gap-8">
                              <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />
                              <span className="cell-main">{m.firstName} {m.lastName}</span>
                            </div>
                          ) : '—'}
                        </td>
                        <td className="cell-main">{s.title}</td>
                        <td className="text-sm">{plan?.name || 'Free session'}</td>
                        <td>
                          <span className={cn('seat-pill', s.entries.length && done === s.entries.length ? 'ok' : 'low')}>
                            {done}/{s.entries.length}
                          </span>
                        </td>
                        <td className="text-sm text-muted">{s.notes || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <PlanForm open={planFormOpen} onClose={() => setPlanFormOpen(false)} plan={editingPlan} />
      <ExerciseForm open={exFormOpen} onClose={() => setExFormOpen(false)} exercise={editingEx} />
      <AssignPlanModal plan={assignPlan} onClose={() => setAssignPlan(null)} />
      <LogWorkoutModal open={logOpen} onClose={() => setLogOpen(false)} />
    </>
  );
}

/* ---------- plan builder ---------- */
function PlanForm({ open, onClose, plan }: { open: boolean; onClose: () => void; plan: WorkoutPlan | null }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState<any>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pickEx, setPickEx] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setPickEx('');
    if (plan) {
      setForm({
        name: plan.name, description: plan.description, difficulty: plan.difficulty, goal: plan.goal,
        durationWeeks: String(plan.durationWeeks), daysPerWeek: String(plan.daysPerWeek),
        exercises: plan.exercises.map((e) => ({ ...e })),
      });
    } else {
      setForm({
        name: '', description: '', difficulty: 'Beginner', goal: 'General Fitness',
        durationWeeks: '8', daysPerWeek: '3', exercises: [],
      });
    }
  }, [open, plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const addExercise = () => {
    if (!pickEx) return;
    if (form.exercises.some((e: PlanExercise) => e.exerciseId === pickEx)) { toast('warning', 'Already added'); return; }
    set('exercises', [...form.exercises, { exerciseId: pickEx, sets: 3, reps: '10', restSec: 60, order: form.exercises.length + 1, notes: '' }]);
    setPickEx('');
  };

  const move = (i: number, dir: -1 | 1) => {
    const arr = [...form.exercises];
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    arr.forEach((e: PlanExercise, idx: number) => (e.order = idx + 1));
    set('exercises', arr);
  };

  const updateEx = (i: number, key: string, value: any) => {
    const arr = [...form.exercises];
    arr[i] = { ...arr[i], [key]: value };
    set('exercises', arr);
  };

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!form.name?.trim()) errs.name = 'Plan name is required.';
    if (!form.exercises?.length) errs.exercises = 'Add at least one exercise.';
    setErrors(errs);
    if (Object.keys(errs).length) { toast('error', 'Check the form'); return; }

    if (plan) {
      const __okW3 = mutate((d) => {
        const p = d.workoutPlans.find((x) => x.id === plan.id);
        if (!p) return;
        p.name = form.name.trim();
        p.description = form.description;
        p.difficulty = form.difficulty;
        p.goal = form.goal;
        p.durationWeeks = Number(form.durationWeeks) || 8;
        p.daysPerWeek = Number(form.daysPerWeek) || 3;
        p.exercises = form.exercises;
      }, { action: 'Edited workout plan', target: form.name, route: '/workouts' });
      if (__okW3) toast('success', 'Plan updated');
    } else {
      const __okW4 = mutate((d) => {
        d.workoutPlans.unshift({
          id: uid('wp'), name: form.name.trim(), description: form.description,
          difficulty: form.difficulty, goal: form.goal,
          durationWeeks: Number(form.durationWeeks) || 8,
          daysPerWeek: Number(form.daysPerWeek) || 3,
          exercises: form.exercises, assignedMemberIds: [],
          createdBy: d.staff[0]?.name || 'Trainer', createdAt: todayISO(), archived: false,
        });
      }, { action: 'Created workout plan', target: form.name, route: '/workouts' });
      if (__okW4) toast('success', 'Workout plan created', form.name);
    }
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={plan ? `Edit ${plan.name}` : 'Build Workout Plan'}
      sub="Sets, reps, rest and coaching notes for every exercise"
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{plan ? 'Save Changes' : 'Create Plan'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Plan name" required error={errors.name} className="span-2">
          <Input value={form.name || ''} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Upper / Lower Hypertrophy" />
        </Field>
        <Field label="Goal">
          <Select value={form.goal} onChange={(e) => set('goal', e.target.value)}>
            {GOALS.map((g) => <option key={g}>{g}</option>)}
          </Select>
        </Field>
        <Field label="Difficulty">
          <Select value={form.difficulty} onChange={(e) => set('difficulty', e.target.value)}>
            {DIFFS.map((d) => <option key={d}>{d}</option>)}
          </Select>
        </Field>
        <Field label="Duration (weeks)"><Input type="number" value={form.durationWeeks || ''} onChange={(e) => set('durationWeeks', e.target.value)} /></Field>
        <Field label="Days per week"><Input type="number" value={form.daysPerWeek || ''} onChange={(e) => set('daysPerWeek', e.target.value)} /></Field>
        <Field label="Description" className="span-2">
          <Textarea value={form.description || ''} onChange={(e) => set('description', e.target.value)} placeholder="Intent and structure of the program…" />
        </Field>

        <div className="span-2">
          <div className="flex-between mb-8">
            <div className="section-title">Exercises</div>
            <span className="text-sm text-muted">{form.exercises?.length || 0} added</span>
          </div>
          {errors.exercises && <div className="field-error mb-8">{errors.exercises}</div>}

          <div className="flex gap-8 mb-12">
            <Select value={pickEx} onChange={(e) => setPickEx(e.target.value)} className="grow">
              <option value="">Add exercise from library…</option>
              {db.exercises.map((e) => <option key={e.id} value={e.id}>{e.name} — {e.muscleGroup}</option>)}
            </Select>
            <Button variant="secondary" onClick={addExercise} disabled={!pickEx}><Plus size={14} /> Add</Button>
          </div>

          {(form.exercises || []).map((pe: PlanExercise, i: number) => {
            const ex = db.exercises.find((e) => e.id === pe.exerciseId);
            return (
              <div key={i} className="list-item" style={{ gap: 8 }}>
                <div className="flex gap-4" style={{ flexDirection: 'column' }}>
                  <button className="btn btn-ghost btn-sm" style={{ height: 20, padding: 0 }} onClick={() => move(i, -1)} aria-label="Move up"><ChevronUp size={13} /></button>
                  <button className="btn btn-ghost btn-sm" style={{ height: 20, padding: 0 }} onClick={() => move(i, 1)} aria-label="Move down"><ChevronDown size={13} /></button>
                </div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="li-title">{i + 1}. {ex?.name}</div>
                  <div className="li-sub">{ex?.muscleGroup} · {ex?.equipment}</div>
                </div>
                <div className="flex gap-6 wrap" style={{ alignItems: 'center' }}>
                  <label className="text-xs text-muted">Sets
                    <Input type="number" min={1} value={pe.sets} onChange={(e) => updateEx(i, 'sets', Number(e.target.value))} style={{ width: 62, height: 30, marginLeft: 4 }} />
                  </label>
                  <label className="text-xs text-muted">Reps
                    <Input value={pe.reps} onChange={(e) => updateEx(i, 'reps', e.target.value)} style={{ width: 74, height: 30, marginLeft: 4 }} />
                  </label>
                  <label className="text-xs text-muted">Rest (s)
                    <Input type="number" value={pe.restSec} onChange={(e) => updateEx(i, 'restSec', Number(e.target.value))} style={{ width: 74, height: 30, marginLeft: 4 }} />
                  </label>
                </div>
                <IconButton title="Remove" tone="danger" onClick={() => set('exercises', form.exercises.filter((_: any, idx: number) => idx !== i))}><X size={14} /></IconButton>
              </div>
            );
          })}
          {(form.exercises || []).length === 0 && <div className="text-sm text-muted" style={{ padding: '10px 0' }}>No exercises yet — add from the library above.</div>}
        </div>
      </div>
    </Modal>
  );
}

/* ---------- exercise form ---------- */
function ExerciseForm({ open, onClose, exercise }: { open: boolean; onClose: () => void; exercise: Exercise | null }) {
  const { mutate, toast } = useStore();
  const [form, setForm] = useState<any>({});
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr('');
    setForm(exercise
      ? { name: exercise.name, muscleGroup: exercise.muscleGroup, equipment: exercise.equipment, difficulty: exercise.difficulty, instructions: exercise.instructions }
      : { name: '', muscleGroup: 'Chest', equipment: 'Barbell', difficulty: 'Beginner', instructions: '' });
  }, [open, exercise?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () => {
    if (!form.name?.trim()) { setErr('Exercise name is required.'); return; }
    if (exercise) {
      const __okW5 = mutate((d) => { const e = d.exercises.find((x) => x.id === exercise.id); if (e) Object.assign(e, form); },
        { action: 'Edited exercise', target: form.name, route: '/workouts' });
      if (__okW5) toast('success', 'Exercise updated');
    } else {
      const __okW6 = mutate((d) => { d.exercises.push({ id: uid('ex'), archived: false, ...form }); },
        { action: 'Added exercise', target: form.name, route: '/workouts' });
      if (__okW6) toast('success', 'Exercise added');
    }
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={exercise ? `Edit ${exercise.name}` : 'Add Exercise'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{exercise ? 'Save' : 'Add Exercise'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Name" required error={err} className="span-2">
          <Input value={form.name || ''} invalid={!!err} onChange={(e) => { setForm({ ...form, name: e.target.value }); setErr(''); }} />
        </Field>
        <Field label="Muscle group">
          <Select value={form.muscleGroup} onChange={(e) => setForm({ ...form, muscleGroup: e.target.value })}>
            {MUSCLE_GROUPS.map((g) => <option key={g}>{g}</option>)}
          </Select>
        </Field>
        <Field label="Equipment">
          <Input value={form.equipment || ''} onChange={(e) => setForm({ ...form, equipment: e.target.value })} placeholder="Barbell, Machine, Bodyweight…" />
        </Field>
        <Field label="Difficulty">
          <Select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
            {DIFFS.map((d) => <option key={d}>{d}</option>)}
          </Select>
        </Field>
        <Field label="Instructions" className="span-2">
          <Textarea value={form.instructions || ''} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="Coaching cues…" />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------- assign plan to members ---------- */
function AssignPlanModal({ plan, onClose }: { plan: WorkoutPlan | null; onClose: () => void }) {
  const { db, mutate, toast } = useStore();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');

  useEffect(() => {
    if (plan) { setSelected(new Set(plan.assignedMemberIds)); setQ(''); }
  }, [plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!plan) return null;

  const list = db.members
    .filter((m) => m.status !== 'expired')
    .filter((m) => !q || `${m.firstName} ${m.lastName}`.toLowerCase().includes(q.toLowerCase()));

  const save = () => {
    const __okW7 = mutate((d) => {
      const p = d.workoutPlans.find((x) => x.id === plan.id);
      if (p) p.assignedMemberIds = Array.from(selected);
    }, { action: 'Assigned workout plan', target: `${plan.name} · ${selected.size} members`, route: '/workouts' });
    if (__okW7) toast('success', 'Plan assigned', `${selected.size} member(s) now follow ${plan.name}.`);
    onClose();
  };

  return (
    <Modal
      open onClose={onClose}
      title={`Assign “${plan.name}”`}
      sub="Members see assigned plans in their portal"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save assignments</Button>
        </>
      }
    >
      <div className="search mb-12">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members…" aria-label="Search members" />
      </div>
      <div style={{ maxHeight: 340, overflowY: 'auto' }}>
        {list.map((m) => (
          <label key={m.id} className="list-item" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={selected.has(m.id)}
              onChange={() => setSelected((prev) => {
                const next = new Set(prev);
                if (next.has(m.id)) next.delete(m.id); else next.add(m.id);
                return next;
              })}
              style={{ accentColor: 'var(--green-500)' }}
            />
            <Avatar name={`${m.firstName} ${m.lastName}`} color={m.avatarColor} size="sm" />
            <div className="grow">
              <div className="li-title">{m.firstName} {m.lastName}</div>
              <div className="li-sub">{m.memberId}</div>
            </div>
          </label>
        ))}
      </div>
    </Modal>
  );
}

/* ---------- log workout ---------- */
function LogWorkoutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, mutate, toast } = useStore();
  const [memberId, setMemberId] = useState('');
  const [planId, setPlanId] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    const m = db.members.find((x) => x.status === 'active');
    setMemberId(m?.id || '');
    setPlanId(db.workoutPlans[0]?.id || '');
    setTitle(db.workoutPlans[0]?.name || 'Free session');
    setNotes('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const plan = db.workoutPlans.find((p) => p.id === planId);

  const submit = () => {
    if (!memberId || !title.trim()) { toast('error', 'Member and title are required'); return; }
    const __okW8 = mutate((d) => {
      d.workoutSessions.unshift({
        id: uid('wks'), memberId, planId: plan?.id || null, date: todayISO(),
        title: title.trim(),
        entries: (plan?.exercises || []).map((pe) => ({
          exerciseId: pe.exerciseId, sets: pe.sets, reps: pe.reps,
          weightKg: null, durationMin: null, completed: true, notes: '',
        })),
        notes, createdAt: new Date().toISOString(),
      });
    }, { action: 'Logged workout', target: title, route: '/workouts' });
    if (__okW8) toast('success', 'Workout logged');
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title="Log Workout"
      sub="Record a completed training session"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Save Log</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Member" required>
          <Select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            {db.members.map((m) => <option key={m.id} value={m.id}>{m.firstName} {m.lastName}</option>)}
          </Select>
        </Field>
        <Field label="Plan">
          <Select value={planId} onChange={(e) => { setPlanId(e.target.value); const p = db.workoutPlans.find((x) => x.id === e.target.value); if (p) setTitle(p.name); }}>
            <option value="">Free session</option>
            {db.workoutPlans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Session title" required className="span-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Notes" className="span-2">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Performance notes…" />
        </Field>
      </div>
    </Modal>
  );
}
