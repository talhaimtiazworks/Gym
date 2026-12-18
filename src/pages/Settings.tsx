import { CURRENCIES, isSupportedCurrency } from '../lib/money';
// MODULE 14 — Settings: business profile, preferences, users, data management
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2, SlidersHorizontal, Users, Database, Info, Save, Download, Upload,
  RotateCcw, CheckCircle2, Shield, HardDrive, Trash2,
} from 'lucide-react';
import { useStore } from '../store/store';
import {
  PageHeader, Card, CardHeader, Button, Badge, Field, Input, Select, Textarea,
  Switch, EmptyState, Section, Modal,
} from '../components/ui';
import { ROLE_LABELS, ROLE_DESCRIPTIONS } from '../auth/permissions';
import { todayISO, formatDateTime, formatBytes } from '../lib/utils';
import { createFlashTimer } from '../lib/flashTimer';
import type { Role } from '../data/types';

type TabId = 'profile' | 'preferences' | 'users' | 'data' | 'about';

const TABS: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
  { id: 'profile', label: 'Business Profile', icon: <Building2 size={16} /> },
  { id: 'preferences', label: 'Preferences', icon: <SlidersHorizontal size={16} /> },
  { id: 'users', label: 'Users & Roles', icon: <Users size={16} /> },
  { id: 'data', label: 'Data Management', icon: <Database size={16} /> },
  { id: 'about', label: 'About', icon: <Info size={16} /> },
];

