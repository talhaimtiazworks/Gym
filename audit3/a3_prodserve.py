"""QA Audit 3 — Suite E: the BUILT production bundle (vite preview on :4173).

Verifies the shipped dist/ actually boots, routes, seeds, portals, and honours
the FIX5 write-failure contract — not just the dev server.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import rec, save, shot, getdb, setdb, console_guard

from playwright.sync_api import sync_playwright

BASE = 'http://localhost:4173'

FAULT_INIT = """
(() => {
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function(k, v) {
    if (k === 'twfm.db' && window.__faultMode === 'quota')
      throw new DOMException('Simulated quota exceeded', 'QuotaExceededError');
    return orig.call(this, k, v);
  };
})();
"""

OUT: dict = {}
FAILS: list = []


def toast_has(page, text, timeout=5000):
    try:
        page.locator(f'.toast:has-text("{text}")').first.wait_for(timeout=timeout)
        return True
    except Exception:
        return False


def main():
    errors: list = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1280, 'height': 860},
                                  timezone_id='Asia/Karachi')
        ctx.add_init_script(FAULT_INIT)
        page = ctx.new_page()
        def on_console(msg):
            if msg.type == 'error':
                if '[TWFM] Failed to write storage' in msg.text:
                    return  # expected: simulated fault is logged, not swallowed
                errors.append(msg.text)
        page.on('console', on_console)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))

        # bundle references + boot
        resp = page.goto(BASE, wait_until='networkidle')
        page.wait_for_timeout(1200)
        html = page.content()
        import re as _re
        _bundle = _re.search(r'assets/index-[\w-]+\.js', html)
        bundle_ok = bool(_bundle)
        pill = page.locator('.role-pill').count() > 0
        kpis = page.locator('.kpi').count()
        rec(OUT, FAILS, 'prod_bundle_boots',
            resp.status == 200 and bundle_ok and pill and kpis >= 4,
            f"http={resp.status} bundle={_bundle.group(0) if _bundle else None} referenced={bundle_ok} "
            f"role_pill={pill} kpis={kpis}")
        shot(page, 'a4_prod_overview')

        # deep route (SPA fallback) + data render
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(800)
        rows = page.locator('tr.clickable').count()
        db = getdb(page)
        rec(OUT, FAILS, 'prod_spa_route_and_seed',
            rows >= 10 and len(db['members']) == 68,
            f"rows={rows} members={len(db['members'])}")

        # plans route guard in the built bundle
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        owner_ok = 'Create Plan' in page.locator('body').inner_text()
        page.evaluate("sessionStorage.setItem('twfm.role', 'receptionist')")
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        denied = 'Access restricted for the Receptionist role' in page.locator('body').inner_text()
        page.evaluate("sessionStorage.removeItem('twfm.role')")
        rec(OUT, FAILS, 'prod_plans_guard', owner_ok and denied,
            f"owner_loads={owner_ok} receptionist_denied={denied}")

        # portal round-trip in the built bundle
        page.goto(BASE + '/portal', wait_until='networkidle')
        page.wait_for_timeout(700)
        db = getdb(page)
        m = next(x for x in db['members'] if x.get('portalAccess'))
        login = page.locator("input[placeholder*='Search your name']").count() > 0
        page.locator("input[placeholder*='Search your name']").fill(m['memberId'])
        page.wait_for_timeout(500)
        page.locator('.member-result').first.click()
        page.wait_for_timeout(800)
        home = page.locator("[title='Exit portal (demo)']").count() > 0
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        persisted = page.locator("[title='Exit portal (demo)']").count() > 0
        rec(OUT, FAILS, 'prod_portal_identity_persist',
            login and home and persisted,
            f"login={login} home={home} after_refresh={persisted}")

        # FIX5 contract in the minified bundle (back to Owner first)
        page.evaluate("() => { sessionStorage.removeItem('twfm.role');"
                      " sessionStorage.removeItem('twfm.portalMember'); }")
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(600)
        gym = page.locator('main input.input').first
        before = gym.input_value()
        page.locator('main input.input').first.fill('Prod Quota Marker')
        page.evaluate("window.__faultMode = 'quota'")
        page.locator("button:has-text('Save Profile')").click()
        page.wait_for_timeout(900)
        err = toast_has(page, "Couldn't save changes", timeout=3000)
        db = getdb(page)
        unchanged = db['settings']['gymName'] == before
        reverted = page.locator('main input.input').first.input_value() == before
        rec(OUT, FAILS, 'prod_fix5_quota_contract',
            err and unchanged and reverted,
            f"error_toast={err} storage_unchanged={unchanged} "
            f"form_reverted={reverted}")
        page.evaluate("window.__faultMode = null")

        # zero console errors on the built app
        rec(OUT, FAILS, 'prod_console_errors_zero', len(errors) == 0,
            f"errors={errors[:5]}")
        browser.close()

    return save(OUT, FAILS, 'a3_prodserve.json')


if __name__ == '__main__':
    sys.exit(main())
