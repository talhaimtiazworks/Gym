"""Independent browser assertions against the extracted FC6 production bundle."""
import json, os, re
from pathlib import Path
SHOTS=Path(os.getenv("FC6_SHOTS","fc6/evidence/screenshots")); SHOTS.mkdir(parents=True,exist_ok=True)
from playwright.sync_api import sync_playwright
BASE=os.getenv('FC6_BASE','http://localhost:4174')
KEY='twfm.db'
RESET=lambda p:p.locator('.demo-banner').get_by_role('button',name='Reset demo',exact=True)
def go(p,path): p.goto(BASE+path,wait_until='domcontentloaded'); p.locator('main, .member-result, h2').first.wait_for()
def raw(p): return p.evaluate('(k)=>localStorage.getItem(k)',KEY)
def test(ok,label):
 assert ok,label
 print('PASS',label,flush=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(); ctx=b.new_context(timezone_id='America/New_York',viewport={'width':1440,'height':900}); p=ctx.new_page(); errors=[]; p.on('pageerror',lambda e:errors.append(str(e))); p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
 go(p,'/reports'); p.wait_for_function('localStorage.getItem("twfm.db")'); db=json.loads(raw(p)); original=db['payments'][0]; expense=db['expenses'][0]; db['payments']=[dict(original,id=f'fc6-{i}',date=d,amount=n,status=s,invoiceId='fc6-invoice') for i,(d,n,s) in enumerate([('2026-06-30',900,'paid'),('2026-07-01',30,'paid'),('2026-07-01',70,'paid'),('2026-07-01',500,'pending'),('2026-07-01',800,'failed'),('2026-07-07',90,'paid'),('2026-07-31',50,'paid'),('2026-08-01',20,'paid')])]; db['expenses']=[dict(expense,id=f'fc6-e{i}',date=d,amount=n) for i,(d,n) in enumerate([('2026-06-30',100),('2026-07-01',20),('2026-07-07',10),('2026-07-31',5),('2026-08-01',5)])]; db['invoices']=[dict(db['invoices'][0],id='fc6-invoice',total=10000,amountPaid=100,status='partial')]; db['settings']['timeZone']='Asia/Karachi'; p.evaluate('(d)=>localStorage.setItem("twfm.db",JSON.stringify(d))',db); p.clock.set_fixed_time(__import__('datetime').datetime.fromisoformat('2026-06-30T19:30:00+00:00')); p.reload(wait_until='domcontentloaded'); p.get_by_role('button',name='Profitability',exact=True).click(); print('CLOCK',p.evaluate('new Date().toISOString()'),p.get_by_label('To date',exact=True).input_value()); test(p.get_by_label('To date',exact=True).input_value()=='2026-07-01','Karachi July 1 after midnight while New York remains June 30')
 for lo,hi,expected in [('07-01','07-01',[100,20,80,80]),('07-01','07-07',[190,30,160,84]),('07-01','07-31',[240,35,205,85]),('07-31','08-01',[70,10,60,86]),('07-02','07-02',[0,0,0,0]),('06-30','07-01',[1000,120,880,88])]:
  p.get_by_label('From date',exact=True).fill('2026-'+lo); p.get_by_label('To date',exact=True).fill('2026-'+hi); vals=p.locator('.grid-kpi .kpi-value').all_inner_texts(); test([int(re.sub(r'[^\d-]','',v)) for v in vals]==expected,f'profitability {lo}..{hi}: {vals}; range, paid installments, excluded invoice/nonpaid, adjacent dates and gym date keys')
 p.screenshot(path=SHOTS/'profitability.png')
 for route,names in {'classes':['Class category','Class instructor'],'reports':['From date','To date','Quick range'],'equipment':['Equipment category','Equipment status'],'expenses':['From','To','Category']}.items():
  go(p,'/'+route)
  for name in names:
   el=p.get_by_label(name,exact=True); el.focus(); test(el.evaluate('e=>e===document.activeElement') and name in el.aria_snapshot(),f'{route}: keyboard focus and accessibility name {name}'); 
   for _ in range(7):
    if not el.evaluate('e=>e===document.activeElement'): break
    p.keyboard.press('Tab')
   test(not el.evaluate('e=>e===document.activeElement'),f'{route}: Tab leaves {name}')
  test(p.evaluate('()=>{const ids=[...document.querySelectorAll("[id]")].map(e=>e.id);return ids.length===new Set(ids).size}'),route+' unique ids')
 for width in [390,430,768,1024,1440]:
  p.set_viewport_size(dict(width=width,height=900)); go(p,'/overview'); test(p.locator('.banner-copy').is_visible() and 'fictional' in p.locator('.banner-copy').inner_text().lower() and p.evaluate('document.documentElement.scrollWidth<=innerWidth') and RESET(p).is_visible(),f'{width}px disclosure, no overflow and reset action visible')
  if width in (390,430):
   test(p.locator('.demo-banner').bounding_box()['height']<=52,f'{width}px compact banner')
   p.screenshot(path=SHOTS/f'mobile-{width}.png')
 test(not errors,'no unexpected console or runtime errors before faults')
 # Obtain the actual provider callback without exporting a production test API.
 invoke='''()=>{const r=document.getElementById('root');const k=Object.keys(r).find(k=>k.startsWith('__reactContainer$'));const root=r[k].stateNode.current;const stack=[root];while(stack.length){const f=stack.pop();if(f.memoizedProps?.value?.resetDemo && f.memoizedProps.value.setRole) return f.memoizedProps.value.resetDemo(); if(f.child) stack.push(f.child);if(f.sibling) stack.push(f.sibling)}throw Error('provider missing')}'''
 for role in ['manager','receptionist','trainer','member']:
  p.evaluate('(r)=>sessionStorage.setItem("twfm.role",r)',role); go(p,'/settings'); p.wait_for_timeout(350); before=raw(p); test(RESET(p).count()==0 and p.get_by_role('button',name='Advanced reset…').count()==0,role+' banner and Settings reset unavailable'); menu=p.get_by_role('button',name='Account menu');
  if menu.count():
   menu.click(); test(p.get_by_role('button',name='Reset demo data',exact=True).count()==0,role+' account reset hidden')
  test(p.evaluate(invoke) is False and raw(p)==before,role+' direct store action denied, complete DB unchanged')
 p.evaluate('sessionStorage.removeItem("twfm.role");sessionStorage.removeItem("twfm.portalMember")'); go(p,'/overview'); p.wait_for_timeout(300); p.evaluate('localStorage.setItem("fc6-unrelated","untouched")'); p.add_init_script('''(()=>{const s=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='twfm.db' && window.resetFault){if(window.resetFault==='quota')throw new DOMException('Test','QuotaExceededError');throw Error('Test generic storage error')}return s.call(this,k,v)}})()'''); p.reload(wait_until='domcontentloaded'); RESET(p).wait_for()
 for mode in ['quota','generic']:
  before=raw(p); p.evaluate('(m)=>window.resetFault=m',mode); RESET(p).click(); p.get_by_role('button',name='Reset demo data',exact=True).click(); p.get_by_text("Couldn't reset the demo",exact=True).wait_for(); test(p.locator('.toast').count()==1 and not p.get_by_text('Demo data reset',exact=True).count() and raw(p)==before and RESET(p).is_enabled(),mode+' exactly one error, no success, DB identical and control enabled'); p.reload(wait_until='domcontentloaded'); RESET(p).wait_for(); test(raw(p)==before,mode+' refresh preserves exact DB')
 # Verify both alternate reset entry points use the same truthful action.
 for location in ('account','settings'):
  go(p,'/settings' if location=='settings' else '/overview'); p.wait_for_timeout(250); before=raw(p); p.evaluate("window.resetFault='quota'")
  if location=='account':
   p.get_by_role('button',name='Account menu').click(); p.get_by_role('button',name='Reset demo data',exact=True).click(); confirmation='Reset demo data'
  else:
   p.get_by_role('button',name='Data Management',exact=True).click(); p.get_by_role('button',name='Reset demo data',exact=True).click(); confirmation='Reset everything'
  p.get_by_role('dialog').get_by_role('button',name=confirmation,exact=True).click()
  p.get_by_text("Couldn't reset the demo",exact=True).wait_for(); test(p.locator('.toast').count()==1 and not p.get_by_text('Demo data reset',exact=True).count() and raw(p)==before,location+' reset rejects quota without success or database mutation')
 go(p,'/overview'); p.evaluate('window.resetFault=null');
 RESET(p).click(); p.get_by_role('button',name='Reset demo data',exact=True).click(); p.get_by_text('Demo data reset',exact=True).wait_for(); test(p.locator('.toast').count()==1 and len(json.loads(raw(p))['members'])==68 and not any(x['id'].startswith('fc6-') for x in json.loads(raw(p))['payments']) and p.evaluate('localStorage.getItem("fc6-unrelated")')=='untouched','Owner successful recovery, one success, unrelated data untouched'); b.close()
