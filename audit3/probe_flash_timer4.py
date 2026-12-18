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
    man.click(); man.fill('TW-9999')
    t1 = now_ms(page)
    page.keyboard.press('Enter')
    page.wait_for_timeout(300)
    f = page.locator('.visit-flash')
    print('flash1:', repr(f.first.inner_text()[:30] if f.count() else 'NONE'))

    while now_ms(page) < t1 + 3000:
        time.sleep(0.01)
    man.fill('TW-8888')
    state = page.evaluate("""() => ({
        active: document.activeElement && document.activeElement.tagName +
                '.' + (document.activeElement.className || '').slice(0,30),
        value: document.querySelector('input[placeholder="TW-0101"]').value
    })""")
    print('before Enter#2:', state)
    page.keyboard.press('Enter')
    page.wait_for_timeout(80)
    state2 = page.evaluate("""() => ({
        value: document.querySelector('input[placeholder="TW-0101"]').value,
        flash: [...document.querySelectorAll('.visit-flash')].map(e => e.className)
    })""")
    print('80ms after Enter#2:', state2)
    page.wait_for_timeout(400)
    f = page.locator('.visit-flash')
    print('480ms after Enter#2:', repr(f.first.inner_text()[:40] if f.count() else 'NONE'))
    b.close()
