// Shared member form (create / edit) used by Members list and Member profile
import React, { useEffect, useState } from 'react';
import { Modal, Button, Field, Input, Select, Textarea, Switch, Avatar } from './ui';
import { useStore } from '../store/store';
import { validateMemberForm, type FieldErrors } from '../lib/business';
import { todayISO, uid, avatarColorFor, addDays } from '../lib/utils';
import type { Member, Subscription } from '../data/types';

export interface MemberFormDefaults {
  firstName?: string;
  lastName?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  member?: Member | null; // when present → edit mode
  onSaved?: (id: string) => void;
}

const empty: any = {
  firstName: '', lastName: '', email: '', phone: '', gender: 'male',
  dob: '', address: '', emergencyName: '', emergencyRelation: '', emergencyPhone: '',
  planId: '', startDate: todayISO(), trainerId: '', notes: '', portalAccess: true,
};

export default function MemberForm({ open, onClose, member, onSaved }: Props) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState({ ...empty });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (member) {
      const sub = db.subscriptions.find((s) => s.id === member.currentSubscriptionId);
      setForm({
        firstName: member.firstName,
        lastName: member.lastName,
        email: member.email,
        phone: member.phone,
        gender: member.gender,
        dob: member.dob || '',
        address: member.address || '',
        emergencyName: member.emergency.name,
        emergencyRelation: member.emergency.relation,
        emergencyPhone: member.emergency.phone,
        planId: sub ? sub.planId : '',
        startDate: sub ? sub.startDate : todayISO(),
        trainerId: member.assignedTrainerId || '',
        notes: member.notes || '',
        portalAccess: member.portalAccess,
      });
    } else {
      setForm({ ...empty, planId: db.plans.find((p) => !p.archived)?.id || '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member?.id]);

  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () => {
    const errs = validateMemberForm(form);
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast('error', 'Check the form', 'Some required fields need attention.');
      return;
    }
    setSaving(true);
    window.setTimeout(() => {
      // F-A2-006: persist-before-publish — a rejected storage write keeps the form
      // open with input intact and never reports success (store raised the error).
      let okWrite = false;
      if (member) {
        okWrite = mutate((d) => {
          const m = d.members.find((x) => x.id === member.id);
          if (!m) return;
          m.firstName = form.firstName.trim();
          m.lastName = form.lastName.trim();
          m.email = form.email.trim();
          m.phone = form.phone.trim();
          m.gender = form.gender;
          m.dob = form.dob;
          m.address = form.address;
          m.emergency = { name: form.emergencyName, relation: form.emergencyRelation, phone: form.emergencyPhone };
          m.assignedTrainerId = form.trainerId || null;
          m.notes = form.notes;
          m.portalAccess = form.portalAccess;
        }, { action: 'Edited member profile', target: `${form.firstName} ${form.lastName}`, route: `/members/${member.id}` });
        if (okWrite) toast('success', 'Member updated', `${form.firstName} ${form.lastName}'s profile has been saved.`);
        if (okWrite) onSaved?.(member.id);
      } else {
        const newId = uid('mem');
        const plan = db.plans.find((p) => p.id === form.planId);
        const subId = uid('sub');
        const num = 101 + db.members.length;
        okWrite = mutate((d) => {
          const sub: Subscription = {
            id: subId,
            memberId: newId,
            planId: form.planId,
            startDate: form.startDate,
            endDate: addDays(form.startDate, plan?.durationDays ?? 30),
            pricePaid: plan?.price ?? 0,
            status: 'active',
            createdAt: todayISO(),
          };
          const memberRec: Member = {
            id: newId,
            memberId: `TW-${String(num).padStart(4, '0')}`,
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            gender: form.gender,
            dob: form.dob,
            address: form.address,
            joinedAt: todayISO(),
            avatarColor: avatarColorFor(`${form.firstName}${form.lastName}`),
            emergency: { name: form.emergencyName, relation: form.emergencyRelation, phone: form.emergencyPhone },
            currentSubscriptionId: subId,
            assignedTrainerId: form.trainerId || null,
            notes: form.notes,
            portalAccess: form.portalAccess,
            status: 'active',
          };
          d.members.unshift(memberRec);
          d.subscriptions.push(sub);
          // invoice generated (NOT a payment — revenue only changes when a payment is recorded)
          if (plan) {
            const invNum = 1000 + d.invoices.length + 1;
            d.invoices.unshift({
              id: uid('inv'),
              invoiceNumber: `${d.settings.invoicePrefix}-${invNum}`,
              memberId: newId,
              subscriptionId: subId,
              items: [{ label: `${plan.name} membership (${plan.durationDays} days)`, amount: plan.price }],
              subtotal: plan.price,
              discount: 0,
              total: plan.price,
              amountPaid: 0,
              status: 'issued',
              issuedAt: todayISO(),
              dueAt: addDays(todayISO(), 7),
              notes: '',
            });
          }
        }, { action: 'Registered new member', target: `${form.firstName} ${form.lastName} · ${plan?.name || 'plan'}`, route: `/members/${newId}` });
        if (okWrite) toast('success', 'Member added', `${form.firstName} ${form.lastName} is now in the directory. Invoice generated — record a payment to collect.`);
        if (okWrite) onSaved?.(newId);
      }
      setSaving(false);
      if (!okWrite) return; // F-A2-006: failed write → stay open, input preserved
      onClose();
    }, 260);
  };

  const activePlans = db.plans.filter((p) => !p.archived);
  const activeTrainers = db.trainers.filter((t) => t.status === 'active');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={member ? `Edit ${member.firstName} ${member.lastName}` : 'Add New Member'}
      sub={member ? `Member ID ${member.memberId} — personal & emergency details` : 'Register a member and start their first membership'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{member ? 'Save Changes' : 'Create Member'}</Button>
        </>
      }
    >
      <div className="flex gap-12 mb-16" style={{ alignItems: 'center' }}>
        <Avatar name={`${form.firstName || ''} ${form.lastName || ''}`} size="lg" color={member?.avatarColor} />
        <div>
          <div className="semibold">{form.firstName || 'First'} {form.lastName || 'Last'}</div>
          <div className="text-sm text-muted">{member ? member.memberId : 'New member ID is assigned automatically'}</div>
        </div>
      </div>

      <div className="form-grid">
        <Field label="First name" required error={errors.firstName}>
          <Input value={form.firstName} invalid={!!errors.firstName} onChange={(e) => set('firstName', e.target.value)} placeholder="e.g. Ahmed" />
        </Field>
        <Field label="Last name" required error={errors.lastName}>
          <Input value={form.lastName} invalid={!!errors.lastName} onChange={(e) => set('lastName', e.target.value)} placeholder="e.g. Khan" />
        </Field>
        <Field label="Email" error={errors.email}>
          <Input type="email" value={form.email} invalid={!!errors.email} onChange={(e) => set('email', e.target.value)} placeholder="name@example.com" />
        </Field>
        <Field label="Phone" required error={errors.phone}>
          <Input value={form.phone} invalid={!!errors.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+92 300 1234567" />
        </Field>
        <Field label="Gender">
          <Select value={form.gender} onChange={(e) => set('gender', e.target.value)}>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <Field label="Date of birth">
          <Input type="date" value={form.dob} onChange={(e) => set('dob', e.target.value)} />
        </Field>
        <Field label="Address" className="span-2">
          <Input value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="Street, area, city" />
        </Field>

        <div className="span-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 2 }}>
          <div className="section-title mb-12">Emergency contact</div>
        </div>
        <Field label="Contact name">
          <Input value={form.emergencyName} onChange={(e) => set('emergencyName', e.target.value)} placeholder="Full name" />
        </Field>
        <Field label="Relation">
          <Select value={form.emergencyRelation} onChange={(e) => set('emergencyRelation', e.target.value)}>
            <option value="">Select relation</option>
            {['Father', 'Mother', 'Spouse', 'Brother', 'Sister', 'Uncle', 'Friend'].map((r) => <option key={r}>{r}</option>)}
          </Select>
        </Field>
        <Field label="Contact phone">
          <Input value={form.emergencyPhone} onChange={(e) => set('emergencyPhone', e.target.value)} placeholder="+92 3…" />
        </Field>

        {!member && (
          <>
            <div className="span-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 2 }}>
              <div className="section-title mb-12">First membership</div>
            </div>
            <Field label="Membership plan" required error={errors.planId}>
              <Select value={form.planId} invalid={!!errors.planId} onChange={(e) => set('planId', e.target.value)}>
                <option value="">Select a plan</option>
                {activePlans.map((p) => <option key={p.id} value={p.id}>{p.name} — {db.settings.currencySymbol}{p.price.toLocaleString()} / {p.durationDays}d</option>)}
              </Select>
            </Field>
            <Field label="Start date">
              <Input type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} />
            </Field>
          </>
        )}

        <Field label="Assigned trainer">
          <Select value={form.trainerId} onChange={(e) => set('trainerId', e.target.value)}>
            <option value="">No trainer assigned</option>
            {activeTrainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Portal access" hint="Lets the member log into the Member Portal">
          <Switch checked={form.portalAccess} onChange={(v) => set('portalAccess', v)} label={form.portalAccess ? 'Enabled' : 'Disabled'} />
        </Field>
        <Field label="Internal notes" className="span-2">
          <Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Preferences, medical notes, goals…" />
        </Field>
      </div>
    </Modal>
  );
}
