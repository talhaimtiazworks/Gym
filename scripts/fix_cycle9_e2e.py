#!/usr/bin/env python3
import csv,io,json,os,re
from datetime import datetime,timezone
from decimal import Decimal
from pathlib import Path
from playwright.sync_api import sync_playwright
B=os.getenv('FC9_BASE','http://localhost:4209');O=Path(os.getenv('FC9_SHOTS','fc9-artifacts'));O.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
 b=w.chromium.launch();c=b.new_context(accept_downloads=True,timezone_id='America/Los_Angeles');p=c.new_page();p.set_default_timeout(16000); errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
 def clock(d):p.clock.set_fixed_time(datetime.fromisoformat(d).replace(tzinfo=timezone.utc))
 def go(path):p.goto(B+path,wait_until='domcontentloaded');p.wait_for_function('!!localStorage.getItem("twfm.db")')
 def raw():return p.evaluate('localStorage.getItem("twfm.db")')
 def db():return json.loads(raw(),parse_float=Decimal)
 def kpi(label):return Decimal(re.sub(r'[^\d.\-]','',p.locator('.kpi').filter(has=p.locator('.kpi-label',has_text=re.compile('^'+re.escape(label)+'$'))).locator('.kpi-value').inner_text()))
 def expense(a,desc,date,reject=None):
  go('/expenses'); before=raw(); p.get_by_role('button',name='Add Expense',exact=True).first.click();m=p.get_by_role('dialog');m.locator('input[type=number]').fill(a);m.locator('input[type=date]').fill(date);m.locator('input[placeholder*="Electricity bill"]').fill(desc);m.get_by_role('button',name='Record Expense').click()
  if reject:
   p.get_by_text(reject,exact=False).first.wait_for();assert raw()==before;print('PASS rejected without write',desc);p.keyboard.press('Escape')
  else:
   m.wait_for(state='hidden');assert next(x['amount'] for x in db()['expenses'] if x['description']==desc)==Decimal(a);print('PASS persisted exactly',desc)
 def export(lo,hi):
  go('/reports');p.get_by_role('button',name='Profitability',exact=True).click();p.get_by_label('From date').fill(lo);p.get_by_label('To date').fill(hi)
  with p.expect_download() as f:p.get_by_role('button',name='Export CSV').click()
  text=f.value.path().read_text(encoding='utf-8-sig');(O/f'{lo}.csv').write_text(text);rows=list(csv.DictReader(io.StringIO(text)));want=[];d=db()
  rev=sum(x['amount'] for x in d['payments'] if lo<=x['date']<=hi and x['status']=='paid');exp=sum(x['amount'] for x in d['expenses'] if lo<=x['date']<=hi); expected=[rev,exp,rev-exp];assert [sum(Decimal(x[k]) for x in rows) for k in ('revenue','expenses','net')]==expected
  assert [Decimal(re.sub(r'[^\d.\-]','',x)) for x in p.locator('.grid-kpi .kpi-value').all_inner_texts()[:3]]==expected;print('PASS CSV/headline/ledger match',expected);return expected
 clock('2026-12-31T18:59:59');
 for a,n,d in [('0.10','FC9 first','2026-12-01'),('0.20','FC9 last','2026-12-31'),('123.45','FC9 future','2027-01-01'),('5.25','FC9 previous','2026-11-30')]:expense(a,n,d)
 go('/expenses'); expected=sum(x['amount'] for x in db()['expenses'] if x['date'].startswith('2026-12'));assert kpi('This month')==expected;assert export('2026-12-01','2026-12-31')[1]==expected;print('PASS December first/last included; January/November excluded')
 go('/overview');rev=kpi('Monthly Revenue');assert export('2026-12-01','2026-12-31')[0]==rev;print('PASS Dashboard/CSV revenue match')
 clock('2026-12-31T19:00:00');go('/expenses');assert kpi('This month')==Decimal('123.45');p.screenshot(path=O/'january-boundary.png');clock('2027-02-15T08:00:00');go('/expenses');assert kpi('This month')==0;print('PASS Karachi midnight rollover and zero month')
 expense('80000000000000','FC9 original unsupported','2027-03-01','1,000,000,000,000');expense('1000000000000.01','FC9 above max','2027-03-01','1,000,000,000,000');expense('0.001','FC9 excess precision','2027-03-01','currency precision');expense('-0.01','FC9 negative prohibited','2027-03-01','greater than zero')
 for a,d in [('0.01','paisa'),('999999.99','near million'),('1000000000','billion'),('1000000000000','maximum'),('999999999999.99','near maximum')]:expense(a,'FC9 '+d,'2027-03-01')
 expense('1000000000000','FC9 third large','2027-03-01');expense('1000000000000','FC9 aggregate unsupported','2027-03-01','ledger exceeds');export('2027-03-01','2027-03-31');p.screenshot(path=O/'large-pnl.png');go('/overview');assert p.get_by_text('Monthly Revenue',exact=True).first.is_visible()
 # Restore malformed monetary data via the supported file path; failure must be atomic.
 go('/settings');p.get_by_role('button',name='Data Management').click();p.get_by_text('Backup & restore',exact=True).wait_for();good=raw();bad=good.replace('"amount":123.45','"amount":123.45000000000000001',1);assert bad!=good
 p.locator('input[type=file]').set_input_files({'name':'invalid.json','mimeType':'application/json','buffer':bad.encode()});p.get_by_text('cannot be read exactly',exact=False).first.wait_for();assert raw()==good;print('PASS rejects lossy numeric token before restoring')
 # Simulate inherited FC8 browser storage, not a normal FC9 write.
 p.evaluate('(raw)=>localStorage.setItem("twfm.db",raw)',bad);go('/reports');p.get_by_role('heading',name='Saved data needs recovery').wait_for();assert raw()==bad
 with p.expect_download() as f:p.get_by_role('button',name='Download original data').click()
 assert f.value.path().read_bytes()==bad.encode();p.screenshot(path=O/'legacy-recovery.png');p.once('dialog',lambda d:d.accept());p.locator('input[type=file]').set_input_files({'name':'valid.json','mimeType':'application/json','buffer':good.encode()});p.get_by_role('heading',name='Saved data needs recovery').wait_for(state='hidden');assert json.loads(raw())==json.loads(good);print('PASS original bytes preserved/downloaded; validated restore recovered routes');assert errors==[],errors
 print('PASS zero unexpected runtime and console errors');b.close()
