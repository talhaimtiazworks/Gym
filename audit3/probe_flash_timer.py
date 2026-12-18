"""Confirm/deny: showFlash never cancels the previous auto-clear timer, so an
older timer can wipe a newer flash message (feedback loss on rapid attempts)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE, getdb
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    m = getdb(page)['members'][0]
    man = page.locator('input[placeholder="TW-0101"]').first
    btn = page.locator('button:has-text("Check in")').last

    # flash #1 (valid or rejected — any flash starts a4200ms clear timer)
    man.fill(m['memberId']); btn.click()
    page.wait_for_timeout(400)
    f1 = page.locator('.visit-flash')
    print('flash1:', repr(f1.first.inner_text()[:40] if f1.count() else 'NONE'))

    # wait until we are inside the window where flash1's timer is about to fire
    page.wait_for_timeout(3500)   # now ~3.9s after flash1

    # flash #2 (unknown member) — set shortly before flash1's timer fires
    man.fill('TW-9999'); btn.click()
    page.wait_for_timeout(150)    # flash2 visible
    f2 = page.locator('.visit-flash')
    print('flash2 immediate:', repr(f2.first.inner_text()[:40] if f2.count() else 'NONE'))
    page.wait_for_timeout(700)    # flash1's timer (4200ms) fires in this window
    f3 = page.locator('.visit-flash')
    print('flash2 after old timer window:', repr(f3.first.inner_text()[:40] if f3.count() else 'NONE ← WIPED'))
    b.close()
