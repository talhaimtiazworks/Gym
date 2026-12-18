import { describe, expect, it } from 'vitest';
import { MAX_MONEY_AMOUNT, moneyAdd, moneySubtract, parseMoneyInput, validateMoneyJSON, validateMoneyValues } from './money';
import { businessDateOf, inBusinessMonth, setBusinessTimeZone } from './utils';

describe('FC9 v1 financial envelope', () => {
  it.each(['0.01', '999999.99', '1000000000', '1000000000000'])('accepts %s exactly', value => expect(parseMoneyInput(value, 'PKR')).toBe(Number(value)));
  it.each(['80000000000000','1000000000000.01','1000000000001','Infinity','NaN','1e2','1,000','abc','1.001',''])('rejects %s', value => expect(parseMoneyInput(value, 'PKR')).toBeNull());
  it('retains signed amounts for ledger operations while positive forms guard the sign', () => {
    expect(parseMoneyInput('-0.01','PKR')).toBe(-0.01);
    expect(moneySubtract(0.3,0.1)).toBe(0.2);
    expect(moneyAdd(0.1,0.2)).toBe(0.3);
  });
  it('supports large legitimate disjoint sums without silently crossing the budget', () => {
    const entries: [string, unknown][] = [['A', MAX_MONEY_AMOUNT], ['B',999999999999.99], ['C',0.01], ['D',-MAX_MONEY_AMOUNT]];
    expect(validateMoneyValues(entries)).toBeNull();
    expect([MAX_MONEY_AMOUNT,999999999999.99,0.01].reduce(moneyAdd,0)).toBe(2000000000000);
    expect(validateMoneyValues([...entries,['E',-MAX_MONEY_AMOUNT], ['F',0.01]])).toContain('ledger exceeds');
  });
  it('rejects invalid history and validates raw monetary tokens before JSON rounding', () => {
    expect(validateMoneyValues([['expense.amount', '0.30']])).toContain('expense.amount');
    expect(validateMoneyJSON('{"amount":1.00000000000000001}')).toContain('cannot be read exactly');
    expect(validateMoneyJSON('{"amount":0.3000,"notes":"\\"amount\\":0.00001"}')).toBeNull();
    expect(validateMoneyValues([['old amount',0.0001], ['other amount',1000000000]])).toBeNull();
  });
});

describe('FC9 shared business month',()=>{
  it.each([['2026-11-30',false],['2026-12-01',true],['2026-12-18',true],['2026-12-31',true],['2027-01-01',false]])('classifies %s', (d, expected)=>expect(inBusinessMonth(d,'2026-12-18')).toBe(expected));
  it('uses the configured gym date across local/UTC midnight and year rollover',()=>{
    setBusinessTimeZone('Asia/Karachi');
    const before=businessDateOf('2026-12-31T18:59:59Z');
    const after=businessDateOf('2026-12-31T19:00:00Z');
    expect([before,after]).toEqual(['2026-12-31','2027-01-01']);
    expect(inBusinessMonth(before,after)).toBe(false);
    expect(inBusinessMonth(businessDateOf('2027-01-01T00:00:00Z'),after)).toBe(true);
    expect(['2026-12-31','2027-02-01'].filter(d=>inBusinessMonth(d,after))).toEqual([]);
  });
});
