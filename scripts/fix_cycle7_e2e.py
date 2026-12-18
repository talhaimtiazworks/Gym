#!/usr/bin/env python3
"""Independent CSV and reset oracles against the extracted FC7 production build."""
import csv, io, os, re, json
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE=os.getenv('FC7_BASE','http://localhost:4187')
OUT=Path(os.getenv('FC7_ARTIFACTS','fc7-artifacts')); OUT.mkdir(parents=True,exist_ok=True)
count=0

def check(condition,label):
    global count
    assert condition,label
    count+=1
    print('PASS',label,flush=True)

def money(value):
    return Decimal(re.sub(r'[^0-9.\-]','',value))

def months(lo,hi):
    y,m=map(int,lo[:7].split('-'))
    while (key:=f'{y:04d}-{m:02d}')<=hi[:7]:
        yield key
        y,m=(y+1,1) if m==12 else (y,m+1)

def expected(d,lo,hi):
    # Independent ledger oracle: scan chronological buckets with Decimal arithmetic.
    rows=[]
    for month in months(lo,hi):
        r=sum((Decimal(str(p['amount'])) for p in d['payments'] if p['status']=='paid' and lo<=p['date']<=hi and p['date'].startswith(month)),Decimal(0))
        e=sum((Decimal(str(e['amount'])) for e in d['expenses'] if lo<=e['date']<=hi and e['date'].startswith(month)),Decimal(0))
        rows.append((month,r,e,r-e))
    return rows

