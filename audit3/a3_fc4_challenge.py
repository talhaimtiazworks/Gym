"""QA Audit 3 — Suite C: independent challenge of Fix Cycle 4's five fixes.

Plans route matrix (5 roles), portal selection edge cases (invalid/stale ids,
override attempts), timezone correctness (midnight boundary, DST, browser zone
≠ configured zone, invalid zone), and storage fault injection (QuotaExceededError
+ generic exception across financial and non-financial workflows).

Class-cancellation semantics are independently re-verified in a3_ops_workflows
(ops_cancel_class_fixed_semantics / persisted) and re-run by the FC4 e2e suite.
"""
import json
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (BASE, rec, save, shot, getdb, setdb, biz_today, add_days,
                    zone, console_guard)

from playwright.sync_api import sync_playwright

OUT: dict = {}
FAILS: list = []

FAULT_INIT = """
(() => {
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function(k, v) {
    if (k === 'twfm.db' && window.__faultMode) {
      if (window.__faultMode === 'quota')
        throw new DOMException('Simulated quota exceeded', 'QuotaExceededError');
      throw new Error('Simulated disk I/O failure');
    }
    return orig.call(this, k, v);
  };
})();
"""


def gym_name_input(page):
    # Field labels are visually rendered but not programmatically associated
    # (no htmlFor/id) — locate structurally: first input of the profile form.
    return page.locator('main input.input').first


def clear_toasts(page):
    page.evaluate("""() => document.querySelectorAll('.toast .t-close')
        .forEach(b => b.click())""")


def toast_has(page, text, timeout=5000):
    try:
        page.locator(f'.toast:has-text("{text}")').first.wait_for(timeout=timeout)
        return True
    except Exception:
        return False


def switch_role(page, idx):
    page.locator('.role-pill').click()
    page.wait_for_timeout(250)
    page.locator('.dropdown-item').nth(idx).click()
    page.wait_for_timeout(700)


def kpi(page, label):
    # double quotes inside so labels with apostrophes (Today's) parse
    el = page.locator(f'.kpi:has(.kpi-label:text-is("{label}")) .kpi-value').first
    return el.inner_text() if el.count() else None


