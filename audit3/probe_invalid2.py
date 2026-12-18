import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE, getdb
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    page = ctx.new_page()
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(800)
    db = getdb(page)
    # pick a member with an OPEN visit already (for duplicate step) or create one
    m = db['members'][0]
    man = page.locator('input[placeholder="TW-0101"]').first
    btn = page.locator('button:has-text("Check in")').last

    # valid check-in
    man.fill(m['memberId']); btn.click(); page.wait_for_timeout(600)
    fl = page.locator('.visit-flash')
    print('1 valid:', repr(fl.first.inner_text()[:50] if fl.count() else ''))

    # duplicate attempt
    man.fill(m['memberId']); btn.click(); page.wait_for_timeout(600)
    fl = page.locator('.visit-flash')
    print('2 duplicate:', repr(fl.first.inner_text()[:60] if fl.count() else ''))
    print('   input value now:', repr(man.input_value()))

    # invalid attempt — exactly as t2 does it
    man.fill('TW-9999')
    print('   value after fill:', repr(man.input_value()))
    btn.click()
    page.wait_for_timeout(600)
    fl = page.locator('.visit-flash')
    print('3 invalid:', repr(fl.first.inner_text()[:60] if fl.count() else 'NONE'))
    print('   value after click:', repr(man.input_value()))

    # retry invalid once more
    man.fill('TW-9999'); btn.click(); page.wait_for_timeout(600)
    fl = page.locator('.visit-flash')
    print('4 invalid retry:', repr(fl.first.inner_text()[:60] if fl.count() else 'NONE'))
    b.close()
