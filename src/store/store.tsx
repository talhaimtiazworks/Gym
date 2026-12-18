import { moneyAdd, validateCurrencySettings, validateMoneyJSON } from '../lib/money';
import { invoiceBalance } from '../lib/business';
// TW Fitness Management — application store
// Single source of truth for persisted data + UI feedback (toasts, dialogs, role).
// Persistence is abstracted through lib/storage so a cloud backend can replace it.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppNotification, DB, Role } from '../data/types';
import { buildSeedDatabase } from '../data/seed';
import { localAdapter, STORAGE_KEY, prepareBackup, validateLedgerMoney, type StorageAdapter } from '../lib/storage';
import { exportJSON, setBusinessTimeZone } from '../lib/utils';
import { can, type Permission } from '../auth/permissions';
import { todayISO, uid } from '../lib/utils';

export const ROLE_STORAGE_KEY = 'twfm.role';
// F-A2-004: demo-only portal member selection for this tab session (NOT real auth —
// sessionStorage is not a security boundary; permission/route guards still apply).
export const PORTAL_MEMBER_KEY = 'twfm.portalMember';
const KNOWN_ROLES: readonly Role[] = ['owner', 'manager', 'receptionist', 'trainer', 'member'];

/** Restore the demo role from sessionStorage (validated). Missing/invalid/corrupted → Owner. */
function readStoredRole(): Role {
  try {
    const raw = window.sessionStorage.getItem(ROLE_STORAGE_KEY);
    if (raw && (KNOWN_ROLES as readonly string[]).includes(raw)) return raw as Role;
    if (raw) window.sessionStorage.removeItem(ROLE_STORAGE_KEY); // drop corrupted value
  } catch {
    /* storage unavailable — fall through to Owner */
  }
  return 'owner';
}

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warn' | 'info';
}

interface StoreValue {
  db: DB;
  ready: boolean;
  role: Role;
  setRole: (r: Role) => void;
  currentMemberId: string | null;
  setCurrentMemberId: (id: string | null) => void;
  can: (perm: Permission) => boolean;
  /**
   * Mutate data immutably and persist BEFORE publishing to the UI (F-A2-006).
   * Returns true when the write succeeded; false when storage rejected it — in
   * which case state is untouched and a visible error toast has been raised.
   */
  mutate: (fn: (draft: DB) => void, activity?: { action: string; target: string; route?: string; actor?: string }) => boolean;
  replaceDb: (db: DB) => boolean;
  resetDemo: () => boolean;
  exportBackup: () => void;
  restoreBackup: (json: string) => { ok: boolean; error?: string; settings?: DB['settings'] };
  toasts: ToastItem[];
  toast: (type: ToastType, title: string, message?: string) => void;
  dismissToast: (id: string) => void;
  confirmState: ConfirmOptions & { resolve: (v: boolean) => void; open: boolean } | null;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  resolveConfirm: (v: boolean) => void;
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;
  notifOpen: boolean;
  setNotifOpen: (v: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (v: boolean) => void;
  notifications: AppNotification[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

const adapter: StorageAdapter = localAdapter;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [blocked, setBlocked] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) return null;
      try {
        const db = JSON.parse(raw) as DB;
        const error = validateMoneyJSON(raw) || (db && (validateCurrencySettings(db.settings) || validateLedgerMoney(db)));
        return error ? { raw, error } : null;
      } catch { return null; /* Keep the existing corrupt-JSON seed fallback. */ }
    } catch { return null; }
  });
  const [restoreError, setRestoreError] = useState('');
  const [recovered, setRecovered] = useState<DB | null>(null);
  const recoveryInFlight = useRef(false);
  if (blocked) return (
    <main className="card" style={{ maxWidth: 640, margin: '40px auto', padding: 24 }}>
      <h1>Saved data needs recovery</h1>
      <p role="alert">{blocked.error}</p>
      <p>No saved records have been changed. The app has paused this dataset rather than showing incomplete financial totals. Download the original data before restoring a validated backup.</p>
      <button className="btn" onClick={() => {
        const url = URL.createObjectURL(new Blob([blocked.raw], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = 'tw-fitness-original-recovery.json'; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>Download original data</button>
      {readStoredRole() === 'owner' && <label style={{ display: 'block', marginTop: 16 }}>Restore a validated backup (replaces saved data)
        <input type="file" accept=".json,application/json" onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!file || recoveryInFlight.current) return;
          recoveryInFlight.current = true;
          setRestoreError('');
          try {
            const raw = await file.text();
            const result = prepareBackup(raw);
            if (!result.ok || !result.db) { setRestoreError(result.error || 'Invalid backup.'); return; }
            if (!window.confirm('Replace the saved dataset with this validated backup?')) return;
            if (!adapter.write(result.db)) { setRestoreError('Storage rejected the backup. No changes were saved.'); return; }
            // The adapter has committed the only write. Mount the active provider
            // with this exact snapshot instead of reloading into startup effects.
            setRecovered(result.db);
            setBlocked(null);
          } catch { setRestoreError('The selected backup could not be read.'); }
          finally { recoveryInFlight.current = false; }
        }} />
      </label>}
      {restoreError && <p role="alert">{restoreError}</p>}
    </main>
  );
  return <ActiveStoreProvider recovered={recovered}>{children}</ActiveStoreProvider>;
}

