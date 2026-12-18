"""Precise test: fire flash2 at T1+3800ms (before flash1's4200ms clear timer),
then observe at T1+4600ms — flash2's OWN timer is at T2+4200≈T1+8000, so if
flash2 is gone at T1+4600, flash1's stale timer wiped it."""
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE, getdb
from playwright.sync_api import sync_playwright

def now_ms(page):
    return page.evaluate("performance.now()")

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    m = getdb(page)['members'][0]
    man = page.locator('input[placeholder="TW-0101"]').first
    btn = page.locator('button:has-text("Check in")').last

    man.fill('TW-9999')
    t1 = now_ms(page)
    btn.click()                       # flash1 = Unknown member (timer at +4200)
    # wait until T1+3700 then fire flash2
    while now_ms(page) < t1 + 3700:
        time.sleep(0.02)
    man.fill('TW-8888')
    t2 = now_ms(page)
    btn.click()                       # flash2 set at ~T1+3800-4000
    t2b = now_ms(page)
    page.wait_for_timeout(120)
    f = page.locator('.visit-flash')
    txt_a = f.first.inner_text()[:35] if f.count() else 'NONE'
    # observe after flash1's timer (T1+4200) but long before flash2's (T2+4200)
    while now_ms(page) < t1 + 4700:
        time.sleep(0.02)
    f = page.locator('.visit-flash')
    txt_b = f.first.inner_text()[:35] if f.count() else 'NONE'
    print(f'T1={t1:.0f} flash2_click={t2b:.0f} (delta {t2b-t1:.0f}ms)')
    print(f'flash2 right after set (T1+{t2b-t1+120:.0f}ms): {txt_a!r}')
    print(f'flash2 at T1+4700 (flash1 timer at T1+4200 already fired): {txt_b!r}')
    print('VERDICT:', 'STALE TIMER WIPES NEWER FLASH — DEFECT CONFIRMED'
          if txt_b == 'NONE' and txt_a != 'NONE' else 'no wipe observed')
    b.close()
