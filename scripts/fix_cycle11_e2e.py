import csv,io,json,os,re
from pathlib import Path
from playwright.sync_api import sync_playwright
B=os.getenv('FC11_BASE','http://localhost:4231'); O=Path(os.getenv('FC11_SHOTS','fc11-artifacts'));O.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
 b=w.chromium.launch(); c=b.new_context(accept_downloads=True); p=c.new_page();p.set_default_timeout(25000); err=[];net=[];ext=[]
 p.on('pageerror',lambda e:err.append(str(e)));p.on('requestfailed',lambda r:net.append((r.url,r.failure)));p.on('request',lambda r:ext.append(r.url) if not r.url.startswith(B) else None)
 def go(path):p.goto(B+path,wait_until='domcontentloaded')
 def raw():return p.evaluate('localStorage.getItem("twfm.db")')
 def watch():p.evaluate('''()=>{window.auditWrites=[];window.auditQuota=false; const original=Storage.prototype.setItem; Storage.prototype.setItem=function(key,value){if(key==='twfm.db'){window.auditWrites.push(value);if(window.auditQuota)throw new DOMException('Audit9 quota','QuotaExceededError')}return original.call(this,key,value)}}''')
 def count():return p.evaluate('window.auditWrites.length')
 def pick(s):p.locator('input[type=file]').set_input_files({'name':'audit-fixture.json','mimeType':'application/json','buffer':s.encode()})
 def settings():go('/settings');p.get_by_role('button',name='Data Management').click();p.get_by_text('Backup & restore',exact=True).wait_for();p.wait_for_timeout(500)
 settings(); original=raw(); pristine=json.loads(original); invalid=original.replace('"currency":"PKR"','"currency":"XXX"',1);x=json.loads(invalid);assert x['expenses']==pristine['expenses'] and x['payments']==pristine['payments'];assert invalid!=original;watch()
 pick(invalid);p.locator('.alert-danger').filter(has_text='Unsupported backup currency code').wait_for();assert count()==0 and raw()==original and not p.get_by_text('Backup restored',exact=True).is_visible();p.screenshot(path=O/'audit9-currency-rejected.png');print('PASS Audit 8 exact code-only fixture: zero write calls, unchanged bytes')
 for path,heading in [('/expenses','Expenses'),('/payments','Payments'),('/overview',re.compile('^Welcome back'))]:go(path);p.get_by_role('heading',name=heading).first.wait_for();print('PASS rendered after rejection',path)
 go('/reports');p.get_by_role('button',name='Profitability',exact=True).click();
 with p.expect_download() as d:p.get_by_role('button',name='Export CSV',exact=True).click()
 csv_text=d.value.path().read_text(encoding='utf-8-sig');assert list(csv.DictReader(io.StringIO(csv_text)));(O/'audit9-after-reject.csv').write_text(csv_text);print('PASS Profitability CSV after rejection')
 settings();original=raw();valid=json.loads(original);valid['settings'].update(currency='KWD',currencySymbol='د.ك',gymName='Audit 9 KWD');valid['expenses'][0]['amount']=1.001;good=json.dumps(valid,ensure_ascii=False);watch();p.evaluate('window.auditQuota=true');pick(good);p.locator('.alert-danger').filter(has_text='Browser storage rejected').wait_for();assert count()==1 and raw()==original and p.get_by_text('Restore failed',exact=True).count()==1 and not p.get_by_text('Backup restored',exact=True).is_visible();print('PASS normal quota failure one attempt, one error toast, zero mutation')
 p.evaluate('window.auditQuota=false;window.auditWrites=[]');pick(good);p.get_by_text('Backup restored',exact=True).wait_for();p.wait_for_timeout(400);assert count()==1 and json.loads(raw())==valid;print('PASS normal success exactly one commit and 1.001 conserved')
 # Open a disposable historic incompatible snapshot; validate replacement before any write.
 broken=raw().replace('"currency":"KWD"','"currency":"XXX"',1);p.evaluate('(s)=>localStorage.setItem("twfm.db",s)',broken);go('/reports');p.get_by_role('heading',name='Saved data needs recovery').wait_for();assert raw()==broken
 with p.expect_download() as f:p.get_by_role('button',name='Download original data').click()
 assert f.value.path().read_bytes()==broken.encode();watch()
 exceeds=json.loads(good);[x.update(amount=1000000000000) for x in exceeds['expenses'][:4]]
 for bad, msg in [('{broken','not valid JSON'),(json.dumps(exceeds),'ledger exceeds'),(invalid,'Unsupported backup currency code'),(good.replace('"currency": "KWD"','"currency": "KWD", "currencyPrecision": 2'),'currency precision'),(good.replace('"amount": 1.001','"amount": 1000000000000.001'),'no greater than')]:
  pick(bad);p.get_by_role('alert').filter(has_text=msg).wait_for();assert raw()==broken and count()==0
 print('PASS recovery rejects unsupported code, scale and magnitude before a write');p.screenshot(path=O/'audit9-recovery-rejection.png')
 p.evaluate('window.auditQuota=true');p.once('dialog',lambda d:d.accept());pick(good);p.get_by_text('Storage rejected the backup. No changes were saved.').wait_for();assert count()==1 and raw()==broken and p.get_by_role('heading',name='Saved data needs recovery').is_visible();assert p.get_by_text('Storage rejected the backup. No changes were saved.').count()==1 and p.get_by_text('Backup restored',exact=True).count()==0;print('PASS recovery first-write quota: exactly one failed write, one failure, zero success, unchanged bytes')
 # Count attempts across reload. sessionStorage survives, unlike the in-page counter.
 cross = """()=>{const original=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){if(k==='twfm.db' && sessionStorage.getItem('auditArmed')==='yes'){const n=Number(sessionStorage.getItem('auditCommits')||0)+1;sessionStorage.setItem('auditCommits',String(n));if(n===2)throw new DOMException('Audit9 post-recovery second write','QuotaExceededError');}return original.call(this,k,v)}}"""
 p.evaluate('sessionStorage.setItem("auditArmed","yes");sessionStorage.setItem("auditCommits","0");window.auditQuota=false');p.evaluate(cross);p.add_init_script('('+cross+')()')
 p.once('dialog',lambda d:d.accept());pick(good);p.get_by_role('heading',name='Reports',exact=True).first.wait_for();p.get_by_text('Backup restored',exact=True).wait_for();p.wait_for_timeout(500)
 after=raw();assert json.loads(after)==valid;assert p.evaluate('sessionStorage.getItem("auditCommits")')=='1';assert p.get_by_text('Backup restored',exact=True).count()==1;assert p.locator('.toast').count()==1
 print('PASS Audit 9 retry: exactly one committed KWD write and one success; armed second write never entered');p.screenshot(path=O/'recovery-success-one-write.png')
 p.reload(wait_until='domcontentloaded');p.get_by_role('heading',name='Reports',exact=True).first.wait_for();p.wait_for_timeout(500);assert raw()==after;assert p.evaluate('sessionStorage.getItem("auditCommits")')=='1';assert p.locator('.toast').count()==0
 print('PASS manual browser reload: zero additional writes and no success/failure replay')
 for path,heading in [('/expenses','Expenses'),('/payments','Payments'),('/overview',re.compile('^Welcome back'))]:
  go(path);p.get_by_role('heading',name=heading).first.wait_for();assert p.evaluate('sessionStorage.getItem("auditCommits")')=='1';print('PASS after recovery',path)
 go('/reports');p.get_by_role('button',name='Profitability',exact=True).click()
 with p.expect_download() as d:p.get_by_role('button',name='Export CSV',exact=True).click()
 text=d.value.path().read_text(encoding='utf-8-sig');assert list(csv.DictReader(io.StringIO(text)));(O/'after-recovery.csv').write_text(text);assert raw()==after;assert p.evaluate('sessionStorage.getItem("auditCommits")')=='1';assert not err and not net and not ext,(err,net,ext);print('PASS final Profitability CSV; one write total through reload/routes; no runtime or failed-network events');b.close()
