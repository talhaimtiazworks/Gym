import { formatMoneyExact } from './money';
// TW Fitness Management — shared utilities
// Formatting, dates, IDs, CSV/JSON export, deterministic RNG.

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

let idCounter = 0;
export function uid(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Deterministic PRNG (mulberry32) so demo data is reproducible from a seed. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ---------- dates ----------
export const DAY_MS = 86400000;

// ---------- F-A2-005: configured business time zone ----------
// The Settings time zone (db.settings.timeZone) is AUTHORITATIVE for every
// business date: todayISO() (today's business date), businessDateOf() (the
// business date of a stored ISO timestamp) and businessHourOf() (the business
// hour of an instant). Browser-local/UTC mixing is removed by routing every
// date bucketing through these helpers. Invalid ids fall back to the
// browser-local zone (safe fallback), so a corrupt setting can never crash
// date math. DST offsets are resolved by Intl per instant — no manual offset
// arithmetic, so DST-correct for all IANA zones.

let businessTZ: string | null = null;
// Intl.DateTimeFormat construction is expensive (locale/zone data setup) — the app
// derives hundreds of business dates per render, so ALL formatters and validation
// results are memoized per zone. (Uncached construction made initial render crawl
// and the renderer balloon — found by FC4 crash profiling.)
const tzValidity = new Map<string, boolean>();
const tzDateFormatters = new Map<string, Intl.DateTimeFormat>();
const tzHourFormatters = new Map<string, Intl.DateTimeFormat>();
const tzTimeFormatters = new Map<string, Intl.DateTimeFormat>();

/** True when `tz` is a string Intl can resolve to a real time zone (memoized). */
export function isValidTimeZone(tz: unknown): boolean {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  const hit = tzValidity.get(tz);
  if (hit !== undefined) return hit;
  let ok = false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    ok = true;
  } catch {
    ok = false;
  }
  tzValidity.set(tz, ok);
  return ok;
}

/** Apply the configured business time zone (invalid/empty → browser-local fallback). */
export function setBusinessTimeZone(tz: string | null | undefined): void {
  businessTZ = isValidTimeZone(tz) ? (tz as string) : null;
}

export function getBusinessTimeZone(): string | null {
  return businessTZ;
}

function fmtDateInTZ(d: Date, tz: string): string {
  let f = tzDateFormatters.get(tz);
  if (!f) {
    // en-CA formats as YYYY-MM-DD
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    tzDateFormatters.set(tz, f);
  }
  return f.format(d);
}

function fmtHourInTZ(d: Date, tz: string): number {
  let f = tzHourFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false });
    tzHourFormatters.set(tz, f);
  }
  return Number(f.format(d)) % 24;
}

function fmtTimeInTZ(d: Date, tz: string): string {
  let f = tzTimeFormatters.get(tz);
  if (!f) {
    // en-US h:mm AM/PM — same appearance as the previous browser-local rendering
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true });
    tzTimeFormatters.set(tz, f);
  }
  return f.format(d);
}

/** Calendar date of an instant as seen in `tz` (browser-local when tz is null/invalid). Pure. */
export function businessDateAt(instant: Date | number | string, tz: string | null): string {
  const d = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(d.getTime())) return '';
  if (!tz || !isValidTimeZone(tz)) return toISODate(d);
  return fmtDateInTZ(d, tz);
}

/** TODAY'S business date under the configured time zone (browser-local fallback). */
export function todayISO(now: Date = new Date()): string {
  return businessDateAt(now, businessTZ);
}

/** Business date of a stored ISO timestamp (checkInAt, createdAt, at, dueAt…). */
export function businessDateOf(isoDT: string): string {
  const d = new Date(isoDT);
  if (Number.isNaN(d.getTime())) return isoDT.slice(0, 10); // malformed → best-effort slice
  if (!businessTZ || !isValidTimeZone(businessTZ)) return toISODate(d);
  return fmtDateInTZ(d, businessTZ);
}

/** Hour 0–23 of an ISO instant in the business time zone (browser-local fallback). */
export function businessHourOf(isoDT: string): number {
  const d = new Date(isoDT);
  if (Number.isNaN(d.getTime())) return 0;
  if (!businessTZ) return d.getHours();
  return fmtHourInTZ(d, businessTZ);
}

/**
 * FC5 / F-A3-003 — wall-clock time (h:mm AM/PM) of an ISO instant in the
 * business time zone, so visit rows pair a business-zone DATE with the SAME
 * zone's TIME (browser-local fallback when no valid zone is configured).
 * Pure and memoized per zone — no new Intl formatter construction per call.
 */
