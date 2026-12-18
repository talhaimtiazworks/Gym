import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    msgs = []
    page.on('console', lambda m: msgs.append((m.type, m.text[:150])))
    page.on('pageerror', lambda e: msgs.append(('pageerror', str(e)[:300])))
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(900)
    health = page.evaluate("""() => ({
        overlay: !!document.querySelector('vite-error-overlay'),
        rootChildren: document.getElementById('root') ? document.getElementById('root').children.length : -1,
        kpis: document.querySelectorAll('.kpi').length,
        hasReactDom: !!(window.__REACT_DEVTOOLS_GLOBAL_HOOK__ || true)
    })""")
    print('health:', health)
    # test a DIFFERENT controlled input: station search (sets q state → results render)
    search = page.locator('.station-search input')
    if search.count():
        search.first.fill('zzzzz-no-match')
        page.wait_for_timeout(400)
        empty_state = page.locator('text=No member found').count()
        print('search controlled-update works (No member found shown):', empty_state > 0)
    # manual input: fill → immediate DOM read before any re-render could reset it
    man = page.locator('input[placeholder="TW-0101"]').first
    man.fill('TW-9999')
    immediate = page.evaluate("() => document.querySelector('input[placeholder=\"TW-0101\"]').value")
    print('immediate DOM value after fill:', repr(immediate))
    page.wait_for_timeout(500)
    later = page.evaluate("() => document.querySelector('input[placeholder=\"TW-0101\"]').value")
    print('DOM value 500ms later (reset to React state?):', repr(later))
    # click and watch
    page.locator('button:has-text("Check in")').last.click()
    page.wait_for_timeout(500)
    print('flash after click:', page.evaluate("() => document.querySelectorAll('.visit-flash').length"))
    print('input value after click:', page.evaluate("() => document.querySelector('input[placeholder=\"TW-0101\"]').value"))
    print('console msgs:')
    for t, m in msgs:
        print(' ', t, '|', m)
    b.close()
