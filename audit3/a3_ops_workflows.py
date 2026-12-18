"""QA Audit 3 — Suite B: operations workflows (classes, trainers, PT, equipment,
expenses, reports, five demo roles, member portal). Audit-only, fresh context.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (BASE, rec, save, shot, getdb, setdb, biz_today, add_days,
                    month_start, access_state, console_guard)

from playwright.sync_api import sync_playwright

OUT: dict = {}
FAILS: list = []


def click_confirm(page, label):
    # confirm dialogs are .modal-sm; page modals can still be open underneath
    sm = page.locator('.modal-sm')
    scope = sm if sm.count() else page.locator('.modal')
    scope.last.locator(f"button:has-text('{label}')").click()


def toast_has(page, text, timeout=5000):
    try:
        page.locator(f".toast:has-text('{text}')").first.wait_for(timeout=timeout)
        return True
    except Exception:
        return False


def switch_role(page, idx, label):
    page.locator('.role-pill').click()
    page.wait_for_timeout(250)
    page.locator('.dropdown-item').nth(idx).click()
    page.wait_for_timeout(700)


def main():
    errors: list = []
    today = biz_today()

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1280, 'height': 860},
                                  timezone_id='Asia/Karachi')
        page = ctx.new_page()
        console_guard(page, errors)
        page.goto(BASE, wait_until='networkidle')
        page.wait_for_timeout(900)
        db0 = getdb(page)

        # ============ CLASSES ============
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(600)

        # create a capacity-1 class (deterministic waitlist conditions)
        page.locator("button:has-text('Create Class')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        cname = 'A3 Capacity One'
        page.locator(".modal input[placeholder*='Functional HIIT']").fill(cname)
        sels = page.locator(".modal select")
        sels.nth(1).select_option(index=1)  # instructor (after category)
        page.locator(".modal input[type='date']").fill(add_days(today, 2))
        page.locator(".modal input[type='time']").fill('10:00')
        page.locator(".modal input[type='number']").fill('1')
        page.locator(".modal button.chip:has-text('Once')").click()
        page.locator(".modal button:has-text('Schedule Class')").click()
        page.wait_for_timeout(1000)
        db1 = getdb(page)
        cls_a = next((c for c in db1['classSessions'] if c['name'] == cname), None)
        rec(OUT, FAILS, 'ops_class_create',
            cls_a is not None and cls_a['capacity'] == 1
            and cls_a['date'] == add_days(today, 2),
            f"created={cls_a is not None} cap={cls_a['capacity'] if cls_a else None} "
            f"date={cls_a['date'] if cls_a else None}")

        # eligible members: active/expiring, not expired (booking list blocks expired)
        active = [m for m in db1['members']
                  if access_state(next((s for s in db1['subscriptions']
                                        if s['id'] == m.get('currentSubscriptionId')), None) or {},
                                  today) in ('active', 'expiring')]
        memA, memB, memC = active[0], active[1], active[2]

        def open_detail(name=cname):
            page.goto(BASE + '/classes', wait_until='networkidle')
            page.wait_for_timeout(500)
            # default view = calendar; click the event chip (opens the detail modal)
            page.locator(f".cal-event:has-text('{name}')").first.click()
            page.locator(".modal").wait_for(timeout=5000)

        def close_add_modal():
            done = page.locator(".modal button:has-text('Done')")
            if done.count():
                done.first.click()
                page.wait_for_timeout(300)

        def book_member(m):
            if page.locator(".modal input[placeholder*='Search member']").count() == 0:
                page.locator(".modal button:has-text('Book member')").click()
                page.wait_for_timeout(300)
            page.locator(".modal input[placeholder*='Search member']").fill(m['memberId'])
            page.wait_for_timeout(400)
            page.locator(".modal .member-result").first.click()
            page.wait_for_timeout(500)

        open_detail()
        book_member(memA)   # capacity 1 → booked
        book_member(memB)   # full → waitlist
        book_member(memC)   # full → waitlist
        db2 = getdb(page)
        st = {m['memberId']: next((b['status'] for b in db2['bookings']
                                   if b['sessionId'] == cls_a['id'] and b['memberId'] == m['id']
                                   and b['status'] != 'cancelled'), None)
              for m in (memA, memB, memC)}
        rec(OUT, FAILS, 'ops_booking_and_waitlist',
            st[memA['memberId']] == 'booked' and st[memB['memberId']] == 'waitlist'
            and st[memC['memberId']] == 'waitlist',
            f"statuses={st}")

        # close the booking picker — roster + cancel live in the detail modal
        close_add_modal()

        # mark A attended (history), then cancel the class
        rowA = page.locator(f".list-item:has-text('{memA['memberId']}')")
        rowA.locator("button[title='Mark attended']").click()
        page.wait_for_timeout(600)
        db2b = getdb(page)
        a_status = next(b['status'] for b in db2b['bookings']
                        if b['sessionId'] == cls_a['id'] and b['memberId'] == memA['id'])
        rows_before = len([b for b in db2b['bookings'] if b['sessionId'] == cls_a['id']])

        # cancel class — confirm copy must document waitlist handling (FIX2)
        page.locator("button:has-text('Cancel class')").click()
        conf = page.locator('.modal-sm')
        conf.first.wait_for(timeout=5000)
        confirm_txt = conf.first.inner_text()
        conf.first.locator("button:has-text('Cancel class')").click()
        page.wait_for_timeout(900)
        db3 = getdb(page)
        sess = next(c for c in db3['classSessions'] if c['id'] == cls_a['id'])
        rows_after = [b for b in db3['bookings'] if b['sessionId'] == cls_a['id']]
        by_m = {b['memberId']: b['status'] for b in rows_after}
        active_count = len([b for b in rows_after if b['status'] in ('booked', 'waitlist')])
        rec(OUT, FAILS, 'ops_cancel_class_fixed_semantics',
            'waitlisted' in confirm_txt.lower() and sess['status'] == 'cancelled'
            and by_m.get(memA['id']) == 'attended'
            and by_m.get(memB['id']) == 'cancelled'
            and by_m.get(memC['id']) == 'cancelled'
            and active_count == 0 and len(rows_after) == rows_before,
            f"copy_mentions_waitlist={'waitlisted' in confirm_txt.lower()} "
            f"session={sess['status']} A={by_m.get(memA['id'])} "
            f"B={by_m.get(memB['id'])} C={by_m.get(memC['id'])} "
            f"active={active_count} rows {rows_before}→{len(rows_after)}")

        # refresh → persisted
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(800)
        db3r = getdb(page)
        sess_r = next(c for c in db3r['classSessions'] if c['id'] == cls_a['id'])
        act_r = len([b for b in db3r['bookings']
                     if b['sessionId'] == cls_a['id'] and b['status'] in ('booked', 'waitlist')])
        rec(OUT, FAILS, 'ops_cancel_class_persisted',
            sess_r['status'] == 'cancelled' and act_r == 0,
            f"after refresh session={sess_r['status']} active={act_r}")
        shot(page, 'a3_class_cancelled')

        # ============ waitlist promotion (second capacity-1 class) ============
        page.locator("button:has-text('Create Class')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        cname2 = 'A3 Promote Flow'
        page.locator(".modal input[placeholder*='Functional HIIT']").fill(cname2)
        sels = page.locator(".modal select")
        sels.nth(1).select_option(index=1)
        page.locator(".modal input[type='date']").fill(add_days(today, 3))
        page.locator(".modal input[type='time']").fill('11:00')
        page.locator(".modal input[type='number']").fill('1')
        page.locator(".modal button.chip:has-text('Once')").click()
        page.locator(".modal button:has-text('Schedule Class')").click()
        page.wait_for_timeout(900)
        db4 = getdb(page)
        cls_b = next(c for c in db4['classSessions'] if c['name'] == cname2)

        open_detail(cname2)
        book_member(memA)   # capacity 1 → booked
        book_member(memB)   # → waitlist
        book_member(memC)   # → waitlist
        db5 = getdb(page)
        pre = {m['memberId']: next((b['status'] for b in db5['bookings']
                                    if b['sessionId'] == cls_b['id']
                                    and b['memberId'] == m['id']), None)
               for m in (memA, memB, memC)}

        close_add_modal()

        # release A's seat → first waitlist member must auto-promote
        rowA2 = page.locator(f".list-item:has-text('{memA['memberId']}')")
        rowA2.locator("button[title='Remove booking']").click()
        page.wait_for_timeout(300)
        click_confirm(page, 'Remove')
        page.wait_for_timeout(800)
        db6 = getdb(page)
        rows_b = [b for b in db6['bookings'] if b['sessionId'] == cls_b['id']]
        a_gone = not any(b['memberId'] == memA['id'] for b in rows_b)
        b_after = next((b['status'] for b in rows_b if b['memberId'] == memB['id']), None)
        c_after = next((b['status'] for b in rows_b if b['memberId'] == memC['id']), None)
        rec(OUT, FAILS, 'ops_seat_release_auto_promote',
            pre[memA['memberId']] == 'booked' and pre[memB['memberId']] == 'waitlist'
            and a_gone and b_after == 'booked' and c_after == 'waitlist',
            f"pre={pre} A_removed={a_gone} B={b_after} C={c_after}")

        # manual Promote button on the remaining waitlist member
        rowC = page.locator(f".list-item:has-text('{memC['memberId']}')")
        rowC.locator("button:has-text('Promote')").click()
        page.wait_for_timeout(600)
        db5b = getdb(page)
        c_promoted = next(b['status'] for b in db5b['bookings']
                          if b['sessionId'] == cls_b['id'] and b['memberId'] == memC['id'])
        rec(OUT, FAILS, 'ops_waitlist_manual_promote', c_promoted == 'booked',
            f"C status after Promote={c_promoted}")

        # ============ TRAINERS: workload + assignment ============
        page.goto(BASE + '/trainers', wait_until='networkidle')
        page.wait_for_timeout(600)
        tbody = page.locator('body').inner_text()
        rec(OUT, FAILS, 'ops_trainer_workload_visible',
            'Workload' in tbody and '%' in tbody and 'Next 7 days' in tbody,
            f"workload={'Workload' in tbody} next7={'Next 7 days' in tbody}")

        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(500)
        page.locator("tr.clickable").first.click()
        page.wait_for_timeout(700)
        member_url = page.url
        page.locator("button[title='Edit member'], button:has-text('Edit')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        trainer_name = db0['trainers'][0]['name']
        trainer_sel = page.locator(f".modal select:has(option:text-is('{trainer_name}'))").first
        trainer_sel.select_option(label=trainer_name)
        page.locator(".modal button:has-text('Save Changes')").click()
        page.wait_for_timeout(900)
        db7 = getdb(page)
        edited_id = member_url.rstrip('/').split('/')[-1]
        edited = next(m for m in db7['members'] if m['id'] == edited_id)
        expected_tid = db0['trainers'][0]['id']
        rec(OUT, FAILS, 'ops_trainer_assignment',
            edited.get('assignedTrainerId') == expected_tid,
            f"member={edited['memberId']} assignedTrainerId="
            f"{edited.get('assignedTrainerId')} expected={expected_tid}")

        # ============ PT: conflict prevention + valid booking ============
        page.goto(BASE + '/pt', wait_until='networkidle')
        page.wait_for_timeout(600)
        db8 = getdb(page)
        appts = db8['ptAppointments']
        conflict_appt = next((a for a in appts if a['status'] not in ('cancelled',)), None)

        def open_pt():
            page.locator("button:has-text('Book Session')").first.click()
            page.locator(".modal").wait_for(timeout=5000)

        if not conflict_appt:
            # create one first (valid), then duplicate it
            open_pt()
            sels = page.locator(".modal select")
            sels.nth(0).select_option(index=1)
            sels.nth(1).select_option(index=1)
            page.locator(".modal input[type='date']").fill(add_days(today, 45))
            page.locator(".modal input[type='time']").fill('09:00')
            sels.nth(2).select_option('60')
            page.locator(".modal button:has-text('Book Session')").click()
            page.wait_for_timeout(900)
            db8 = getdb(page)
            conflict_appt = db8['ptAppointments'][-1]
            page.locator(".modal button:has-text('Cancel')").first.click()
            page.wait_for_timeout(300)

        n_before = len(getdb(page)['ptAppointments'])
        open_pt()
        sels = page.locator(".modal select")
        # conflict triggers on trainer+date+time — any member works
        sels.nth(0).select_option(index=1)
        sels.nth(1).select_option(conflict_appt['trainerId'])
        page.locator(".modal input[type='date']").fill(conflict_appt['date'])
        page.locator(".modal input[type='time']").fill(conflict_appt['start'])
        page.locator(".modal button:has-text('Book Session')").click()
        page.wait_for_timeout(900)
        db9 = getdb(page)
        body_pt = page.locator('body').inner_text()
        rec(OUT, FAILS, 'ops_pt_conflict_prevented',
            len(db9['ptAppointments']) == n_before
            and 'Scheduling conflict' in body_pt and 'already booked' in body_pt,
            f"appts {n_before}→{len(db9['ptAppointments'])} "
            f"toast={'Scheduling conflict' in body_pt} detail={'already booked' in body_pt}")
        shot(page, 'a3_pt_conflict')
        page.locator(".modal button:has-text('Cancel')").first.click()
        page.wait_for_timeout(300)

        # valid booking far in the future
        open_pt()
        sels = page.locator(".modal select")
        sels.nth(0).select_option(index=1)
        sels.nth(1).select_option(index=1)
        page.locator(".modal input[type='date']").fill(add_days(today, 60))
        page.locator(".modal input[type='time']").fill('09:00')
        sels.nth(2).select_option('60')
        page.locator(".modal button:has-text('Book Session')").click()
        page.wait_for_timeout(900)
        db10 = getdb(page)
        new_ok = (len(db10['ptAppointments']) == n_before + 1
                  and toast_has(page, 'Session booked'))
        rec(OUT, FAILS, 'ops_pt_booking_ok', new_ok,
            f"appts {n_before}→{len(db10['ptAppointments'])} "
            f"toast={'Session booked' if new_ok else '?'}")

        # ============ EQUIPMENT: status → maintenance ============
        page.goto(BASE + '/equipment', wait_until='networkidle')
        page.wait_for_timeout(600)
        db11 = getdb(page)
        eq = next(e for e in db11['equipment'] if e['status'] == 'active' and not e.get('archived'))
        page.locator(f".list-item:has-text('{eq['name']}'), tr:has-text('{eq['name']}')").first.locator(
            "button[title='Edit']").click()
        page.locator(".modal").wait_for(timeout=5000)
        page.locator(".modal select:has(option[value='maintenance'])").first.select_option('maintenance')
        page.locator(".modal button:has-text('Save Changes')").click()
        page.wait_for_timeout(900)
        db12 = getdb(page)
        eq2 = next(e for e in db12['equipment'] if e['id'] == eq['id'])
        body_eq = page.locator('body').inner_text()
        rec(OUT, FAILS, 'ops_equipment_maintenance_status',
            eq2['status'] == 'maintenance' and 'Maintenance' in body_eq,
            f"{eq['name']}: {eq['status']}→{eq2['status']} ui_badge={'Maintenance' in body_eq}")

        # ============ EXPENSES: validation + create ============
        page.goto(BASE + '/expenses', wait_until='networkidle')
        page.wait_for_timeout(500)
        n_exp0 = len(getdb(page)['expenses'])
        page.locator("button:has-text('Add Expense')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        page.locator(".modal input[type='number']").fill('0')
        page.locator(".modal input[placeholder*='Electricity bill']").fill('A3 audit test expense')
        page.locator(".modal button:has-text('Record Expense')").click()
        page.wait_for_timeout(600)
        modal_txt = page.locator(".modal").inner_text() if page.locator('.modal').count() else ''
        db13 = getdb(page)
        rec(OUT, FAILS, 'ops_expense_zero_rejected',
            'greater than zero' in modal_txt
            and len(db13['expenses']) == n_exp0,
            f"error={'greater than zero' in modal_txt} "
            f"expenses {n_exp0}→{len(db13['expenses'])}")

        page.locator(".modal input[type='number']").fill('1500')
        page.locator(".modal button:has-text('Record Expense')").click()
        page.wait_for_timeout(900)
        db14 = getdb(page)
        new_exp = [e for e in db14['expenses'] if e['description'] == 'A3 audit test expense']
        rec(OUT, FAILS, 'ops_expense_create',
            len(db14['expenses']) == n_exp0 + 1 and new_exp
            and new_exp[0]['amount'] == 1500,
            f"expenses {n_exp0}→{len(db14['expenses'])} amount="
            f"{new_exp[0]['amount'] if new_exp else None}")

        # ============ REPORTS: collected = windowed paid oracle ============
        page.goto(BASE + '/reports', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator("button.chip:has-text('Revenue')").first.click()
        page.wait_for_timeout(700)
        collected_el = page.locator(".kpi:has(.kpi-label:text-is('Collected')) .kpi-value").first
        page_val = None
        if collected_el.count():
            txt = collected_el.inner_text()
            page_val = int(''.join(ch for ch in txt if ch.isdigit() or ch == '-')) if any(
                ch.isdigit() for ch in txt) else None
        db15 = getdb(page)
        frm, to = month_start(add_days(today, -89)), today  # mirrors default From/To
        windowed = sum(p['amount'] for p in db15['payments']
                       if p['status'] == 'paid' and frm <= p['date'] <= to)
        rec(OUT, FAILS, 'ops_reports_collected_matches_oracle',
            page_val is not None and page_val == windowed,
            f"page={page_val} oracle_windowed[{frm}..{to}]={windowed}")

        page.locator("button.chip:has-text('Expenses')").first.click()
        page.wait_for_timeout(700)
        body_rep = page.locator('body').inner_text()
        charts = page.locator('svg.recharts-surface, .recharts-wrapper').count()
        rec(OUT, FAILS, 'ops_reports_expenses_render',
            'Expenses' in body_rep and charts > 0,
            f"charts={charts}")

        # ============ FIVE ROLES ============
        # Owner (idx 0)
        switch_role(page, 0, 'Owner')
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        owner_plans = 'Create Plan' in page.locator('body').inner_text()
        nav_owner = page.locator("a.nav-item:has-text('Membership Plans')").count() > 0
        rec(OUT, FAILS, 'ops_role_owner',
            owner_plans and nav_owner and page.url.endswith('/plans'),
            f"plans_loads={owner_plans} nav={nav_owner}")

        # Manager (idx 1)
        switch_role(page, 1, 'Manager')
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        mgr_ok = 'Create Plan' in page.locator('body').inner_text()
        nav_mgr = page.locator("a.nav-item:has-text('Membership Plans')").count() > 0
        rec(OUT, FAILS, 'ops_role_manager',
            mgr_ok and nav_mgr, f"plans_loads={mgr_ok} nav={nav_mgr}")

        # Receptionist (idx 2): nav hidden, direct URL denied, refresh keeps denial
        switch_role(page, 2, 'Receptionist')
        nav_rec = page.locator("a.nav-item:has-text('Membership Plans')").count()
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(500)
        denied_rec = 'Access restricted for the Receptionist role' in page.locator('body').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(500)
        denied_rec2 = 'Access restricted for the Receptionist role' in page.locator('body').inner_text()
        rec(OUT, FAILS, 'ops_role_receptionist',
            nav_rec == 0 and denied_rec and denied_rec2,
            f"nav_count={nav_rec} denied={denied_rec} after_refresh={denied_rec2}")
        shot(page, 'a3_receptionist_plans_denied')

        # Trainer (idx 3): plans + payments denied, classes allowed
        switch_role(page, 3, 'Trainer')
        nav_tr = page.locator("a.nav-item:has-text('Membership Plans')").count()
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(400)
        tr_plans_denied = 'Access restricted for the Trainer role' in page.locator('body').inner_text()
        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(400)
        tr_pay_denied = 'Access restricted for the Trainer role' in page.locator('body').inner_text()
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(500)
        tr_classes_ok = page.url.endswith('/classes') and not page.locator(
            "text=Access restricted").count()
        rec(OUT, FAILS, 'ops_role_trainer',
            nav_tr == 0 and tr_plans_denied and tr_pay_denied and tr_classes_ok,
            f"nav={nav_tr} plans_denied={tr_plans_denied} "
            f"payments_denied={tr_pay_denied} classes_ok={tr_classes_ok}")

        # Member (idx 4): lands on portal, guards redirect, refresh persists, exit restores
        switch_role(page, 4, 'Member')
        page.wait_for_timeout(800)
        on_portal = '/portal' in page.url
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(600)
        bounced = '/portal' in page.url
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        body_m = page.locator('body').inner_text()
        stayed = '/portal' in page.url and 'Exit portal (demo)' in page.locator(
            'body').inner_html() or page.locator("[title='Exit portal (demo)']").count() > 0
        portal_key = page.evaluate("sessionStorage.getItem('twfm.portalMember')")
        rec(OUT, FAILS, 'ops_role_member_portal',
            on_portal and bounced and stayed and bool(portal_key),
            f"landed={on_portal} guard={bounced} refresh_stayed={stayed} "
            f"portal_key_set={bool(portal_key)}")

        # exit → owner restored, portal key cleared
        page.locator("[title='Exit portal (demo)']").first.click()
        page.wait_for_timeout(800)
        role_after = page.evaluate("sessionStorage.getItem('twfm.role')")
        key_after = page.evaluate("sessionStorage.getItem('twfm.portalMember')")
        rec(OUT, FAILS, 'ops_portal_exit_restores_owner',
            role_after == 'owner' and '/overview' in page.url and key_after is None,
            f"role={role_after} url={page.url} portal_key_cleared={key_after is None}")

        # ============ PORTAL standalone identity/refresh ============
        page.goto(BASE + '/portal', wait_until='networkidle')
        page.wait_for_timeout(600)
        db16 = getdb(page)
        login_member = next(m for m in db16['members']
                            if m.get('portalAccess')
                            and access_state(next((s for s in db16['subscriptions']
                                                   if s['id'] == m.get('currentSubscriptionId')),
                                                  None) or {}, today) in ('active', 'expiring'))
        login_shown = page.locator("input[placeholder*='Search your name']").count() > 0
        page.locator("input[placeholder*='Search your name']").fill(login_member['memberId'])
        page.wait_for_timeout(500)
        page.locator(".member-result").first.click()
        page.wait_for_timeout(800)
        home_ok = page.locator("[title='Exit portal (demo)']").count() > 0
        name_in_home = login_member['firstName'] in page.locator('body').inner_text()
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(800)
        body_after = page.locator('body').inner_text()
        still_home = (page.locator("[title='Exit portal (demo)']").count() > 0
                      and login_member['firstName'] in body_after)
        rec(OUT, FAILS, 'ops_portal_login_refresh_identity',
            login_shown and home_ok and name_in_home and still_home,
            f"login={login_shown} home={home_ok} name={name_in_home} "
            f"after_refresh_same_member={still_home} member={login_member['memberId']}")
        shot(page, 'a3_portal_home')

        rec(OUT, FAILS, 'ops_console_errors_zero', len(errors) == 0, f"errors={errors[:5]}")
        browser.close()

    return save(OUT, FAILS, 'a3_ops_workflows.json')


if __name__ == '__main__':
    sys.exit(main())
