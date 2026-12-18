#!/usr/bin/env python3
import csv,io,json,os,re
from pathlib import Path
from playwright.sync_api import sync_playwright
B=os.getenv('FC10_BASE','http://localhost:4220');O=Path(os.getenv('FC10_SHOTS','fc10-artifacts'));O.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
 b=w.chromium.launch();p=b.new_page(accept_downloads=True); p.set_default_timeout(20000); errors=[]; failed=[]
 p.on('pageerror',lambda e:errors.append(str(e)));p.on('requestfailed',lambda r:failed.append((r.url,r.failure)))
 def go(path):p.goto(B+path,wait_until='domcontentloaded')
 def raw():return p.evaluate('localStorage.getItem("twfm.db")')
 def settings():go('/settings');p.get_by_role('button',name='Data Management').click()
 def pick(data):p.locator('input[type=file]').set_input_files({'name':'test-backup.json','mimeType':'application/json','buffer':data.encode()})
 settings();p.get_by_text('Backup & restore',exact=True).wait_for();p.wait_for_timeout(750);original=raw()
 def reject(label,edit,text):
  before=raw();d=json.loads(before);edit(d);pick(json.dumps(d));p.locator('.alert-danger').filter(has_text=text).wait_for();assert raw()==before;assert not p.get_by_text('Backup restored',exact=True).is_visible();print('PASS rejected, storage unchanged',label)
 for ii in range(2):reject(f'currency-only attempt {ii+1}',lambda d:d['settings'].update(currency='XXX'),'Unsupported backup currency code')
 p.screenshot(path=O/'exact-rejection.png')
 reject('missing',lambda d:d['settings'].pop('currency'),'Missing backup currency code')
 reject('malformed',lambda d:d['settings'].update(currency=['PKR']),'Malformed backup currency code')
 reject('inconsistent symbol',lambda d:d['settings'].update(currencySymbol='$'),'inconsistent currency symbol')
 reject('metadata precision',lambda d:d['settings'].update(currencyPrecision=3),'inconsistent currency precision')
 reject('expense precision',lambda d:d['expenses'][0].update(amount=0.001),'unsupported currency precision')
 reject('invalid type',lambda d:d['payments'][0].update(amount='1.25'),'expected a finite monetary amount')
 reject('entry limit',lambda d:d['expenses'][0].update(amount=1000000000000.01),'no greater than')
 reject('aggregate limit',lambda d:[x.update(amount=1000000000000) for x in d['expenses'][:4]],'ledger exceeds')
 assert raw()==original
 for path,title in [('/expenses','Expenses'),('/payments','Payments'),('/overview',re.compile('^Welcome back'))]:
  go(path);p.get_by_role('heading',name=title,exact=True).first.wait_for();print('PASS rendered',path)
 go('/reports');p.get_by_role('button',name='Profitability',exact=True).click();
 with p.expect_download() as out:p.get_by_role('button',name='Export CSV',exact=True).click()
 text=out.value.path().read_text(encoding='utf-8-sig');assert list(csv.DictReader(io.StringIO(text)));(O/'after-rejection.csv').write_text(text);print('PASS Profitability CSV after all invalid restores')
 settings();p.wait_for_timeout(500);before=raw();d=json.loads(before);d['settings'].update(currency='KWD',currencySymbol='د.ك',gymName='FC10 Valid Restore');d['expenses'][0]['amount']=1.001;good=json.dumps(d)
 p.evaluate('''()=>{const native=Storage.prototype.setItem;window.fc10Writes=0;window.fc10Fail=true;Storage.prototype.setItem=function(k,v){if(k==='twfm.db'){window.fc10Writes++;if(window.fc10Fail)throw new DOMException('FC10 injected quota failure','QuotaExceededError')}return native.call(this,k,v)}}''');pick(good);p.locator('.alert-danger').filter(has_text='Browser storage rejected').wait_for();assert p.get_by_text('Restore failed',exact=True).count()==1 and p.get_by_text('Backup restored',exact=True).count()==0;assert raw()==before and p.evaluate('window.fc10Writes')==1;print('PASS failed commit gives one failure and preserves bytes')
 p.evaluate('window.fc10Fail=false;window.fc10Writes=0');pick(good);p.get_by_text('Backup restored',exact=True).wait_for();p.wait_for_timeout(500);assert json.loads(raw())==d;assert p.evaluate('window.fc10Writes')==1;assert p.locator('.alert-danger').count()==0;print('PASS supported KWD restore commits exactly once; three decimals preserved');p.screenshot(path=O/'valid-restore.png');p.get_by_role('button',name='Business Profile',exact=True).click();assert p.get_by_label('Currency',exact=True).input_value()=='KWD';assert not errors and not failed,(errors,failed);print('PASS no unexpected runtime or failed-network events');b.close()
