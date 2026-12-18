"""Fix Cycle 3 E2E — F-A2-001 remediation + portal/role regressions.

Mandatory coverage:
  1. Portal → refresh → login screen → 'Back to admin dashboard' → Owner restored
  2. sessionStorage twfm.role correct after exit
  3. /overview loads, user does NOT return to /portal
  4. Direct portal navigation repeat
  5. Switching to Member again returns to the Member Portal
  6. All five demo roles persist across refreshes
  7. Route guards intact (member → admin route → portal), portal-home exit and
     ?as= deep link regressions, console clean.
"""
import sys, json, datetime
sys.path.insert(0, 'scripts')
from fix_cycle2_e2e import BASE  # same origin convention

from playwright.sync_api import sync_playwright

OUT = []
FAILS = []


def rec(name, ok, evidence=''):
    OUT.append({'name': name, 'status': 'PASS' if ok else 'FAIL', 'evidence': str(evidence)})
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: {evidence}", flush=True)
    if not ok:
        FAILS.append(name)


def switch_role(page, label):
    """Exact-label switch — role descriptions contain substrings like 'members'."""
    page.locator('.role-pill').click()
    page.wait_for_timeout(250)
    page.locator('.dropdown-menu .dropdown-item').filter(
        has=page.locator(f'div:text-is("{label}")')).first.click()
    page.wait_for_timeout(600)


def role_of(page):
    return page.evaluate("sessionStorage.getItem('twfm.role')")


