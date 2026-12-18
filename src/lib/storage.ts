// Persistence layer — structured, versioned, replaceable.
// Demo uses browser localStorage. In production this module is swapped for a
// secure cloud database adapter (server-side auth + authorization required).

import type { DB } from '../data/types';
import { validateCurrencySettings, validateMoneyJSON, validateMoneyValues } from './money';

export const STORAGE_KEY = 'twfm.db';
export const SCHEMA_VERSION = 1;

export interface StorageAdapter {
  read(): DB | null;
  /**
   * Persist the database. Returns true only when the write COMPLETED — callers
   * must treat false as "state not saved" (F-A2-006): never report success and
   * never publish the unsaved state to the UI. Failures (QuotaExceededError or
   * any other storage error) are logged, never thrown, never swallowed silently.
   */
  write(db: DB): boolean;
  clear(): void;
}

/** Demo adapter: localStorage with schema versioning and validation. */
export const localAdapter: StorageAdapter = {
  read(): DB | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DB;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.members) || !parsed.settings) {
        console.warn('[TWFM] Stored data failed validation — ignoring.');
        return null;
      }
      if (parsed.version > SCHEMA_VERSION) {
        console.warn('[TWFM] Stored data is from a newer version — ignoring to prevent corruption.');
        return null;
      }
      // Migration hook: future schema upgrades transform parsed here.
      if (parsed.version < SCHEMA_VERSION) {
        return migrate(parsed);
      }
      return parsed;
    } catch (e) {
      console.error('[TWFM] Failed to read storage:', e);
      return null;
    }
  },
  write(db: DB): boolean {
    try {
      if (validateCurrencySettings(db.settings) || validateLedgerMoney(db)) return false;
      const payload = { ...db, version: SCHEMA_VERSION };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (e) {
      // QuotaExceededError and every other storage failure land here: logged for
      // diagnostics AND reported via the boolean so the store can raise a visible
      // error toast instead of a fake success (F-A2-006).
      console.error('[TWFM] Failed to write storage (quota?):', e);
      return false;
    }
  },
  clear(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      /* ignore */
    }
  },
};

function migrate(db: DB): DB {
  // v1 is current; future migrations chain here.
  return { ...db, version: SCHEMA_VERSION };
}

/** Validate a restored backup before accepting it. */
export function validateBackup(data: any): { ok: boolean; error?: string; db?: DB } {
  if (!data || typeof data !== 'object') return { ok: false, error: 'Backup is not a valid object.' };
  if (!Number.isSafeInteger(data.version) || data.version < 1) return { ok: false, error: 'Backup is missing a schema version.' };
  if (data.version > SCHEMA_VERSION) return { ok: false, error: `Backup version ${data.version} is newer than supported (${SCHEMA_VERSION}).` };
  const arrays: Array<keyof DB> = ['members', 'plans', 'subscriptions', 'trainers', 'staff', 'attendance', 'classSessions', 'bookings', 'exercises', 'workoutPlans', 'workoutSessions', 'bodyMetrics', 'ptAppointments', 'payments', 'invoices', 'expenses', 'equipment', 'maintenance', 'notifications'];
  for (const key of arrays) {
    if (!Array.isArray(data[key])) return { ok: false, error: `Backup is missing the "${String(key)}" collection.` };
  }
  if (!data.settings || typeof data.settings.gymName !== 'string') return { ok: false, error: 'Backup is missing gym settings.' };
  const currencyError = validateCurrencySettings(data.settings);
  if (currencyError) return { ok: false, error: currencyError };
  for (const key of arrays) {
    if (data[key].some((row: unknown) => !row || typeof row !== 'object' || Array.isArray(row))) {
      return { ok: false, error: `Backup contains a malformed record in ${key}.` };
    }
  }
  // referential sanity (financial history may outlive deleted members on purpose)
  const memberIds = new Set((data.members as any[]).map((m) => m.id));
  const orphanSubs = (data.subscriptions as any[]).filter((s) => !memberIds.has(s.memberId));
  if (orphanSubs.length > 0) return { ok: false, error: `${orphanSubs.length} membership(s) reference members that do not exist.` };
  const orphanAtt = (data.attendance as any[]).filter((a) => !memberIds.has(a.memberId));
  if (orphanAtt.length > 0) return { ok: false, error: `${orphanAtt.length} attendance record(s) reference members that do not exist.` };
  const moneyError = validateLedgerMoney(data, data.settings.currency);
  return moneyError ? { ok: false, error: moneyError } : { ok: true, db: data as DB };
}

/** Shared parser/validator for both Settings and the recovery screen. */
export function prepareBackup(json: string): ReturnType<typeof validateBackup> {
  let data: unknown;
  try { data = JSON.parse(json); }
  catch { return { ok: false, error: 'File is not valid JSON.' }; }
  const precise = validateMoneyJSON(json);
  if (precise) return { ok: false, error: precise };
  return validateBackup(data);
}

export function validateLedgerMoney(db: DB, currency?: string): string | null {
  function* values(): Iterable<[string, unknown]> {
    const groups = {
      plans: ['price'], subscriptions: ['pricePaid'], payments: ['amount'],
      invoices: ['subtotal', 'discount', 'total', 'amountPaid'], expenses: ['amount'],
      equipment: ['purchasePrice'], maintenance: ['cost'],
    } as const;
    for (const [group, fields] of Object.entries(groups)) {
      const rows = db[group as keyof typeof groups];
      if (!Array.isArray(rows)) { yield [group, undefined]; continue; }
      for (const [i, row] of rows.entries()) {
        for (const field of fields) yield [`${group}[${i+1}].${field}`, (row as any)?.[field]];
        if (group === 'invoices') {
          const items = (row as any)?.items;
          if (!Array.isArray(items)) { yield [`invoices[${i+1}].items`, undefined]; continue; }
          for (const [j, item] of items.entries()) yield [`invoices[${i+1}].items[${j+1}].amount`, item?.amount];
        }
      }
    }
  }
  return validateMoneyValues(values(), currency);
}
