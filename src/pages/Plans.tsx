import { moneyAdd, parseMoneyInput } from '../lib/money';
// MODULE 3 — Membership Plans
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Archive, ArchiveRestore, Package, Users, Repeat, Check } from 'lucide-react';
import { useStore } from '../store/store';
import { PageHeader, Card, Button, Badge, Modal, Field, Input, Select, Textarea, EmptyState, IconButton, RowActions, Dropdown } from '../components/ui';
import { todayISO, formatDate, formatMoney, uid, addDays, exportCSV, cn } from '../lib/utils';
import { memberAccessState } from '../lib/business';
import type { MembershipPlan } from '../data/types';

const COLORS = ['#22A447', '#137A35', '#1D6FA5', '#6B4FBB', '#D98A1F', '#B23A6B', '#0E8C6A', '#8A6D1F'];

const SERVICE_OPTIONS = ['Gym floor access', 'Cardio zone', 'Group classes', 'Locker room', 'Sauna', 'Steam room', 'Body composition check', 'Monthly progress review', 'PT sessions', 'Nutrition guidance', 'Guest pass ×2'];
const ACCESS_OPTIONS = ['Gym floor', 'Cardio zone', 'Group classes', 'Sauna', 'Steam room', 'Studio sessions'];

export default function PlansPage() {
  const { db, mutate, confirm, toast, can } = useStore();
  const [params, setParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MembershipPlan | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const today = todayISO();

  useEffect(() => {
    if (params.get('action') === 'new') { setEditing(null); setFormOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const stats = useMemo(() => {
    return db.plans.map((p) => {
      const activeSubs = db.subscriptions.filter((s) => {
        if (s.planId !== p.id) return false;
        const m = db.members.find((x) => x.id === s.memberId);
        return m && m.currentSubscriptionId === s.id && s.endDate >= today && s.status !== 'cancelled';
      });
      const renewals = db.subscriptions.filter((s) => s.planId === p.id && s.renewedFromId).length;
      const revenue = db.payments.filter((pay) => pay.status === 'paid' && pay.subscriptionId && db.subscriptions.find((s) => s.id === pay.subscriptionId)?.planId === p.id).reduce((a, x) => moneyAdd(a, x.amount), 0);
      const expiringSoon = activeSubs.filter((s) => {
        const m = db.members.find((x) => x.id === s.memberId);
        if (!m) return false;
        const st = memberAccessState(m, db.subscriptions, today, db.settings.notifyExpiryDays);
        return st.state === 'expiring';
      }).length;
      return { plan: p, active: activeSubs.length, renewals, revenue, expiringSoon };
    });
  }, [db, today]);

  const visible = stats.filter((s) => (showArchived ? s.plan.archived : !s.plan.archived));

  const handleArchive = async (p: MembershipPlan) => {
    const ok = await confirm({
      title: p.archived ? `Restore ${p.name}?` : `Archive ${p.name}?`,
      message: p.archived
        ? 'The plan will be available for new sales again.'
        : 'The plan will be hidden from new sales. Existing memberships keep their plan and history.',
      confirmLabel: p.archived ? 'Restore plan' : 'Archive plan',
      tone: p.archived ? 'info' : 'warn',
    });
    if (!ok) return;
    const __okW0 = mutate((d) => { const pl = d.plans.find((x) => x.id === p.id); if (pl) pl.archived = !pl.archived; },
      { action: p.archived ? 'Restored membership plan' : 'Archived membership plan', target: p.name, route: '/plans' });
    if (__okW0) toast('success', p.archived ? 'Plan restored' : 'Plan archived', p.name);
  };

  const handleExport = () => {
    exportCSV(`membership-plans-${today}`, stats.map((s) => ({
      plan: s.plan.name, code: s.plan.code, price: s.plan.price, duration_days: s.plan.durationDays,
      active_subscriptions: s.active, renewals: s.renewals, revenue_generated: s.revenue, archived: s.plan.archived,
    })));
    toast('success', 'Plans exported');
  };

  const totalActive = stats.filter((s) => !s.plan.archived).reduce((a, s) => a + s.active, 0);

  return (
    <>
      <PageHeader
        title="Membership Plans"
        desc="Design the packages your gym sells — pricing, duration, included services and access rules."
        actions={
          <>
            <Button variant="secondary" onClick={handleExport}>Export</Button>
            {can('plans:write') && <Button icon={<Plus size={15} />} onClick={() => { setEditing(null); setFormOpen(true); }}>Create Plan</Button>}
          </>
        }
      />

      <div className="grid grid-kpi stagger mb-20">
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Active plans</span><span className="kpi-icon"><Package size={17} /></span></div>
          <div className="kpi-value">{stats.filter((s) => !s.plan.archived).length}</div>
          <div className="kpi-foot">{stats.filter((s) => s.plan.archived).length} archived</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Active subscriptions</span><span className="kpi-icon info"><Users size={17} /></span></div>
          <div className="kpi-value">{totalActive}</div>
          <div className="kpi-foot">Currently selling members</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Renewals tracked</span><span className="kpi-icon violet"><Repeat size={17} /></span></div>
          <div className="kpi-value">{stats.reduce((a, s) => a + s.renewals, 0)}</div>
          <div className="kpi-foot">Historical purchases preserved</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Plan revenue</span><span className="kpi-icon warn"><Check size={17} /></span></div>
          <div className="kpi-value">{formatMoney(stats.reduce((a, s) => moneyAdd(a, s.revenue), 0), db.settings.currencySymbol)}</div>
          <div className="kpi-foot">Collected across all plans</div>
        </Card>
      </div>

      <div className="flex-between mb-16 wrap gap-8">
        <div className="tabs">
          <button className={cn('tab', !showArchived && 'active')} onClick={() => setShowArchived(false)}>Active plans</button>
          <button className={cn('tab', showArchived && 'active')} onClick={() => setShowArchived(true)}>Archived</button>
        </div>
      </div>

      {visible.length === 0 ? (
        <Card><EmptyState icon={<Package />} title="No plans here" message="Create a membership package to start selling." action={can('plans:write') ? <Button onClick={() => { setEditing(null); setFormOpen(true); }}>Create Plan</Button> : undefined} /></Card>
      ) : (
        <div className="grid grid-3 stagger">
          {visible.map(({ plan, active, renewals, revenue, expiringSoon }) => (
            <Card key={plan.id} hover className="flex-col" style={{ overflow: 'hidden' }}>
              <div style={{ height: 4, background: plan.color }} />
              <div className="card-pad grow flex-col" style={{ gap: 12 }}>
                <div className="flex-between">
                  <div className="flex gap-8" style={{ alignItems: 'center' }}>
                    <span className="avatar avatar-sm" style={{ background: plan.color }}>{plan.code.slice(0, 3)}</span>
                    <div>
                      <div className="semibold" style={{ fontSize: 15 }}>{plan.name}</div>
                      <div className="text-xs text-muted">{plan.code} · {plan.durationDays} days</div>
                    </div>
                  </div>
                  {plan.archived ? <Badge variant="danger">Archived</Badge> : <Badge variant="green" dot>Active</Badge>}
                </div>

                <div className="flex gap-8" style={{ alignItems: 'baseline' }}>
                  <span style={{ fontSize: 27, fontWeight: 750, letterSpacing: '-0.03em' }} className="tabular">
                    {formatMoney(plan.price, db.settings.currencySymbol)}
                  </span>
                  <span className="text-sm text-muted">/ {Math.round(plan.durationDays / 30) || 1} mo</span>
                </div>

                <p className="text-sm text-muted">{plan.description}</p>

                <div className="flex gap-6 wrap">
                  {plan.services.slice(0, 4).map((s) => <Badge key={s} variant="outline">{s}</Badge>)}
                  {plan.services.length > 4 && <Badge variant="outline">+{plan.services.length - 4}</Badge>}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }} className="flex-between text-sm">
                  <span className="text-muted">Active members</span>
                  <strong className="tabular">{active}</strong>
                </div>
                <div className="flex-between text-sm">
                  <span className="text-muted">Renewals</span>
                  <strong className="tabular">{renewals}</strong>
                </div>
                <div className="flex-between text-sm">
                  <span className="text-muted">Revenue generated</span>
                  <strong className="tabular">{formatMoney(revenue, db.settings.currencySymbol)}</strong>
                </div>
                {expiringSoon > 0 && (
                  <div className="alert alert-warn" style={{ padding: '8px 11px' }}>
                    <Users size={15} />
                    <span>{expiringSoon} member(s) expiring soon on this plan</span>
                  </div>
                )}

                {can('plans:write') && (
                  <div className="flex gap-8" style={{ marginTop: 'auto' }}>
                    <Button size="sm" variant="secondary" block icon={<Pencil size={14} />} onClick={() => { setEditing(plan); setFormOpen(true); }}>Edit</Button>
                    <Button size="sm" variant="ghost" block icon={plan.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />} onClick={() => handleArchive(plan)}>
                      {plan.archived ? 'Restore' : 'Archive'}
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <PlanForm open={formOpen} onClose={() => setFormOpen(false)} plan={editing} />
    </>
  );
}

function PlanForm({ open, onClose, plan }: { open: boolean; onClose: () => void; plan: MembershipPlan | null }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState<any>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (plan) {
      setForm({
        name: plan.name, code: plan.code, durationDays: String(plan.durationDays), price: String(plan.price),
        services: [...plan.services], access: [...plan.access], sessionLimit: plan.sessionLimit == null ? '' : String(plan.sessionLimit),
        description: plan.description, color: plan.color,
      });
    } else {
      setForm({ name: '', code: '', durationDays: '30', price: '', services: ['Gym floor access'], access: ['Gym floor'], sessionLimit: '', description: '', color: COLORS[0] });
    }
  }, [open, plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const toggleIn = (k: string, v: string) => setForm((f: any) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x: string) => x !== v) : [...f[k], v] }));

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!form.name?.trim()) errs.name = 'Plan name is required.';
    const price = plan && form.price === String(plan.price) ? plan.price : parseMoneyInput(form.price || '', db.settings.currency);
    if (price === null || price <= 0) errs.price = 'Enter a valid price at most 1,000,000,000,000 with the configured currency precision.';
    if (!form.durationDays || Number(form.durationDays) <= 0) errs.durationDays = 'Duration must be at least 1 day.';
    if (db.plans.some((p) => p.name.toLowerCase() === (form.name || '').trim().toLowerCase() && p.id !== plan?.id)) errs.name = 'A plan with this name already exists.';
    setErrors(errs);
    if (Object.keys(errs).length) { toast('error', 'Check the form'); return; }

    if (plan) {
      const __okW1 = mutate((d) => {
        const p = d.plans.find((x) => x.id === plan.id);
        if (!p) return;
        p.name = form.name.trim();
        p.code = (form.code || form.name.slice(0, 3)).toUpperCase().slice(0, 4);
        p.durationDays = Number(form.durationDays);
        p.price = price;
        p.services = form.services;
        p.access = form.access;
        p.sessionLimit = form.sessionLimit === '' ? null : Number(form.sessionLimit);
        p.description = form.description;
        p.color = form.color;
      }, { action: 'Edited membership plan', target: form.name, route: '/plans' });
      if (__okW1) toast('success', 'Plan updated', form.name);
    } else {
      const id = uid('plan');
      const __okW2 = mutate((d) => {
        d.plans.push({
          id, name: form.name.trim(), code: (form.code || form.name.slice(0, 3)).toUpperCase().slice(0, 4),
          durationDays: Number(form.durationDays), price: price,
          services: form.services, access: form.access,
          sessionLimit: form.sessionLimit === '' ? null : Number(form.sessionLimit),
          description: form.description, color: form.color, archived: false, createdAt: todayISO(),
        });
      }, { action: 'Created membership plan', target: form.name, route: '/plans' });
      if (__okW2) toast('success', 'Plan created', `${form.name} is ready to sell.`);
    }
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={plan ? `Edit ${plan.name}` : 'Create Membership Plan'}
      sub="Memberships calculate expiry from duration — edit carefully"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{plan ? 'Save Changes' : 'Create Plan'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Plan name" required error={errors.name}>
          <Input value={form.name || ''} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Quarterly" />
        </Field>
        <Field label="Code" hint="Short code shown on invoices">
          <Input value={form.code || ''} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="QTR" maxLength={4} />
        </Field>
        <Field label="Duration (days)" required error={errors.durationDays}>
          <Input type="number" value={form.durationDays || ''} invalid={!!errors.durationDays} onChange={(e) => set('durationDays', e.target.value)} />
        </Field>
        <Field label={`Price (${db.settings.currency})`} required error={errors.price}>
          <Input type="number" value={form.price || ''} invalid={!!errors.price} onChange={(e) => set('price', e.target.value)} placeholder="9000" />
        </Field>
        <Field label="PT session limit" hint="Leave blank for unlimited gym access">
          <Input type="number" value={form.sessionLimit ?? ''} onChange={(e) => set('sessionLimit', e.target.value)} placeholder="e.g. 12" />
        </Field>
        <Field label="Card color">
          <div className="flex gap-6">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => set('color', c)}
                aria-label={`Color ${c}`}
                style={{
                  width: 26, height: 26, borderRadius: 8, background: c, cursor: 'pointer',
                  border: form.color === c ? '3px solid var(--text)' : '2px solid transparent',
                  transition: 'transform 150ms',
                }}
              />
            ))}
          </div>
        </Field>

        <div className="span-2">
          <div className="section-title mb-8">Included services</div>
          <div className="flex gap-6 wrap">
            {SERVICE_OPTIONS.map((s) => (
              <button key={s} className="chip" style={form.services?.includes(s) ? { background: 'var(--green-100)', borderColor: 'var(--green-500)', color: 'var(--green-700)' } : undefined} onClick={() => toggleIn('services', s)}>
                {form.services?.includes(s) && <Check size={12} />} {s}
              </button>
            ))}
          </div>
        </div>

        <div className="span-2">
          <div className="section-title mb-8">Access restrictions</div>
          <div className="flex gap-6 wrap">
            {ACCESS_OPTIONS.map((s) => (
              <button key={s} className="chip" style={form.access?.includes(s) ? { background: 'var(--info-bg)', borderColor: 'var(--info)', color: 'var(--info)' } : undefined} onClick={() => toggleIn('access', s)}>
                {form.access?.includes(s) && <Check size={12} />} {s}
              </button>
            ))}
          </div>
        </div>

        <Field label="Description" className="span-2">
          <Textarea value={form.description || ''} onChange={(e) => set('description', e.target.value)} placeholder="What makes this plan attractive?" />
        </Field>
      </div>
    </Modal>
  );
}
