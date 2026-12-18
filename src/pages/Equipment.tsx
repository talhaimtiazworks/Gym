import { moneyAdd, parseMoneyInput } from '../lib/money';
// MODULE 11 — Equipment & maintenance
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, Pencil, Archive, ArchiveRestore, Wrench, Search, Download, Dumbbell,
  AlertTriangle, CheckCircle2, CalendarClock, Boxes,
} from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, CardHeader, Button, Badge, Avatar, Input, Select, Modal, Field,
  Textarea, EmptyState, Th, IconButton, Tabs, statusVariant,
} from '../components/ui';
import { nextMaintenanceDue } from '../lib/business';
import { todayISO, formatDate, formatMoney, uid, exportCSV, addDays, cn } from '../lib/utils';
import type { Equipment, EquipmentCategory, EquipmentCondition, EquipmentStatus, MaintenanceRecord } from '../data/types';

const CATEGORIES: EquipmentCategory[] = ['Cardio', 'Strength', 'Free Weights', 'Functional', 'Flexibility', 'Other'];
const CONDITIONS: EquipmentCondition[] = ['excellent', 'good', 'fair', 'poor'];
const STATUSES: Array<{ value: EquipmentStatus; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'maintenance', label: 'Under Maintenance' },
  { value: 'retired', label: 'Retired' },
];

