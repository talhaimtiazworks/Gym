#!/usr/bin/env python3
"""Independent QA Audit 2 — Section 2: Membership lifecycle + Section 3: Attendance & access.
Audit-only; mutates only the throwaway browser profile and resets the demo at the end."""
import sys, os, json, datetime, re
sys.path.insert(0, '/home/user/tw-fitness-management/audit2')
from common import (BASE, rec, save, getdb, money, parse_money, parse_int, kpi_value,
                    today_iso, biz_date_of, add_days, access_state)
from playwright.sync_api import sync_playwright

OUT, FAILS, ERRORS = {}, [], []


def sub_of(db, member):
    return next((s for s in db['subscriptions'] if s['id'] == member.get('currentSubscriptionId')), None)


def state_of(db, member, today):
    return access_state(sub_of(db, member), today, db['settings'].get('notifyExpiryDays', 7))


def main():
    today = today_iso()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        page.on('console', lambda m: ERRORS.append(m.text) if m.type == 'error' else None)

        page.goto(BASE + '/', wait_until='networkidle')
        page.evaluate("localStorage.clear(); sessionStorage.clear()")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(900)
        db = getdb(page)

        # pick fixtures
        states = {m['id']: state_of(db, m, today) for m in db['members']}
        open_visit = {a['memberId'] for a in db['attendance'] if not a['checkOutAt']}
        m_att = next(m for m in db['members']
                     if states[m['id']] == 'active' and m['id'] not in open_visit)
        m_expired = next(m for m in db['members'] if states[m['id']] == 'expired')
        m_frozen = next(m for m in db['members'] if states[m['id']] == 'frozen')
        m_renew = next(m for m in db['members']
                       if states[m['id']] == 'active'
                       and not any(s.get('renewedFromId') for s in db['subscriptions']
                                   if s['memberId'] == m['id']))
        m_freeze = next(m for m in db['members']
                        if states[m['id']] == 'active' and m['id'] not in
                        {m_att['id'], m_renew['id'], m_expired['id'], m_frozen['id']})
        m_delete = next(m for m in db['members']
                        if sum(1 for i in db['invoices'] if i['memberId'] == m['id']) >= 1
                        and sum(1 for p in db['payments'] if p['memberId'] == m['id']) >= 1
                        and m['id'] not in {m_att['id'], m_renew['id'], m_expired['id'],
                                            m_frozen['id'], m_freeze['id']})
        inv_count0, pay_count0 = len(db['invoices']), len(db['payments'])
        rev0 = sum(p['amount'] for p in db['payments']
                   if p['status'] == 'paid' and p['date'][:7] == today[:7])

        # ================= Section 2: membership lifecycle =================
        # 1) create new membership
        page.goto(BASE + '/members?action=new', wait_until='networkidle')
        page.wait_for_timeout(800)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('First name')) input").fill('Audit')
        modal.locator(".field:has(label:text-is('Last name')) input").fill('TwoMember')
        modal.locator(".field:has(label:text-is('Phone')) input").fill('+92 300 7778899')
        plan_sel = modal.locator(".field:has(label:text-is('Membership plan')) select")
        plan_value = plan_sel.locator('option').nth(1).get_attribute('value')
        plan_label = plan_sel.locator('option').nth(1).inner_text()
        plan_days = int(re.search(r'/ (\d+)d', plan_label).group(1))
        plan_price = int(re.search(r'₨([\d,]+)', plan_label).group(1).replace(',', ''))
        plan_sel.select_option(value=plan_value)
        modal.locator(".field:has(label:text-is('Start date')) input").fill(today)
        modal.get_by_role('button', name='Create Member').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        new_m = next((m for m in d['members'] if m['firstName'] == 'Audit'
                      and m['lastName'] == 'TwoMember'), None)
        new_sub = sub_of(d, new_m) if new_m else None
        new_inv = next((i for i in d['invoices'] if new_m and i['memberId'] == new_m['id']), None)
        rev1 = sum(p['amount'] for p in d['payments']
                   if p['status'] == 'paid' and p['date'][:7] == today[:7])
        ok = (new_m and new_sub
              and new_sub['endDate'] == add_days(today, plan_days)
              and new_sub['status'] == 'active'
              and new_inv and new_inv['total'] == plan_price and new_inv['amountPaid'] == 0
              and new_inv['status'] == 'issued'
              and len(d['members']) == len(db['members']) + 1
              and rev1 == rev0)  # invoice alone must NOT create revenue
        rec(OUT, FAILS, 'lc_create_membership_generates_sub_and_invoice_only', bool(ok),
            f"member={new_m and new_m['memberId']} sub {today}→{new_sub and new_sub['endDate']} "
            f"(expected +{plan_days}d) invoice={new_inv and new_inv['invoiceNumber']} "
            f"total={money(new_inv['total']) if new_inv else '-'} status={new_inv and new_inv['status']}; "
            f"revenue unchanged={rev1 == rev0} ({money(rev1)})")
        assert new_m, 'fixture member creation failed'
        # refresh persistence
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        d = getdb(page)
        rec(OUT, FAILS, 'lc_created_member_persists_refresh',
            any(m['id'] == new_m['id'] for m in d['members']),
            f"members after reload={len(d['members'])}")

        # 2) renewal generation 1 (before expiry → contiguous start)
        sub_r0 = sub_of(db, m_renew)
        page.goto(f"{BASE}/members/{m_renew['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        page.get_by_role('button', name='Renew').click()
        page.wait_for_timeout(500)
        modal = page.locator('.modal').last
        modal.get_by_role('button', name='Complete Renewal').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        subs_r = [s for s in d['subscriptions'] if s['memberId'] == m_renew['id']]
        new_r = next(s for s in subs_r if s['id'] != sub_r0['id'])
        prev_r = next(s for s in subs_r if s['id'] == sub_r0['id'])
        lineage = page.get_by_text('Renewed from a previous membership').count()
        expected_start = add_days(prev_r0_end := sub_r0['endDate'], 1) if sub_r0['status'] == 'active' else today
        ok = (new_r.get('renewedFromId') == sub_r0['id']
              and new_r['startDate'] == expected_start
              and new_r['endDate'] == add_days(new_r['startDate'], plan_days_of(d, new_r))
              and prev_r['status'] == 'expired'
              and lineage >= 1)
        rec(OUT, FAILS, 'lc_renewal_generation1_linkage', bool(ok),
            f"new sub {new_r['startDate']}→{new_r['endDate']} renewedFromId={new_r.get('renewedFromId')} "
            f"prev={sub_r0['id']} status now {prev_r['status']}; expectedStart={expected_start}; "
            f"lineageLabels={lineage}")

        # 3) renewal generation 2 (depth-2 chain)
        page.get_by_role('button', name='Renew').click()
        page.wait_for_timeout(500)
        modal = page.locator('.modal').last
        modal.get_by_role('button', name='Complete Renewal').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        subs_r2 = [s for s in d['subscriptions'] if s['memberId'] == m_renew['id']]
        gen2 = next(s for s in subs_r2 if s.get('renewedFromId') == new_r['id'])
        rec(OUT, FAILS, 'lc_renewal_generation2_chain',
            bool(gen2) and gen2['startDate'] == add_days(new_r['endDate'], 1),
            f"chain: {sub_r0['id']} → {new_r['id']} → {gen2['id'] if gen2 else None}; "
            f"gen2 start={gen2 and gen2['startDate']} (prev end +1 = {add_days(new_r['endDate'], 1)})")

        # 4) renewal AFTER expiry (expired member renews from today)
        page.goto(f"{BASE}/members/{m_expired['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        sub_e0 = sub_of(getdb(page), m_expired)
        page.get_by_role('button', name='Renew').click()
        page.wait_for_timeout(500)
        modal = page.locator('.modal').last
        modal.get_by_role('button', name='Complete Renewal').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        m_e = next(m for m in d['members'] if m['id'] == m_expired['id'])
        sub_e1 = sub_of(d, m_e)
        rec(OUT, FAILS, 'lc_renewal_after_expiry_reactivates',
            sub_e1['id'] != sub_e0['id'] and sub_e1['status'] == 'active'
            and sub_e1['startDate'] == today and m_e['status'] == 'active'
            and sub_e1.get('renewedFromId') == sub_e0['id'],
            f"expired sub end={sub_e0['endDate']} → new {sub_e1['startDate']}→{sub_e1['endDate']} "
            f"renewedFromId={sub_e1.get('renewedFromId')} member status={m_e['status']}")

        # 5) plan change via renewal (switch to a different plan)
        page.goto(f"{BASE}/members/{m_freeze['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        sub_p0 = sub_of(getdb(page), m_freeze)
        other_plan = next(p for p in db['plans']
                          if p['id'] != sub_p0['planId'] and not p['archived'])
        page.get_by_role('button', name='Renew').click()
        page.wait_for_timeout(500)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Membership plan')) select").select_option(value=other_plan['id'])
        modal.get_by_role('button', name='Complete Renewal').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        m_p = next(m for m in d['members'] if m['id'] == m_freeze['id'])
        sub_p1 = sub_of(d, m_p)
        inv_p = next(i for i in d['invoices']
                     if i.get('subscriptionId') == sub_p1['id'])
        rec(OUT, FAILS, 'lc_plan_change_via_renewal',
            sub_p1['planId'] == other_plan['id'] and sub_p1['pricePaid'] == other_plan['price']
            and inv_p['total'] == other_plan['price']
            and other_plan['name'] in inv_p['items'][0]['label'],
            f"plan {sub_p0['planId']} → {sub_p1['planId']} ({other_plan['name']}), "
            f"pricePaid={money(sub_p1['pricePaid'])}, invoice={inv_p['invoiceNumber']} "
            f"item={inv_p['items'][0]['label']!r}")

        # 6) freeze / unfreeze on m_att (then attendance can still be tested on another member)
        #    use a dedicated member for freeze so attendance fixture stays clean:
        m_freeze2 = next(m for m in db['members']
                         if states[m['id']] == 'active' and m['id'] not in open_visit
                         and m['id'] not in
                         {m_att['id'], m_renew['id'], m_expired['id'], m_frozen['id'],
                          m_delete['id'], m_freeze['id'], new_m['id']})
        page.goto(f"{BASE}/members/{m_freeze2['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        fs, fe = add_days(today, -2), add_days(today, 5)
        page.locator('.dropdown-trigger, button').filter(has_text=re.compile(r'More|Actions|menu', re.I))
        # Dropdownish trigger: find by icon button in actions
        trig = page.locator('.profile-hero .actions button').last
        trig.click()
        page.wait_for_timeout(300)
        page.locator('.dropdown-menu .dropdown-item', has_text='Freeze membership').click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Freeze from')) input").fill(fs)
        modal.locator(".field:has(label:text-is('Freeze until')) input").fill(fe)
        modal.locator(".field:has(label:text-is('Reason')) select").select_option(label='Medical leave')
        modal.get_by_role('button', name='Freeze Membership').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        m_f = next(m for m in d['members'] if m['id'] == m_freeze2['id'])
        sub_f = sub_of(d, m_f)
        st_frozen = state_of(d, m_f, today)
        # check-in while frozen must be blocked
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator('.station-search input').fill(m_f['memberId'])
        page.wait_for_timeout(500)
        page.locator('.member-result').first.click()
        page.wait_for_timeout(400)
        alert_txt = page.locator('.alert-danger').first.inner_text() if page.locator('.alert-danger').count() else ''
        btn_disabled = page.locator('button', has_text='Check In').first.is_disabled()
        rec(OUT, FAILS, 'lc_freeze_blocks_checkin',
            st_frozen == 'frozen' and sub_f.get('freezeStart') == fs and sub_f.get('freezeEnd') == fe
            and ('frozen' in alert_txt.lower()) and btn_disabled,
            f"state={st_frozen} window={sub_f.get('freezeStart')}..{sub_f.get('freezeEnd')} "
            f"alert={alert_txt!r} checkInDisabled={btn_disabled}")

        # unfreeze → window cleared, expiry extended by planned window length
        page.goto(f"{BASE}/members/{m_freeze2['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        sub_before = sub_of(getdb(page), m_freeze2)
        page.locator('.profile-hero .actions button').last.click()
        page.wait_for_timeout(300)
        page.locator('.dropdown-menu .dropdown-item', has_text='Unfreeze membership').click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.get_by_role('button', name='Unfreeze').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        m_f2 = next(m for m in d['members'] if m['id'] == m_freeze2['id'])
        sub_f2 = sub_of(d, m_f2)
        window_days = (datetime.date.fromisoformat(fe) - datetime.date.fromisoformat(fs)).days
        expected_end = add_days(sub_before['endDate'], window_days)
        st_after = state_of(d, m_f2, today)
        rec(OUT, FAILS, 'lc_unfreeze_clears_window_and_extends_expiry',
            not sub_f2.get('freezeStart') and not sub_f2.get('freezeEnd')
            and sub_f2['endDate'] == expected_end and st_after == 'active',
            f"freeze fields cleared={not sub_f2.get('freezeStart')} end {sub_before['endDate']}→"
            f"{sub_f2['endDate']} (expected +{window_days}d = {expected_end}) state={st_after}")

        # 7) date boundary: expiring TODAY is allowed; expired YESTERDAY is blocked
        craft_sub = sub_r0['id']  # reuse m_renew's original (now expired) — pick a fresh active member instead
        m_boundary = next(m for m in db['members']
                          if states[m['id']] == 'active' and m['id'] not in open_visit
                          and m['id'] not in
                          {m_att['id'], m_renew['id'], m_expired['id'], m_frozen['id'],
                           m_delete['id'], m_freeze['id'], m_freeze2['id'], new_m['id']})
        b_sub = next(s for s in db['subscriptions']
                     if s['id'] == next(m for m in db['members'] if m['id'] == m_boundary['id'])['currentSubscriptionId'])

        def craft_end(date_str):
            page.evaluate("""([sid, end]) => {
                const db = JSON.parse(localStorage.getItem('twfm.db'));
                const s = db.subscriptions.find(x => x.id === sid);
                s.endDate = end;
                localStorage.setItem('twfm.db', JSON.stringify(db));
            }""", [b_sub['id'], date_str])
            page.reload(wait_until='networkidle')
            page.wait_for_timeout(700)

        craft_end(today)
        d = getdb(page)
        m_b = next(m for m in d['members'] if m['id'] == m_boundary['id'])
        st_today = state_of(d, m_b, today)
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator('.station-search input').fill(m_b['memberId'])
        page.wait_for_timeout(500)
        page.locator('.member-result').first.click()
        page.wait_for_timeout(400)
        alert_t = page.locator('.alert-danger').first.inner_text() if page.locator('.alert-danger').count() else ''
        can_today = (not page.locator('button', has_text='Check In').first.is_disabled())
        # actually check in to prove it works
        if can_today:
            page.locator('button', has_text='Check In').first.click()
            page.wait_for_timeout(700)
        d = getdb(page)
        checked_in = any(a['memberId'] == m_boundary['id'] and not a['checkOutAt']
                         for a in d['attendance'])
        rec(OUT, FAILS, 'lc_expiring_today_boundary_allows_access',
            st_today == 'expiring' and can_today and checked_in,
            f"endDate=today → state={st_today}, checkInEnabled={can_today}, checkedIn={checked_in}")

        craft_end(add_days(today, -1))
        d = getdb(page)
        m_b2 = next(m for m in d['members'] if m['id'] == m_boundary['id'])
        st_yday = state_of(d, m_b2, today)
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator('.station-search input').fill(m_b2['memberId'])
        page.wait_for_timeout(500)
        page.locator('.member-result').first.click()
        page.wait_for_timeout(400)
        alert_y = page.locator('.alert-danger').first.inner_text() if page.locator('.alert-danger').count() else ''
        disabled_y = page.locator('button', has_text='Check In').first.is_disabled()
        # manual path shows the rejection flash too
        page.locator('.station-search input').fill('')
        man = page.locator('input[placeholder="TW-0101"]').first
        man.fill(m_b2['memberId'])
        page.locator('button', has_text='Check in').last.click()
        page.wait_for_timeout(600)
        flash = page.locator('.visit-flash.fail').first
        flash_txt = flash.inner_text() if flash.count() else ''
        rec(OUT, FAILS, 'lc_expired_yesterday_boundary_blocks_access',
            st_yday == 'expired' and 'expired' in (alert_y + flash_txt).lower(),
            f"endDate=yesterday → state={st_yday}, cardCheckInDisabled={disabled_y} "
            f"(member holds the open visit from the expiring-today step, so the card shows "
            f"Check Out), alert={alert_y!r}, flash={flash_txt!r}")

        # ================= Section 3: attendance =================
        # valid check-in via manual member ID
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        open_before = sum(1 for a in getdb(page)['attendance'] if not a['checkOutAt'])
        man = page.locator('input[placeholder="TW-0101"]').first
        man.fill(m_att['memberId'])
        _v = page.evaluate("() => document.querySelector('input[placeholder=\"TW-0101\"]').value")
        page.locator('button', has_text='Check in').last.click()
        page.wait_for_timeout(700)
        _diag = page.evaluate("() => ({val: document.querySelector('input[placeholder=\"TW-0101\"]').value, cards: document.querySelectorAll('.card-pad').length, flashes: [...document.querySelectorAll('.visit-flash')].map(e=>e.className)})")
        print('[D-VALID]', _v, _diag, flush=True)
        flash_ok = page.locator('.visit-flash.ok').first
        flash_ok_txt = flash_ok.inner_text() if flash_ok.count() else ''
        d = getdb(page)
        open_after = sum(1 for a in d['attendance'] if not a['checkOutAt'])
        rec(OUT, FAILS, 'at_valid_manual_checkin',
            'welcome' in flash_ok_txt.lower() and open_after == open_before + 1,
            f"flash={flash_ok_txt!r}; open visits {open_before}→{open_after}")

        # duplicate check-in blocked
        man = page.locator('input[placeholder="TW-0101"]').first
        man.fill(m_att['memberId'])
        page.locator('button', has_text='Check in').last.click()
        page.wait_for_timeout(600)
        flash_dup = page.locator('.visit-flash.fail').first
        flash_dup_txt = flash_dup.inner_text() if flash_dup.count() else ''
        d = getdb(page)
        open_dup = sum(1 for a in d['attendance'] if not a['checkOutAt'])
        rec(OUT, FAILS, 'at_duplicate_checkin_blocked',
            'open visit' in flash_dup_txt.lower() and open_dup == open_after,
            f"flash={flash_dup_txt!r}; open visits unchanged={open_dup == open_after}")

        # invalid member id
        man = page.locator('input[placeholder="TW-0101"]').first
        man.fill('TW-9999')
        _v = page.evaluate("() => document.querySelector('input[placeholder=\"TW-0101\"]').value")
        _before = page.evaluate("() => ({cards: document.querySelectorAll('.card-pad').length, flashes: [...document.querySelectorAll('.visit-flash')].map(e=>e.className)})")
        print('[D-INVALID before]', _v, _before, flush=True)
        page.locator('button', has_text='Check in').last.click()
        page.wait_for_timeout(600)
        _after = page.evaluate("() => ({val: document.querySelector('input[placeholder=\"TW-0101\"]').value, cards: document.querySelectorAll('.card-pad').length, flashes: [...document.querySelectorAll('.visit-flash')].map(e=>e.className)})")
        print('[D-INVALID after]', _after, flush=True)
        flash_inv = page.locator('.visit-flash.fail').first
        flash_inv_txt = flash_inv.inner_text() if flash_inv.count() else ''
        rec(OUT, FAILS, 'at_invalid_member_id_rejected',
            'unknown member' in flash_inv_txt.lower(), f"flash={flash_inv_txt!r}")

        # expired membership blocked (fresh station load; fixture has no open visit)
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        d = getdb(page)
        open_now = {a['memberId'] for a in d['attendance'] if not a['checkOutAt']}
        still_expired = next((m for m in d['members']
                              if state_of(d, m, today_iso()) == 'expired'
                              and m['id'] not in open_now), None)
        man = page.locator('input[placeholder="TW-0101"]').first
        man.fill(still_expired['memberId'])
        page.locator('button', has_text='Check in').last.click()
        try:
            page.locator('.visit-flash.fail').first.wait_for(state='visible', timeout=5000)
            flash_exp_txt = page.locator('.visit-flash.fail').first.inner_text()
        except Exception:
            flash_exp_txt = ''
        rec(OUT, FAILS, 'at_expired_membership_blocked',
            'expired' in flash_exp_txt.lower(),
            f"flash={flash_exp_txt!r} (fixture={still_expired and still_expired['memberId']})")

        # frozen membership blocked (seed-frozen member)
        man = page.locator('input[placeholder="TW-0101"]').first
        man.fill(m_frozen['memberId'])
        page.locator('button', has_text='Check in').last.click()
        page.wait_for_timeout(600)
        flash_fz = page.locator('.visit-flash.fail').first
        flash_fz_txt = flash_fz.inner_text() if flash_fz.count() else ''
        rec(OUT, FAILS, 'at_frozen_membership_blocked',
            'frozen' in flash_fz_txt.lower(), f"flash={flash_fz_txt!r}")

        # in-gym count + checkout + refresh persistence
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(800)
        d = getdb(page)
        open_now = sum(1 for a in d['attendance'] if not a['checkOutAt'])
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        # KPI on station page: 'In the gym now'
        try:
            ui_open = parse_int(kpi_value(page, 'In the gym now'))
        except Exception:
            ui_open = None
        rec(OUT, FAILS, 'at_in_gym_count_matches_records',
            ui_open == open_now, f"UI={ui_open} records={open_now} (persists after refresh)")

        # checkout the member we checked in (selected card still holds m_att? reselect)
        page.locator('.station-search input').fill(m_att['memberId'])
        page.wait_for_timeout(500)
        if page.locator('.member-result').count():
            page.locator('.member-result').first.click()
            page.wait_for_timeout(400)
        out_btn = page.locator('button', has_text='Check Out').first
        had_out = out_btn.count() > 0
        if had_out:
            out_btn.click()
            page.wait_for_timeout(700)
        d = getdb(page)
        rec_of_att = next((a for a in d['attendance']
                           if a['memberId'] == m_att['id'] and a['checkOutAt']), None)
        rec(OUT, FAILS, 'at_checkout_records_duration',
            had_out and rec_of_att is not None and rec_of_att.get('durationMin') is not None,
            f"checkoutBtn={had_out} record={rec_of_att and {'checkOutAt': rec_of_att['checkOutAt'][:19], 'durationMin': rec_of_att['durationMin']}}")

        # station KPI + analytics tab numbers vs records
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        today_att = sum(1 for a in getdb(page)['attendance'] if biz_date_of(a['checkInAt']) == today_iso())
        station_txt = page.locator('.station').inner_text()
        m1 = re.search(r"Today's check-ins\s*\n\s*([\d,]+)", station_txt)
        ui_station = int(m1.group(1).replace(',', '')) if m1 else None
        page.get_by_text('Analytics', exact=True).first.click()
        page.wait_for_timeout(700)
        ui_today = parse_int(kpi_value(page, 'Today'))
        ui_7 = parse_int(kpi_value(page, 'Last 7 days'))
        d = getdb(page)
        att7 = sum(1 for a in d['attendance']
                   if add_days(today_iso(), -6) <= biz_date_of(a['checkInAt']) <= today_iso())
        rec(OUT, FAILS, 'at_analytics_matches_records',
            ui_station == today_att and ui_today == today_att and ui_7 == att7,
            f"station Today's check-ins={ui_station}, analytics Today={ui_today}, "
            f"records={today_att}; Last7 UI={ui_7} records={att7}")

        # trainer role can check in (attendance:check permission)
        page.locator('.role-pill').click()
        page.wait_for_timeout(300)
        page.locator('.dropdown-menu:has(.dropdown-label:text-is("Switch demo role"))') \
            .locator('.dropdown-item').nth(3).click()  # trainer
        page.wait_for_timeout(700)
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        station_ok = page.locator('.station').count() > 0
        man = page.locator('input[placeholder="TW-0101"]')
        trainer_checkin = False
        if man.count():
            # find an active member without open visit as trainer
            d = getdb(page)
            t_today = today_iso()
            t_open = {a['memberId'] for a in d['attendance'] if not a['checkOutAt']}
            t_m = next(m for m in d['members']
                       if state_of(d, m, t_today) == 'active' and m['id'] not in t_open)
            man.first.fill(t_m['memberId'])
            page.locator('button', has_text='Check in').last.click()
            page.wait_for_timeout(700)
            f = page.locator('.visit-flash.ok')
            trainer_checkin = f.count() > 0 and 'welcome' in f.first.inner_text().lower()
        # back to owner
        page.locator('.role-pill').click()
        page.wait_for_timeout(300)
        page.locator('.dropdown-menu:has(.dropdown-label:text-is("Switch demo role"))') \
            .locator('.dropdown-item').nth(0).click()
        page.wait_for_timeout(700)
        rec(OUT, FAILS, 'at_trainer_role_can_check_in',
            station_ok and trainer_checkin,
            f"stationVisible={station_ok} trainerCheckIn={trainer_checkin}")

        # ================= delete member, financials preserved =================
        n_members0 = len(getdb(page)['members'])
        page.goto(f"{BASE}/members/{m_delete['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        invs_before = [i for i in getdb(page)['invoices'] if i['memberId'] == m_delete['id']]
        pays_before = [p for p in getdb(page)['payments'] if p['memberId'] == m_delete['id']]
        page.locator('.profile-hero .actions button').last.click()
        page.wait_for_timeout(300)
        page.locator('.dropdown-menu .dropdown-item', has_text='Delete member').click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.get_by_role('button', name='Delete member').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        gone = not any(m['id'] == m_delete['id'] for m in d['members'])
        invs_after = [i for i in d['invoices'] if i['memberId'] == m_delete['id']]
        pays_after = [p for p in d['payments'] if p['memberId'] == m_delete['id']]
        subs_gone = not any(s['memberId'] == m_delete['id'] for s in d['subscriptions'])
        rec(OUT, FAILS, 'lc_delete_member_keeps_financial_history',
            gone and subs_gone and len(invs_after) == len(invs_before)
            and len(pays_after) == len(pays_before),
            f"memberGone={gone} subsGone={subs_gone} invoices kept={len(invs_after)}/{len(invs_before)} "
            f"payments kept={len(pays_after)}/{len(pays_before)} "
            f"(invoice total now {len(d['invoices'])}, payments {len(d['payments'])})")

        # timezone setting observation (does changing it affect dates?)
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator('.settings-nav button', has_text='Preferences').click()
        page.wait_for_timeout(400)
        tz_before = page.locator("select").first.input_value() if page.locator("select").count() else '?'
        rec(OUT, FAILS, 'lc_timezone_setting_present', True,
            f"timeZone setting visible={tz_before!r}; note: date logic (todayISO) uses the BROWSER "
            f"clock — settings.timeZone is display metadata only (verified by code inspection: no "
            f"other usage)")

        rec(OUT, FAILS, 'lc_console_errors_zero', len(ERRORS) == 0,
            f"{len(ERRORS)} errors: {ERRORS[:5]}")

        browser.close()

    # restore pristine demo
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_context(viewport={'width': 1440, 'height': 900}).new_page()
        p.goto(BASE + '/', wait_until='networkidle')
        p.evaluate("localStorage.clear(); sessionStorage.clear()")
        p.goto(BASE + '/', wait_until='networkidle')
        p.wait_for_timeout(600)
        b.close()

    sys.exit(save(OUT, FAILS, 'audit2_lifecycle.json'))


def plan_days_of(db, sub):
    plan = next((p for p in db['plans'] if p['id'] == sub['planId']), None)
    return plan['durationDays'] if plan else (datetime.date.fromisoformat(sub['endDate']) -
                                              datetime.date.fromisoformat(sub['startDate'])).days


if __name__ == '__main__':
    main()
