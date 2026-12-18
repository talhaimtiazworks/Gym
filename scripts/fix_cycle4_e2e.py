"""Fix Cycle 4 E2E — F-A2-002…006 (final demo hardening) + regressions.

Coverage (34 checks):
  FIX1 F-A2-002  Plans nav ⇔ route guard for all five roles (direct URL, refresh,
                  normal access-denied, authorized actions preserved)
  FIX2 F-A2-003  cancelClass flips booked+waitlist, preserves attended/no-show and
                  attendance history, capacity frees, refresh keeps state, counts stable
  FIX3 F-A2-004  portal member selection persisted per tab session (refresh restores,
                  navigation keeps identity, ?as= works, invalid id → login fallback,
                  exit clears, member switch works, URL cannot switch members,
                  stale id cleared safely)
  FIX4 F-A2-005  configured Settings time zone authoritative (change+persist, invalid
                  zone fallback, browser tz ≠ configured tz with crafted midnight-UTC
                  boundary attendance, Overview + Attendance surfaces agree with the
                  business-zone computation; unit tz tests run in the vitest battery)
  FIX5 F-A2-006  write-then-commit pipeline (normal write, QuotaExceededError in
                  Settings/Payment/Member flows, generic exception, recovery, export
                  available, console error logged, persisted state verified in storage)
  cross           deterministic seed (two fresh seeds → identical ids), console clean

Controlled fault injection only: Storage.prototype.setItem is patched per-test and
restored — real storage is never filled.
"""
import sys, json, datetime, zoneinfo

sys.path.insert(0, 'scripts')
from fix_cycle2_e2e import BASE            # noqa: E402
from fix_cycle1_e2e import field, modal    # noqa: E402  (shared selectors)

from playwright.sync_api import sync_playwright  # noqa: E402

OUT = []
FAILS = []

KHI = zoneinfo.ZoneInfo('Asia/Karachi')


def rec(name, ok, evidence=''):
    OUT.append({'name': name, 'status': 'PASS' if ok else 'FAIL', 'evidence': str(evidence)})
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: {evidence}", flush=True)
    if not ok:
        FAILS.append(name)


def getdb(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('twfm.db'))")


def setdb(page, js_body):
    """Apply a JS mutation body to the persisted db (controlled fixture craft)."""
    page.evaluate(
        """(body) => {
            const db = JSON.parse(localStorage.getItem('twfm.db'));
            new Function('db', body)(db);
            localStorage.setItem('twfm.db', JSON.stringify(db));
        }""",
        js_body,
    )


def kpi(page, label):
    el = page.locator(f'.kpi:has(.kpi-label:text-is("{label}")) .kpi-value')
    return el.first.inner_text() if el.count() else None


def switch_role(page, label):
    page.locator('.role-pill').click()
    page.wait_for_timeout(250)
    page.locator('.dropdown-menu .dropdown-item').filter(
        has=page.locator(f'div:text-is("{label}")')).first.click()
    page.wait_for_timeout(600)


def role_of(page):
    return page.evaluate("sessionStorage.getItem('twfm.role')")


def member_key(page):
    return page.evaluate("sessionStorage.getItem('twfm.portalMember')")


def biz_date_of(iso):
    dt = datetime.datetime.fromisoformat(str(iso).replace('Z', '+00:00'))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(KHI).date().isoformat()


QUOTA_PATCH = """() => {
    window.__origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v) {
        if (k === 'twfm.db') {
            const e = new Error('QuotaExceededError: simulate full storage');
            e.name = 'QuotaExceededError';
            throw e;
        }
        return window.__origSetItem.call(this, k, v);
    };
}"""

GENERIC_PATCH = """() => {
    window.__origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v) {
        if (k === 'twfm.db') throw new Error('Simulated generic storage failure');
        return window.__origSetItem.call(this, k, v);
    };
}"""

