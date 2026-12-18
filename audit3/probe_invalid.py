import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE, getdb
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    page = ctx.new_page()
    page.on('console', lambda m: print('CONSOLE', m.type, m.text[:120]))
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(800)
    n_inputs = page.locator('input[placeholder="TW-0101"]').count()
    btns = page.locator('button:has-text("Check in")')
    print('inputs_with_placeholder=', n_inputs, 'checkin_buttons=', btns.count())
    for i in range(btns.count()):
        print('  btn', i, repr(btns.nth(i).inner_text()), 'visible=', btns.nth(i).is_visible())
    db = getdb(page)
    m = db['members'][0]
    # step 1: valid → flash
    page.locator('input[placeholder="TW-0101"]').first.fill(m['memberId'])
    print('value_after_fill1=', page.locator('input[placeholder="TW-0101"]').first.input_value())
    btns.last.click()
    page.wait_for_timeout(600)
    fl = page.locator('.visit-flash')
    print('flash1 count=', fl.count(), repr(fl.first.inner_text()[:60] if fl.count() else ''))
    # step 2: invalid
    page.locator('input[placeholder="TW-0101"]').first.fill('TW-9999')
    print('value_after_fill2=', page.locator('input[placeholder="TW-0101"]').first.input_value())
    btns.last.click()
    page.wait_for_timeout(600)
    fl = page.locator('.visit-flash')
    print('flash2 count=', fl.count(), repr(fl.first.inner_text()[:60] if fl.count() else ''))
    print('value_after_click2=', page.locator('input[placeholder="TW-0101"]').first.input_value())
    # step 3: try AGAIN immediately (no prior flash age issue)
    page.locator('input[placeholder="TW-0101"]').first.fill('TW-8888')
    btns.last.click()
    page.wait_for_timeout(600)
    fl = page.locator('.visit-flash')
    print('flash3 count=', fl.count(), repr(fl.first.inner_text()[:60] if fl.count() else ''))
    b.close()
