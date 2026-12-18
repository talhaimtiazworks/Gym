/** Exact decimal arithmetic for the version-1 ledger. Numbers at the JSON/UI
 * boundary are interpreted by their round-trip decimal spelling, never by
 * their binary mantissa. No historical record is silently requantized. */
export const MAX_MONEY_AMOUNT = 1_000_000_000_000;
export const MONEY_LIMIT_LABEL = '1,000,000,000,000';

type Decimal = { units: bigint; scale: number };
const pow = (n: number) => 10n ** BigInt(n);
/** Single source of truth for accepted ledger currencies and their UI symbols. */
export const CURRENCIES = {
  PKR: { precision: 2, symbol: '₨' }, USD: { precision: 2, symbol: '$' },
  AED: { precision: 2, symbol: 'د.إ' }, GBP: { precision: 2, symbol: '£' },
  SAR: { precision: 2, symbol: '﷼' }, JPY: { precision: 0, symbol: '¥' },
  KWD: { precision: 3, symbol: 'د.ك' }, EUR: { precision: 2, symbol: '€' },
  KRW: { precision: 0, symbol: '₩' }, BHD: { precision: 3, symbol: 'د.ب' },
  OMR: { precision: 3, symbol: 'ر.ع' },
} as const;
export function isSupportedCurrency(currency: unknown): currency is keyof typeof CURRENCIES {
  return typeof currency === 'string' && Object.prototype.hasOwnProperty.call(CURRENCIES, currency);
}
export function currencyPrecision(currency: string): number {
  if (!isSupportedCurrency(currency)) throw new RangeError('Unsupported currency precision');
  return CURRENCIES[currency].precision;
}

export function validateCurrencySettings(settings: unknown): string | null {
  if (!settings || typeof settings !== 'object') return 'Missing currency settings.';
  const meta = settings as Record<string, unknown>;
  if (meta.currency === undefined || meta.currency === null || meta.currency === '') return 'Missing backup currency code.';
  if (typeof meta.currency !== 'string' || !/^[A-Z]{3}$/.test(meta.currency)) return 'Malformed backup currency code; use a supported three-letter code.';
  if (!isSupportedCurrency(meta.currency)) return `Unsupported backup currency code: ${meta.currency}.`;
  if (meta.currencySymbol !== CURRENCIES[meta.currency].symbol) return `Missing or inconsistent currency symbol for ${meta.currency}.`;
  for (const key of ['currencyPrecision', 'currencyDecimals']) {
    if (Object.prototype.hasOwnProperty.call(meta, key) && meta[key] !== currencyPrecision(meta.currency)) {
      return `Unsupported or inconsistent currency precision for ${meta.currency}.`;
    }
  }
  return null;
}

