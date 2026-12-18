import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    page.on('framenavigated', lambda f: print('NAVIGATED:', f.url[:80]))
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    page.evaluate("window.__marker = 42")
    man = page.locator('input[placeholder="TW-0101"]').first
    man.fill('TW-9999')
    page.keyboard.press('Enter')
    page.wait_for_timeout(500)
    marker = page.evaluate("window.__marker")
    value = page.evaluate("() => document.querySelector('input[placeholder=\"TW-0101\"]').value")
    flashes = page.evaluate("() => document.querySelectorAll('.visit-flash').length")
    ready = page.evaluate("document.readyState")
    print(f'marker_after_enter={marker!r} (None → page reloaded)')
    print(f'input_value={value!r} flash_count={flashes} readyState={ready}')
    # does a BUTTON click still flash right now?
    man.fill('TW-7777')
    page.locator('button:has-text("Check in")').last.click()
    page.wait_for_timeout(500)
    f = page.locator('.visit-flash')
    print('button click flash:', repr(f.first.inner_text()[:40] if f.count() else 'NONE'))
    b.close()
