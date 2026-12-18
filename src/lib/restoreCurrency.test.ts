import { describe, expect, it } from 'vitest';
import { buildSeedDatabase } from '../data/seed';
import { CURRENCIES, currencyPrecision } from './money';
import { prepareBackup, validateBackup } from './storage';

describe('FC10 restored ledger currency', () => {
  const ledger = () => buildSeedDatabase();
  it('restores the exact original object without normalizing it', () => {
    const db = ledger();
    expect(prepareBackup(JSON.stringify(db))).toEqual({ok:true,db});
  });
  it.each(Object.keys(CURRENCIES) as Array<keyof typeof CURRENCIES>)('accepts authoritative metadata for %s', currency => {
    const db = ledger();
    Object.assign(db.settings, {currency, currencySymbol:CURRENCIES[currency].symbol, currencyPrecision:currencyPrecision(currency)});
    expect(validateBackup(db).ok).toBe(true);
  });
  it.each(['XXX','ZZZ','pkR',' PKR ','__proto__','constructor',45,null,undefined])('rejects missing, malformed or unsupported code %s without modifying the backup', currency => {
    const db = ledger(); Object.assign(db.settings, {currency});
    const original = JSON.stringify(db);
    expect(prepareBackup(original)).toMatchObject({ok:false,error:expect.stringMatching(/currency code/i)});
    expect(JSON.stringify(db)).toBe(original);
  });
  it.each([undefined,'$',{},''])('rejects missing or incompatible PKR symbol %s', currencySymbol => {
    const db=ledger();Object.assign(db.settings,{currencySymbol});
    expect(prepareBackup(JSON.stringify(db)).error).toMatch(/currency symbol/);
  });
  it.each([3,-1,99,'2',null])('rejects inconsistent explicit precision %s', currencyPrecision => {
    const db=ledger();Object.assign(db.settings,{currencyPrecision});
    expect(prepareBackup(JSON.stringify(db)).error).toMatch(/currency precision/);
  });
  it('checks scale on all monetary fields and accepts exactly representable signed receipts', () => {
    const db=ledger();db.payments[0].amount=-0.01;expect(validateBackup(db).ok).toBe(true);
    db.invoices[0].items[0].amount=1.001;expect(validateBackup(db).error).toMatch(/items.*precision/);
    db.settings.currency='KWD';db.settings.currencySymbol='د.ك';expect(validateBackup(db).ok).toBe(true);
    db.settings.currency='JPY';db.settings.currencySymbol='¥';expect(validateBackup(db).error).toMatch(/precision/);
  });
  it('rejects FC9 range, budget and raw lexical rounding violations', () => {
    const db=ledger();db.expenses[0].amount=1e12+.01;expect(validateBackup(db).error).toMatch(/no greater/);
    db.expenses.slice(0,4).forEach(e=>{e.amount=1e12;});expect(validateBackup(db).error).toMatch(/capacity/);
    expect(prepareBackup('{"amount":1.00000000000000001}').error).toMatch(/cannot be read exactly/);
  });
});