function decimal(value: number | string): Decimal {
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(value).trim());
  if (!m || !(m[2] || m[3])) throw new RangeError('Invalid monetary decimal');
  const exponent = Number(m[4] || 0);
  if (Math.abs(exponent) > 400) throw new RangeError('Monetary exponent is out of range');
  let units = BigInt(`${m[1] === '-' ? '-' : ''}${m[2]}${m[3] || ''}`);
  let scale = (m[3] || '').length - exponent;
  if (scale < 0) { units *= pow(-scale); scale = 0; }
  while (scale && units % 10n === 0n) { units /= 10n; scale--; }
  return { units, scale };
}
function text({ units, scale }: Decimal): string {
  const negative = units < 0n;
  const abs = String(negative ? -units : units).padStart(scale + 1, '0');
  return (negative ? '-' : '') + (scale ? `${abs.slice(0, -scale)}.${abs.slice(-scale)}` : abs);
}
function align(a: Decimal, b: Decimal): [bigint, bigint, number] {
  const scale = Math.max(a.scale, b.scale);
  return [a.units * pow(scale - a.scale), b.units * pow(scale - b.scale), scale];
}
function boundary(d: Decimal): number {
  const result = Number(text(d));
  const [a,b] = align(d, decimal(result));
  if (a !== b) throw new RangeError('Amount cannot be represented losslessly in the version-1 ledger');
  return result;
}
export function toMinorUnits(value: string | number, currency: string): bigint {
  const d = decimal(value);
  const scale = currencyPrecision(currency);
  if (d.scale > scale) throw new RangeError(`Amount must have at most ${scale} decimal places`);
  return d.units * pow(scale - d.scale);
}
export function parseMoneyInput(value: string, currency: string): number | null {
  try {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
    const scale = currencyPrecision(currency);
    const units = toMinorUnits(value, currency);
    const max = BigInt(MAX_MONEY_AMOUNT) * pow(scale);
    if (units > max || units < -max) return null;
    return boundary({ units, scale });
  } catch { return null; }
}
export function moneyAdd(a: number, b: number): number {
  const [x,y,scale] = align(decimal(a), decimal(b));
  return boundary({ units: x + y, scale });
}
export function moneySubtract(a: number, b: number): number {
  const [x,y,scale] = align(decimal(a), decimal(b));
  return boundary({ units: x - y, scale });
}
export function moneyCompare(a: number, b: number): number {
  const [x,y] = align(decimal(a), decimal(b));
  return x < y ? -1 : x > y ? 1 : 0;
}
/** Presentation-only average at the selected display boundary; ties away from zero. */
export function moneyAverage(total: number, count: number, currency: string): number {
  const d = decimal(total);
  const scale = currencyPrecision(currency);
  const n = d.units * pow(scale);
  const denominator = pow(d.scale) * BigInt(count);
  const abs = n < 0n ? -n : n;
  const rounded = (abs * 2n + denominator) / (2n * denominator);
  return boundary({ units: n < 0n ? -rounded : rounded, scale });
}
/** Preserve historical precision and retain the established whole-number display. */
export function formatMoneyExact(value: number, symbol: string): string {
  const d = text(decimal(value));
  const sign = d.startsWith('-') ? '-' : '';
  const [whole, fraction] = d.replace(/^-/, '').split('.');
  return `${sign}${symbol}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`;
}

/** Check all stored inputs and reserve enough headroom for every subset sum,
 * signed difference and intermediate used by the numeric v1 application. */
export function validateMoneyValues(values: Iterable<[string, unknown]>, currency?: string): string | null {
  const maxDecimals = currency === undefined ? undefined : currencyPrecision(currency);
  let scale = 3;
  let absolute = 0n;
  for (const [field, raw] of values) {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || Math.abs(raw) > MAX_MONEY_AMOUNT) {
      return `${field}: expected a finite monetary amount no greater than ${MONEY_LIMIT_LABEL} in magnitude.`;
    }
    const d = decimal(raw);
    if (maxDecimals !== undefined && d.scale > maxDecimals) return `${field}: unsupported currency precision for ${currency} (at most ${maxDecimals} decimal places).`;
    if (d.scale > scale) { absolute *= pow(d.scale - scale); scale = d.scale; }
    absolute += (d.units < 0n ? -d.units : d.units) * pow(scale - d.scale);
    if (absolute > 4_000_000_000_000_000n) {
      return `${field}: the ledger exceeds the exact monetary capacity at its stored precision. No data was changed.`;
    }
  }
  return null;
}

/** Preflight a proposed allocation before converting its sum to a JSON number. */
export function moneySumExceeds(values: Iterable<number>, limit: number): boolean {
  let sum: Decimal = { units: 0n, scale: 0 };
  for (const value of values) {
    const [a,b,scale] = align(sum, decimal(value));
    sum = { units: a+b, scale };
  }
  const [a,b] = align(sum, decimal(limit));
  return a>b;
}

/** Match monetary JSON tokens before the v1 numeric parser can round them. The
 * string alternative consumes entire quoted strings (including escaped quotes). */
export function validateMoneyJSON(json: string): string | null {
  const fields = new Set(['price', 'pricePaid', 'amount', 'subtotal', 'discount', 'total', 'amountPaid', 'purchasePrice', 'cost']);
  const tokens = /"(?:[^"\\]|\\[\s\S])*"(\s*:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?))?/g;
  for (const match of json.matchAll(tokens)) {
    if (!match[2]) continue;
    const key = JSON.parse(match[0].slice(0, -match[1].length));
    if (!fields.has(key)) continue;
    try {
      boundary(decimal(match[2]));
    } catch {
      return `${key}: the stored decimal cannot be read exactly. The original data was not changed.`;
    }
  }
  return null;
}