export default function SettingsPage() {
  const { db, mutate, toast, confirm, resetDemo, exportBackup, restoreBackup, can, role, setRole } = useStore();
  const [tab, setTab] = useState<TabId>('profile');
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [restoreError, setRestoreError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);

  const [profile, setProfile] = useState({ ...db.settings });
  const [prefs, setPrefs] = useState({
    notifyExpiryDays: String(db.settings.notifyExpiryDays),
    attendanceAutoCheckoutMins: String(db.settings.attendanceAutoCheckoutMins),
    allowFrozenCheckIn: db.settings.allowFrozenCheckIn,
    memberPortalEnabled: db.settings.memberPortalEnabled,
    taxRatePercent: String(db.settings.taxRatePercent),
    dateFormat: db.settings.dateFormat,
  });

  const storageBytes = useMemo(() => {
    try {
      return new Blob([JSON.stringify(db)]).size;
    } catch { return 0; }
  }, [db]);

  const recordCount = useMemo(() =>
    db.members.length + db.subscriptions.length + db.attendance.length + db.payments.length +
    db.invoices.length + db.expenses.length + db.classSessions.length + db.bookings.length +
    db.equipment.length + db.ptAppointments.length + db.workoutSessions.length + db.bodyMetrics.length,
  [db]);

  const canWrite = can('settings:write'); // save operations gated independently of the route

  // FC5 / F-A3-004 (same stale-timer class as the visit-flash) — the "saved"
  // indicator keeps ONE cancellable auto-clear timer across rapid re-saves.
  const savedTimerRef = useRef<ReturnType<typeof createFlashTimer> | null>(null);
  useEffect(() => () => {
    savedTimerRef.current?.dispose();
    savedTimerRef.current = null;
  }, []);

  const saveProfile = () => {
    if (!canWrite) { toast('error', 'Access restricted', 'Your role cannot modify settings.'); return; }
    const ok = mutate((d) => { Object.assign(d.settings, profile); }, { action: 'Updated business profile', target: profile.gymName, route: '/settings' });
    // F-A2-006: only report success when the write actually persisted — on failure
    // the store already raised an error toast; revert the local form to the
    // persisted values so the UI never shows unsaved state as if it were saved.
    if (!ok) { setProfile({ ...db.settings }); return; }
    setSaved(true);
    if (savedTimerRef.current === null) savedTimerRef.current = createFlashTimer(() => setSaved(false), 2200);
    savedTimerRef.current.schedule();
    toast('success', 'Business profile saved');
  };

  const savePrefs = () => {
    if (!canWrite) { toast('error', 'Access restricted', 'Your role cannot modify settings.'); return; }
    const ok = mutate((d) => {
      d.settings.notifyExpiryDays = Math.max(1, Math.min(60, Number(prefs.notifyExpiryDays) || 7));
      d.settings.attendanceAutoCheckoutMins = Math.max(30, Number(prefs.attendanceAutoCheckoutMins) || 300);
      d.settings.allowFrozenCheckIn = prefs.allowFrozenCheckIn;
      d.settings.memberPortalEnabled = prefs.memberPortalEnabled;
      d.settings.taxRatePercent = Math.max(0, Number(prefs.taxRatePercent) || 0);
      d.settings.dateFormat = prefs.dateFormat;
    }, { action: 'Updated preferences', target: 'Attendance, notifications & billing', route: '/settings' });
    // F-A2-006: gate the success report on the actual persisted write; on failure
    // the store raised an error toast — revert the local prefs to persisted values.
    if (!ok) {
      setPrefs({
        notifyExpiryDays: String(db.settings.notifyExpiryDays),
        attendanceAutoCheckoutMins: String(db.settings.attendanceAutoCheckoutMins),
        allowFrozenCheckIn: db.settings.allowFrozenCheckIn,
        memberPortalEnabled: db.settings.memberPortalEnabled,
        taxRatePercent: String(db.settings.taxRatePercent),
        dateFormat: db.settings.dateFormat,
      });
      return;
    }
    toast('success', 'Preferences saved');
  };

  const onRestoreFile = async (file: File) => {
    setRestoreError('');
    let res: ReturnType<typeof restoreBackup>;
    try { res = restoreBackup(await file.text()); }
    catch { res = { ok: false, error: 'The backup file could not be read safely. Nothing was changed.' }; }
    if (res.ok) {
      if (res.settings) {
        const next = res.settings;
        setProfile({ ...next });
        setPrefs({ notifyExpiryDays: String(next.notifyExpiryDays),
          attendanceAutoCheckoutMins: String(next.attendanceAutoCheckoutMins),
          allowFrozenCheckIn: next.allowFrozenCheckIn, memberPortalEnabled: next.memberPortalEnabled,
          taxRatePercent: String(next.taxRatePercent), dateFormat: next.dateFormat });
      }
      toast('success', 'Backup restored', 'All data was replaced with the backup contents.');
    } else {
      setRestoreError(res.error || 'Restore failed.');
      toast('error', 'Restore failed', res.error);
    }
  };

  const handleReset = async () => {
    const ok = await confirm({
      title: 'Reset ALL demo data?',
      message: 'Everything returns to the original fictional dataset. Any records you created will be lost.',
      confirmLabel: 'Reset everything',
      tone: 'danger',
    });
    if (ok && resetDemo()) setResetOpen(false);
  };

  const canDanger = can('settings:danger');

  return (
    <>
      <PageHeader
        title="Settings"
        desc="Configure how TW Fitness Management runs your business — profile, rules, roles and data."
      />

      <div className="grid grid-sidebar-flip">
        <Card className="settings-nav-card" style={{ alignSelf: 'start', padding: 10 }}>
          <nav className="settings-nav" aria-label="Settings sections">
            {TABS.map((t) => (
              <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
                {t.icon} {t.label}
              </button>
            ))}
          </nav>
        </Card>

        <div className="flex-col gap-16 page-enter" key={tab}>
          {tab === 'profile' && (
            <Section title="Business profile" sub="Appears on invoices, reports and the member portal">
              <div className="form-grid">
                <Field label="Gym name" required>
                  <Input value={profile.gymName} onChange={(e) => setProfile({ ...profile, gymName: e.target.value })} />
                </Field>
                <Field label="Tagline">
                  <Input value={profile.tagline} onChange={(e) => setProfile({ ...profile, tagline: e.target.value })} />
                </Field>
                <Field label="Phone"><Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></Field>
                <Field label="Email"><Input value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} /></Field>
                <Field label="Website"><Input value={profile.website} onChange={(e) => setProfile({ ...profile, website: e.target.value })} /></Field>
                <Field label="Address" className="span-2">
                  <Input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} />
                </Field>
                <Field label="Opens at"><Input type="time" value={profile.businessHours.open} onChange={(e) => setProfile({ ...profile, businessHours: { ...profile.businessHours, open: e.target.value } })} /></Field>
                <Field label="Closes at"><Input type="time" value={profile.businessHours.close} onChange={(e) => setProfile({ ...profile, businessHours: { ...profile.businessHours, close: e.target.value } })} /></Field>
                <Field label="Time zone">
                  <Select value={profile.timeZone} onChange={(e) => setProfile({ ...profile, timeZone: e.target.value })}>
                    {['Asia/Karachi', 'Asia/Dubai', 'Europe/London', 'America/New_York', 'Asia/Riyadh'].map((z) => <option key={z}>{z}</option>)}
                  </Select>
                </Field>
                <Field label="Currency">
                  <Select value={profile.currency} onChange={(e) => {
                    const currency = e.target.value;
                    if (isSupportedCurrency(currency)) setProfile({ ...profile, currency, currencySymbol: CURRENCIES[currency].symbol });
                  }}>
                    {Object.keys(CURRENCIES).map((c) => <option key={c}>{c}</option>)}
                  </Select>
                </Field>
                <Field label="Invoice prefix"><Input value={profile.invoicePrefix} onChange={(e) => setProfile({ ...profile, invoicePrefix: e.target.value })} /></Field>
                <Field label="Invoice notes" className="span-2">
                  <Textarea value={profile.invoiceNotes} onChange={(e) => setProfile({ ...profile, invoiceNotes: e.target.value })} />
                </Field>
              </div>
              <div className="flex gap-8 mt-16">
                <Button icon={saved ? <CheckCircle2 size={15} /> : <Save size={15} />} onClick={saveProfile} disabled={!canWrite}>
                  {saved ? 'Saved' : 'Save Profile'}
                </Button>
                <Button variant="ghost" onClick={() => setProfile({ ...db.settings })}>Discard</Button>
              </div>
            </Section>
          )}

          {tab === 'preferences' && (
            <Section title="Operational preferences" sub="Rules the system applies automatically">
              <div className="form-grid">
                <Field label="Expiry alert window (days)" hint="Members are flagged this many days before expiry">
                  <Input type="number" value={prefs.notifyExpiryDays} onChange={(e) => setPrefs({ ...prefs, notifyExpiryDays: e.target.value })} />
                </Field>
                <Field label="Auto check-out (minutes)" hint="Open visits older than this are considered stale">
                  <Input type="number" value={prefs.attendanceAutoCheckoutMins} onChange={(e) => setPrefs({ ...prefs, attendanceAutoCheckoutMins: e.target.value })} />
                </Field>
                <Field label="Date format">
                  <Select value={prefs.dateFormat} onChange={(e) => setPrefs({ ...prefs, dateFormat: e.target.value })}>
                    <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-12)</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY (12/12/2026)</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY (12/12/2026)</option>
                  </Select>
                </Field>
                <Field label="Tax rate (%)">
                  <Input type="number" value={prefs.taxRatePercent} onChange={(e) => setPrefs({ ...prefs, taxRatePercent: e.target.value })} />
                </Field>
                <div className="span-2 flex-col gap-12" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <Switch
                    checked={prefs.allowFrozenCheckIn}
                    onChange={(v) => setPrefs({ ...prefs, allowFrozenCheckIn: v })}
                    label={prefs.allowFrozenCheckIn ? 'Frozen memberships MAY check in (currently allowed)' : 'Frozen memberships are BLOCKED from check-in (recommended)'}
                  />
                  <Switch
                    checked={prefs.memberPortalEnabled}
                    onChange={(v) => setPrefs({ ...prefs, memberPortalEnabled: v })}
                    label={prefs.memberPortalEnabled ? 'Member Portal is enabled' : 'Member Portal is disabled'}
                  />
                </div>
              </div>
              <div className="mt-16">
                <Button icon={<Save size={15} />} onClick={savePrefs} disabled={!canWrite}>Save Preferences</Button>
              </div>
            </Section>
          )}

          {tab === 'users' && (
            <>
              <div className="alert alert-info">
                <Shield />
                <span>
                  <strong>Demo role model.</strong> The switcher in the top bar previews each role's interface.
                  Real deployments require server-side authentication — client-side checks are not a security boundary.
                </span>
              </div>

              <Section title="Staff accounts" sub="Foundation for production user management">
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Status</th></tr></thead>
                    <tbody>
                      {db.staff.map((s) => (
                        <tr key={s.id}>
                          <td className="cell-main">{s.name}</td>
                          <td><Badge variant={s.role === 'owner' ? 'green' : 'info'}>{s.role}</Badge></td>
                          <td className="text-sm">{s.email}</td>
                          <td><Badge variant={s.status === 'active' ? 'green' : 'danger'} dot>{s.status}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>

              <Section title="Permission matrix" sub="What each role can access in this demo">
                <div className="flex-col gap-8">
                  {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                    <div key={r} className="list-item" style={{ cursor: 'pointer' }} onClick={() => { setRole(r); toast('info', `Switched to ${ROLE_LABELS[r]} view`); }}>
                      <Badge variant={role === r ? 'green' : 'outline'} style={{ minWidth: 110, justifyContent: 'center' }}>{ROLE_LABELS[r]}</Badge>
                      <div className="grow li-sub">{ROLE_DESCRIPTIONS[r]}</div>
                      {role === r ? <CheckCircle2 size={16} color="var(--green-500)" /> : <span className="text-xs text-muted">preview →</span>}
                    </div>
                  ))}
                </div>
              </Section>
            </>
          )}

          {tab === 'data' && (
            <>
              <Section title="Backup & restore" sub="Export everything, or restore from a previous backup file">
                <div className="flex gap-10 wrap">
                  <Button icon={<Download size={15} />} onClick={() => { exportBackup(); toast('success', 'Backup exported', 'Keep the JSON file safe — it restores the full database.'); }}>
                    Export backup (.json)
                  </Button>
                  <Button variant="secondary" icon={<Upload size={15} />} onClick={() => fileRef.current?.click()}>
                    Restore from file
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) onRestoreFile(f); e.target.value = ''; }}
                  />
                </div>
                {restoreError && <div className="alert alert-danger mt-12"><Shield /><span>{restoreError}</span></div>}
                <div className="alert alert-warn mt-12">
                  <Shield />
                  <span>Restoring validates schema, references, currency, and monetary limits before replacing data. Invalid backups are rejected.</span>
                </div>
              </Section>

              <Section title="Storage status" sub="Browser persistence layer (replaceable with a cloud database)">
                <div className="flex-col gap-12">
                  <div className="flex-between text-sm">
                    <span className="text-muted">Records stored</span>
                    <strong>{recordCount.toLocaleString()}</strong>
                  </div>
                  <div className="flex-between text-sm">
                    <span className="text-muted">Approx. size</span>
                    <strong>{formatBytes(storageBytes)}</strong>
                  </div>
                  <div className="storage-bar">
                    <div style={{ width: `${Math.min(100, (storageBytes / (4.5 * 1024 * 1024)) * 100)}%`, background: storageBytes > 3.5 * 1024 * 1024 ? 'var(--warn)' : 'var(--green-500)' }} />
                  </div>
                  <div className="text-xs text-muted">
                    {formatBytes(storageBytes)} of an estimated 4.5 MB localStorage budget used.
                    Production replaces this adapter with a secure cloud database — no page code changes required.
                  </div>
                </div>
              </Section>

              <Section title="Demo data controls" sub="Fictional sample records only — never real customer data">
                <div className="flex gap-10 wrap">
                  <Button variant="secondary" icon={<RotateCcw size={15} />} onClick={handleReset}>
                    Reset demo data
                  </Button>
                  <Button variant="ghost" icon={<Trash2 size={15} />} onClick={() => setResetOpen(true)}>
                    Advanced reset…
                  </Button>
                </div>
                {!canDanger && (
                  <div className="alert alert-warn mt-12">
                    <Shield />
                    <span>The {ROLE_LABELS[role]} role cannot reset data in this demo — switch to Owner.</span>
                  </div>
                )}
              </Section>
            </>
          )}

          {tab === 'about' && (
            <Section title="Application information">
              <div className="info-grid">
                <div className="info-item"><div className="k">Product</div><div className="v">TW Fitness Management</div></div>
                <div className="info-item"><div className="k">Company</div><div className="v">TalhaImtiazWorks</div></div>
                <div className="info-item"><div className="k">Version</div><div className="v">1.0.0 (demo)</div></div>
                <div className="info-item"><div className="k">Schema version</div><div className="v">1</div></div>
                <div className="info-item"><div className="k">Seeded</div><div className="v">{formatDateTime(db.seededAt)}</div></div>
                <div className="info-item"><div className="k">Persistence</div><div className="v">Local browser storage (demo)</div></div>
              </div>
              <div className="alert alert-info mt-16">
                <Info />
                <span>
                  <strong>Production roadmap:</strong> secure authentication, server-side authorization, multi-tenant data isolation,
                  real payment gateways (JazzCash / Easypaisa / Stripe), transactional email/SMS and cloud backups.
                  External integrations are intentionally not simulated as working services.
                </span>
              </div>
            </Section>
          )}
        </div>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset demo environment"
        sub="Advanced data controls"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetOpen(false)}>Close</Button>
            <Button variant="danger" onClick={handleReset} icon={<RotateCcw size={15} />}>Reset to seed data</Button>
          </>
        }
      >
        <div className="flex-col gap-12">
          <div className="alert alert-danger">
            <Shield />
            <span>This replaces every record with the original fictional dataset generated at build time. It cannot be undone.</span>
          </div>
          <div className="info-grid">
            <div className="info-item"><div className="k">Current records</div><div className="v">{recordCount.toLocaleString()}</div></div>
            <div className="info-item"><div className="k">Storage used</div><div className="v">{formatBytes(storageBytes)}</div></div>
            <div className="info-item"><div className="k">Last seeded</div><div className="v">{formatDateTime(db.seededAt)}</div></div>
            <div className="info-item"><div className="k">Seed number</div><div className="v mono">{db.seed}</div></div>
          </div>
          <Button variant="ghost" icon={<Download size={15} />} onClick={exportBackup}>Export a backup first</Button>
        </div>
      </Modal>
    </>
  );
}
