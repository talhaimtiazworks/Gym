"""Audit 2 — t4: permissions across all five demo roles.
Navigation, direct routes, CRUD, settings, destructive actions, financial
visibility, Member Portal, refresh/deep-link persistence.
NOTE: client-side demo roles are NOT production authentication — verified as
demo behavior only."""
import sys, json, datetime, re
sys.path.insert(0, 'audit2')
from common import BASE, rec, save, getdb, today_iso

OUT = {}
FAILS = []


def switch_role(page, label):
    page.locator('.role-pill').click()
    page.wait_for_timeout(250)
    # exact label: role descriptions contain substrings like "members"/"member profiles"
    page.locator('.dropdown-menu .dropdown-item').filter(
        has=page.locator(f'div:text-is("{label}")')).first.click()
    page.wait_for_timeout(600)


def nav_text(page):
    return page.locator('.sidebar').first.inner_text()


def probe(page, path):
    page.goto(BASE + path, wait_until='networkidle')
    page.wait_for_timeout(500)
    body = page.locator('body').inner_text()
    denied = 'Access restricted for the' in body
    on_portal = page.url.rstrip('/').endswith('/portal')
    return denied, on_portal, body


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
        db0 = getdb(page)
        access_members = [m for m in db0['members'] if m.get('portalAccess')]
        no_access = next(m for m in db0['members'] if not m.get('portalAccess'))

        # ---------- owner baseline ----------
        denied, _, body = probe(page, '/settings')
        nav = nav_text(page)
        owner_nav_ok = all(x in nav for x in ('Settings', 'Reports', 'Payments', 'Expenses'))
        dm = page.locator('.settings-nav button', has_text='Data Management')
        if dm.count():
            dm.first.click()
            page.wait_for_timeout(400)
            body = page.locator('body').inner_text()
        owner_reset = 'Reset demo data' in body
        rec(OUT, FAILS, 'perm_owner_full_access',
            not denied and owner_nav_ok and owner_reset,
            f"/settings denied={denied}; nav has finance+settings={owner_nav_ok}; "
            f"sees 'Reset demo data'={owner_reset}")

        # ---------- manager ----------
        switch_role(page, 'Manager')
        nav = nav_text(page)
        denied_set, _, body_set = probe(page, '/settings')
        denied_rep, _, _ = probe(page, '/reports')
        mgr_reset = 'Reset demo data' in body_set
        rec(OUT, FAILS, 'perm_manager_settings_and_reports',
            'Settings' in nav and 'Reports' in nav and not denied_set and not denied_rep,
            f"nav Settings={'Settings' in nav} Reports={'Reports' in nav}; "
            f"/settings denied={denied_set}; /reports denied={denied_rep}")
        rec(OUT, FAILS, 'perm_manager_no_danger_reset',
            not mgr_reset,
            f"manager sees 'Reset demo data'={mgr_reset} (settings:danger is Owner-only per matrix)")

        # ---------- receptionist ----------
        switch_role(page, 'Receptionist')
        nav = nav_text(page)
        nav_ok = ('Payments' in nav and 'Members' in nav
                  and 'Settings' not in nav and 'Reports' not in nav and 'Expenses' not in nav)
        rec(OUT, FAILS, 'perm_receptionist_nav',
            nav_ok,
            f"nav: Payments={'Payments' in nav} Members={'Members' in nav} "
            f"Settings={'Settings' in nav} Reports={'Reports' in nav} Expenses={'Expenses' in nav}")

        d_set, p_set, _ = probe(page, '/settings')
        d_rep, p_rep, _ = probe(page, '/reports')
        d_exp, p_exp, _ = probe(page, '/expenses')
        d_pay, p_pay, b_pay = probe(page, '/payments')
        d_mem, p_mem, b_mem = probe(page, '/members')
        rec(OUT, FAILS, 'perm_receptionist_routes',
            d_set and d_rep and d_exp and not d_pay and not p_pay
            and not d_mem and 'Payments' in b_pay and 'Members' in b_mem,
            f"/settings denied={d_set} /reports denied={d_rep} /expenses denied={d_exp} "
            f"/payments OK={not d_pay and not p_pay} /members OK={not d_mem}")

        # receptionist CRUD: can add member, record payment, cannot delete
        add_vis = page.locator('button', has_text='Add member').count() > 0
        row = page.locator('.member-row, tr.clickable, .card', has_text=db0['members'][0]['memberId'])
        if row.count():
            row.first.click()
            page.wait_for_timeout(600)
        if '/members/' not in page.url:
            page.goto(BASE + f"/members/{db0['members'][0]['id']}", wait_until='networkidle')
            page.wait_for_timeout(600)
        more = page.locator('[title="More actions"]')
        menu_txt = ''
        if more.count():
            more.last.click()
            page.wait_for_timeout(300)
            if page.locator('.dropdown-menu').count():
                menu_txt = page.locator('.dropdown-menu').last.inner_text()
            page.keyboard.press('Escape')
        rec(OUT, FAILS, 'perm_receptionist_crud',
            add_vis and 'Record payment' in menu_txt and 'Delete member' not in menu_txt,
            f"'Add member' visible={add_vis}; profile menu has 'Record payment'="
            f"{'Record payment' in menu_txt}; has 'Delete member'={'Delete member' in menu_txt}")

        # ---------- trainer ----------
        switch_role(page, 'Trainer')
        nav = nav_text(page)
        nav_ok = ('Members' in nav and 'Classes' in nav and 'Personal Training' in nav
                  and 'Equipment' in nav and 'Payments' not in nav and 'Settings' not in nav
                  and 'Reports' not in nav and 'Expenses' not in nav)
        rec(OUT, FAILS, 'perm_trainer_nav', nav_ok,
            f"nav: Members={'Members' in nav} Classes={'Classes' in nav} PT={'Personal Training' in nav} "
            f"Equipment={'Equipment' in nav}; Payments={'Payments' in nav} Settings={'Settings' in nav} "
            f"Reports={'Reports' in nav} Expenses={'Expenses' in nav}")

        results = {}
        for path in ('/payments', '/expenses', '/reports', '/settings'):
            d, p, _ = probe(page, path)
            results[path] = (d, p)
        d_mem, _, _ = probe(page, '/members')
        d_pln, _, b_pln = probe(page, '/plans')
        # FC4 F-A2-002 update (documented, non-weakening): the /plans route now has
        # the SAME Require guard as its navigation permission (plans:write), so the
        # trainer must be DENIED on direct URL too — matching nav ⇔ route. The old
        # assertion encoded the pre-FC4 unguarded-route defect.
        rec(OUT, FAILS, 'perm_trainer_routes',
            all(d and not p for d, p in results.values()) and not d_mem and d_pln,
            f"computed: "
            + ', '.join(f"{k}={v[0]}/{v[1]}" for k, v in results.items())
            + f"; /members denied={d_mem} (allowed for trainer); /plans denied={d_pln} "
              f"(FC4: route guard now mirrors nav perm plans:write — trainer denied)")

        # trainer profile: no financial actions, no delete
        probe(page, '/members')
        row = page.locator('.member-row, tr.clickable, .card', has_text=db0['members'][0]['memberId'])
        if row.count():
            row.first.click()
            page.wait_for_timeout(600)
        if '/members/' not in page.url:
            page.goto(BASE + f"/members/{db0['members'][0]['id']}", wait_until='networkidle')
            page.wait_for_timeout(600)
        more = page.locator('[title="More actions"]')
        menu_txt = ''
        if more.count():
            more.last.click()
            page.wait_for_timeout(300)
            if page.locator('.dropdown-menu').count():
                menu_txt = page.locator('.dropdown-menu').last.inner_text()
            page.keyboard.press('Escape')
        body_prof = page.locator('body').inner_text()
        rec(OUT, FAILS, 'perm_trainer_no_financials_no_delete',
            'Record payment' not in menu_txt and 'Delete member' not in menu_txt
            and 'Record Payment' not in body_prof,
            f"profile menu 'Record payment'={'Record payment' in menu_txt}, "
            f"'Delete member'={'Delete member' in menu_txt}; "
            f"page 'Record Payment'={'Record Payment' in body_prof}")

        # ---------- member role ----------
        switch_role(page, 'Member')
        page.wait_for_timeout(600)
        on_portal = page.url.rstrip('/').endswith('/portal')
        stored = page.evaluate("sessionStorage.getItem('twfm.role')")
        d1, p1, _ = probe(page, '/settings')
        d2, p2, _ = probe(page, '/overview')
        rec(OUT, FAILS, 'perm_member_portal_redirect',
            on_portal and stored == 'member' and p1 and p2,
            f"switch→portal={on_portal}; sessionStorage twfm.role={stored!r}; "
            f"/settings→portal={p1}; /overview→portal={p2}")

        # ---------- portal login lists only portalAccess members ----------
        # FC4 F-A2-004 documented accommodation (non-weakening): the selected portal
        # member now persists for the tab session, so clear it first to visit the
        # LOGIN screen this check is actually about. Assertions are unchanged.
        page.evaluate("sessionStorage.removeItem('twfm.portalMember')")
        page.goto(BASE + '/portal', wait_until='networkidle')
        page.wait_for_timeout(700)
        login_txt = page.locator('body').inner_text()
        no_access_absent = no_access['firstName'] not in login_txt and no_access['memberId'] not in login_txt
        any_access = any(m['firstName'] in login_txt for m in access_members[:10])
        rec(OUT, FAILS, 'perm_portal_login_scope',
            no_access_absent and any_access,
            f"non-portalAccess member {no_access['memberId']} hidden={no_access_absent}; "
            f"portalAccess member listed={any_access} (db portalAccess={len(access_members)}/{len(db0['members'])})")

        # ---------- deep link ?as= selects member + strips param ----------
        target = access_members[0]
        page.goto(BASE + f"/portal?as={target['id']}", wait_until='networkidle')
        page.wait_for_timeout(700)
        stored = page.evaluate("sessionStorage.getItem('twfm.role')")
        param_gone = 'as=' not in page.url
        login_gone = 'PortalLogin' not in page.locator('body').inner_text()  # member resolved
        body_p = page.locator('body').inner_text()
        rec(OUT, FAILS, 'perm_portal_deep_link',
            stored == 'member' and param_gone and target['firstName'] in body_p,
            f"role={stored}; param stripped={param_gone}; member name in portal="
            f"{target['firstName'] in body_p}")

        # ---------- portal refresh keeps role in portal (re-pick screen) ----------
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        still_portal = page.url.rstrip('/').endswith('/portal')
        stored = page.evaluate("sessionStorage.getItem('twfm.role')")
        body_r = page.locator('body').inner_text()
        rec(OUT, FAILS, 'perm_portal_refresh_stays_in_portal',
            still_portal and stored == 'member'
            and ('Sign in' in body_r or 'portal' in body_r.lower()),
            f"url={page.url}; role={stored}; stays in portal after refresh "
            f"(FC4 F-A2-004: member selection now persists for the tab session — "
            f"portal home, not a redirect to admin)")

        # ---------- portal exit returns to admin as Owner ----------
        # After refresh the portal member persists (FC4 F-A2-004) — exit from portal home;
        # Its 'Back to admin dashboard' button must return to the admin shell.
        if page.locator('[title="Exit portal (demo)"]').count():
            page.locator('[title="Exit portal (demo)"]').first.click()
            page.wait_for_timeout(600)
            stored = page.evaluate("sessionStorage.getItem('twfm.role')")
            rec(OUT, FAILS, 'perm_portal_login_exit_loop',
                stored == 'owner' and '/overview' in page.url,
                f"portal-home exit: role={stored}, url={page.url}")
        else:
            page.locator('button', has_text='Back to admin dashboard').first.click()
            page.wait_for_timeout(700)
            bounced = '/portal' in page.url
            stored = page.evaluate("sessionStorage.getItem('twfm.role')")
            rec(OUT, FAILS, 'perm_portal_login_exit_loop',
                not bounced and stored == 'owner',
                f"PortalLogin 'Back to admin dashboard' with role=member after refresh: "
                f"bounced back to portal={bounced}, role after click={stored!r} "
                f"(F-A2-001: pre-FC3 this bounced with role unchanged — now must land on "
                f"/overview as Owner)")
            # recover only if the old bounce behavior is still present (post-FC3 it is not)
            if '/portal' in page.url:
                page.locator('.member-result').first.click()
                page.wait_for_timeout(600)
                page.locator('[title="Exit portal (demo)"]').first.click()
                page.wait_for_timeout(600)
        stored = page.evaluate("sessionStorage.getItem('twfm.role')")
        rec(OUT, FAILS, 'perm_portal_exit_restores_owner',
            stored == 'owner' and '/overview' in page.url,
            f"after recovery exit: role={stored}, url={page.url}")

        # ---------- role persists across refresh + deep links (receptionist) ----------
        switch_role(page, 'Receptionist')
        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(500)
        pill = page.locator('.role-pill .role-name').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        pill_after = page.locator('.role-pill .role-name').inner_text()
        denied, _, body = probe(page, '/settings')
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        body2 = page.locator('body').inner_text()
        rec(OUT, FAILS, 'perm_role_persistence_refresh',
            pill == 'Receptionist' and pill_after == 'Receptionist'
            and denied and 'Receptionist' in body2,
            f"pill before refresh={pill!r}, after={pill_after!r}; "
            f"/settings denied={denied}; after refresh still denied as Receptionist="
            f"{'Access restricted for the Receptionist role' in body2}")

        # ---------- return to owner for later suites ----------
        switch_role(page, 'Owner')
        rec(OUT, FAILS, 'perm_console_errors_zero', len(errors) == 0, f"errors={errors}")

        b.close()
        return save(OUT, FAILS, 'audit2_t4.json')


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    sys.exit(main())
