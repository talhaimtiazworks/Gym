"""Deterministic stale-timer repro: flash2 via Enter at T1+~3900, verify it is
visible at T1+4100, then verify it is GONE at T1+4700 — flash2's own timer is
not due until +8200, so only flash1's stale timer can remove it."""
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE
from playwright.sync_api import sync_playwright

def now_ms(page):
    return page.evaluate("performance.now()")

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    man = page.locator('input[placeholder="TW-0101"]').first
    man.click()
    man.fill('TW-9999')
    t1 = now_ms(page)
    page.keyboard.press('Enter')          # flash1 at ~T1+15
    while now_ms(page) < t1 + 3000:       # comfortably inside flash1's4200ms window
        time.sleep(0.01)
    man.fill('TW-8888')
    page.keyboard.press('Enter')          # flash2 at ~T1+3950
    page.wait_for_timeout(250)            # ~T1+3300: flash2 must be visible
    f = page.locator('.visit-flash')
    a = f.first.inner_text()[:32] if f.count() else 'NONE'
    while now_ms(page) < t1 + 5000:       # past flash1's4200 timer, far before flash2's
        time.sleep(0.01)
    f = page.locator('.visit-flash')
    c = f.first.inner_text()[:32] if f.count() else 'NONE'
    print(f'flash2 visible at ~T1+3300: {a!r}')
    print(f'flash2 visible at ~T1+5000: {c!r}  (own timer due ~T1+7250)')
    if a != 'NONE' and c == 'NONE':
        print('VERDICT: CONFIRMED — stale timer from flash1 wiped flash2 early')
    elif a == 'NONE':
        print('VERDICT: flash2 never rendered — timing inconclusive')
    else:
        print('VERDICT: no wipe — app clears timers somewhere')
    b.close()
