"""Fast post-fix sanity for FC5 (dev server HMR)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE, getdb, console_guard
from playwright.sync_api import sync_playwright

def active(page):
    return page.evaluate("""() => { const a = document.activeElement; return a ? {tag:a.tagName, inModal:!!a.closest('.modal'), cls:(a.className||'').toString().slice(0,30)} : null; }""")

errs = []
with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width':1440,'height':900}).new_page()
    console_guard(page, errs)

    # F1: modal focus
    page.goto(BASE + '/members', wait_until='networkidle'); page.wait_for_timeout(800)
    page.locator("button:has-text('Add member')").first.click()
    page.wait_for_selector('.modal', state='visible'); page.wait_for_timeout(300)
    a0 = active(page); print('F1 initial focus:', a0)
    inside = True; seq = []
    for _ in range(12):
        page.keyboard.press('Tab')
        a = active(page); seq.append((a['tag'], a['inModal']))
        if a and not a['inModal']: inside = False
    print('F1 tab stays inside x12:', inside)
    for _ in range(14):
        page.keyboard.press('Shift+Tab')
        a = active(page)
        if a and not a['inModal']: inside = False
    print('F1 shift-tab stays inside:', inside)
    # fill a field inside modal to ensure typing works
    first_in = page.locator('.modal input').first
    first_in.fill('Focus Probe')
    print('F1 typing in modal works, value =', first_in.input_value())
    page.keyboard.press('Escape'); page.wait_for_timeout(400)
    print('F1 closed:', page.locator('.modal').count() == 0, 'focus after close:', active(page))

    # nested confirm
    page.goto(BASE + '/classes', wait_until='networkidle'); page.wait_for_timeout(900)
    page.locator('.cal-event').first.click(); page.wait_for_timeout(600)
    page.locator(".modal button:has-text('Cancel class')").first.click(); page.wait_for_timeout(500)
    print('F1 nested modal count:', page.locator('.modal').count(), 'focus:', active(page))
    # tab within confirm
    ok_nested = True
    for _ in range(6):
        page.keyboard.press('Tab')
        a = active(page)
        if a and not a['inModal']: ok_nested = False
    print('F1 nested tab contained:', ok_nested)
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    print('F1 after nested Escape: modals =', page.locator('.modal').count(),
          '(expect 1 = parent still open), parent overlay closing class =',
          page.evaluate("() => [...document.querySelectorAll('.modal-overlay')].map(o=>o.className)"))
    # parent modal still interactive
    pbtn = page.locator(".modal button:has-text('Cancel class')")
    print('F1 parent interactive (cancel btn visible):', pbtn.count() > 0)
    page.keyboard.press('Escape'); page.wait_for_timeout(400)
    print('F1 parent closed:', page.locator('.modal').count() == 0)

    # F2: labels
    page.goto(BASE + '/members', wait_until='networkidle'); page.wait_for_timeout(700)
    page.locator("button:has-text('Add member')").first.click()
    page.wait_for_selector('.modal', state='visible'); page.wait_for_timeout(300)
    lab = page.evaluate("""() => {
        const c = [...document.querySelectorAll('.modal input, .modal select, .modal textarea')];
        return {total: c.length, labeled: c.filter(x => x.labels && x.labels.length > 0).length};
    }""")
    dup = page.evaluate("""() => { const ids=[...document.querySelectorAll('[id]')].map(e=>e.id); return ids.filter((x,i)=>ids.indexOf(x)!==i); }""")
    print('F2 member modal labeled:', lab, 'dup ids:', dup)
    page.keyboard.press('Escape'); page.wait_for_timeout(400)

    # F5: fresh station unknown id
    page.goto(BASE + '/attendance', wait_until='networkidle'); page.wait_for_timeout(800)
    man = page.locator('input[placeholder="TW-0101"]').first
    man.fill('TW-9999'); page.keyboard.press('Enter'); page.wait_for_timeout(500)
    fl = page.locator('.visit-flash')
    print('F5 fresh flash count:', fl.count(), repr(fl.first.inner_text()[:60] if fl.count() else ''))
    print('F5 role/aria:', page.evaluate("() => { const f=document.querySelector('.visit-flash'); return f ? {role:f.getAttribute('role'), live:f.getAttribute('aria-live')} : null; }"))
    # repeated invalid
    man.fill('TW-9998'); page.keyboard.press('Enter'); page.wait_for_timeout(500)
    print('F5 repeated:', repr(page.locator('.visit-flash').first.inner_text()[:45] if page.locator('.visit-flash').count() else ''))
    # success after invalid
    m = getdb(page)['members'][0]
    man.fill(m['memberId']); page.keyboard.press('Enter'); page.wait_for_timeout(600)
    print('F5 success after invalid:', repr(page.locator('.visit-flash').first.inner_text()[:40] if page.locator('.visit-flash').count() else ''))
    # rapid sequence (welcome -> rejected -> unknown) reads
    man.fill(m['memberId']); page.keyboard.press('Enter'); page.wait_for_timeout(500)
    r1 = page.locator('.visit-flash').first.inner_text()[:30] if page.locator('.visit-flash').count() else ''
    man.fill('TW-9997'); page.keyboard.press('Enter'); page.wait_for_timeout(500)
    r2 = page.locator('.visit-flash').first.inner_text()[:30] if page.locator('.visit-flash').count() else ''
    print('F4 rapid seq:', repr(r1), '->', repr(r2))

    # F3: visit row pairing (NY ctx separate)
    ctx2 = b.new_context(viewport={'width':1440,'height':900}, timezone_id='America/New_York')
    p2 = ctx2.new_page(); console_guard(p2, errs)
    p2.goto(BASE, wait_until='networkidle'); p2.wait_for_timeout(1000)
    db = getdb(p2); mem = db['members'][0]
    db['attendance'].append({'id':'att_fc5v','memberId':mem['id'],'checkInAt':'2026-12-15T00:30:00+05:00','checkOutAt':None,'durationMin':None,'method':'manual'})
    p2.evaluate("(d) => localStorage.setItem('twfm.db', JSON.stringify(d))", db)
    p2.goto(BASE + f"/members/{mem['id']}", wait_until='networkidle'); p2.wait_for_timeout(800)
    p2.locator("button:has-text('Attendance')").first.click(); p2.wait_for_timeout(500)
    row = p2.evaluate("""() => { const rows=[...document.querySelectorAll('table tbody tr')];
        for (const tr of rows) { const t=tr.textContent||''; if (t.includes('Dec 15, 2026')) { const td=[...tr.querySelectorAll('td')]; return {date:td[0].textContent, ci:td[1].textContent}; } } return null; }""")
    print('F3 row (expect 12:30 AM):', row)

    # aria labels scan: attendance + palette
    page.goto(BASE + '/attendance', wait_until='networkidle'); page.wait_for_timeout(700)
    unnamed = page.evaluate("""() => [...document.querySelectorAll('main input, main select')].filter(c=>(!c.labels||!c.labels.length)&&!c.getAttribute('aria-label')&&!c.getAttribute('aria-labelledby')).map(c=>(c.placeholder||c.className).slice(0,40))""")
    page.keyboard.press('Control+k'); page.wait_for_timeout(400)
    pal = page.evaluate("() => { const c=document.querySelector('.palette-input'); return c?{labels:c.labels?c.labels.length:-1, aria:c.getAttribute('aria-label')}:null; }")
    page.keyboard.press('Escape')
    print('unnamed on station:', unnamed, 'palette:', pal)

    print('console errors:', errs)
    b.close()