with sync_playwright() as pw:
    b=pw.chromium.launch()
    p=b.new_page(viewport={'width':1440,'height':900},timezone_id='America/Los_Angeles',accept_downloads=True)
    p.set_default_timeout(10000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' and '[TWFM] Failed to write storage' not in m.text else None)
    def go(route):
        p.goto(BASE+route,wait_until='domcontentloaded')
        p.wait_for_function('localStorage.getItem("twfm.db") !== null')
    def raw(): return p.evaluate('localStorage.getItem("twfm.db")')
    def report():
        go('/reports')
        p.get_by_role('button',name='Profitability',exact=True).click()
    def range_set(lo,hi):
        p.get_by_label('From date',exact=True).fill(lo)
        p.get_by_label('To date',exact=True).fill(hi)
    def verify(tag,d,lo,hi,n):
        range_set(lo,hi)
        oracle=expected(d,lo,hi)
        with p.expect_download() as event:
            p.get_by_role('button',name='Export CSV',exact=True).click()
        download=event.value
        text=download.path().read_text(encoding='utf-8-sig')
        (OUT/f'{tag}.csv').write_text(text)
        rows=[(r['period'],Decimal(r['revenue']),Decimal(r['expenses']),Decimal(r['net'])) for r in csv.DictReader(io.StringIO(text))]
        check(download.suggested_filename==f'tw-report-profitability-{lo}-to-{hi}.csv',tag+' filename represents full dates')
        check(len(rows)==n and rows==oracle,tag+f' all {n} CSV months match independent ledger')
        table=[tuple([parts[0]]+[money(v) for v in parts[1:]]) for parts in [row.split('\t') for row in p.locator('tbody tr').all_inner_texts()]]
        check(table==rows,tag+' Monthly P&L equals CSV rows')
        kpis=[money(v) for v in p.locator('.grid-kpi .kpi-value').all_inner_texts()[:3]]
        totals=[sum(row[i] for row in rows) for i in (1,2,3)]
        check(kpis==totals,tag+f' screen revenue/expenses/net equal CSV {totals}')
        return rows
    report(); d=json.loads(raw())
    verify('audit5-exact-five-year',d,'2022-01-01','2026-12-31',60)
    p.screenshot(path=OUT/'profitability-five-year.png')

    p.clock.set_fixed_time(datetime.fromisoformat('2026-08-31T19:00:00+00:00'))
    d['settings']['timeZone']='Asia/Karachi'
    template=d['payments'][0]; exp=d['expenses'][0]; invoice=d['invoices'][0]
    tx=[('2023-12-31',900,'paid'),('2024-01-01',50.25,'paid'),('2024-01-01',25.75,'paid'),('2024-01-01',-10.5,'paid'),('2024-01-01',-40,'failed'),('2024-01-01',1000,'pending'),('2025-12-31',140,'paid'),('2026-01-01',180,'paid'),('2026-09-01',56,'paid'),('2028-12-31',116,'paid'),('2029-01-01',912,'paid')]
    expenses=[('2023-12-31',800),('2024-01-01',12.75),('2025-12-31',36),('2026-01-01',17),('2028-12-31',9),('2029-01-01',600)]
    d['payments']=[dict(template,id=f'fc7-p{i}',date=date,amount=n,status=s,invoiceId='fc7-invoice') for i,(date,n,s) in enumerate(tx)]
    d['expenses']=[dict(exp,id=f'fc7-e{i}',date=date,amount=n) for i,(date,n) in enumerate(expenses)]
    d['invoices']=[dict(invoice,id='fc7-invoice',total=50000,amountPaid=0,status='issued')]
    p.evaluate('d=>localStorage.setItem("twfm.db",JSON.stringify(d))',d)
    report()
    check(p.get_by_label('To date',exact=True).input_value()=='2026-09-01','Karachi September 1 at midnight while LA is August 31')
    for tag,lo,hi,n in [('single-day','2024-01-01','2024-01-01',1),('single-month','2026-01-01','2026-01-31',1),('12-month','2024-01-01','2024-12-31',12),('24-month','2024-01-01','2025-12-31',24),('25-month','2024-01-01','2026-01-31',25),('60-month','2024-01-01','2028-12-31',60)]:
        rows=verify(tag,d,lo,hi,n)
        if tag=='single-day': check(rows[0][1:]==(Decimal('65.5'),Decimal('12.75'),Decimal('52.75')),'paid installments and signed reversal reconcile, unpaid/failed excluded')
        if tag=='60-month': check(('2024-02',0,0,0) in rows,'zero-activity calendar month included')
    range_set('1900-01-01','2026-12-31')
    downloads=[];p.on('download',lambda event:downloads.append(event))
    p.get_by_role('button',name='Export CSV',exact=True).click()
    p.get_by_text('Report not exported',exact=True).wait_for()
    check(not downloads and p.get_by_text('Choose a shorter range.',exact=False).first.is_visible(),'explicit limit reports error without partial download')

    # Use a separate context so each reset runs on normal browser time.
    q=b.new_page(viewport={'width':1440,'height':900})
    q.on('pageerror',lambda e:errors.append(str(e)))
    q.on('console',lambda m:errors.append(m.text) if m.type=='error' and '[TWFM] Failed to write storage' not in m.text else None)
    q.add_init_script('''(()=>{const old=Storage.prototype.setItem;window.attempts=0;Storage.prototype.setItem=function(k,v){if(this===localStorage&&k==='twfm.db'&&window.armed){const i=++window.attempts;if(window.fault==='quota'||(window.fault==='second'&&i===2))throw new DOMException('test quota','QuotaExceededError');if(window.fault==='generic')throw Error('test generic');}return old.call(this,k,v)}})()''')
    def qdb(): return q.evaluate('localStorage.getItem("twfm.db")')
    def prep(mode):
        q.goto(BASE+'/overview',wait_until='domcontentloaded')
        q.wait_for_function('localStorage.getItem("twfm.db") !== null')
        q.evaluate('''()=>{const d=JSON.parse(localStorage.getItem('twfm.db'));d.settings.gymName='FC7 sentinel';localStorage.setItem('twfm.db',JSON.stringify(d))}''')
        q.reload(wait_until='domcontentloaded')
        q.locator('.demo-banner button').wait_for()
        q.wait_for_load_state('networkidle')
        q.evaluate('''m=>{window.fault=m;window.armed=true;window.results=[];new MutationObserver(()=>{for(const el of document.querySelectorAll('.toast')){const t=el.innerText;if(t&&!window.results.includes(t))window.results.push(t)}}).observe(document.body,{subtree:true,childList:true})}''',mode)
        return qdb()
    def reset():
        q.locator('.demo-banner button').click()
        q.get_by_role('button',name='Reset demo data',exact=True).click()
    def success(label):
        reset(); q.wait_for_function("window.results.some(t=>t.includes('Demo data reset'))"); q.wait_for_timeout(300)
        results=q.evaluate('window.results'); attempts=q.evaluate('window.attempts')
        check(len(results)==1 and attempts==1,label+f' one committed write and one success toast; writes={attempts}, toasts={results}')
        check(json.loads(qdb())['settings']['gymName']!='FC7 sentinel',label+' restored seed persisted')
    for mode in ('none','second'):
        prep(mode); success(mode)
        if mode=='second':q.screenshot(path=OUT/'reset-single-write.png')
        committed=qdb();q.reload(wait_until='networkidle');q.locator('.demo-banner button').wait_for() 
        old=json.loads(committed); new=json.loads(qdb()); old.pop('notifications'); new.pop('notifications')
        check(new==old,mode+' refresh retains all committed business data (startup alerts can refresh)')
    for mode in ('quota','generic'):
        before=prep(mode);reset();q.wait_for_function("window.results.some(t=>t.includes(\"Couldn't reset the demo\"))")
        results=q.evaluate('window.results')
        check(len(results)==1 and q.evaluate('window.attempts')==1 and qdb()==before,mode+' first-write failure: only error and byte-identical DB')
        if mode=='quota':q.screenshot(path=OUT/'reset-quota-error.png')
        q.evaluate("window.fault='none';window.attempts=0")
        q.wait_for_function('!document.querySelector(".toast")',timeout=8500)
        q.evaluate('window.results=[]')
        success(mode+' retry')
    for route in ['/overview','/members','/plans','/attendance','/trainers','/classes','/workouts','/pt','/equipment','/payments','/expenses','/reports','/portal','/settings']:
        response=q.goto(BASE+route,wait_until='domcontentloaded')
        q.locator('h1,h2').first.wait_for()
        check(response.ok and '/'+q.url.split('/')[-1]==route,route+' production route loads')
    check(not errors,f'no unexpected console or page errors: {errors}')
    b.close()
    print(f'==== {count}/{count} independent assertions passed ====',flush=True)