export default function EquipmentPage() {
  const { db, mutate, confirm, toast, can } = useStore();
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const sym = db.settings.currencySymbol;

  const [tab, setTab] = useState<'assets' | 'maintenance'>('assets');
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Equipment | null>(null);
  const [maintFor, setMaintFor] = useState<Equipment | null>(null);

  useEffect(() => {
    if (params.get('action') === 'new') { setEditing(null); setFormOpen(true); params.delete('action'); setParams(params, { replace: true }); }
    const hl = params.get('highlight');
    if (hl) { setTab('assets'); params.delete('highlight'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const active = db.equipment.filter((e) => !e.archived);
  const dueList = useMemo(() => active
    .map((e) => ({ e, due: nextMaintenanceDue(e, today) }))
    .filter((x) => x.due === 'overdue' || x.due === 'soon')
    .sort((a, b) => (a.e.nextMaintenance || '').localeCompare(b.e.nextMaintenance || '')), [active, today]);

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return db.equipment.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (query && !e.name.toLowerCase().includes(query) && !e.brand.toLowerCase().includes(query) && !e.assetCode.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [db.equipment, q, catFilter, statusFilter]);

  const maintenanceRows = useMemo(
    () => [...db.maintenance].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 80),
    [db.maintenance]
  );

  const stats = {
    total: active.length,
    active: active.filter((e) => e.status === 'active').length,
    maintenance: active.filter((e) => e.status === 'maintenance').length,
    retired: db.equipment.filter((e) => e.status === 'retired').length,
    value: active.reduce((a, e) => moneyAdd(a, e.purchasePrice), 0),
    due: dueList.length,
  };

  const handleArchive = async (e: Equipment) => {
    const ok = await confirm({
      title: e.archived ? `Restore ${e.name}?` : `Archive ${e.name}?`,
      message: e.archived ? 'The asset returns to the active inventory.' : 'The asset leaves the active inventory. Its history stays on record.',
      confirmLabel: e.archived ? 'Restore' : 'Archive', tone: 'warn',
    });
    if (!ok) return;
    const __okW0 = mutate((d) => { const x = d.equipment.find((y) => y.id === e.id); if (x) x.archived = !x.archived; },
      { action: e.archived ? 'Restored equipment' : 'Archived equipment', target: e.name, route: '/equipment' });
    if (__okW0) toast('success', e.archived ? 'Equipment restored' : 'Equipment archived');
  };

  const handleExport = () => {
    exportCSV(`equipment-${today}`, rows.map((e) => ({
      asset_code: e.assetCode, name: e.name, category: e.category, brand: e.brand,
      condition: e.condition, status: e.status, purchase_date: e.purchaseDate,
      purchase_price: e.purchasePrice, location: e.location,
      last_maintenance: e.lastMaintenance || '', next_maintenance: e.nextMaintenance || '',
    })));
    toast('success', 'Equipment exported', `${rows.length} assets → CSV`);
  };

  return (
    <>
      <PageHeader
        title="Equipment"
        desc="Asset inventory with condition tracking and maintenance reminders."
        actions={
          <>
            <Button variant="secondary" icon={<Download size={15} />} onClick={handleExport}>Export CSV</Button>
            {can('equipment:write') && <Button icon={<Plus size={15} />} onClick={() => { setEditing(null); setFormOpen(true); }}>Add Equipment</Button>}
          </>
        }
      />

      <div className="grid grid-kpi stagger mb-20">
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Total assets</span><span className="kpi-icon"><Boxes size={17} /></span></div>
          <div className="kpi-value">{stats.total}</div>
          <div className="kpi-foot">{stats.retired} retired</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">In service</span><span className="kpi-icon info"><Dumbbell size={17} /></span></div>
          <div className="kpi-value">{stats.active}</div>
          <div className="kpi-foot">{stats.maintenance} under maintenance</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Maintenance due</span><span className={cn('kpi-icon', stats.due ? 'warn' : '')}><CalendarClock size={17} /></span></div>
          <div className="kpi-value">{stats.due}</div>
          <div className="kpi-foot">overdue or within 14 days</div>
        </Card>
        <Card className="kpi">
          <div className="kpi-top"><span className="kpi-label">Asset value</span><span className="kpi-icon violet"><Wrench size={17} /></span></div>
          <div className="kpi-value" style={{ fontSize: 22 }}>{formatMoney(stats.value, sym)}</div>
          <div className="kpi-foot">purchase cost, active items</div>
        </Card>
      </div>

      {dueList.length > 0 && (
        <div className="alert alert-warn mb-16">
          <AlertTriangle />
          <span>
            <strong>{dueList.length} maintenance reminder(s):</strong>{' '}
            {dueList.slice(0, 3).map((d) => `${d.e.name} (${d.due === 'overdue' ? `overdue since ${d.e.nextMaintenance}` : `due ${d.e.nextMaintenance}`})`).join(' · ')}
            {dueList.length > 3 ? ` · +${dueList.length - 3} more` : ''}
          </span>
        </div>
      )}

      <div className="toolbar mb-16">
        <Tabs
          tabs={[{ id: 'assets', label: 'Asset inventory', count: db.equipment.length }, { id: 'maintenance', label: 'Maintenance log', count: db.maintenance.length }]}
          active={tab}
          onChange={(v) => setTab(v as any)}
        />
        <div className="grow" />
        <div className="search" style={{ width: 240 }}>
          <Search />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search asset, brand, code…" aria-label="Search equipment by asset, brand or code" />
        </div>
        <Select aria-label="Equipment category" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} style={{ width: 160 }}>
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
        <Select aria-label="Equipment status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: 170 }}>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </div>

      {tab === 'assets' && (
        <Card flush>
          {rows.length === 0 ? (
            <EmptyState icon={<Dumbbell />} title="No equipment found" message="Add your first asset to start tracking maintenance." action={can('equipment:write') ? <Button onClick={() => { setEditing(null); setFormOpen(true); }}>Add Equipment</Button> : undefined} />
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Asset</th><th>Category</th><th>Condition</th><th>Status</th><th>Last service</th><th>Next service</th><th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => {
                    const due = nextMaintenanceDue(e, today);
                    return (
                      <tr key={e.id}>
                        <td>
                          <div className="cell-main">{e.name}</div>
                          <div className="cell-sub">{e.assetCode} · {e.brand} · {e.location}</div>
                        </td>
                        <td><Badge variant="outline">{e.category}</Badge></td>
                        <td style={{ textTransform: 'capitalize' }}>{e.condition}</td>
                        <td>
                          <Badge variant={e.status === 'active' ? 'green' : e.status === 'maintenance' ? 'warn' : 'danger'} dot>
                            {e.status === 'maintenance' ? 'Maintenance' : e.status}
                          </Badge>
                        </td>
                        <td className="text-sm">{e.lastMaintenance ? formatDate(e.lastMaintenance) : '—'}</td>
                        <td>
                          {e.nextMaintenance ? (
                            <Badge variant={due === 'overdue' ? 'danger' : due === 'soon' ? 'warn' : 'green'}>
                              {formatDate(e.nextMaintenance)}
                            </Badge>
                          ) : '—'}
                        </td>
                        <td>
                          <div className="row-actions">
                            {can('equipment:write') && (
                              <Button size="sm" variant="soft" onClick={() => setMaintFor(e)}><Wrench size={13} /> Service</Button>
                            )}
                            {can('equipment:write') && <IconButton title="Edit" onClick={() => { setEditing(e); setFormOpen(true); }}><Pencil size={14} /></IconButton>}
                            {can('equipment:write') && <IconButton title={e.archived ? 'Restore' : 'Archive'} onClick={() => handleArchive(e)}>{e.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}</IconButton>}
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

      {tab === 'maintenance' && (
        <div className="grid grid-sidebar-flip">
          <Card flush>
            <CardHeader title="Maintenance history" sub="Newest first" />
            {maintenanceRows.length === 0 ? (
              <EmptyState title="No maintenance recorded" action={can('equipment:write') ? <Button onClick={() => setMaintFor(db.equipment[0] || null)}>Record service</Button> : undefined} />
            ) : (
              <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                <table className="table">
                  <thead><tr><th>Date</th><th>Asset</th><th>Type</th><th>Performed by</th><th>Cost</th></tr></thead>
                  <tbody>
                    {maintenanceRows.map((m) => {
                      const eq = db.equipment.find((e) => e.id === m.equipmentId);
                      return (
                        <tr key={m.id}>
                          <td className="nowrap">{formatDate(m.date)}</td>
                          <td className="cell-main">{eq?.name || '—'}<div className="cell-sub">{eq?.assetCode}</div></td>
                          <td><Badge variant="info">{m.type}</Badge></td>
                          <td className="text-sm">{m.performedBy}</td>
                          <td className="tabular">{formatMoney(m.cost, sym)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="flex-col gap-16">
            <Section title="Upcoming & overdue" sub="Maintenance reminders">
              {dueList.length === 0 ? (
                <EmptyState icon={<CheckCircle2 />} title="All serviced" message="No maintenance is due in the next 14 days." />
              ) : dueList.map(({ e, due }) => (
                <div key={e.id} className="list-item">
                  <div className={`notif-ico ${due === 'overdue' ? 'overdue' : 'expiry'}`}>
                    {due === 'overdue' ? <AlertTriangle size={15} /> : <CalendarClock size={15} />}
                  </div>
                  <div className="grow">
                    <div className="li-title">{e.name}</div>
                    <div className="li-sub">{e.assetCode} · {due === 'overdue' ? `overdue since ${formatDate(e.nextMaintenance!)}` : `due ${formatDate(e.nextMaintenance!)}`}</div>
                  </div>
                  {can('equipment:write') && <Button size="sm" variant="soft" onClick={() => setMaintFor(e)}>Service</Button>}
                </div>
              ))}
            </Section>
          </div>
        </div>
      )}

      <EquipmentForm open={formOpen} onClose={() => setFormOpen(false)} item={editing} />
      <MaintenanceModal equipment={maintFor} onClose={() => setMaintFor(null)} />
    </>
  );
}

function Section(props: any) {
  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3>{props.title}</h3>
          {props.sub && <div className="card-sub">{props.sub}</div>}
        </div>
      </div>
      <div className="card-body" style={{ paddingTop: 8, paddingBottom: 8 }}>{props.children}</div>
    </div>
  );
}

function EquipmentForm({ open, onClose, item }: { open: boolean; onClose: () => void; item: Equipment | null }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState<any>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(item
      ? {
          name: item.name, category: item.category, brand: item.brand, purchaseDate: item.purchaseDate,
          purchasePrice: String(item.purchasePrice), condition: item.condition, status: item.status,
          location: item.location, lastMaintenance: item.lastMaintenance || '', nextMaintenance: item.nextMaintenance || '', notes: item.notes,
        }
      : {
          name: '', category: 'Cardio', brand: '', purchaseDate: todayISO(), purchasePrice: '',
          condition: 'good', status: 'active', location: 'Cardio Zone', lastMaintenance: '', nextMaintenance: '', notes: '',
        });
  }, [open, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!form.name?.trim()) errs.name = 'Name is required.';
    const purchasePrice = item && String(item.purchasePrice) === form.purchasePrice ? item.purchasePrice : parseMoneyInput(form.purchasePrice || '', db.settings.currency);
    if (purchasePrice === null || purchasePrice < 0) errs.purchasePrice = 'Enter a valid price at most 1,000,000,000,000 with the configured currency precision.';
    setErrors(errs);
    if (Object.keys(errs).length) { toast('error', 'Check the form'); return; }

    if (item) {
      const __okW1 = mutate((d) => {
        const e = d.equipment.find((x) => x.id === item.id);
        if (!e) return;
        Object.assign(e, {
          name: form.name.trim(), category: form.category, brand: form.brand, purchaseDate: form.purchaseDate,
          purchasePrice, condition: form.condition, status: form.status,
          location: form.location, lastMaintenance: form.lastMaintenance || null,
          nextMaintenance: form.nextMaintenance || null, notes: form.notes,
        });
      }, { action: 'Edited equipment', target: form.name, route: '/equipment' });
      if (__okW1) toast('success', 'Equipment updated');
    } else {
      const __okW2 = mutate((d) => {
        d.equipment.push({
          id: uid('eq'), assetCode: `AST-${String(d.equipment.length + 1).padStart(3, '0')}`,
          name: form.name.trim(), category: form.category, brand: form.brand,
          purchaseDate: form.purchaseDate, purchasePrice,
          condition: form.condition, status: form.status, location: form.location,
          lastMaintenance: form.lastMaintenance || null, nextMaintenance: form.nextMaintenance || null,
          notes: form.notes, archived: false,
        });
      }, { action: 'Added equipment', target: form.name, route: '/equipment' });
      if (__okW2) toast('success', 'Equipment added', form.name);
    }
    onClose();
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={item ? `Edit ${item.name}` : 'Add Equipment'}
      sub={item ? `Asset ${item.assetCode}` : 'A new asset enters the inventory'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>{item ? 'Save Changes' : 'Add Equipment'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Name" required error={errors.name} className="span-2">
          <Input value={form.name || ''} invalid={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Treadmill Pro X3" />
        </Field>
        <Field label="Category">
          <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Brand">
          <Input value={form.brand || ''} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="LifeFitness, Rogue…" />
        </Field>
        <Field label="Purchase date">
          <Input type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} />
        </Field>
        <Field label={`Purchase price (${db.settings.currencySymbol})`} required error={errors.purchasePrice}>
          <Input type="number" value={form.purchasePrice || ''} invalid={!!errors.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} />
        </Field>
        <Field label="Condition">
          <Select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
            {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </Field>
        <Field label="Location">
          <Input value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Cardio Zone" />
        </Field>
        <Field label="Next maintenance">
          <Input type="date" value={form.nextMaintenance || ''} onChange={(e) => setForm({ ...form, nextMaintenance: e.target.value })} />
        </Field>
        <Field label="Notes" className="span-2">
          <Textarea value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function MaintenanceModal({ equipment, onClose }: { equipment: Equipment | null; onClose: () => void }) {
  const { db, mutate, toast } = useStore();
  const [form, setForm] = useState({ date: todayISO(), type: 'servicing', cost: '', performedBy: 'In-house maintenance', notes: '' });
  const [err, setErr] = useState('');

  useEffect(() => { setForm({ date: todayISO(), type: 'servicing', cost: '', performedBy: 'In-house maintenance', notes: '' }); setErr(''); }, [equipment?.id]);

  if (!equipment) return null;

  const submit = () => {
    const cost = parseMoneyInput(form.cost, db.settings.currency);
    if (cost === null || cost < 0) { setErr('Enter a service cost from 0 to 1,000,000,000,000 with valid currency precision.'); return; }
    const __okW3 = mutate((d) => {
      const rec: MaintenanceRecord = {
        id: uid('mnt'), equipmentId: equipment.id, date: form.date,
        type: form.type as MaintenanceRecord['type'], cost,
        performedBy: form.performedBy, notes: form.notes,
      };
      d.maintenance.push(rec);
      const e = d.equipment.find((x) => x.id === equipment.id);
      if (e) {
        e.lastMaintenance = form.date;
        e.nextMaintenance = addDays(form.date, 90);
        if (e.status === 'maintenance') e.status = 'active';
      }
    }, { action: 'Recorded maintenance', target: `${equipment.name} · ${form.type}`, route: '/equipment' });
    if (__okW3) toast('success', 'Maintenance recorded', `Next service scheduled for ${addDays(form.date, 90)}.`);
    onClose();
  };

  return (
    <Modal
      open onClose={onClose}
      title={`Service ${equipment.name}`}
      sub={`${equipment.assetCode} — records maintenance and reschedules the next reminder`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Record Service</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Service date" required>
          <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </Field>
        <Field label="Type">
          <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {['inspection', 'repair', 'servicing', 'part-replacement'].map((t) => <option key={t}>{t}</option>)}
          </Select>
        </Field>
        <Field label={`Cost (${db.settings.currencySymbol})`} required error={err}>
          <Input type="number" value={form.cost} invalid={!!err} onChange={(e) => { setForm({ ...form, cost: e.target.value }); setErr(''); }} placeholder="0" />
        </Field>
        <Field label="Performed by">
          <Input value={form.performedBy} onChange={(e) => setForm({ ...form, performedBy: e.target.value })} />
        </Field>
        <Field label="Notes" className="span-2">
          <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="What was done?" />
        </Field>
        <div className="span-2 alert alert-success">
          <CheckCircle2 />
          <span>The next maintenance reminder is automatically set to 90 days from the service date.</span>
        </div>
      </div>
    </Modal>
  );
}
