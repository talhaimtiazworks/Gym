#!/usr/bin/env python3
"""TW Fitness Management — independent QA: role-permission audit."""
import json, re, os
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5173'
OUT = {}

ROUTES = [
    ('overview', '/overview'), ('members', '/members'), ('member_profile', '/members/mem_001'),
    ('plans', '/plans'), ('attendance', '/attendance'), ('trainers', '/trainers'),
    ('classes', '/classes'), ('workouts', '/workouts'), ('pt', '/pt'),
    ('equipment', '/equipment'), ('payments', '/payments'), ('expenses', '/expenses'),
    ('reports', '/reports'), ('settings', '/settings'), ('portal', '/portal'),
]

# Expected: route -> roles allowed to see CONTENT (denied roles should get PermissionDenied or redirect)
# Derived from App.tsx Require + AdminShell member redirect:
EXPECTED_DENIED = {
    'members': ['member'], 'member_profile': ['member'],
    'payments': ['receptionist' if False else 'trainer', 'member'],  # receptionist HAS finance:view
    'expenses': ['receptionist', 'trainer', 'member'],
    'reports': ['receptionist', 'trainer', 'member'],
}
# trainer denied payments; receptionist allowed. member denied all admin.
EXPECTED_DENIED = {
    'members': ['member'],
    'member_profile': ['member'],
    'payments': ['trainer', 'member'],
    'expenses': ['receptionist', 'trainer', 'member'],
    'reports': ['receptionist', 'trainer', 'member'],
}

NAV_EXPECT = {
    'owner': ['Overview', 'Members', 'Membership Plans', 'Attendance', 'Trainers & Staff',
              'Classes & Bookings', 'Workout Plans', 'Personal Training', 'Equipment',
              'Payments', 'Expenses', 'Reports', 'Member Portal', 'Settings'],
    'manager': None,  # same as owner (manager has all view perms incl finance)
    'receptionist': ['Overview', 'Members', 'Membership Plans', 'Attendance',
                     'Trainers & Staff', 'Classes & Bookings', 'Workout Plans',
                     'Personal Training', 'Equipment', 'Payments', 'Member Portal', 'Settings'],
    'trainer': ['Overview', 'Members', 'Membership Plans', 'Attendance',
                'Trainers & Staff', 'Classes & Bookings', 'Workout Plans',
                'Personal Training', 'Equipment', 'Member Portal', 'Settings'],
    'member': [],
}
NAV_EXPECT['manager'] = NAV_EXPECT['owner']

def set_role(page, role_label):
    page.locator('.role-pill').click()
    page.wait_for_timeout(250)
    # exact first-line match: substring matching hits other roles' descriptions (e.g. 'Member' in 'members')
    page.locator('.dropdown-item').filter(has_text=re.compile(rf'^{role_label}')).click()
    page.wait_for_timeout(400)


def spa_goto(page, path):
    """Client-side navigation so the in-memory role is preserved (page.goto would reload -> role resets)."""
    page.evaluate("""(path) => {
        window.history.pushState({}, '', path);
        window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    }""", path)
    page.wait_for_timeout(500)

