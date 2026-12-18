import { describe, expect, it } from 'vitest';
import type { Invoice, Payment } from '../data/types';
import { exceedsInvoiceAllocation, invoiceBalance, recomputeInvoiceAllocation, revenueInRange } from './business';
import { currencyPrecision, formatMoneyExact, moneyAdd, moneyAverage, moneyCompare, moneySubtract, parseMoneyInput, toMinorUnits } from './money';

describe('integer monetary arithmetic and explicit input boundaries', () => {
  it.each([[0.10,0.20,0.30],[0.01,0.02,0.03],[100.10,200.20,300.30],[999999.99,0.01,1000000],[0.30,-0.10,0.20],[0.1,-0.2,-0.1]])('%s plus %s equals %s exactly', (a,b,c)=>expect(moneyAdd(a,b)).toBe(c));
  it('subtracts and compares without epsilon',()=>{ expect(moneySubtract(0.3,0.1)).toBe(0.2);expect(moneyCompare(0.2,moneySubtract(0.3,0.1))).toBe(0); });
  it('repeatedly adds one paisa',()=>expect(Array.from({length:10001},()=>0.01).reduce(moneyAdd,0)).toBe(100.01));
  it.each([['PKR',2,'0.10',10n],['USD',2,'100.01',10001n],['JPY',0,'100',100n],['KWD',3,'1.001',1001n]] as const)('uses %s precision %s', (currency,scale,value,units)=>{expect(currencyPrecision(currency)).toBe(scale);expect(toMinorUnits(value,currency)).toBe(units);expect(parseMoneyInput(value,currency)).toBe(Number(value));});
  it('rejects new unsupported precision, overflow and malformed inputs',()=>{for(const [value,code] of [['0.001','PKR'],['0.10','JPY'],['0.0001','KWD'],['Infinity','PKR'],['90071992547409.92','PKR'],['1,000','PKR']]) expect(parseMoneyInput(value,code)).toBeNull();});
  it('retains legacy decimals beyond the current input precision',()=>{expect(moneyAdd(0.0001,0.0002)).toBe(0.0003);expect(formatMoneyExact(0.0003,'₨')).toBe('₨0.0003');});
  it('rounds monthly average ties away from zero at display only',()=>{expect(moneyAverage(0.03,2,'PKR')).toBe(0.02);expect(moneyAverage(-0.03,2,'PKR')).toBe(-0.02);expect(moneyAverage(0.003,2,'KWD')).toBe(0.002);expect(moneyAverage(3,2,'JPY')).toBe(2);});
  it('formats decimal money without changing its value',()=>{const value=moneySubtract(1000,0.01);expect(formatMoneyExact(value,'₨')).toBe('₨999.99');expect(value).toBe(999.99);});
});

describe('financial rules with fractional ledger entries',()=>{
  const invoice=(total=0.3)=>({id:'i',total,amountPaid:0,status:'issued',dueAt:'2027-02-01'} as Invoice);
  const payment=(id:string,amount:number,status:Payment['status']='paid',date='2027-01-01')=>({id,invoiceId:'i',amount,status,date} as Payment);
  it('fully pays, reopens, and compares remaining allocation exactly',()=>{const i=invoice();const p=payment('full',0.3);const d={invoices:[i],payments:[p]};recomputeInvoiceAllocation(d,'i');expect(i.status).toBe('paid');expect(invoiceBalance(i)).toBe(0);p.status='failed';recomputeInvoiceAllocation(d,'i');expect(invoiceBalance(i)).toBe(0.3);expect(i.status).toBe('issued');});
  it('handles two partial receipts and rejects the smallest overpayment',()=>{const i=invoice();const d={invoices:[i],payments:[payment('a',0.1)]};recomputeInvoiceAllocation(d,'i');expect(invoiceBalance(i)).toBe(0.2);expect(exceedsInvoiceAllocation(i,d.payments,0.2)).toBe(false);expect(exceedsInvoiceAllocation(i,d.payments,0.21)).toBe(true);d.payments.push(payment('b',0.2));recomputeInvoiceAllocation(d,'i');expect(i.amountPaid).toBe(0.3);expect(i.status).toBe('paid');});
  it('adjusts allocations when an invoice total or a linked receipt changes',()=>{const i=invoice();const a=payment('a',0.3);const d={invoices:[i],payments:[a]};recomputeInvoiceAllocation(d,'i');i.total=0.45;recomputeInvoiceAllocation(d,'i');expect(invoiceBalance(i)).toBe(0.15);expect(exceedsInvoiceAllocation(i,d.payments,0.46,'a')).toBe(true);a.amount=0.4;recomputeInvoiceAllocation(d,'i');expect(invoiceBalance(i)).toBe(0.05);});
  it('counts a recorded signed refund once, but not pending adjustments or an invoice face value',()=>{const i=invoice();const receipts=[payment('a',0.1),payment('b',0.2),payment('refund',-0.1),payment('pending',-0.1,'pending'),payment('next',99,'paid','2027-02-01')];recomputeInvoiceAllocation({invoices:[i],payments:receipts.slice(0,-1)},'i');expect(invoiceBalance(i)).toBe(0.1);expect(revenueInRange(receipts,'2027-01-01','2027-01-31')).toBe(0.2);expect(moneySubtract(revenueInRange(receipts,'2027-01-01','2027-01-31'),moneyAdd(0.01,0.02))).toBe(0.17);});
});
