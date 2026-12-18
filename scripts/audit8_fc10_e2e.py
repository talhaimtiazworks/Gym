from datetime import datetime, timezone
from decimal import Decimal as D
import csv,io,json,os,re
from pathlib import Path
from playwright.sync_api import sync_playwright
B=os.getenv('FC10_BASE','http://localhost:4220'); O=Path(os.getenv('FC10_SHOTS','fc10-artifacts'));O.mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch();c=b.new_context(accept_downloads=True,timezone_id='America/Los_Angeles');p=c.new_page();p.set_default_timeout(30000)
 errs=[];network=[];console=[];p.on('pageerror',lambda e:errs.append(str(e)));p.on('requestfailed',lambda r:network.append((r.url,r.failure)));p.on('console',lambda m:console.append(m.text) if m.type=='error' else None)
 def t(value):p.clock.set_fixed_time(datetime.fromisoformat(value).replace(tzinfo=timezone.utc))
 def go(path):p.goto(B+path,wait_until='domcontentloaded');p.wait_for_function('!!localStorage.getItem("twfm.db")',polling=100)
 def raw():return p.evaluate('localStorage.getItem("twfm.db")')
 def db():return json.loads(raw(),parse_float=D)
 def amount(text):return D(re.sub(r'[^\d.\-]','',text))
 def kpi(label):return amount(p.locator('.kpi').filter(has=p.locator('.kpi-label',has_text=re.compile('^'+label+'$'))).locator('.kpi-value').inner_text())
 def expense(value,tag,date,error=None):
  go('/expenses');before=raw();p.get_by_role('button',name='Add Expense',exact=True).first.click();m=p.get_by_role('dialog');m.locator('input[type=number]').fill(value);m.locator('input[type=date]').fill(date);m.locator('input[placeholder*="Electricity bill"]').fill(tag);m.get_by_role('button',name='Record Expense').click()
  if error:p.get_by_text(error,exact=False).first.wait_for();assert raw()==before;print('PASS rejected, unchanged storage:',tag,value)
  else:m.wait_for(state='hidden');assert next(x['amount'] for x in db()['expenses'] if x['description']==tag)==D(value);print('PASS stored:',tag,value)
 def dated(period): return sum(x['amount'] for x in db()['expenses'] if x['date'].startswith(period))
 t('2026-12-31T18:59:59');go('/overview');
 for v,tag,date in [('1.23','A8 previous','2026-11-30'),('0.10','A8 first','2026-12-01'),('0.20','A8 last','2026-12-31'),('123.45','A8 next','2027-01-01')]:expense(v,tag,date)
 go('/expenses');before=db()['expenses'];assert kpi('This month')==dated('2026-12');t('2026-12-31T19:00:00');go('/expenses');assert kpi('This month')==dated('2027-01')==D('123.45');assert db()['expenses']==before;p.screenshot(path=O/'independent-midnight.png');print('PASS year rollover and previous/next exclusions with unchanged historical entries')
 for v,label in [('80000000000000','80 trillion'),('1000000000000.01','entry max plus one paisa'),('5.001','extra fraction'),('-0.01','negative expense'),('1e2','exponent string')]:expense(v,label,'2027-02-01','currency precision')
 for i in range(3):expense('1000000000000',f'A8 absolute {i}','2027-02-01')
 groups={'plans':['price'],'subscriptions':['pricePaid'],'payments':['amount'],'invoices':['subtotal','discount','total','amountPaid'],'expenses':['amount'],'equipment':['purchasePrice'],'maintenance':['cost']}
 q=db();used=sum(abs(D(row[k])) for group,keys in groups.items() for row in q[group] for k in keys)+sum(abs(D(x['amount'])) for i in q['invoices'] for x in i['items']);cap=D('4000000000000');remain=cap-used
 expense(str(remain+D('.01')),'A8 aggregate one paisa over','2027-02-01','ledger exceeds');expense(str(remain),'A8 exactly full','2027-02-01');expense('0.01','A8 no capacity','2027-02-01','ledger exceeds')
 go('/reports');p.get_by_role('button',name='Profitability',exact=True).click();p.get_by_label('From date').fill('2027-02-01');p.get_by_label('To date').fill('2027-02-28');
 with p.expect_download() as d:p.get_by_role('button',name='Export CSV').click()
 text=d.value.path().read_text(encoding='utf-8-sig');(O/'independent-large.csv').write_text(text);r=list(csv.DictReader(io.StringIO(text)));expected=dated('2027-02');assert D(r[0]['expenses'])==expected==amount(p.locator('.grid-kpi .kpi-value').nth(1).inner_text());p.screenshot(path=O/'independent-large.png');print('PASS large sum independent ledger, headline and CSV',expected)
 # Readable historical data above monetary limit. Simulate disk state in this disposable context only.
 good=raw();bad=good.replace('"amount":1000000000000','"amount":80000000000000',1);assert bad!=good;p.evaluate('(x)=>localStorage.setItem("twfm.db",x)',bad);go('/reports');p.get_by_role('heading',name='Saved data needs recovery').wait_for();assert raw()==bad
 with p.expect_download() as d:p.get_by_role('button',name='Download original data').click()
 assert d.value.path().read_bytes()==bad.encode();p.screenshot(path=O/'independent-recovery.png');print('PASS parseable incompatible original unchanged and downloadable')
 # Isolate one intended storage failure. The app must retain the raw snapshot and not reload.
 p.evaluate('''()=>{const f=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if (k==='twfm.db') throw new DOMException('A8 recovery quota','QuotaExceededError');return f.call(this,k,v)}}''');p.once('dialog',lambda d:d.accept());p.locator('input[type=file]').set_input_files({'name':'valid.json','mimeType':'application/json','buffer':good.encode()});p.get_by_text('Storage rejected the backup. No changes were saved.').wait_for();assert raw()==bad and p.get_by_role('heading',name='Saved data needs recovery').is_visible();print('PASS recovery quota failure truthful, byte-preserving')
 go('/reports');p.once('dialog',lambda d:d.accept());p.locator('input[type=file]').set_input_files({'name':'valid.json','mimeType':'application/json','buffer':good.encode()});p.get_by_role('heading',name='Saved data needs recovery').wait_for(state='hidden');assert json.loads(raw())==json.loads(good);print('PASS successful recovery restores exact valid records');assert not errs and not network;print('Pre-edge errors:',errs,network,console)
 # Replay the exact Audit 8 input; on FC10 the explicit expected outcome is rejection.
 go('/settings');p.get_by_role('button',name='Data Management').click();good=raw();bad_currency=good.replace('"currency":"PKR"','"currency":"XXX"');assert bad_currency!=good;p.locator('input[type=file]').set_input_files({'name':'unsupported-currency.json','mimeType':'application/json','buffer':bad_currency.encode()});p.get_by_text('Unsupported backup currency code: XXX.',exact=False).first.wait_for();assert raw()==good;assert not p.get_by_text('Backup restored',exact=True).is_visible();p.screenshot(path=O/'unsupported-currency-rejected.png');print('PASS Audit 8 currency-only backup rejected unchanged');assert not errs and not network;b.close()
