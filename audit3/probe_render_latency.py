import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    man = page.locator('input[placeholder="TW-0101"]').first
    man.fill('TW-9999')
    t0 = page.evaluate("performance.now()")
    page.keyboard.press('Enter')
    # poll for the flash element up to3s, measuring first-appearance latency
    appeared = None
    for _ in range(150):
        if page.locator('.visit-flash').count() > 0:
            appeared = page.evaluate("performance.now()") - t0
            break
        page.wait_for_timeout(20)
    txt = ''
    if appeared is not None:
        txt = page.locator('.visit-flash').first.inner_text()[:40]
    print(f'flash appeared after {appeared:.0f} ms' if appeared else 'flash NEVER appeared in3s')
    print('text:', repr(txt))
    b.close()
