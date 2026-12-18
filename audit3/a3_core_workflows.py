"""QA Audit 3 — Suite A: independent critical workflow reproduction (audit-only).

Fresh context per run (clean profile → deterministic seed). Writes no app
source; all mutations are browser-side and verified against persisted storage.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (BASE, rec, save, shot, getdb, setdb, biz_today, add_days,
                    access_state, received_for, invoice_balance, console_guard)

from playwright.sync_api import sync_playwright

OUT: dict = {}
FAILS: list = []


def click_confirm(page, label):
    page.locator(f".modal button:has-text('{label}')").first.click()


def toast_has(page, text, timeout=5000):
    try:
        page.locator(f".toast:has-text('{text}')").first.wait_for(timeout=timeout)
        return True
    except Exception:
        return False


def main():
    errors: list = []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1280, 'height': 860},
                                  timezone_id='Asia/Karachi')
        page = ctx.new_page()
        console_guard(page, errors)
        page.goto(BASE, wait_until='networkidle')
        page.wait_for_timeout(900)

        db0 = getdb(page)
        pristine_ids = sorted(m['id'] for m in db0['members'])
        pristine_inv = json.dumps(sorted(
            (i['id'], i['total'], i['amountPaid'], i['status']) for i in db0['invoices']),
            sort_keys=True)
        pristine_pay = len(db0['payments'])
        today = biz_today()
        rec(OUT, FAILS, 'a3_seed_pristine_baseline',
            len(db0['members']) == 68 and db0['settings']['timeZone'] == 'Asia/Karachi',
            f"members={len(db0['members'])} payments={pristine_pay} "
            f"tz={db0['settings']['timeZone']} today={today}")

        # ---------------- A. Member creation + membership purchase ----------------
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.locator("button:has-text('Add Member')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        fname, lname = 'A3 Audit', 'Workflow'
        page.locator(".modal input[placeholder*='Ahmed']").fill(fname)
        page.locator(".modal input[placeholder*='Khan']").fill(lname)
        page.locator(".modal input[placeholder*='300 1234567']").fill('+92 300 7778899')
        page.locator(".modal select").first.select_option(index=1)
        page.locator(".modal button:has-text('Create Member')").click()
        page.wait_for_timeout(1000)
        db1 = getdb(page)
        created = [m for m in db1['members'] if m['firstName'] == fname and m['lastName'] == lname]
        created_id = created[0]['id'] if created else None
        created_mid = created[0]['memberId'] if created else None
        sub_created = [s for s in db1['subscriptions'] if s['memberId'] == created_id]
        rec(OUT, FAILS, 'a3_member_create',
            len(db1['members']) == 69 and bool(created) and len(sub_created) >= 1,
            f"members={len(db1['members'])} memberId={created_mid} subs={len(sub_created)}")
        sc = sub_created[0] if sub_created else {}
        rec(OUT, FAILS, 'a3_membership_purchase_dates',
            sc.get('startDate') == today and sc.get('endDate', '') > today
            and sc.get('status') == 'active',
            f"start={sc.get('startDate')} end={sc.get('endDate')} status={sc.get('status')} (today={today})")

        # ---------------- B. Member edit ----------------
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(500)
        page.locator("input[placeholder*='Search name']").fill(f'{fname} {lname}')
        page.wait_for_timeout(400)
        page.locator("tr.clickable", has_text=created_mid).first.locator(
            "button[title='Edit member']").click()
        page.locator(".modal").wait_for(timeout=5000)
        page.locator(".modal input[placeholder*='300 1234567']").fill('+92 300 1112233')
        page.locator(".modal button:has-text('Save Changes')").click()
        page.wait_for_timeout(900)
        db2 = getdb(page)
        edited = [m for m in db2['members'] if m['id'] == created_id]
        rec(OUT, FAILS, 'a3_member_edit',
            bool(edited) and edited[0]['phone'] == '+92 300 1112233',
            f"persisted_phone={edited[0]['phone'] if edited else None}")
        shot(page, 'a3_member_edited')

        # ---------------- C. Renewal (invoice-only → no financial side effects) ----------------
        page.goto(BASE + f'/members/{created_id}', wait_until='networkidle')
        page.wait_for_timeout(700)
        db_before = getdb(page)
        subs_before = sorted([s for s in db_before['subscriptions']
                              if s['memberId'] == created_id], key=lambda s: s['startDate'])
        last_sub = subs_before[-1]
        page.locator("button:has-text('Renew')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        start_val = page.locator(".modal input[type='date']").first.input_value()
        plan_id = page.locator(".modal select").first.input_value()
        plan = next((pl for pl in db_before['plans'] if pl['id'] == plan_id), None)
        page.locator(".modal button:has-text('Invoice only')").click()
        page.locator(".modal button:has-text('Complete Renewal')").click()
        page.wait_for_timeout(1000)
        db3 = getdb(page)
        new_subs = [s for s in db3['subscriptions']
                    if s['memberId'] == created_id and s['startDate'] == start_val
                    and s['id'] != last_sub['id']]
        old_preserved = any(s['id'] == last_sub['id'] for s in db3['subscriptions'])
        expected_end = add_days(start_val, plan['durationDays']) if plan else None
        rec(OUT, FAILS, 'a3_membership_renewal',
            len(new_subs) >= 1 and old_preserved
            and (expected_end is None or new_subs[0]['endDate'] == expected_end),
            f"new={len(new_subs)} old_preserved={old_preserved} "
            f"start={start_val} end={new_subs[0]['endDate'] if new_subs else None} "
            f"expected={expected_end}")
        shot(page, 'a3_renewal_done')

        # ---------------- D. Freeze → frozen check-in blocked → unfreeze extends ----------------
        page.locator("button[title='More actions']").first.click()
        page.wait_for_timeout(300)
        page.locator(".dropdown-menu button:has-text('Freeze membership')").click()
        page.locator(".modal").wait_for(timeout=5000)
        fz_start, fz_end = today, add_days(today, 3)
        dates = page.locator(".modal input[type='date']")
        dates.nth(0).fill(fz_start)
        dates.nth(1).fill(fz_end)
        page.locator(".modal select").last.select_option('Medical leave')
        page.locator(".modal button:has-text('Freeze Membership')").click()
        page.wait_for_timeout(900)
        db4 = getdb(page)
        sub4 = next(s for s in db4['subscriptions'] if s['id'] == new_subs[0]['id'])
        body4 = page.locator('body').inner_text()
        rec(OUT, FAILS, 'a3_freeze_membership',
            sub4.get('freezeStart') == fz_start and sub4.get('freezeEnd') == fz_end
            and 'frozen' in body4.lower(),
            f"window={sub4.get('freezeStart')}→{sub4.get('freezeEnd')} "
            f"ui_frozen={'frozen' in body4.lower()}")
        shot(page, 'a3_frozen_state')

        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.locator("input[placeholder='TW-0101']").fill(created_mid)
        page.locator("button:has-text('Check in')").click()
        page.wait_for_timeout(500)
        flash = page.locator('.visit-flash').inner_text() if page.locator('.visit-flash').count() else ''
        db5 = getdb(page)
        att_created = len([a for a in db5['attendance'] if a['memberId'] == created_id])
        rec(OUT, FAILS, 'a3_frozen_checkin_blocked',
            'rejected' in flash.lower() and 'frozen' in flash.lower() and att_created == 0,
            f"flash={flash[:80]!r} attendance_rows={att_created}")

        page.goto(BASE + f'/members/{created_id}', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.locator("button[title='More actions']").first.click()
        page.wait_for_timeout(300)
        page.locator(".dropdown-menu button:has-text('Unfreeze membership')").click()
        click_confirm(page, 'Unfreeze')
        page.wait_for_timeout(900)
        db6 = getdb(page)
        sub6 = next(s for s in db6['subscriptions'] if s['id'] == new_subs[0]['id'])
        expected_extended = add_days(sub4['endDate'], 3)
        rec(OUT, FAILS, 'a3_unfreeze_extends_expiry',
            not sub6.get('freezeStart') and sub6['endDate'] == expected_extended,
            f"endDate={sub6['endDate']} expected={expected_extended} "
            f"freeze_cleared={not sub6.get('freezeStart')}")

        # ---------------- E. Payments: partial → overpay rejected → full closes ----------------
        dbp = getdb(page)
        open_inv = [i for i in dbp['invoices']
                    if i['status'] != 'void' and i['amountPaid'] < i['total']]
        open_inv.sort(key=lambda i: i['total'] - i['amountPaid'], reverse=True)
        target = open_inv[0]
        bal0 = invoice_balance(target)
        half = max(1, bal0 // 2)
        pay_count0 = len(dbp['payments'])

        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(600)

        def open_payment():
            page.locator("button:has-text('Record Payment')").first.click()
            page.locator(".modal").wait_for(timeout=5000)

        # partial payment
        open_payment()
        sels = page.locator(".modal select")
        sels.nth(0).select_option(target['memberId'])
        sels.nth(1).select_option(target['id'])
        page.locator(".modal input[placeholder*='0']").last.fill(str(half))
        page.locator(".modal button:has-text('Record Payment')").click()
        page.wait_for_timeout(1000)
        dbp1 = getdb(page)
        inv1 = next(i for i in dbp1['invoices'] if i['id'] == target['id'])
        rec(OUT, FAILS, 'a3_payment_partial',
            inv1['amountPaid'] == target['amountPaid'] + half and inv1['status'] == 'partial',
            f"amountPaid {target['amountPaid']}→{inv1['amountPaid']} (+{half}) "
            f"status={inv1['status']} payments {pay_count0}→{len(dbp1['payments'])}")

        # overpayment rejection
        bal1 = invoice_balance(inv1)
        open_payment()
        sels = page.locator(".modal select")
        sels.nth(0).select_option(target['memberId'])
        sels.nth(1).select_option(target['id'])
        page.locator(".modal input[placeholder*='0']").last.fill(str(bal1 + 500))
        page.locator(".modal button:has-text('Record Payment')").click()
        page.wait_for_timeout(800)
        modal_open = page.locator(".modal").count() > 0
        modal_txt = page.locator(".modal").inner_text() if modal_open else ''
        dbp2 = getdb(page)
        inv2 = next(i for i in dbp2['invoices'] if i['id'] == target['id'])
        rec(OUT, FAILS, 'a3_payment_overpay_rejected',
            modal_open and 'exceeds' in modal_txt.lower()
            and inv2['amountPaid'] == inv1['amountPaid']
            and len(dbp2['payments']) == len(dbp1['payments']),
            f"modal_open={modal_open} error_shown={'exceeds' in modal_txt.lower()} "
            f"amountPaid_unchanged={inv2['amountPaid'] == inv1['amountPaid']} "
            f"payments_unchanged={len(dbp2['payments']) == len(dbp1['payments'])}")
        shot(page, 'a3_overpay_rejected')
        page.locator(".modal button:has-text('Cancel')").first.click()
        page.wait_for_timeout(300)

        # full remaining balance closes the invoice
        bal2 = invoice_balance(inv2)
        open_payment()
        sels = page.locator(".modal select")
        sels.nth(0).select_option(target['memberId'])
        sels.nth(1).select_option(target['id'])
        page.locator(".modal input[placeholder*='0']").last.fill(str(bal2))
        page.locator(".modal button:has-text('Record Payment')").click()
        page.wait_for_timeout(1000)
        dbp3 = getdb(page)
        invf = next(i for i in dbp3['invoices'] if i['id'] == target['id'])
        recv = received_for(dbp3, target['id'])
        rec(OUT, FAILS, 'a3_payment_full_allocation',
            invf['amountPaid'] == invf['total'] and invf['status'] == 'paid'
            and recv == invf['amountPaid'],
            f"amountPaid={invf['amountPaid']}/{invf['total']} status={invf['status']} "
            f"oracle_received={recv}")

        # ---------------- F. Attendance: manual OK + QR, unknown, crafted expiry ----------------
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(600)
        dba = getdb(page)
        open_visit_ids = {a['memberId'] for a in dba['attendance'] if not a.get('checkOutAt')}
        active_member = None
        for m in dba['members']:
            if m['id'] == created_id or m['id'] in open_visit_ids:
                continue
            sub = next((s for s in dba['subscriptions']
                        if s['id'] == m.get('currentSubscriptionId')), None)
            if sub and access_state(sub, today) in ('active', 'expiring'):
                active_member = m
                break
        if not active_member:
            rec(OUT, FAILS, 'a3_attendance_manual_checkin', False, 'no eligible member')
            rec(OUT, FAILS, 'a3_qr_code_generated', False, 'skipped')
            rec(OUT, FAILS, 'a3_expiry_state_visible', False, 'skipped')
            rec(OUT, FAILS, 'a3_attendance_expired_blocked', False, 'skipped')
        else:
            before_cnt = len(dba['attendance'])
            page.locator("input[placeholder='TW-0101']").fill(active_member['memberId'])
            page.locator("button:has-text('Check in')").click()
            page.wait_for_timeout(700)
            flash = page.locator('.visit-flash').inner_text() if page.locator('.visit-flash').count() else ''
            dba1 = getdb(page)
            rows = [a for a in dba1['attendance'] if a['memberId'] == active_member['id']]
            # attendance is unshifted → the NEW row is index 0 (method must be manual)
            rec(OUT, FAILS, 'a3_attendance_manual_checkin',
                'welcome' in flash.lower() and len(dba1['attendance']) == before_cnt + 1
                and bool(rows) and rows[0].get('method') == 'manual',
                f"flash={flash[:70]!r} rows {before_cnt}→{len(dba1['attendance'])} "
                f"new_row_method={rows[0].get('method') if rows else None}")

            # QR code for the selected member (manual ID entry selects the member)
            qr = page.locator("img.qr-code")
            page.wait_for_timeout(500)
            src = (qr.first.get_attribute('src') or '') if qr.count() else ''
            rec(OUT, FAILS, 'a3_qr_code_generated',
                qr.count() > 0 and src.startswith('data:image'),
                f"present={qr.count() > 0} src_head={src[:24]!r}")
            if qr.count():
                shot(page, 'a3_qr_code')

            # unknown member id
            page.locator("input[placeholder='TW-0101']").fill('TW-9999')
            page.locator("button:has-text('Check in')").click()
            page.wait_for_timeout(500)
            flash2 = page.locator('.visit-flash').inner_text() if page.locator('.visit-flash').count() else ''
            dba2 = getdb(page)
            rec(OUT, FAILS, 'a3_attendance_unknown_id',
                'unknown' in flash2.lower()
                and len(dba2['attendance']) == len(dba1['attendance']),
                f"flash={flash2[:70]!r} rows_unchanged={len(dba2['attendance']) == len(dba1['attendance'])}")

            # crafted expiry (independent oracle: endDate in the past → expired)
            dbx = getdb(page)
            subx = next(s for s in dbx['subscriptions']
                        if s['id'] == active_member.get('currentSubscriptionId'))
            old_end = subx['endDate']
            subx['endDate'] = add_days(today, -5)
            setdb(page, dbx)
            page.goto(BASE + f"/members/{active_member['id']}", wait_until='networkidle')
            page.wait_for_timeout(800)
            pbody = page.locator('body').inner_text()
            oracle = access_state({**subx, 'endDate': add_days(today, -5)}, today)
            rec(OUT, FAILS, 'a3_expiry_state_visible',
                oracle == 'expired' and 'expired' in pbody.lower() and 'ended' in pbody.lower(),
                f"member={active_member['memberId']} endDate {old_end}→{subx['endDate']} "
                f"oracle={oracle} ui_expired={'expired' in pbody.lower()}")
            shot(page, 'a3_expiry_state')

            # expired member check-in blocked
            page.goto(BASE + '/attendance', wait_until='networkidle')
            page.wait_for_timeout(600)
            page.locator("input[placeholder='TW-0101']").fill(active_member['memberId'])
            page.locator("button:has-text('Check in')").click()
            page.wait_for_timeout(600)
            flash3 = page.locator('.visit-flash').inner_text() if page.locator('.visit-flash').count() else ''
            dba3 = getdb(page)
            rec(OUT, FAILS, 'a3_attendance_expired_blocked',
                'rejected' in flash3.lower() and 'expired' in flash3.lower()
                and len(dba3['attendance']) == len(dba2['attendance']),
                f"flash={flash3[:90]!r} rows_unchanged={len(dba3['attendance']) == len(dba2['attendance'])}")

        # ---------------- G. Backup export → delete → restore roundtrip ----------------
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(500)
        page.locator("button:has-text('Data Management')").click()
        page.wait_for_timeout(400)
        with page.expect_download() as dl:
            page.locator("button:has-text('Export backup')").click()
        dl_path = dl.value.path()
        with open(dl_path) as f:
            backup = json.load(f)
        rec(OUT, FAILS, 'a3_backup_export',
            'members' in backup and 'settings' in backup
            and len(backup.get('members', [])) == 69,
            f"has_members={'members' in backup} has_settings={'settings' in backup} "
            f"members={len(backup.get('members', []))}")

        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(500)
        page.locator("input[placeholder*='Search name']").fill(f'{fname} {lname}')
        page.wait_for_timeout(400)
        page.locator("tr.clickable", has_text=created_mid).first.locator(
            "button[title='Delete member']").click()
        page.wait_for_timeout(400)
        click_confirm(page, 'Delete member')
        page.wait_for_timeout(900)
        dbd = getdb(page)
        rec(OUT, FAILS, 'a3_member_delete',
            len(dbd['members']) == 68
            and not any(m['id'] == created_id for m in dbd['members']),
            f"members={len(dbd['members'])} "
            f"custom_gone={not any(m['id'] == created_id for m in dbd['members'])}")

        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(400)
        page.locator("button:has-text('Data Management')").click()
        page.wait_for_timeout(300)
        page.locator("input[type='file']").first.set_input_files(dl_path)
        page.wait_for_timeout(1500)
        dbr = getdb(page)
        rec(OUT, FAILS, 'a3_backup_restore_roundtrip',
            any(m['id'] == created_id for m in dbr['members'])
            and len(dbr['members']) == 69 and toast_has(page, 'Backup restored'),
            f"members={len(dbr['members'])} "
            f"custom_back={any(m['id'] == created_id for m in dbr['members'])}")
        shot(page, 'a3_restore_done')

        # ---------------- H. Demo reset restores pristine seed ----------------
        page.locator("button:has-text('Reset demo data')").first.click()
        page.locator(".modal").wait_for(timeout=5000)
        click_confirm(page, 'Reset everything')  # 'Reset demo data' → confirm dialog
        page.wait_for_timeout(1800)
        dbz = getdb(page)
        zids = sorted(m['id'] for m in dbz['members'])
        zinv = json.dumps(sorted(
            (i['id'], i['total'], i['amountPaid'], i['status']) for i in dbz['invoices']),
            sort_keys=True)
        rec(OUT, FAILS, 'a3_demo_reset_restores_seed',
            zids == pristine_ids and zinv == pristine_inv
            and len(dbz['payments']) == pristine_pay
            and dbz['settings']['timeZone'] == 'Asia/Karachi'
            and toast_has(page, 'Demo data reset'),
            f"members={len(zids)} ids_match={zids == pristine_ids} "
            f"invoices_match={zinv == pristine_inv} "
            f"payments {len(dbz['payments'])}=={pristine_pay} tz={dbz['settings']['timeZone']}")
        shot(page, 'a3_demo_reset')

        # ---------------- I. Console clean ----------------
        rec(OUT, FAILS, 'a3_console_errors_zero', len(errors) == 0, f"errors={errors[:5]}")

        browser.close()

    return save(OUT, FAILS, 'a3_core_workflows.json')


if __name__ == '__main__':
    sys.exit(main())