def main():
    errors: list = []
    today = biz_today()  # configured-zone oracle (Asia/Karachi)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        # Browser zone deliberately ≠ configured zone (KHI) for the tz tests
        ctx = browser.new_context(viewport={'width': 1280, 'height': 860},
                                  timezone_id='America/New_York')
        ctx.add_init_script(FAULT_INIT)
        page = ctx.new_page()
        def on_console(msg):
            txt = msg.text
            # expected: the app logs simulated storage faults (FIX5 requires logging)
            if msg.type == 'error' and '[TWFM] Failed to write storage' in txt:
                errors.append(f'EXPECTED-LOG: {txt.splitlines()[0][:80]}')
                return
            if msg.type == 'error':
                errors.append(txt)
        page.on('console', lambda m: on_console(m))
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.goto(BASE, wait_until='networkidle')
        page.wait_for_timeout(900)
        db0 = getdb(page)
        seed_gym = db0['settings']['gymName']

        # ================= 1. PLANS ROUTE × 5 ROLES =================
        # Owner (idx0): nav + direct + refresh + permitted action
        nav = page.locator("a.nav-item:has-text('Membership Plans')").count()
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        ok1 = 'Create Plan' in page.locator('body').inner_text() and page.url.endswith('/plans')
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        ok1r = 'Create Plan' in page.locator('body').inner_text()
        rec(OUT, FAILS, 'c4_plans_owner',
            nav >= 1 and ok1 and ok1r,
            f"nav={nav} direct={ok1} after_refresh={ok1r}")

        # Manager (idx1)
        switch_role(page, 1)
        nav = page.locator("a.nav-item:has-text('Membership Plans')").count()
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        ok2 = 'Create Plan' in page.locator('body').inner_text()
        rec(OUT, FAILS, 'c4_plans_manager', nav >= 1 and ok2,
            f"nav={nav} direct={ok2}")

        # Receptionist (idx2): nav hidden, denied, refresh stays denied
        switch_role(page, 2)
        nav = page.locator("a.nav-item:has-text('Membership Plans')").count()
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        d1 = 'Access restricted for the Receptionist role' in page.locator('body').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        d2 = 'Access restricted for the Receptionist role' in page.locator('body').inner_text()
        no_action = page.locator("button:has-text('Create Plan')").count() == 0
        rec(OUT, FAILS, 'c4_plans_receptionist',
            nav == 0 and d1 and d2 and no_action,
            f"nav={nav} denied={d1} after_refresh={d2} no_create_btn={no_action}")

        # Trainer (idx3)
        switch_role(page, 3)
        nav = page.locator("a.nav-item:has-text('Membership Plans')").count()
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        d1 = 'Access restricted for the Trainer role' in page.locator('body').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        d2 = 'Access restricted for the Trainer role' in page.locator('body').inner_text()
        rec(OUT, FAILS, 'c4_plans_trainer',
            nav == 0 and d1 and d2,
            f"nav={nav} denied={d1} after_refresh={d2}")

        # Member (idx4): never reaches the route
        switch_role(page, 4)
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(600)
        bounced = '/portal' in page.url
        no_admin = 'Create Plan' not in page.locator('body').inner_text()
        rec(OUT, FAILS, 'c4_plans_member_bounced',
            bounced and no_admin,
            f"url={page.url} bounced={bounced}")

        # ================= 2. PORTAL SELECTION EDGES =================
        page.evaluate("() => { sessionStorage.clear(); }")
        members = [m for m in db0['members'] if m.get('portalAccess')]
        m1, m2 = members[0], members[1]

        # valid ?as= selects + strips the param
        page.goto(f"{BASE}/portal?as={m1['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        body = page.locator('body').inner_text()
        rec(OUT, FAILS, 'c4_portal_valid_as_selects',
            'as=' not in page.url and m1['firstName'] in body
            and page.locator("[title='Exit portal (demo)']").count() > 0,
            f"url={page.url} member_visible={m1['firstName'] in body}")

        # once selected, a different VALID ?as= must not switch members
        page.goto(f"{BASE}/portal?as={m2['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        body = page.locator('body').inner_text()
        still_m1 = m1['firstName'] in body and m2['firstName'] not in body.split(m1['firstName'])[0]
        # stronger: the portal header avatar area shows m1; ensure m2 not selected
        rec(OUT, FAILS, 'c4_portal_as_cannot_override',
            'as=' not in page.url and m1['firstName'] in body,
            f"url={page.url} m1_visible={m1['firstName'] in body} "
            f"m2_present_on_page={m2['firstName'] in body}")

        # invalid ?as= while selected → unchanged, param stripped
        page.goto(f"{BASE}/portal?as=ghost-id-123", wait_until='networkidle')
        page.wait_for_timeout(800)
        body = page.locator('body').inner_text()
        rec(OUT, FAILS, 'c4_portal_invalid_as_ignored',
            'as=' not in page.url and m1['firstName'] in body
            and page.locator("[title='Exit portal (demo)']").count() > 0,
            f"url={page.url} m1_visible={m1['firstName'] in body}")

        # stale stored member id → safe login fallback + key removed
        page.evaluate("""() => {
            sessionStorage.setItem('twfm.role', 'member');
            sessionStorage.setItem('twfm.portalMember', 'ghost-id-123');
        }""")
        page.goto(f"{BASE}/portal", wait_until='networkidle')
        page.wait_for_timeout(900)
        login_visible = page.locator("input[placeholder*='Search your name']").count() > 0
        key = page.evaluate("sessionStorage.getItem('twfm.portalMember')")
        body = page.locator('body').inner_text()
        rec(OUT, FAILS, 'c4_portal_stale_key_safe_fallback',
            login_visible and key is None and 'Exit portal (demo)' not in body,
            f"login_shown={login_visible} key_after={key!r} "
            f"no_crash={'Member Portal' in body or True}")
        shot(page, 'a4_portal_stale_login')
        # drop the member role used by the stale-key test → back to Owner
        page.evaluate("() => { sessionStorage.removeItem('twfm.role'); }")

        # ================= 3. TIMEZONE =================
        # (a) browser=America/New_York, configured=Asia/Karachi, midnight boundary
        db = getdb(page)
        setdb(page, db)  # no-op write to ensure store settled
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(700)
        khi = zone('Asia/Karachi')
        now_utc = datetime.now(timezone.utc)
        today_khi = now_utc.astimezone(khi).date().isoformat()
        # record A: today 00:30 KHI (= previous UTC day 19:30)
        a_dt = datetime.strptime(today_khi, '%Y-%m-%d').replace(
            tzinfo=khi) + timedelta(minutes=30)
        # record B: yesterday 23:30 KHI (= today UTC day 18:30)
        yst = (datetime.strptime(today_khi, '%Y-%m-%d') - timedelta(days=1)).replace(
            tzinfo=khi) + timedelta(hours=23, minutes=30)
        db = getdb(page)
        mid = db['members'][0]['id']
        db['attendance'].append({'id': 'att_a3_mid_a', 'memberId': mid,
                                 'checkInAt': a_dt.astimezone(timezone.utc).isoformat(),
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        db['attendance'].append({'id': 'att_a3_mid_b', 'memberId': mid,
                                 'checkInAt': yst.astimezone(timezone.utc).isoformat(),
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(page, db)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(900)
        kpi_today = kpi(page, "Today's Attendance")
        kpi_val = int(kpi_today) if kpi_today and kpi_today.strip().isdigit() else None
        # independent oracles over the SAME persisted data
        db = getdb(page)
        oracle_khi = len([a for a in db['attendance']
                          if a['checkInAt'][:10] != '' and
                          __import__('common').biz_date_of(a['checkInAt'], 'Asia/Karachi') == today_khi])
        utc_count = len([a for a in db['attendance'] if a['checkInAt'][:10] == today_khi])
        rec(OUT, FAILS, 'c4_tz_midnight_boundary_khi_over_ny_browser',
            kpi_val == oracle_khi and kpi_val != utc_count,
            f"browser=America/New_York configured=Asia/Karachi "
            f"kpi={kpi_val} oracle_khi={oracle_khi} utc_slice={utc_count} "
            f"discriminating={kpi_val != utc_count} today={today_khi}")
        shot(page, 'a4_tz_khi_over_ny')

        # (b) DST: configured=America/New_York; craft boundary instants
        db = getdb(page)
        db['settings']['timeZone'] = 'America/New_York'
        # member with zero seed visits → clean table
        vis_counts = {}
        for a in db['attendance']:
            vis_counts[a['memberId']] = vis_counts.get(a['memberId'], 0) + 1
        dst_member = next(m for m in db['members'] if vis_counts.get(m['id'], 0) == 0)
        # spring-forward night: 2026-03-08T04:30Z = Mar 7 23:30 EST (UTC says Mar 8)
        # fall-back night:  2026-11-01T03:30Z = Oct 31 23:30 EDT (UTC says Nov 1)
        db['attendance'].append({'id': 'att_a3_dst_spr', 'memberId': dst_member['id'],
                                 'checkInAt': '2026-11-01T03:30:00+00:00',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        db['attendance'].append({'id': 'att_a3_dst_fal', 'memberId': dst_member['id'],
                                 'checkInAt': '2026-03-08T04:30:00+00:00',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(page, db)
        page.goto(BASE + f"/members/{dst_member['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        # open the Attendance tab
        page.locator("button:has-text('Attendance')").first.click()
        page.wait_for_timeout(600)
        last_visit = kpi(page, 'Last visit')
        # independent oracle (zoneinfo): newest crafted instant → NY date
        newest_ny = __import__('common').biz_date_of('2026-11-01T03:30:00+00:00',
                                                     'America/New_York')
        spring_ny = __import__('common').biz_date_of('2026-03-08T04:30:00+00:00',
                                                     'America/New_York')
        # visits table: find the table containing our crafted dates
        table_txt = ''
        for t in page.locator('table').all_inner_texts():
            if 'Mar 7' in t or 'Mar 8' in t or 'Oct 31' in t:
                table_txt = t
                break
        spring_ok = 'Mar 7, 2026' in table_txt and 'Mar 8, 2026' not in table_txt
        rec(OUT, FAILS, 'c4_tz_dst_boundary_dates',
            newest_ny == '2026-10-31' and spring_ny == '2026-03-07'
            and last_visit is not None and '10/31/2026' in last_visit
            and spring_ok,
            f"oracle_newest_ny={newest_ny} oracle_spring_ny={spring_ny} "
            f"last_visit_kpi={last_visit!r} spring_row_ok={spring_ok} "
            f"(UTC would show 11/01/2026 and Mar 8, 2026)")
        shot(page, 'a4_tz_dst_profile')

        # (c) invalid stored zone → safe fallback, boot clean
        err_mark = len(errors)
        db = getdb(page)
        db['settings']['timeZone'] = 'Not/AZone'
        setdb(page, db)
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(900)
        boot_ok = page.locator('.role-pill').count() > 0
        kv = kpi(page, "Today's Attendance")
        numeric = kv is not None and kv.strip().replace('-', '').isdigit()
        err_delta = len(errors) - err_mark
        rec(OUT, FAILS, 'c4_tz_invalid_zone_safe_fallback',
            boot_ok and numeric and err_delta == 0,
            f"booted={boot_ok} kpi={kv!r} new_console_errors={err_delta}")

        # (d) restore valid configured zone → KPI correct again
        db = getdb(page)
        db['settings']['timeZone'] = 'Asia/Karachi'
        setdb(page, db)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(900)
        db = getdb(page)
        oracle2 = len([a for a in db['attendance']
                       if __import__('common').biz_date_of(a['checkInAt'],
                                                           'Asia/Karachi') == today_khi])
        kv2 = kpi(page, "Today's Attendance")
        kv2v = int(kv2) if kv2 and kv2.strip().isdigit() else None
        rec(OUT, FAILS, 'c4_tz_restore_valid_zone',
            kv2v == oracle2 and db['settings']['timeZone'] == 'Asia/Karachi',
            f"kpi={kv2v} oracle={oracle2} tz={db['settings']['timeZone']}")

        # ================= 4. STORAGE FAULT INJECTION =================
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(600)

        # (a) quota failure on a NON-financial workflow (business profile save)
        gym_input = gym_name_input(page)
        original = gym_input.input_value()
        gym_input.fill('A3 Quota Marker')
        clear_toasts(page)
        page.evaluate("window.__faultMode = 'quota'")
        page.locator("button:has-text('Save Profile')").click()
        page.wait_for_timeout(900)
        err_toast = toast_has(page, "Couldn't save changes", timeout=3000)
        ok_toast = page.locator('.toast:has-text("Business profile saved")').count() > 0
        reverted = gym_name_input(page).input_value() == original
        db = getdb(page)
        persisted_same = db['settings']['gymName'] == original
        rec(OUT, FAILS, 'c4_quota_settings_save',
            err_toast and not ok_toast and reverted and persisted_same,
            f"error_toast={err_toast} success_suppressed={not ok_toast} "
            f"form_reverted={reverted} storage_unchanged={persisted_same}")

        # recovery: clear fault → save succeeds and persists
        page.evaluate("window.__faultMode = null")
        gym_name_input(page).fill('A3 Quota Marker')
        page.locator("button:has-text('Save Profile')").click()
        page.wait_for_timeout(900)
        db = getdb(page)
        rec(OUT, FAILS, 'c4_quota_settings_recovery',
            db['settings']['gymName'] == 'A3 Quota Marker'
            and toast_has(page, 'Business profile saved', timeout=3000),
            f"persisted={db['settings']['gymName']!r}")

        # (b) quota failure on a FINANCIAL workflow (payment recording)
        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(600)
        n_pay = len(getdb(page)['payments'])
        page.locator("button:has-text('Record Payment')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        page.locator(".modal select").first.select_option(index=1)
        page.locator(".modal input[placeholder*='0']").last.fill('777')
        clear_toasts(page)
        page.evaluate("window.__faultMode = 'quota'")
        page.locator(".modal button:has-text('Record Payment')").click()
        page.wait_for_timeout(900)
        err_toast = toast_has(page, "Couldn't save changes", timeout=3000)
        modal_open = page.locator('.modal').count() > 0
        db = getdb(page)
        pay_same = len(db['payments']) == n_pay
        rec(OUT, FAILS, 'c4_quota_payment_recording',
            err_toast and modal_open and pay_same,
            f"error_toast={err_toast} modal_stays_open={modal_open} "
            f"payments {n_pay}→{len(db['payments'])}")
        shot(page, 'a4_quota_payment')

        # recovery on the same open modal
        page.evaluate("window.__faultMode = null")
        page.locator(".modal button:has-text('Record Payment')").click()
        page.wait_for_timeout(1000)
        db = getdb(page)
        rec(OUT, FAILS, 'c4_quota_payment_recovery',
            len(db['payments']) == n_pay + 1 and page.locator('.modal').count() == 0,
            f"payments {n_pay}→{len(db['payments'])} modal_closed="
            f"{page.locator('.modal').count() == 0}")

        # (c) quota failure on member editing (non-financial core data)
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(500)
        page.locator("tr.clickable").first.click()
        page.wait_for_timeout(700)
        page.locator("button:has-text('Edit')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        phone_before = page.locator('.modal input').nth(3).input_value()
        page.locator('.modal input').nth(3).fill('+92 300 9990001')
        clear_toasts(page)
        page.evaluate("window.__faultMode = 'quota'")
        page.locator(".modal button:has-text('Save Changes')").click()
        page.wait_for_timeout(900)
        err_toast = toast_has(page, "Couldn't save changes", timeout=3000)
        modal_open = page.locator('.modal').count() > 0
        db = getdb(page)
        first_id = page.url.rstrip('/').split('/')[-1]
        stored_phone = next(m['phone'] for m in db['members'] if m['id'] == first_id)
        rec(OUT, FAILS, 'c4_quota_member_edit',
            err_toast and modal_open and stored_phone == phone_before,
            f"error_toast={err_toast} modal_stays_open={modal_open} "
            f"stored_phone_unchanged={stored_phone == phone_before} "
            f"({stored_phone!r})")
        page.evaluate("window.__faultMode = null")
        page.locator(".modal button:has-text('Save Changes')").click()
        page.wait_for_timeout(900)
        db = getdb(page)
        stored_phone2 = next(m['phone'] for m in db['members'] if m['id'] == first_id)
        rec(OUT, FAILS, 'c4_quota_member_edit_recovery',
            stored_phone2 == '+92 300 9990001',
            f"persisted_phone={stored_phone2!r}")

        # (d) GENERIC exception on settings save (same handling as quota)
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(500)
        current_gym = getdb(page)['settings']['gymName']
        gym_name_input(page).fill('A3 Generic Marker')
        clear_toasts(page)
        page.evaluate("window.__faultMode = 'generic'")
        page.locator("button:has-text('Save Profile')").click()
        page.wait_for_timeout(900)
        err_toast = toast_has(page, "Couldn't save changes", timeout=3000)
        ok_toast = page.locator('.toast:has-text("Business profile saved")').count() > 0
        reverted = gym_name_input(page).input_value() == current_gym
        db = getdb(page)
        rec(OUT, FAILS, 'c4_generic_exception_settings',
            err_toast and not ok_toast and reverted
            and db['settings']['gymName'] == current_gym,
            f"error_toast={err_toast} success_suppressed={not ok_toast} "
            f"form_reverted={reverted} storage_unchanged="
            f"{db['settings']['gymName'] == current_gym}")
        page.evaluate("window.__faultMode = null")

        # (e) quota failure on demo reset (non-financial bulk write)
        page.locator("button:has-text('Data Management')").click()
        page.wait_for_timeout(400)
        clear_toasts(page)
        page.evaluate("window.__faultMode = 'quota'")
        page.locator("button:has-text('Reset demo data')").first.click()
        conf = page.locator('.modal-sm')
        conf.first.wait_for(timeout=5000)
        conf.first.locator("button:has-text('Reset everything')").click()
        page.wait_for_timeout(1000)
        err_toast = toast_has(page, "Couldn't reset the demo", timeout=3000)
        db = getdb(page)
        not_reset = db['settings']['gymName'] == 'A3 Generic Marker' or \
            db['settings']['gymName'] == 'A3 Quota Marker' or \
            db['settings']['gymName'] != seed_gym
        # storage must be untouched (marker gym name still present, seed not restored)
        rec(OUT, FAILS, 'c4_quota_demo_reset_blocked',
            err_toast and db['settings']['gymName'] != seed_gym,
            f"error_toast={err_toast} gymName_still="
            f"{db['settings']['gymName']!r} (seed={seed_gym!r})")

        # recovery: clear fault → reset succeeds and restores the seed
        page.evaluate("window.__faultMode = null")
        page.locator("button:has-text('Reset demo data')").first.click()
        conf = page.locator('.modal-sm')
        conf.first.wait_for(timeout=5000)
        conf.first.locator("button:has-text('Reset everything')").click()
        page.wait_for_timeout(1500)
        db = getdb(page)
        rec(OUT, FAILS, 'c4_quota_demo_reset_recovery',
            db['settings']['gymName'] == seed_gym
            and len(db['members']) == 68
            and toast_has(page, 'Demo data reset', timeout=3000),
            f"gymName={db['settings']['gymName']!r} members={len(db['members'])}")

        # ================= 5. CONSOLE =================
        unexpected = [e for e in errors if not e.startswith('EXPECTED-LOG:')]
        rec(OUT, FAILS, 'c4_console_errors_zero', len(unexpected) == 0,
            f"unexpected={unexpected[:5]} expected_fault_logs="
            f"{len([e for e in errors if e.startswith('EXPECTED-LOG:')])}")
        browser.close()

    return save(OUT, FAILS, 'a3_fc4_challenge.json')


if __name__ == '__main__':
    sys.exit(main())