function ActiveStoreProvider({ children, recovered }: { children: React.ReactNode; recovered: DB | null }) {
  const [loaded] = useState<DB | null>(() => recovered ?? adapter.read());
  const [db, setDb] = useState<DB>(() => loaded ?? buildSeedDatabase());
  // F-A2-005: the configured Settings zone is authoritative for ALL business dates.
  // Applied synchronously before any child renders or effect runs (idempotent), and
  // re-applied every render so a Settings zone change takes effect immediately.
  // [FC4-PROBE] temporarily neutralized
  setBusinessTimeZone(db.settings?.timeZone);
  const [ready, setReady] = useState(false);
  // Lazy initializer runs before any route renders → the demo role restores on refresh
  // and deep links without a hydration flash (P1 fix: role used to reset to Owner).
  const [role, setRoleRaw] = useState<Role>(readStoredRole);
  const roleRef = useRef(role);
  // F-A2-004: restore the demo portal member after refresh, validated against the
  // loaded database — stale/invalid ids are cleared safely (login fallback).
  const [currentMemberId, setCurrentMemberIdRaw] = useState<string | null>(() => {
    try {
      const stored = window.sessionStorage.getItem(PORTAL_MEMBER_KEY);
      if (!stored) return null;
      if (!db.members.some((m) => m.id === stored)) {
        window.sessionStorage.removeItem(PORTAL_MEMBER_KEY);
        return null;
      }
      return stored;
    } catch {
      return null;
    }
  });
  // Single choke point for selection changes: every pick (login, ?as= deep link,
  // member switch) persists; clearing (exit-to-admin) removes the stored id.
  // currentMemberIdRef mirrors the selection SYNCHRONOUSLY so same-tick callers
  // (e.g. ?as= effect: select → setRole('member')) never read a stale value and
  // clobber an explicit pick with the first-portal-access fallback.
  const currentMemberIdRef = useRef(currentMemberId);
  const setCurrentMemberId = useCallback((id: string | null) => {
    setCurrentMemberIdRaw(id);
    currentMemberIdRef.current = id;
    try {
      if (id) window.sessionStorage.setItem(PORTAL_MEMBER_KEY, id);
      else window.sessionStorage.removeItem(PORTAL_MEMBER_KEY);
    } catch {
      /* session storage unavailable — selection still applies for this render */
    }
  }, []);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<any>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('twfm.sidebar') === '1');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const firstRun = useRef(true);
  const persistedReset = useRef<DB | null>(null);
  const persistedRestore = useRef<DB | null>(recovered);
  // An already saved snapshot is read-only during startup alert derivation.
  // This includes a freshly committed seed, so it matches an explicit reset.
  const hydratedSnapshot = useRef<DB | null>(loaded);
  // F-A2-006: mirror of `db` used by mutate() so writes build from the latest
  // COMMITTED state (React state updates are async) and only commit on success.
  const dbRef = useRef(db);
  dbRef.current = db;

  // Persist only a new seed. Hydration is a read, including after recovery.
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      if (!loaded) {
        const seed = dbRef.current;
        if (adapter.write(seed)) hydratedSnapshot.current = seed;
        else toast('error', "Couldn't save to browser storage", 'The demo keeps working in memory for this tab only — export a backup after making changes.');
      }
      setReady(true);
      if (recovered) toast('success', 'Backup restored', 'All data was replaced with the backup contents.');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // persist on change — safety net for paths that set state directly (syncAlerts,
  // replaceDb). mutate() itself writes BEFORE setDb, so its failures never land here.
  useEffect(() => {
    if (!ready || db === persistedReset.current || db === persistedRestore.current || db === hydratedSnapshot.current) return;
    persistedReset.current = null;
    if (!adapter.write(db)) {
      toast('error', "Couldn't save changes", 'Browser storage rejected the last change. Data is intact in memory — free up space or export a backup.');
    }
  }, [db, ready]);

  useEffect(() => {
    localStorage.setItem('twfm.sidebar', sidebarCollapsed ? '1' : '0');
  }, [sidebarCollapsed]);

  const mutate = useCallback<StoreValue['mutate']>((fn, activity) => {
    // F-A2-006 write-FIRST pipeline: build the draft from the latest committed
    // state, persist it, and only then publish it to the UI. A failed write
    // (QuotaExceededError or any other storage error) must never report success,
    // never move in-memory state away from the persisted state, and never be
    // swallowed — the store raises a readable error toast here.
    const draft: DB = JSON.parse(JSON.stringify(dbRef.current));
    try { fn(draft); }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      toast('error', 'Unsupported monetary calculation', `${error.message}. No changes were saved.`);
      return false;
    }
    const changedCurrency = draft.settings.currency !== dbRef.current.settings.currency;
    const moneyError = validateCurrencySettings(draft.settings) ||
      validateLedgerMoney(draft, changedCurrency ? draft.settings.currency : undefined);
    if (moneyError) { toast('error', 'Unsupported monetary amount', moneyError); return false; }
    if (activity) {
      draft.activity = [
        {
          id: uid('act'),
          at: new Date().toISOString(),
          actor: activity.actor || 'Demo user',
          action: activity.action,
          target: activity.target,
          route: activity.route,
        },
        ...(draft.activity || []),
      ].slice(0, 60);
    }
    if (!adapter.write(draft)) {
      toast('error', "Couldn't save changes", 'Browser storage rejected the write (it may be full). Your last saved data is untouched — free up space or export a backup, then retry.');
      return false;
    }
    dbRef.current = draft;
    setDb(draft);
    return true;
  }, []);

  const replaceDb = useCallback<StoreValue['replaceDb']>((next) => {
    const moneyError = validateLedgerMoney(next);
    if (moneyError) { toast('error', 'Unsupported monetary amount', moneyError); return false; }
    if (!adapter.write(next)) {
      toast('error', "Couldn't save changes", 'Browser storage rejected the write — state was not applied.');
      return false;
    }
    dbRef.current = next;
    setDb(next);
    return true;
  }, []);

  const resetDemo = useCallback((): boolean => {
    if (!can(roleRef.current, 'settings:danger')) {
      toast('error', "Couldn't reset the demo", 'Only the Owner can reset demo data.');
      return false;
    }
    const fresh = buildSeedDatabase();
    if (!adapter.write(fresh)) {
      toast('error', "Couldn't reset the demo", 'Browser storage rejected the reset — your current data is untouched.');
      return false;
    }
    // The persistence effect must not write this exact committed snapshot again.
    // A different snapshot (including new alerts) still uses the normal safety net.
    persistedReset.current = fresh;
    dbRef.current = fresh;
    setDb(fresh);
    toast('success', 'Demo data reset', 'Original fictional dataset restored.');
    return true;
  }, []);

  const exportBackup = useCallback(() => {
    exportJSON(`tw-fitness-backup-${todayISO()}.json`, db);
  }, [db]);

  const restoreBackup = useCallback((json: string) => {
    const result = prepareBackup(json);
    if (!result.ok || !result.db) return { ok: false, error: result.error || 'Invalid backup.' };
    if (!adapter.write(result.db)) {
      return { ok: false, error: 'Browser storage rejected the restored backup — nothing was changed.' };
    }
    // Already committed as a single snapshot. Neither the fallback persistence
    // effect nor automatic notices should rewrite this exact restore commit.
    persistedRestore.current = result.db;
    dbRef.current = result.db;
    setDb(result.db);
    return { ok: true, settings: result.db.settings };
  }, []);

  const toast = useCallback((type: ToastType, title: string, message?: string) => {
    const id = uid('toast');
    setToasts((t) => [...t, { id, type, title, message }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ ...opts, resolve, open: true });
    });
  }, []);

  const resolveConfirm = useCallback((v: boolean) => {
    setConfirmState((prev: any) => {
      if (prev?.resolve) prev.resolve(v);
      return null;
    });
  }, []);

  // Demo role switcher — persists across refresh, URL navigation and deep links.
  // Demo-only convenience: sessionStorage is NOT a security boundary; permissions gate UI.
  const setRole = useCallback((r: Role) => {
    roleRef.current = r;
    setRoleRaw(r);
    try {
      window.sessionStorage.setItem(ROLE_STORAGE_KEY, r);
    } catch {
      /* storage unavailable — role still applies for this tab session */
    }
    if (r === 'member') {
      // member role operates in the portal — keep the CURRENT selection (ref is
      // synchronous, so an explicit pick made moments ago in the same tick wins),
      // otherwise fall back to the first member with portal access.
      setCurrentMemberId(currentMemberIdRef.current || db.members.find((m) => m.portalAccess)?.id || null);
    }
  }, [db.members, setCurrentMemberId]);

  const permCan = useCallback((perm: Permission) => can(role, perm), [role]);

  // ---------- notifications ----------
  const syncAlerts = useCallback((base: DB): DB => {
    const today = todayISO();
    const additions: AppNotification[] = [];
    const hasKey = new Set((base.notifications || []).map((n) => n.entityKey).filter(Boolean));

    for (const m of base.members) {
      const sub = base.subscriptions.find((s) => s.id === m.currentSubscriptionId);
      if (!sub) continue;
      const daysLeft = Math.round((new Date(sub.endDate).getTime() - new Date(today).getTime()) / 86400000);
      const name = `${m.firstName} ${m.lastName}`;
      if (daysLeft < 0 && !hasKey.has(`expired-${sub.id}`)) {
        additions.push({
          id: uid('ntf'), type: 'expired', entityKey: `expired-${sub.id}`,
          title: 'Membership expired', message: `${name}'s membership ended on ${sub.endDate}.`,
          createdAt: new Date().toISOString(), read: false, route: `/members/${m.id}`,
        });
      } else if (daysLeft >= 0 && daysLeft <= base.settings.notifyExpiryDays && !hasKey.has(`exp-${sub.id}`)) {
        additions.push({
          id: uid('ntf'), type: 'expiry', entityKey: `exp-${sub.id}`,
          title: 'Membership expiring soon', message: `${name} expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (${sub.endDate}).`,
          createdAt: new Date().toISOString(), read: false, route: `/members/${m.id}`,
        });
      }
    }

    const overdueInvoices = base.invoices.filter((i) => i.status !== 'void' && i.amountPaid < i.total && i.dueAt < today);
    const totalOverdue = overdueInvoices.reduce((a, i) => moneyAdd(a, invoiceBalance(i)), 0);
    if (totalOverdue > 0 && !hasKey.has('overdue-total')) {
      additions.push({
        id: uid('ntf'), type: 'overdue', entityKey: 'overdue-total',
        title: 'Overdue receivables', message: `${overdueInvoices.length} invoice(s) overdue — ${base.settings.currencySymbol}${totalOverdue.toLocaleString()} outstanding.`,
        createdAt: new Date().toISOString(), read: false, route: '/payments',
      });
    }

    for (const e of base.equipment) {
      if (e.status === 'retired' || !e.nextMaintenance) continue;
      if (e.nextMaintenance < today && !hasKey.has(`mnt-${e.id}`)) {
        additions.push({
          id: uid('ntf'), type: 'maintenance', entityKey: `mnt-${e.id}`,
          title: 'Maintenance overdue', message: `${e.name} (${e.assetCode}) was due on ${e.nextMaintenance}.`,
          createdAt: new Date().toISOString(), read: false, route: '/equipment',
        });
      }
    }

    if (!additions.length) return base;
    return { ...base, notifications: [...additions, ...(base.notifications || [])].slice(0, 60) };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const previous = dbRef.current;
    if (previous === persistedRestore.current) return;
    const next = syncAlerts(previous);
    if (next !== previous) {
      if (previous === hydratedSnapshot.current) hydratedSnapshot.current = next;
      dbRef.current = next;
      setDb(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, db.members.length, db.invoices.length, db.equipment.length]);

  const notifications = useMemo(() => {
    const list = db.notifications || [];
    return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [db.notifications]);

  const markNotificationRead = useCallback((id: string) => {
    mutate((d) => {
      const n = d.notifications.find((x) => x.id === id);
      if (n) n.read = true;
    });
  }, [mutate]);

  const markAllNotificationsRead = useCallback(() => {
    mutate((d) => d.notifications.forEach((n) => (n.read = true)));
  }, [mutate]);

  const dismissNotification = useCallback((id: string) => {
    mutate((d) => {
      d.notifications = d.notifications.filter((x) => x.id !== id);
    });
  }, [mutate]);

  const value: StoreValue = {
    db, ready, role, setRole, currentMemberId, setCurrentMemberId, can: permCan,
    mutate, replaceDb, resetDemo, exportBackup, restoreBackup,
    toasts, toast, dismissToast,
    confirmState, confirm, resolveConfirm,
    paletteOpen, setPaletteOpen, notifOpen, setNotifOpen,
    sidebarCollapsed, setSidebarCollapsed, mobileNavOpen, setMobileNavOpen,
    notifications, markNotificationRead, markAllNotificationsRead, dismissNotification,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
