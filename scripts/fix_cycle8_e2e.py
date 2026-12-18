#!/usr/bin/env python3
"""Independent Decimal oracles against the extracted FC8 production bundle."""
import csv, io, json, os, re
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE=os.getenv('FC8_BASE','http://localhost:4198')
OUT=Path(os.getenv('FC8_ARTIFACTS','fc8-artifacts'));OUT.mkdir(parents=True,exist_ok=True)
count=0
def equal(got,want,label):
 global count
 assert got==want,(label,got,want)
 count+=1; print('PASS',label,repr(got),flush=True)
def number(text): return Decimal(re.sub(r'[^\d.\-]','',text))
with sync_playwright() as pw:
 b=pw.chromium.launch(); p=b.new_page(accept_downloads=True,timezone_id='America/Los_Angeles',viewport={'width':1440,'height':900});p.set_default_timeout(12000)
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
 def go(route):p.goto(BASE+route,wait_until='domcontentloaded');p.wait_for_function('!!localStorage.getItem("twfm.db")')
 def db():return json.loads(p.evaluate('localStorage.getItem("twfm.db")'),parse_float=Decimal)
 def report(name,lo,hi):
  go('/reports');p.get_by_role('button',name=name,exact=True).click();p.get_by_label('From date',exact=True).fill(lo);p.get_by_label('To date',exact=True).fill(hi)
 def csv_rows(tag):
  with p.expect_download() as result:p.get_by_role('button',name='Export CSV',exact=True).click()
  text=result.value.path().read_text(encoding='utf-8-sig');(OUT/f'{tag}.csv').write_text(text);return list(csv.DictReader(io.StringIO(text)))
 def pnl(lo,hi,tag):
  report('Profitability',lo,hi);d=db()
  rev=sum(Decimal(x['amount']) for x in d['payments'] if lo<=x['date']<=hi and x['status']=='paid')
  exp=sum(Decimal(x['amount']) for x in d['expenses'] if lo<=x['date']<=hi)
  want=[rev,exp,rev-exp]; rows=csv_rows(tag)
  equal([sum(Decimal(r[k]) for r in rows) for k in ('revenue','expenses','net')],want,tag+' actual CSV vs independently summed stored entries')
  equal([number(v) for v in p.locator('.grid-kpi .kpi-value').all_inner_texts()[:3]],want,tag+' exact headline vs stored ledger');return want
 def expense(desc,amt,date):
  go('/expenses');p.get_by_role('button',name='Add Expense',exact=True).first.click();m=p.get_by_role('dialog');m.locator('input[type=number]').fill(amt);m.locator('input[type=date]').fill(date);m.locator('input[placeholder*="Electricity bill"]').fill(desc);m.get_by_role('button',name='Record Expense',exact=True).click();p.get_by_text('Expense recorded',exact=True).wait_for()
 expense('FC8 cents A','0.10','2027-01-01');expense('FC8 cents B','0.20','2027-02-01');
 equal(pnl('2027-01-01','2027-02-28','audit6-exact'),[0,Decimal('.30'),Decimal('-.30')],'Audit 6 original UI repro')
 p.screenshot(path=OUT/'audit6-reconciled.png')
 go('/expenses');p.get_by_label('From',exact=True).fill('2027-01-01');p.get_by_label('To',exact=True).fill('2027-02-28');p.get_by_role('row').filter(has_text='FC8 cents A').locator('button[title=Edit]').click();m=p.get_by_role('dialog');m.locator('input[type=number]').fill('0.01');m.get_by_role('button',name='Save Changes',exact=True).click();p.get_by_text('Expense updated',exact=True).wait_for()
 equal(pnl('2027-01-01','2027-02-28','edit-expense')[1],Decimal('.21'),'expense edit reflected in report and stored amount')
 go('/expenses');p.get_by_label('From',exact=True).fill('2027-01-01');p.get_by_label('To',exact=True).fill('2027-02-28');p.get_by_role('row').filter(has_text='FC8 cents B').locator('button[title=Delete]').click();p.get_by_role('button',name='Delete expense',exact=True).click();p.get_by_text('Expense deleted',exact=True).wait_for()
 equal(pnl('2027-01-01','2027-02-28','delete-expense')[1],Decimal('.01'),'expense deletion reflected in report')
 # Known 30-paisa invoice in a disposable browser; use the real UI for payment and reversal.
 p.evaluate('''()=>{const d=JSON.parse(localStorage.getItem('twfm.db'));const i=d.invoices[0];d.invoices.push({...i,id:'fc8-invoice',invoiceNumber:'FC8-DECIMAL',subtotal:0.3,discount:0,total:0.3,amountPaid:0,status:'issued',items:[{label:'FC8 fixture',amount:0.3}]});localStorage.setItem('twfm.db',JSON.stringify(d))}''')
 target=next(i for i in db()['invoices'] if i['id']=='fc8-invoice');
 def payment(value,reference,rejected=False):
  go('/payments');p.get_by_role('button',name='Record Payment',exact=True).first.click();m=p.get_by_role('dialog');m.get_by_label(re.compile('^Member')).select_option(target['memberId']);m.get_by_label('Apply to invoice',exact=True).select_option('fc8-invoice');m.get_by_label(re.compile('^Amount')).fill(value);m.get_by_label('Transaction reference',exact=True).fill(reference);m.get_by_role('button',name='Record Payment',exact=True).click()
  if rejected:m.get_by_text('Payment exceeds',exact=False).wait_for();p.keyboard.press('Escape')
  else:m.wait_for(state='hidden')
 def invoice():return next(i for i in db()['invoices'] if i['id']=='fc8-invoice')
 payment('.10','FC8-P1');equal(invoice()['amountPaid'],Decimal('.10'),'first partial allocation persisted')
 payment('.21','FC8-REJECT',True);equal(invoice()['amountPaid'],Decimal('.10'),'one-paisa overpayment did not mutate invoice');equal(any(x['reference']=='FC8-REJECT' for x in db()['payments']),False,'overpayment did not create a ledger row')
 payment('.20','FC8-P2');equal((invoice()['amountPaid'],invoice()['status']),(Decimal('.30'),'paid'),'two partials exactly settle invoice')
 go('/payments');p.get_by_role('row').filter(has_text='FC8-P2').locator('button[title="Edit payment (audit)"]').click();m=p.get_by_role('dialog');m.get_by_label('Status',exact=True).select_option('failed');m.get_by_label('Notes',exact=True).fill('FC8 reversal verification');m.get_by_role('button',name='Save Changes',exact=True).click();m.wait_for(state='hidden');equal((invoice()['amountPaid'],invoice()['status']),(Decimal('.10'),'partial'),'reversing receipt reopens exact balance')
 p.screenshot(path=OUT/'decimal-allocation.png')
 # Independently compare the dashboard and the same inclusive gym-business month.
 p.clock.set_fixed_time(datetime(2026,12,17,19,1,tzinfo=timezone.utc));go('/overview');
 kpi=p.locator('.kpi').filter(has=p.locator('.kpi-label',has_text=re.compile('^Monthly Revenue$'))).locator('.kpi-value');dashboard=number(kpi.inner_text())
 report('Revenue','2026-12-01','2026-12-18');ev=csv_rows('dashboard-revenue');equal(sum(Decimal(r['revenue']) for r in ev),dashboard,'dashboard and revenue CSV for same Karachi period');equal(number(p.locator('.grid-kpi .kpi-value').first.inner_text()),dashboard,'dashboard and revenue report headline')
 # Genuine midnight boundary: Karachi December 18 while Los Angeles December 17.
 go('/reports');equal(p.get_by_label('To date',exact=True).input_value(),'2026-12-18','gym calendar midnight');equal(errors,[],'zero unexpected browser errors');b.close()
 print(f'==== {count}/{count} FC8 assertions passed ====')