def fresh(ctx, role=None):
    page = ctx.new_page()
    page.goto(BASE + '/', wait_until='networkidle')
    page.evaluate("localStorage.clear()")
    page.goto(BASE + '/', wait_until='networkidle')
    page.wait_for_timeout(800)
    if role:
        set_role(page, {'owner': 'Owner', 'manager': 'Manager', 'receptionist': 'Receptionist',
                        'trainer': 'Trainer', 'member': 'Member'}[role])
    return page

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})

        for role in ['owner', 'manager', 'receptionist', 'trainer', 'member']:
            page = fresh(ctx, role)
            res = {'routes': {}, 'nav': [], 'checks': {}}
            # sidebar nav
            if role != 'member':
                res['nav'] = [t.split('\n')[0].strip() for t in page.locator('.sidebar a.nav-item, .sidebar .nav-item').all_inner_texts()] if page.locator('.sidebar .nav-item').count() else []
                # fallback: collect link texts
                if not res['nav']:
                    res['nav'] = page.locator('.sidebar a').evaluate_all("els => els.map(e => e.textContent.trim()).filter(Boolean)")
            for name, path in ROUTES:
                spa_goto(page, path)
                page.wait_for_timeout(250)
                body = page.locator('body').inner_text()
                denied = 'Access restricted' in body
                redirected = ('/portal' if role == 'member' else None)
                final_url = page.url.replace(BASE, '')
                res['routes'][name] = {'url': final_url, 'denied': denied}
            spa_goto(page, '/overview')
            pill0 = page.locator('.role-pill').inner_text().replace('\n', ' ') if page.locator('.role-pill').count() else '(no pill)'
            res['checks']['role_before_refresh'] = pill0
            # full reload: role state is not persisted -> resets to Owner
            page.reload(wait_until='networkidle')
            page.wait_for_timeout(700)
            pill = page.locator('.role-pill').inner_text() if page.locator('.role-pill').count() else '(no pill)'
            res['checks']['role_after_refresh'] = pill.replace('\n', ' ')
            OUT[role] = res
            page.close()

        # ---- targeted write-gate probes --------------------------------
        probes = {}

        # P-A: trainer opens /settings directly and saves business profile (settings:write NOT held)
        page = fresh(ctx, 'trainer')
        spa_goto(page, '/settings'); page.wait_for_timeout(200)
        body = page.locator('body').inner_text()
        denied = 'Access restricted' in body
        probe = {'direct_route_denied': denied}
        if not denied:
            gym = page.locator(".field:has(label:text-is('Gym name')) input")
            if gym.count():
                before = gym.input_value()
                gym.fill('TRAINER EDIT PROBE')
                page.get_by_role('button', name='Save Profile').click()
                page.wait_for_timeout(700)
                db = page.evaluate("()=>JSON.parse(localStorage.getItem('twfm.db'))")
                probe['gym_name_before'] = before
                probe['gym_name_after_save'] = db['settings'].get('gymName')
                probe['settings_write_enforced'] = db['settings'].get('gymName') != 'TRAINER EDIT PROBE'
            else:
                probe['note'] = 'Gym name field not found'
        probes['trainer_settings_write'] = probe
        page.close()

        # P-B: receptionist adds member (allowed) but cannot create plan / add equipment / record expense
        page = fresh(ctx, 'receptionist')
        spa_goto(page, '/plans'); page.wait_for_timeout(200)
        probes['receptionist_create_plan_button'] = page.get_by_role('button', name='Create Plan').count()
        spa_goto(page, '/equipment'); page.wait_for_timeout(200)
        probes['receptionist_add_equipment_button'] = page.get_by_role('button', name='Add Equipment').count()
        spa_goto(page, '/expenses'); page.wait_for_timeout(200)
        probes['receptionist_expenses_denied'] = 'Access restricted' in page.locator('body').inner_text()
        spa_goto(page, '/trainers'); page.wait_for_timeout(200)
        probes['receptionist_add_trainer_button'] = page.get_by_role('button', name=re.compile('Add Trainer|New Trainer|Add Staff')).count()
        page.close()

        # P-C: trainer cannot record payments / edit members / delete members
        page = fresh(ctx, 'trainer')
        spa_goto(page, '/payments'); page.wait_for_timeout(200)
        probes['trainer_payments_denied'] = 'Access restricted' in page.locator('body').inner_text()
        spa_goto(page, '/members'); page.wait_for_timeout(200)
        probes['trainer_add_member_button'] = page.get_by_role('button', name='Add Member').count()
        row_del = page.locator('button[title="Delete member"]').count()
        row_edit = page.locator('button[title="Edit"]').count()
        probes['trainer_member_row_delete_buttons'] = row_del
        probes['trainer_member_row_edit_buttons'] = row_edit
        # member profile write actions
        spa_goto(page, '/members/mem_001'); page.wait_for_timeout(200)
        probes['trainer_profile_renew_button'] = page.get_by_role('button', name='Renew', exact=True).count()
        probes['trainer_profile_edit_button'] = page.get_by_role('button', name='Edit', exact=True).count()
        page.close()

        # P-D: member role everywhere -> portal redirect
        page = fresh(ctx, 'member')
        for path in ['/overview', '/members', '/payments', '/settings', '/reports']:
            spa_goto(page, path); page.wait_for_timeout(200)
            probes.setdefault('member_redirects', {})[path] = page.url.replace(BASE, '')
        # portal itself accessible
        spa_goto(page, '/portal'); page.wait_for_timeout(200)
        probes['member_portal_ok'] = 'Member Portal' in page.locator('body').inner_text()
        page.close()

        # P-E: receptionist check-in works (attendance:check)
        page = fresh(ctx, 'receptionist')
        spa_goto(page, '/attendance'); page.wait_for_timeout(200)
        page.locator('.station').get_by_placeholder('TW-0101').fill('TW-0101')
        page.locator('.station').get_by_role('button', name='Check in', exact=True).click()
        page.wait_for_timeout(600)
        flash = page.locator('.visit-flash')
        probes['receptionist_checkin'] = flash.inner_text().replace('\n', ' ') if flash.count() else '(no flash)'
        page.close()

        # P-F: trainer classes write allowed
        page = fresh(ctx, 'trainer')
        spa_goto(page, '/classes'); page.wait_for_timeout(200)
        probes['trainer_create_class_button'] = page.get_by_role('button', name='Create Class').count()
        page.close()

        # P-G: deep-link refresh bypasses role preview entirely (role state is lost on reload)
        page = fresh(ctx, 'receptionist')
        spa_goto(page, '/expenses')
        denied_before = 'Access restricted' in page.locator('body').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        denied_after = 'Access restricted' in page.locator('body').inner_text()
        pill_after = page.locator('.role-pill').inner_text().replace('\n', ' ') if page.locator('.role-pill').count() else ''
        probes['deep_link_refresh_bypass'] = {
            'spa_denied_before_reload': denied_before,
            'denied_after_reload': denied_after,
            'role_after_reload': pill_after,
        }
        page.close()

        OUT['probes'] = probes
        browser.close()

    path = os.path.join(os.path.dirname(__file__), 'audit_permissions_result.json')
    with open(path, 'w') as f:
        json.dump(OUT, f, indent=2)
    print(json.dumps(OUT, indent=2)[:6000])
    print('saved', path)

if __name__ == '__main__':
    main()
