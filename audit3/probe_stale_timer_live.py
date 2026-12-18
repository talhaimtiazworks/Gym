"""Live demo of missing clearTimeout in showFlash:
flash1 (welcome, timer T0+4200) → flash2 (rejected, timer ~T0+5000) within window.
If flash2 disappears at T0+4200 (flash1's deadline) instead of its own T0+5000,
the stale timer wiped it."""
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE, getdb
from playwright.sync_api import sync_playwright

def now(page): return page.evaluate("performance.now()")

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    m = getdb(page)['members'][0]
    man = page.locator('input[placeholder="TW-0101"]').first
    btn = page.locator('button:has-text("Check in")').last

    man.fill(m['memberId'])
    t0 = now(page)
    btn.click()                              # flash1: Welcome (selection set → renders)
    page.wait_for_timeout(500)
    f = page.locator('.visit-flash')
    print('flash1 @T0+500:', repr(f.first.inner_text()[:30] if f.count() else 'NONE'))

    # flash2 within window: same member again → 'already has an open visit' rejection
    while now(page) < t0 + 900:
        time.sleep(0.01)
    man.fill(m['memberId'])
    btn.click()                              # flash2: rejected (own timer ~T0+5100)
    page.wait_for_timeout(400)
    f = page.locator('.visit-flash')
    print('flash2 @T0+1300:', repr(f.first.inner_text()[:38] if f.count() else 'NONE'))

    # observe past flash1's timer (T0+4200) but before flash2's own (~T0+5100)
    while now(page) < t0 + 4600:
        time.sleep(0.01)
    f = page.locator('.visit-flash')
    txt = f.first.inner_text()[:38] if f.count() else 'NONE'
    print('flash2 @T0+4600:', repr(txt))
    print('  (flash1 timer fired at T0+4200; flash2 own timer due ~T0+5100)')
    if txt == 'NONE':
        print('VERDICT: CONFIRMED — flash2 wiped ~500ms early by flash1 stale timer')
    else:
        print('VERDICT: flash2 survived — no early wipe')
    b.close()