def pill(page):
    el = page.locator('.role-pill .role-name')
    return el.inner_text() if el.count() else None


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        page.goto(BASE + '/', wait_until='networkidle')
        page.evaluate("localStorage.clear(); sessionStorage.clear()")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(900)

        # ---- 1. direct portal navigation (owner views login) → exit ----
        page.goto(BASE + '/portal', wait_until='networkidle')
        page.wait_for_timeout(600)
        on_login = 'Back to admin dashboard' in page.locator('body').inner_text()
        page.locator('button', has_text='Back to admin dashboard').first.click()
        page.wait_for_timeout(700)
        rec('fc3_direct_portal_nav_exit',
            on_login and '/overview' in page.url and role_of(page) == 'owner'
            and '/portal' not in page.url,
            f"login shown={on_login}; url={page.url}; role={role_of(page)}")

        # ---- 2. THE F-A2-001 sequence: member → refresh → portal home → exit ----
        # FC4 F-A2-004 documented test conflict (resolved without weakening intent):
        # the selected member now persists for the tab session, so refresh shows the
        # PORTAL HOME (identity restored) instead of the login screen. The core
        # guarantees of this check — refresh does NOT kick the member out, and exit
        # restores Owner with no /portal bounce loop — are asserted unchanged. The
        # login-screen exit path remains covered by check 1 above.
        switch_role(page, 'Member')
        page.wait_for_timeout(600)
        entered_portal = '/portal' in page.url and role_of(page) == 'member'
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        body_after = page.locator('body').inner_text()
        role_after_refresh = role_of(page)
        # FC4 F-A2-004: identity restored = member is SOMEWHERE in the portal —
        # portal HOME (exit-portal button) after persist, or the login card if the
        # stored selection was cleared. Both are "stayed in the portal".
        member_visible = (page.locator('[title="Exit portal (demo)"]').count() > 0
                          or 'Back to admin dashboard' in body_after)
        identity_restored = ('/portal' in page.url and role_after_refresh == 'member'
                             and member_visible)
        exit_btn = page.locator('[title="Exit portal (demo)"]')
        if exit_btn.count() == 0:  # login shown instead → fall back to its exit
            exit_btn = page.locator('button', has_text='Back to admin dashboard')
        exit_btn.first.click()
        page.wait_for_timeout(800)
        body = page.locator('body').inner_text()
        owner_restored = role_of(page) == 'owner'
        on_overview = '/overview' in page.url and 'Welcome back' in body
        not_bounced = '/portal' not in page.url
        pill_now = pill(page)
        rec('fc3_portal_login_exit_restores_owner',
            entered_portal and identity_restored and owner_restored
            and on_overview and not_bounced and pill_now == 'Owner',
            f"entered portal as member={entered_portal}; identity restored after "
            f"refresh={identity_restored}; role after refresh={role_after_refresh!r}; "
            f"final role={role_of(page)!r}; url={page.url}; pill={pill_now!r}; "
            f"bounced back={not not_bounced}")

        # ---- 3. switching to Member again still returns to the portal ----
        switch_role(page, 'Member')
        page.wait_for_timeout(700)
        back_to_portal = '/portal' in page.url and role_of(page) == 'member'
        rec('fc3_member_switch_returns_portal', back_to_portal,
            f"url={page.url}; role={role_of(page)}")

        # ---- 4. portal-home exit regression (pick member → exit) ----
        if 'Back to admin dashboard' in page.locator('body').inner_text():
            page.locator('.member-result').first.click()
            page.wait_for_timeout(700)
        home_exit = page.locator('[title="Exit portal (demo)"]')
        home_exit.first.click()
        page.wait_for_timeout(700)
        rec('fc3_portal_home_exit_regression',
            role_of(page) == 'owner' and '/overview' in page.url,
            f"role={role_of(page)}; url={page.url}")

        # ---- 5. ?as= deep-link regression ----
        d = page.evaluate("JSON.parse(localStorage.getItem('twfm.db'))")
        access = next(m for m in d['members'] if m.get('portalAccess'))
        page.goto(BASE + f"/portal?as={access['id']}", wait_until='networkidle')
        page.wait_for_timeout(700)
        body = page.locator('body').inner_text()
        deep_ok = (role_of(page) == 'member' and 'as=' not in page.url
                   and access['firstName'] in body)
        rec('fc3_as_deep_link_regression', deep_ok,
            f"role={role_of(page)}; param stripped={'as=' not in page.url}; "
            f"member visible={access['firstName'] in body}")

        # ---- 6. member route guard intact (must still redirect to portal) ----
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(600)
        guard_ok = '/portal' in page.url
        rec('fc3_member_route_guard_intact', guard_ok,
            f"role=member direct /settings → {page.url}")

        # leave the portal for the role-persistence loop — FC4 F-A2-004: refresh
        # keeps the member, so the portal HOME exit (or login exit) must both work
        home_exit = page.locator('[title="Exit portal (demo)"]')
        if home_exit.count():
            home_exit.first.click()
        elif 'Back to admin dashboard' in page.locator('body').inner_text():
            page.locator('button', has_text='Back to admin dashboard').first.click()
        page.wait_for_timeout(700)
        rec('fc3_exit_before_role_loop',
            role_of(page) == 'owner' and '/overview' in page.url,
            f"role={role_of(page)}; url={page.url}")

        # ---- 7. all five roles persist across refresh ----
        results = {}
        for label, key in [('Owner', 'owner'), ('Manager', 'manager'),
                           ('Receptionist', 'receptionist'), ('Trainer', 'trainer')]:
            switch_role(page, label)
            page.wait_for_timeout(400)
            page.reload(wait_until='networkidle')
            page.wait_for_timeout(700)
            results[label] = (pill(page) == label and role_of(page) == key)
        # member role persistence
        switch_role(page, 'Member')
        page.wait_for_timeout(600)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        results['Member'] = (role_of(page) == 'member' and '/portal' in page.url)
        rec('fc3_all_roles_persist_refresh', all(results.values()),
            f"{results}")

        # back to owner for a clean end state (portal home or login exit)
        home_exit = page.locator('[title="Exit portal (demo)"]')
        if home_exit.count():
            home_exit.first.click()
        elif 'Back to admin dashboard' in page.locator('body').inner_text():
            page.locator('button', has_text='Back to admin dashboard').first.click()
        page.wait_for_timeout(600)

        # ---- 8. console clean ----
        rec('fc3_console_errors_zero', len(errors) == 0, f"errors={errors}")

        b.close()

        failed = [o for o in OUT if o['status'] == 'FAIL']
        print(f"\n==== {len(OUT) - len(failed)}/{len(OUT)} checks passed ====", flush=True)
        if FAILS:
            print('FAILED: ' + ', '.join(FAILS), flush=True)
        with open('scripts/fix_cycle3_e2e_result.json', 'w') as f:
            json.dump({'checks': OUT, 'failures': FAILS}, f, indent=2)
        return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main())