export function businessTimeOf(isoDT: string): string {
  const d = new Date(isoDT);
  if (Number.isNaN(d.getTime())) return '—';
  if (!businessTZ || !isValidTimeZone(businessTZ)) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return fmtTimeInTZ(d, businessTZ);
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function addMonths(iso: string, months: number): string {
  const d = parseISO(iso);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0); // clamp to end of month
  return toISODate(d);
}

export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((parseISO(toISO).getTime() - parseISO(fromISO).getTime()) / DAY_MS);
}

export function startOfMonthISO(iso: string): string {
  const d = parseISO(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
}

/** Compare normalized gym business dates (not instants) in [start, nextStart). */
export function inBusinessMonth(date: string, reference: string): boolean {
  const start = startOfMonthISO(reference);
  const nextStart = startOfMonthISO(addMonths(start, 1));
  return date >= start && date < nextStart;
}

export function endOfMonthISO(iso: string): string {
  const d = parseISO(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7); // YYYY-MM
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'short' });
}

export function monthLabelLong(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

export function lastNMonths(n: number, fromISO = todayISO()): string[] {
  const out: string[] = [];
  const d = parseISO(startOfMonthISO(fromISO));
  for (let i = n - 1; i >= 0; i--) {
    const dd = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

export function formatDate(iso: string | null | undefined, style: 'short' | 'long' | 'medium' = 'short'): string {
  if (!iso) return '—';
  const d = parseISO(iso);
  if (Number.isNaN(d.getTime())) return '—';
  if (style === 'long') return d.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'long', day: 'numeric' });
  if (style === 'medium') return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  return d.toLocaleDateString('en-US', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

export function formatDateTime(isoDT: string | null | undefined): string {
  if (!isoDT) return '—';
  const d = new Date(isoDT);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}, ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
}

export function formatTime12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function minutesFromHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function hhmmFromMinutes(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function relativeTime(isoDT: string): string {
  const diff = Date.now() - new Date(isoDT).getTime();
  const abs = Math.abs(diff);
  const mins = Math.floor(abs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return diff > 0 ? `${mins}m ago` : `in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return diff > 0 ? `${hrs}h ago` : `in ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return diff > 0 ? `${days}d ago` : `in ${days}d`;
  const months = Math.floor(days / 30);
  return diff > 0 ? `${months}mo ago` : `in ${months}mo`;
}

// ---------- formatting ----------
export function formatMoney(amount: number, symbol = '₨'): string {
  return formatMoneyExact(amount, symbol);
}

export function formatMoneyCompact(amount: number, symbol = '₨'): string {
  const neg = amount < 0;
  const n = Math.abs(amount);
  let v: string;
  if (n >= 1000000) v = `${(n / 1000000).toFixed(n >= 10000000 ? 0 : 1)}M`;
  else if (n >= 1000) v = `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}K`;
  else v = String(Math.round(n));
  return `${neg ? '-' : ''}${symbol}${v}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

export function formatPercent(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '—';
  return `${n.toFixed(digits)}%`;
}

export function formatDuration(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_COLORS = ['#22A447', '#137A35', '#0E8C6A', '#1D6FA5', '#6B4FBB', '#C2703A', '#B23A6B', '#3A6B4F', '#8A6D1F', '#2B6C8F'];
export function avatarColorFor(seed: string): string {
  return AVATAR_COLORS[hashString(seed) % AVATAR_COLORS.length];
}

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// ---------- exports ----------
export function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function toCSV(rows: Array<Record<string, any>>): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: any) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const r of rows) lines.push(headers.map((h) => esc(r[h])).join(','));
  return lines.join('\n');
}

export function exportCSV(filename: string, rows: Array<Record<string, any>>) {
  downloadFile(filename.endsWith('.csv') ? filename : `${filename}.csv`, toCSV(rows), 'text/csv;charset=utf-8;');
}

export function exportJSON(filename: string, data: unknown) {
  downloadFile(filename.endsWith('.json') ? filename : `${filename}.json`, JSON.stringify(data, null, 2), 'application/json');
}

// ---------- misc ----------
export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function groupBy<T, K extends string>(items: T[], keyFn: (item: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const it of items) {
    const k = keyFn(it);
    (out[k] ||= []).push(it);
  }
  return out;
}

export function sumBy<T>(items: T[], fn: (item: T) => number): number {
  return items.reduce((acc, it) => acc + fn(it), 0);
}

export function uniq<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