UNPATCH = """() => {
    if (window.__origSetItem) {
        Storage.prototype.setItem = window.__origSetItem;
        delete window.__origSetItem;
    }
}"""


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()

        # ================= main context (browser tz = sandbox UTC) =================
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        page.goto(BASE + '/', wait_until='networkidle')
        page.evaluate("localStorage.clear(); sessionStorage.clear()")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(900)
        db0 = getdb(page)
        members = db0['members']
        access = [m for m in members if m.get('portalAccess')]
        m1, m2, m3 = access[0], access[1], access[2]
        trainer = db0['trainers'][0]['id']
        today_khi = datetime.datetime.now(KHI).date().isoformat()
        orig_gym = db0['settings']['gymName']
        orig_tz = db0['settings'].get('timeZone', 'Asia/Karachi')

        # ================= FIX1 — F-A2-002 Plans route =================
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(600)
        nav_owner = page.locator('.sidebar .nav-item', has_text='Membership Plans').count() > 0
        create_owner = page.get_by_role('button', name='Create Plan').count() > 0
        # missing twfm.role after sessionStorage.clear() = the app's default Owner
        role_owner = role_of(page) in (None, 'owner')
        rec('f4_plans_owner_nav_route',
            role_owner and nav_owner and create_owner and '/plans' in page.url,
            f"role={role_of(page)!r} (None=owner default), nav={nav_owner}, "
            f"create button={create_owner}, url={page.url}")

        switch_role(page, 'Manager')
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        nav_mgr = page.locator('.sidebar .nav-item', has_text='Membership Plans').count() > 0
        create_mgr = page.get_by_role('button', name='Create Plan').count() > 0
        rec('f4_plans_manager_allowed',
            nav_mgr and create_mgr and '/plans' in page.url and role_of(page) == 'manager',
            f"nav={nav_mgr}, create button={create_mgr}, role={role_of(page)}")

        switch_role(page, 'Receptionist')
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        body_r = page.locator('body').inner_text()
        nav_rec = page.locator('.sidebar .nav-item', has_text='Membership Plans').count() > 0
        denied_rec = 'Access restricted for the Receptionist role' in body_r
        no_create_rec = page.get_by_role('button', name='Create Plan').count() == 0
        rec('f4_plans_receptionist_denied',
            (not nav_rec) and denied_rec and no_create_rec,
            f"nav hidden={not nav_rec}, denied view={denied_rec}, no create button={no_create_rec}")
        # refresh keeps the denial (route guard, not client-side one-shot)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        still_denied = 'Access restricted for the Receptionist role' in page.locator('body').inner_text()
        back = page.locator('button', has_text='Back to Overview')
        back_ok = False
        if back.count():
            back.first.click()
            page.wait_for_timeout(500)
            back_ok = '/overview' in page.url
        rec('f4_plans_refresh_denied_stays',
            still_denied and back_ok, f"denied after refresh={still_denied}, back nav works={back_ok}")

        switch_role(page, 'Trainer')
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        body_t = page.locator('body').inner_text()
        nav_tr = page.locator('.sidebar .nav-item', has_text='Membership Plans').count() > 0
        denied_tr = 'Access restricted for the Trainer role' in body_t
        rec('f4_plans_trainer_denied',
            (not nav_tr) and denied_tr,
            f"nav hidden={not nav_tr}, denied view={denied_tr}")

        switch_role(page, 'Member')
        page.wait_for_timeout(700)
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(600)
        rec('f4_plans_member_redirect',
            '/portal' in page.url and role_of(page) == 'member',
            f"url={page.url} (member never reaches /plans)")
        # back to owner for the rest of the suite
        page.locator('[title="Exit portal (demo)"]').first.click()
        page.wait_for_timeout(700)
        rec('f4_back_to_owner_setup', role_of(page) == 'owner' and '/overview' in page.url,
            f"role={role_of(page)}, url={page.url}")

        # ================= FIX2 — F-A2-003 cancelClass =================
        # fixture: class with booked+waitlist+attended+no-show, plus an empty class
        c1_bok = [
            {'id': 'bkg-f4-1', 'sessionId': 'cls-f4-1', 'memberId': m1['id'], 'status': 'booked', 'bookedAt': '2026-01-01T10:00:00.000Z'},
            {'id': 'bkg-f4-2', 'sessionId': 'cls-f4-1', 'memberId': m2['id'], 'status': 'booked', 'bookedAt': '2026-01-01T10:00:00.000Z'},
            {'id': 'bkg-f4-3', 'sessionId': 'cls-f4-1', 'memberId': m3['id'], 'status': 'waitlist', 'bookedAt': '2026-01-01T10:00:00.000Z'},
            {'id': 'bkg-f4-4', 'sessionId': 'cls-f4-1', 'memberId': access[3]['id'], 'status': 'waitlist', 'bookedAt': '2026-01-01T10:00:00.000Z'},
            {'id': 'bkg-f4-5', 'sessionId': 'cls-f4-1', 'memberId': m1['id'], 'status': 'attended', 'bookedAt': '2026-01-01T10:00:00.000Z'},
            {'id': 'bkg-f4-6', 'sessionId': 'cls-f4-1', 'memberId': m2['id'], 'status': 'no-show', 'bookedAt': '2026-01-01T10:00:00.000Z'},
        ]
        setdb(page, (
            "db.classSessions.push("
            "{id:'cls-f4-1',name:'FC4 Cancel Target',category:'HIIT',trainerId:%r,date:%r,"
            "start:'18:00',durationMin:60,capacity:10,description:'',status:'scheduled',"
            "archived:false,createdAt:'2026-01-01T10:00:00.000Z'});"
            "db.classSessions.push("
            "{id:'cls-f4-2',name:'FC4 Empty Cancel',category:'Yoga',trainerId:%r,date:%r,"
            "start:'19:00',durationMin:45,capacity:12,description:'',status:'scheduled',"
            "archived:false,createdAt:'2026-01-01T10:00:00.000Z'});"
            "db.bookings.push(...%r);"
            "db.attendance.push({id:'att-f4-1',memberId:%r,checkInAt:%r,checkOutAt:null,"
            "durationMin:null,method:'qr'});"
        ) % (trainer, today_khi, trainer, today_khi, c1_bok, m1['id'],
             datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')))
        att_before = len(getdb(page)['attendance'])
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(700)
        week_count_before = page.locator('.cal-day').count()
        page.get_by_text('FC4 Cancel Target').first.click()
        page.wait_for_timeout(500)
        detail_open = 'Cancel class' in page.locator('.modal').last.inner_text()
        page.locator('.modal').last.get_by_role('button', name='Cancel class').click()
        page.wait_for_timeout(400)
        confirm = page.locator('.modal-overlay').last
        confirm_txt = confirm.inner_text() if confirm.count() else ''
        confirm.get_by_role('button', name='Cancel class').click()
        page.wait_for_timeout(700)
        d = getdb(page)
        c1 = next(c for c in d['classSessions'] if c['id'] == 'cls-f4-1')
        b1 = [x for x in d['bookings'] if x['sessionId'] == 'cls-f4-1']
        status_counts = {s: sum(1 for x in b1 if x['status'] == s) for s in
                         ('booked', 'waitlist', 'cancelled', 'attended', 'no-show')}
        rec('f4_cancel_booked_waitlist_mix',
            detail_open and 'waitlisted' in confirm_txt and c1['status'] == 'cancelled'
            and status_counts['booked'] == 0 and status_counts['waitlist'] == 0
            and status_counts['cancelled'] == 4 and status_counts['attended'] == 1
            and status_counts['no-show'] == 1,
            f"detail={detail_open}, confirm copy mentions waitlist={'waitlisted' in confirm_txt}, "
            f"class={c1['status']}, bookings={status_counts}")

        # empty class cancels too
        page.get_by_text('FC4 Empty Cancel').first.click()
        page.wait_for_timeout(400)
        page.locator('.modal').last.get_by_role('button', name='Cancel class').click()
        page.wait_for_timeout(350)
        page.locator('.modal-overlay').last.get_by_role('button', name='Cancel class').click()
        page.wait_for_timeout(600)
        d = getdb(page)
        c2 = next(c for c in d['classSessions'] if c['id'] == 'cls-f4-2')
        rec('f4_cancel_no_bookings', c2['status'] == 'cancelled',
            f"empty class status={c2['status']}")

        # attendance history preserved exactly (no silent deletion)
        d = getdb(page)
        att_after = len(d['attendance'])
        att_ids_ok = any(a['id'] == 'att-f4-1' for a in d['attendance'])
        c1b = [x for x in d['bookings'] if x['sessionId'] == 'cls-f4-1']
        hist_ok = any(x['status'] == 'attended' for x in c1b) and any(x['status'] == 'no-show' for x in c1b)
        rec('f4_cancel_history_preserved',
            att_after == att_before and att_ids_ok and hist_ok,
            f"attendance {att_before}→{att_after}, crafted row kept={att_ids_ok}, "
            f"attended/no-show rows kept={hist_ok}")

        # refresh → state persists, no active booking implies the class still runs
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        d = getdb(page)
        cancelled_classes = {c['id'] for c in d['classSessions'] if c['status'] == 'cancelled'}
        stale = [x for x in d['bookings']
                 if x['sessionId'] in cancelled_classes and x['status'] in ('booked', 'waitlist')]
        on_schedule = page.get_by_text('FC4 Cancel Target').count() > 0
        rec('f4_cancel_refresh_no_stale',
            not stale and on_schedule,
            f"stale active bookings on cancelled classes={len(stale)}, "
            f"cancelled class still on schedule (not deleted)={on_schedule}")

        # report/class counts unaffected: attendance count identical, week grid intact
        week_count_after = page.locator('.cal-day').count()
        rec('f4_cancel_counts_unchanged',
            week_count_after == week_count_before and len(d['attendance']) == att_before,
            f"week grid days {week_count_before}→{week_count_after}, "
            f"attendance rows {att_before}→{len(d['attendance'])}")

        # ================= FIX3 — F-A2-004 portal selection =================
        switch_role(page, 'Member')
        page.wait_for_timeout(700)
        body1 = page.locator('body').inner_text()
        stored1 = member_key(page)
        rec('f4_portal_member_persists_refresh',
            '/portal' in page.url and role_of(page) == 'member'
            and stored1 == m1['id'] and m1['firstName'] in body1,
            f"auto-selected={stored1}, name on home={m1['firstName'] in body1}")

        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        body2 = page.locator('body').inner_text()
        rec('f4_portal_refresh_restores_identity',
            role_of(page) == 'member' and member_key(page) == m1['id']
            and m1['firstName'] in body2 and 'Back to admin dashboard' not in body2,
            f"after refresh role={role_of(page)}, key={member_key(page)}, "
            f"still member home={m1['firstName'] in body2}")

        # portal navigation then refresh keeps identity
        page.locator('.portal-nav').get_by_text('Payments').click()
        page.wait_for_timeout(400)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(600)
        body3 = page.locator('body').inner_text()
        rec('f4_portal_navigation_keeps_identity',
            role_of(page) == 'member' and member_key(page) == m1['id'] and m1['firstName'] in body3,
            f"key={member_key(page)}, name visible={m1['firstName'] in body3}")

        # exit clears the stored selection and restores Owner
        page.locator('[title="Exit portal (demo)"]').first.click()
        page.wait_for_timeout(700)
        rec('f4_portal_exit_clears_selection',
            role_of(page) == 'owner' and member_key(page) is None and '/overview' in page.url,
            f"role={role_of(page)}, key after exit={member_key(page)!r}, url={page.url}")

        # valid deep link selects when nothing is selected
        page.goto(BASE + f"/portal?as={m2['id']}", wait_until='networkidle')
        page.wait_for_timeout(700)
        body4 = page.locator('body').inner_text()
        rec('f4_portal_deep_link_selects',
            role_of(page) == 'member' and member_key(page) == m2['id']
            and m2['firstName'] in body4 and 'as=' not in page.url,
            f"role={role_of(page)}, key={member_key(page)}, name={m2['firstName'] in body4}, "
            f"param stripped={'as=' not in page.url}")

        # URL manipulation can NOT switch the selected member
        page.goto(BASE + f"/portal?as={m3['id']}", wait_until='networkidle')
        page.wait_for_timeout(600)
        body5 = page.locator('body').inner_text()
        switch_blocked = member_key(page) == m2['id'] and m3['firstName'] not in body5 \
            and m2['firstName'] in body5
        page.goto(BASE + '/portal?as=not-a-real-member', wait_until='networkidle')
        page.wait_for_timeout(600)
        body6 = page.locator('body').inner_text()
        invalid_blocked = member_key(page) == m2['id'] and m2['firstName'] in body6 \
            and 'as=' not in page.url
        rec('f4_portal_url_cannot_switch_member',
            switch_blocked and invalid_blocked,
            f"valid-other id ignored={switch_blocked}, invalid id ignored={invalid_blocked}")

        # invalid deep link with NO selection → safe login fallback
        page.locator('[title="Exit portal (demo)"]').first.click()
        page.wait_for_timeout(600)
        page.goto(BASE + '/portal?as=ghost-member-404', wait_until='networkidle')
        page.wait_for_timeout(600)
        body7 = page.locator('body').inner_text()
        rec('f4_portal_deep_link_invalid_login',
            'Back to admin dashboard' in body7 and member_key(page) is None
            and 'as=' not in page.url,
            f"login fallback={'Back to admin dashboard' in body7}, key={member_key(page)!r}, "
            f"param stripped={'as=' not in page.url}")

        # switching member works from the login screen — capture WHO we clicked
        picked_txt = page.locator('.member-result').nth(1).inner_text()
        picked_name = picked_txt.strip().split('\n')[0].split()[0]
        page.locator('.member-result').nth(1).click()
        page.wait_for_timeout(700)
        body8 = page.locator('body').inner_text()
        key8 = member_key(page)
        rec('f4_portal_switch_member',
            role_of(page) == 'member' and key8 is not None
            and picked_name in body8 and 'Back to admin dashboard' not in body8,
            f"switched key={key8}, picked={picked_name!r}, "
            f"showing picked member={picked_name in body8}")

        # stale/invalid stored id is cleared safely → login
        page.evaluate("sessionStorage.setItem('twfm.portalMember', 'mem-ghost-404')")
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(600)
        body9 = page.locator('body').inner_text()
        rec('f4_portal_stale_id_safe',
            'Back to admin dashboard' in body9 and member_key(page) is None,
            f"stale id dropped → login={'Back to admin dashboard' in body9}, "
            f"key cleared={member_key(page)!r}")

        # return to owner
        page.locator('button', has_text='Back to admin dashboard').first.click()
        page.wait_for_timeout(600)

        # ================= FIX4 — F-A2-005 time zone =================
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(700)
        tz_select = page.locator(".field:has(label:text-is('Time zone')) select")
        tz_default = tz_select.input_value()
        tz_select.select_option('America/New_York')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(600)
        saved_tz = 'Business profile saved' in page.locator('body').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(600)
        tz_persisted = page.locator(".field:has(label:text-is('Time zone')) select").input_value()
        rec('f4_tz_settings_change_persist',
            tz_default == orig_tz and saved_tz and tz_persisted == 'America/New_York',
            f"default={tz_default}, save toast={saved_tz}, persisted after reload={tz_persisted}")

        # invalid stored zone → safe fallback, app boots, no console errors
        n_err_before = len(errors)
        setdb(page, "db.settings.timeZone = 'Invalid/Zone';")
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(800)
        boot_ok = kpi(page, 'Total Members') is not None
        tz_errs = [e for e in errors[n_err_before:] if 'Failed to write storage' not in e]
        rec('f4_tz_invalid_setting_fallback',
            boot_ok and not tz_errs,
            f"app booted with invalid zone={boot_ok}, new console errors={tz_errs}")
        setdb(page, "db.settings.timeZone = %r;" % orig_tz)

        # browser tz (America/New_York) ≠ configured tz (Asia/Karachi) with a
        # crafted midnight-UTC boundary attendance record
        ctx_ny = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='America/New_York')
        pny = ctx_ny.new_page()
        ny_errors = []
        pny.on('console', lambda m: ny_errors.append(m.text) if m.type == 'error' else None)
        pny.goto(BASE + '/', wait_until='networkidle')
        pny.evaluate("localStorage.clear(); sessionStorage.clear()")
        pny.goto(BASE + '/', wait_until='networkidle')
        pny.wait_for_timeout(900)
        # 00:30 Karachi today = 19:30 UTC yesterday → UTC date ≠ business date, always
        boundary_instant = datetime.datetime.combine(
            datetime.date.fromisoformat(today_khi), datetime.time(0, 30),
            tzinfo=KHI).astimezone(datetime.timezone.utc)
        boundary_iso = boundary_instant.strftime('%Y-%m-%dT%H:%M:%S.000Z')
        dny = getdb(pny)
        setdb(pny, (
            "db.attendance.push({id:'att-f4-boundary',memberId:%r,checkInAt:%r,"
            "checkOutAt:null,durationMin:null,method:'qr'});"
        ) % (dny['members'][0]['id'], boundary_iso))
        pny.goto(BASE + '/', wait_until='networkidle')
        pny.wait_for_timeout(800)
        dny = getdb(pny)
        expected_khi = sum(1 for a in dny['attendance'] if biz_date_of(a['checkInAt']) == today_khi)
        expected_utc_slice = sum(1 for a in dny['attendance'] if a['checkInAt'][:10] == today_khi)
        ui_att = kpi(pny, "Today's Attendance")
        ui_int = int(str(ui_att).replace(',', '')) if ui_att else -1
        discriminated = (expected_khi == expected_utc_slice) or (ui_int != expected_utc_slice)
        rec('f4_tz_configured_beats_browser',
            ui_int == expected_khi and discriminated,
            f"browser=America/New_York configured=Asia/Karachi; UI={ui_int}, "
            f"business-zone expected={expected_khi}, UTC-slice count={expected_utc_slice}, "
            f"discriminated from UTC bucketing={discriminated}, boundary={boundary_iso}")
        pny.goto(BASE + '/attendance', wait_until='networkidle')
        pny.wait_for_timeout(600)
        pny.locator('button.tab', has_text='Analytics').first.click()
        pny.wait_for_timeout(500)
        ui_today = kpi(pny, 'Today')
        ui_today_int = int(str(ui_today).replace(',', '')) if ui_today else -1
        rec('f4_tz_attendance_surface',
            ui_today_int == expected_khi,
            f"Attendance 'Today' KPI={ui_today_int}, business-zone expected={expected_khi}")
        rec('f4_tz_ny_context_console_clean', len(ny_errors) == 0, f"errors={ny_errors}")
        ctx_ny.close()

        # restore configured zone + save path (Settings select back to Karachi)
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(600)
        tz_select = page.locator(".field:has(label:text-is('Time zone')) select")
        tz_select.select_option('Asia/Karachi')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(600)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        tz_back = page.locator(".field:has(label:text-is('Time zone')) select").input_value()
        rec('f4_tz_restored_default', tz_back == 'Asia/Karachi',
            f"time zone after restore={tz_back}")

        # ================= FIX5 — F-A2-006 quota visibility =================
        # normal write succeeds end-to-end
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(600)
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        gym_field.fill('FC4 Save OK')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(600)
        ok_toast = 'Business profile saved' in page.locator('body').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        persisted_ok = getdb(page)['settings']['gymName'] == 'FC4 Save OK'
        rec('f4_write_success_normal', ok_toast and persisted_ok,
            f"success toast={ok_toast}, persisted={persisted_ok}")

        # QuotaExceededError — Settings update
        base_gym = getdb(page)['settings']['gymName']
        page.evaluate(QUOTA_PATCH)
        n_err_before = len(errors)
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        gym_field.fill('FC4 Quota Gym')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(700)
        body_q = page.locator('body').inner_text()
        ui_reverted = gym_field.input_value()
        db_unchanged = getdb(page)['settings']['gymName'] == base_gym
        page.evaluate(UNPATCH)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(600)
        persisted_prev = getdb(page)['settings']['gymName'] == base_gym
        q_err = "Couldn't save changes" in body_q
        q_nosucc = 'Business profile saved' not in body_q
        rec('f4_quota_settings_rejected',
            q_err and q_nosucc and ui_reverted == base_gym and db_unchanged and persisted_prev,
            f"error toast={q_err}, success suppressed={q_nosucc}, ui={ui_reverted!r}, "
            f"storage unchanged={db_unchanged}, after refresh still previous={persisted_prev}")

        # QuotaExceededError — payment recording
        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(600)
        pay_before = len(getdb(page)['payments'])
        page.evaluate(QUOTA_PATCH)  # patch AFTER navigation (goto would reset it)
        page.get_by_role('button', name='Record Payment').first.click()
        page.wait_for_timeout(400)
        field(page, 'Member').locator('select').select_option(value=m1['id'])
        page.wait_for_timeout(250)
        field(page, 'Amount').locator('input').fill('42')
        modal(page).get_by_role('button', name='Record Payment').click()
        page.wait_for_timeout(800)
        body_p = page.locator('body').inner_text()
        modal_still = modal(page).count() > 0
        pay_after = len(getdb(page)['payments'])
        page.evaluate(UNPATCH)
        p_err = "Couldn't save changes" in body_p
        p_nosucc = 'Payment recorded' not in body_p
        rec('f4_quota_payment_rejected',
            p_err and p_nosucc and modal_still and pay_after == pay_before,
            f"error toast={p_err}, success suppressed={p_nosucc}, modal open={modal_still}, "
            f"payments {pay_before}→{pay_after}")
        if modal(page).count():
            modal(page).get_by_role('button', name='Cancel').click()
            page.wait_for_timeout(300)

        # QuotaExceededError — member editing
        target_member = getdb(page)['members'][0]
        first_before = target_member['firstName']
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.evaluate(QUOTA_PATCH)  # patch AFTER navigation
        page.locator('input[placeholder*="Search name"]').fill(target_member['memberId'])
        page.wait_for_timeout(400)
        row = page.locator('tbody tr').first
        row.hover()
        row.locator('button[title="Edit member"]').click()
        page.wait_for_timeout(400)
        field(page, 'First name').locator('input').fill('FC4Quota')
        modal(page).get_by_role('button', name='Save Changes').click()
        page.wait_for_timeout(800)
        body_m = page.locator('body').inner_text()
        modal_open = modal(page).count() > 0
        name_still = getdb(page)['members'][0]['firstName'] == first_before
        page.evaluate(UNPATCH)
        m_err = "Couldn't save changes" in body_m
        m_nosucc = 'Member updated' not in body_m
        rec('f4_quota_member_rejected',
            m_err and m_nosucc and modal_open and name_still,
            f"error toast={m_err}, success suppressed={m_nosucc}, modal open={modal_open}, "
            f"stored firstName unchanged={name_still}")
        if modal(page).count():
            modal(page).get_by_role('button', name='Cancel').click()
            page.wait_for_timeout(300)

        # generic storage exception handled the same way
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.evaluate(GENERIC_PATCH)  # patch AFTER navigation
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        gym_field.fill('FC4 Generic Fail')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(700)
        body_g = page.locator('body').inner_text()
        generic_unchanged = getdb(page)['settings']['gymName'] == base_gym
        page.evaluate(UNPATCH)
        g_err = "Couldn't save changes" in body_g
        g_nosucc = 'Business profile saved' not in body_g
        rec('f4_generic_error_rejected',
            g_err and g_nosucc and generic_unchanged,
            f"error toast={g_err}, success suppressed={g_nosucc}, storage unchanged={generic_unchanged}")

        # recovery: storage works again → write succeeds and persists
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(500)
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        gym_field.fill('FC4 Recovered Gym')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(600)
        rec_toast = 'Business profile saved' in page.locator('body').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        rec_persisted = getdb(page)['settings']['gymName'] == 'FC4 Recovered Gym'
        rec('f4_write_recovery_after_unpatch', rec_toast and rec_persisted,
            f"success toast after recovery={rec_toast}, persisted={rec_persisted}")

        # export remains available after a failed write
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(500)
        page.evaluate(QUOTA_PATCH)
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        gym_field.fill('Export Probe')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(500)
        page.evaluate(UNPATCH)
        # export lives on Settings → Data Management tab
        page.locator('button', has_text='Data Management').first.click()
        page.wait_for_timeout(400)
        export_btn = page.locator('button', has_text='Export backup (.json)')
        export_visible = export_btn.count() > 0
        download_ok = False
        if export_visible:
            try:
                with page.expect_download(timeout=5000) as dl:
                    export_btn.first.click()
                download_ok = dl.value.suggested_filename.endswith('.json')
            except Exception as e:  # noqa: BLE001
                download_ok = False
        rec('f4_export_available_after_failure', export_visible and download_ok,
            f"export button visible={export_visible}, download started={download_ok}")

        # quota errors are logged (not swallowed) to the console
        quota_logged = any('Failed to write storage' in e for e in errors)
        rec('f4_quota_console_error_logged', quota_logged,
            f"console has write-failure log={quota_logged}")

        # ================= cross-cutting =================
        # deterministic seed: two fresh seeds produce identical ids
        page.evaluate("localStorage.clear()")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(800)
        s1 = getdb(page)
        page.evaluate("localStorage.clear()")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(800)
        s2 = getdb(page)
        det = ([m['id'] for m in s1['members']] == [m['id'] for m in s2['members']]
               and [p['id'] for p in s1['plans']] == [p['id'] for p in s2['plans']]
               and [pay['id'] for pay in s1['payments']] == [pay['id'] for pay in s2['payments']]
               and len(s1['members']) == len(s2['members']) == 68)
        rec('f4_seed_deterministic_reload', det,
            f"members={len(s1['members'])}/{len(s2['members'])}, "
            f"ids identical across fresh seeds={det}")

        # console clean (injected quota logs excluded — they are EXPECTED evidence)
        real_errors = [e for e in errors if 'Failed to write storage' not in e]
        rec('f4_console_errors_zero', len(real_errors) == 0, f"errors={real_errors}")

        # restore original gym name for a pristine demo end state
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(500)
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        if gym_field.input_value() != orig_gym:
            gym_field.fill(orig_gym)
            page.locator('button', has_text='Save Profile').click()
            page.wait_for_timeout(500)

        b.close()

        failed = [o for o in OUT if o['status'] == 'FAIL']
        print(f"\n==== {len(OUT) - len(failed)}/{len(OUT)} checks passed ====", flush=True)
        if FAILS:
            print('FAILED: ' + ', '.join(FAILS), flush=True)
        with open('scripts/fix_cycle4_e2e_result.json', 'w') as f:
            json.dump({'checks': OUT, 'failures': FAILS}, f, indent=2)
        return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main())
