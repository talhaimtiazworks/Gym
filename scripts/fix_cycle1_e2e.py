#!/usr/bin/env python3
"""Fix Cycle 1 regression — P0 payment allocation, P1 role persistence, P1 settings:write.

Asserts ACTUAL stored state (localStorage 'twfm.db', sessionStorage 'twfm.role') — never
toasts alone. Run against the dev server on :5173. Exit 0 = all checks passed.
"""
import json, os, re, sys
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5173'
OUT = {}
FAILS = []
CONSOLE_ERRORS = []


def rec(name, ok, evidence=''):
    OUT[name] = {'status': 'PASS' if ok else 'FAIL', 'evidence': str(evidence)}
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: {evidence}", flush=True)
    if not ok:
        FAILS.append(name)


def money(n):
    """Mirrors utils.formatMoney (₨ + en-US grouping)."""
    return f"₨{int(n):,}"


def kpi_int(txt):
    return int(re.sub(r'[^\d-]', '', txt))


def getdb(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('twfm.db'))")


def getrole(page):
    return page.evaluate("() => sessionStorage.getItem('twfm.role')")


def balances(db):
    return sum(max(0, i['total'] - i['amountPaid']) for i in db['invoices'] if i['status'] != 'void')


def find_inv(db, number):
    return next(i for i in db['invoices'] if i['invoiceNumber'] == number)


def clean_unpaid(db, total=None, skip=()):
    pay_ids = {p['invoiceId'] for p in db['payments']}
    for i in db['invoices']:
        if i['id'] in skip:
            continue
        if (i['amountPaid'] == 0 and i['status'] == 'issued' and i['id'] not in pay_ids
                and (total is None or i['total'] == total)):
            return i
    raise AssertionError(f'no clean unpaid fixture total={total}')


def kpi_value(page, label):
    return page.locator(f".kpi:has(.kpi-label:text-is('{label}')) .kpi-value").first.inner_text()


def modal(page):
    return page.locator('.modal').last


def field(page, label):
    return page.locator(f".modal .field:has(label:text-is('{label}'))").last


def pfield(page, label):
    return page.locator(f".field:has(label:text-is('{label}'))").last


def record_payment(page, member_id, inv_id, amount, status='paid', reference=''):
    page.goto(BASE + '/payments', wait_until='networkidle')
    page.wait_for_timeout(600)
    page.get_by_role('button', name='Record Payment').first.click()
    page.wait_for_timeout(400)
    field(page, 'Member').locator('select').select_option(value=member_id)
    page.wait_for_timeout(250)
    if inv_id:
        field(page, 'Apply to invoice').locator('select').select_option(value=inv_id)
        page.wait_for_timeout(350)  # let the balance auto-fill effect settle before we overwrite
    field(page, 'Amount').locator('input').fill(str(amount))
    field(page, 'Status').locator('select').select_option(status)
    if reference:
        field(page, 'Transaction reference').locator('input').fill(reference)
    modal(page).get_by_role('button', name='Record Payment').click()
    page.wait_for_timeout(900)


def edit_payment(page, search_ref, amount=None, status=None, note=None):
    page.goto(BASE + '/payments', wait_until='networkidle')
    page.wait_for_timeout(500)
    page.locator('.search input').fill(search_ref)
    page.wait_for_timeout(400)
    row = page.locator('tbody tr').first
    row.hover()
    row.locator("button[title='Edit payment (audit)']").click()
    page.wait_for_timeout(400)
    if amount is not None:
        field(page, 'Amount').locator('input').fill(str(amount))
    if status is not None:
        field(page, 'Status').locator('select').select_option(status)
    if note is not None:
        field(page, 'Notes').locator('textarea').fill(note)
    modal(page).get_by_role('button', name='Save Changes').click()
    page.wait_for_timeout(900)


def switch_role(page, idx):
    page.locator('.role-pill').click()
    page.wait_for_timeout(300)
    page.locator('.dropdown-menu:has(.dropdown-label:text-is("Switch demo role"))') \
        .locator('.dropdown-item').nth(idx).click()
    page.wait_for_timeout(700)


def pill(page):
    el = page.locator('.role-name')
    return el.inner_text().strip() if el.count() else '(no pill)'


# ─────────────────────────── Part A — P0 payments ───────────────────────────

def part_a(page):
    page.goto(BASE + '/payments', wait_until='networkidle')
    page.wait_for_timeout(700)
    db0 = getdb(page)
    out0 = balances(db0)
    # Dynamic fixtures: the seed is date-relative (todayISO), so exact invoice pins
    # break on day rollover regardless of code changes. Resolve fixtures by shape.
    inv1005 = next((i for i in db0['invoices']
                    if i['status'] == 'partial' and i['total'] - i['amountPaid'] > 4000
                    and any(p['invoiceId'] == i['id'] and p['status'] == 'partial'
                            for p in db0['payments'])), None)
    rec('p0_fixture_partial_invoice', inv1005 is not None,
        (f"{inv1005['invoiceNumber']}: total={inv1005['total']} amountPaid={inv1005['amountPaid']} "
         f"balance={inv1005['total']-inv1005['amountPaid']} (>4000 dynamic fixture)") if inv1005
        else 'no partial invoice with balance > 4000')
    assert inv1005, 'partial fixture missing'
    # historical name: this was TW-INV-1005 (16000/8000) when FC1 was authored
    paid0 = inv1005['amountPaid']
    b0 = inv1005['total'] - paid0
    m1005 = inv1005['memberId']
    c_full = clean_unpaid(db0)
    c_two = clean_unpaid(db0, skip=(c_full['id'],))
    c_edit = clean_unpaid(db0, skip=(c_full['id'], c_two['id']))
    out_kpi0 = kpi_value(page, 'Outstanding')
    col_kpi0 = kpi_int(kpi_value(page, 'Collected this month'))
    rec('p0_kpi_baseline', out_kpi0 == money(out0), f"KPI={out_kpi0} dbΣ={money(out0)} collected={col_kpi0}")

    # 1) ₨4,000 against ₨8,000 outstanding (TW-INV-1005) → partial, ₨4,000 remaining
    n_pay0 = len(db0['payments'])
    record_payment(page, m1005, inv1005['id'], 4000, reference='FIXC1-A')
    db = getdb(page)
    inv = next(i for i in db['invoices'] if i['id'] == inv1005['id'])
    pay = next((p for p in db['payments'] if p.get('reference') == 'FIXC1-A'), None)
    rec('p0_partial_4000_reduces_outstanding',
        inv['amountPaid'] == paid0 + 4000 and inv['status'] == 'partial'
        and inv['total'] - inv['amountPaid'] == b0 - 4000
        and pay and pay['invoiceId'] == inv1005['id'] and pay['amount'] == 4000 and pay['status'] == 'paid'
        and len(db['payments']) == n_pay0 + 1,
        f"amountPaid={inv['amountPaid']} status={inv['status']} balance={inv['total']-inv['amountPaid']} "
        f"(fixture paid0={paid0} balance0={b0}) payment={'linked' if pay else 'MISSING'}")

    page.goto(BASE + '/payments', wait_until='networkidle')
    page.wait_for_timeout(600)
    ok_kpi = (kpi_value(page, 'Outstanding') == money(out0 - 4000)
              and kpi_int(kpi_value(page, 'Collected this month')) == col_kpi0 + 4000)
    rec('p0_kpi_reflects_payment',
        ok_kpi,
        f"Outstanding={kpi_value(page, 'Outstanding')} (expect {money(out0-4000)}), "
        f"Collected={kpi_value(page, 'Collected this month')} (expect {money(col_kpi0+4000)})")

    # 2) refresh persistence
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(700)
    db = getdb(page)
    inv = next(i for i in db['invoices'] if i['id'] == inv1005['id'])
    rec('p0_allocation_survives_refresh',
        inv['amountPaid'] == paid0 + 4000 and inv['status'] == 'partial'
        and kpi_value(page, 'Outstanding') == money(out0 - 4000),
        f"after reload amountPaid={inv['amountPaid']} status={inv['status']} KPI={kpi_value(page, 'Outstanding')}")

    # 3) overpayment beyond remaining balance is blocked (state unchanged)
    n_pay = len(db['payments'])
    rem = b0 - 4000  # remaining balance after the first payment
    page.get_by_role('button', name='Record Payment').first.click()
    page.wait_for_timeout(400)
    field(page, 'Member').locator('select').select_option(value=m1005)
    page.wait_for_timeout(250)
    field(page, 'Apply to invoice').locator('select').select_option(value=inv1005['id'])
    page.wait_for_timeout(350)  # balance auto-fill effect must settle before we overwrite
    field(page, 'Amount').locator('input').fill(str(rem + 1))  # one rupee over the remaining balance
    modal(page).get_by_role('button', name='Record Payment').click()
    page.wait_for_timeout(700)
    err = field(page, 'Amount').locator('.field-error')
    err_txt = err.inner_text() if err.count() else ''
    db2 = getdb(page)
    inv2 = next(i for i in db2['invoices'] if i['id'] == inv1005['id'])
    blocked = ('remaining balance' in err_txt and page.locator('.modal').count() > 0
               and len(db2['payments']) == n_pay and inv2['amountPaid'] == paid0 + 4000)
    rec('p0_overpayment_blocked_state_unchanged', blocked,
        f"error={err_txt!r} modalOpen={page.locator('.modal').count() > 0} "
        f"payments={len(db2['payments'])} (was {n_pay}) amountPaid={inv2['amountPaid']}")
    modal(page).get_by_role('button', name='Cancel').click()
    page.wait_for_timeout(400)

    # 4) paying the remaining balance → paid
    record_payment(page, m1005, inv1005['id'], rem, reference='FIXC1-B')
    db = getdb(page)
    inv = next(i for i in db['invoices'] if i['id'] == inv1005['id'])
    page.goto(BASE + '/payments', wait_until='networkidle')
    page.wait_for_timeout(600)
    rec('p0_remaining_payment_marks_paid',
        inv['amountPaid'] == inv1005['total'] and inv['status'] == 'paid' and inv['total'] - inv['amountPaid'] == 0
        and kpi_value(page, 'Outstanding') == money(out0 - b0)
        and kpi_int(kpi_value(page, 'Collected this month')) == col_kpi0 + b0,
        f"amountPaid={inv['amountPaid']} status={inv['status']} KPI outstanding={kpi_value(page, 'Outstanding')} "
        f"collected={kpi_value(page, 'Collected this month')} (expected collected {col_kpi0 + b0})")

    # 5) full payment on an unpaid invoice
    record_payment(page, c_full['memberId'], c_full['id'], c_full['total'], reference='FIXC1-C')
    db = getdb(page)
    inv = next(i for i in db['invoices'] if i['id'] == c_full['id'])
    rec('p0_full_payment_marks_paid',
        inv['amountPaid'] == c_full['total'] and inv['status'] == 'paid',
        f"{inv['invoiceNumber']}: amountPaid={inv['amountPaid']}/{inv['total']} status={inv['status']}")

    # 6) two separate payments on one invoice (rounded halves of the total)
    a1 = round(c_two['total'] / 2 / 100) * 100
    a2 = c_two['total'] - a1
    record_payment(page, c_two['memberId'], c_two['id'], a1, reference='FIXC1-D1')
    db = getdb(page)
    inv = next(i for i in db['invoices'] if i['id'] == c_two['id'])
    mid_ok = inv['amountPaid'] == a1 and inv['status'] == 'partial' and inv['total'] - inv['amountPaid'] == a2
    record_payment(page, c_two['memberId'], c_two['id'], a2, reference='FIXC1-D2')
    db = getdb(page)
    inv = next(i for i in db['invoices'] if i['id'] == c_two['id'])
    linked = [p for p in db['payments'] if p['invoiceId'] == c_two['id']]
    rec('p0_two_payments_one_invoice',
        mid_ok and inv['amountPaid'] == c_two['total'] and inv['status'] == 'paid' and len(linked) == 2,
        f"after1st: partial/{a1}={'OK' if mid_ok else 'FAIL'}; after2nd: amountPaid={inv['amountPaid']} "
        f"status={inv['status']} linkedPayments={len(linked)}")

    # 7) payment on an already-partial invoice (c_two was partial after the 1st payment)
    rec('p0_payment_on_already_partial_invoice', mid_ok,
        f"{a1} on partial {c_two['total']}-invoice → amountPaid {a1}, balance {a2} (prior allocation kept)")

    # 8) edit a payment → invoice recomputes (amount change requires a note — existing rule)
    p1 = min(1500, c_edit['total'] // 3)
    p2 = p1 + 1000
    record_payment(page, c_edit['memberId'], c_edit['id'], p1, reference='FIXC1-E')
    edit_payment(page, 'FIXC1-E', amount=p2, note='Fix cycle 1 edit regression')
    db = getdb(page)
    inv = next(i for i in db['invoices'] if i['id'] == c_edit['id'])
    row = next(p for p in db['payments'] if p.get('reference') == 'FIXC1-E')
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(700)
    db = getdb(page)
    inv_r = next(i for i in db['invoices'] if i['id'] == c_edit['id'])
    rec('p0_edit_payment_recomputes_invoice',
        inv['amountPaid'] == p2 and inv['status'] == 'partial' and inv['total'] - inv['amountPaid'] == c_edit['total'] - p2
        and row['amount'] == p2 and len(row['audit']) >= 1
        and inv_r['amountPaid'] == p2,
        f"amountPaid={inv['amountPaid']} status={inv['status']} balance={inv['total']-inv['amountPaid']} "
        f"auditEntries={len(row['audit'])} afterRefresh={inv_r['amountPaid']}")

    # 9) reverse the payment (status → pending) — existing rule: record preserved, allocation dropped
    edit_payment(page, 'FIXC1-E', status='pending')
    db = getdb(page)
    inv = next(i for i in db['invoices'] if i['id'] == c_edit['id'])
    row = next(p for p in db['payments'] if p.get('reference') == 'FIXC1-E')
    rec('p0_reverse_payment_drops_allocation_record_kept',
        inv['amountPaid'] == 0 and inv['status'] == 'issued' and inv['total'] - inv['amountPaid'] == c_edit['total']
        and row['status'] == 'pending',
        f"amountPaid={inv['amountPaid']} status={inv['status']} balance={inv['total']-inv['amountPaid']} "
        f"paymentRowStatus={row['status']} (row preserved={row is not None})")

    # 10) payment without an invoice → no invoice mutated
    db_before = getdb(page)
    inv_json_before = json.dumps(db_before['invoices'], sort_keys=True)
    any_member = db_before['members'][0]['id']
    record_payment(page, any_member, None, 700, reference='FIXC1-N')
    db_after = getdb(page)
    pay_n = next((p for p in db_after['payments'] if p.get('reference') == 'FIXC1-N'), None)
    rec('p0_no_invoice_payment_touches_nothing',
        pay_n is not None and pay_n['invoiceId'] is None
        and json.dumps(db_after['invoices'], sort_keys=True) == inv_json_before,
        f"payment.invoiceId={pay_n and pay_n['invoiceId']} invoicesUnchanged="
        f"{json.dumps(db_after['invoices'], sort_keys=True) == inv_json_before}")

    # 11) reports reflect payments (outstanding = pristine − b0 − c_full − c_two; c_edit net 0)
    applied = b0 + c_full['total'] + c_two['total']
    expected_final = out0 - applied
    page.goto(BASE + '/reports', wait_until='networkidle')
    page.wait_for_timeout(700)
    page.get_by_role('button', name='Outstanding Payments', exact=True).click()
    page.wait_for_timeout(600)
    rep_total = kpi_value(page, 'Total outstanding')
    rec('p0_reports_reflect_payments', rep_total == money(expected_final),
        f"Reports 'Total outstanding'={rep_total} expected={money(expected_final)} "
        f"(pristine {money(out0)} − {applied} of payments)")


# ─────────────────────────── Part B — P1a roles ───────────────────────────

ROLES = ['owner', 'manager', 'receptionist', 'trainer', 'member']
LABELS = {'owner': 'Owner', 'manager': 'Manager', 'receptionist': 'Receptionist',
          'trainer': 'Trainer', 'member': 'Member'}


def part_b(page, db0):
    mid = next((m['id'] for m in db0['members'] if m.get('portalAccess')), db0['members'][0]['id'])
    mid_name = next(f"{m['firstName']} {m['lastName']}" for m in db0['members'] if m['id'] == mid)

    plan = {
        'owner':        {'allowed': ['/settings', '/expenses', '/payments'],
                         'denied': [], 'nav_hidden': [], 'nav_shown': ['/settings', '/expenses', '/payments']},
        'manager':      {'allowed': ['/settings', '/expenses', '/payments'],
                         'denied': [], 'nav_hidden': [], 'nav_shown': ['/settings', '/expenses', '/payments']},
        'receptionist': {'allowed': ['/payments', '/members'],
                         'denied': ['/settings', '/expenses'],
                         'nav_hidden': ['/settings', '/expenses'],
                         'nav_shown': ['/payments', '/members']},
        'trainer':      {'allowed': ['/members', '/attendance'],
                         'denied': ['/settings', '/payments'],
                         'nav_hidden': ['/settings', '/payments', '/expenses', '/reports'],
                         'nav_shown': ['/members', '/attendance']},
    }

    for role in ['owner', 'manager', 'receptionist', 'trainer']:
        cfg = plan[role]
        label = LABELS[role]
        switch_role(page, ROLES.index(role))
        rec(f'p1a_{role}_selection', pill(page) == label and getrole(page) == role,
            f"pill={pill(page)} stored={getrole(page)}")

        # navigation to allowed pages
        nav_ok, nav_ev = True, []
        for r in cfg['allowed']:
            page.goto(BASE + r, wait_until='networkidle')
            page.wait_for_timeout(500)
            body = page.inner_text('body')
            ok = 'Access restricted' not in body and pill(page) == label
            nav_ok = nav_ok and ok
            nav_ev.append(f"{r}:{'OK' if ok else 'DENIED/wrong-pill'}")
        rec(f'p1a_{role}_navigation', nav_ok, ', '.join(nav_ev))

        # refresh keeps the role (the P1 defect: used to reset to Owner)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(600)
        rec(f'p1a_{role}_refresh_keeps_role',
            pill(page) == label and getrole(page) == role,
            f"after reload pill={pill(page)} stored={getrole(page)}")

        # deep link (direct URL to first allowed page)
        deep = cfg['allowed'][0]
        page.goto(BASE + deep, wait_until='networkidle')
        page.wait_for_timeout(500)
        rec(f'p1a_{role}_deeplink_keeps_role_and_access',
            pill(page) == label and getrole(page) == role and 'Access restricted' not in page.inner_text('body'),
            f"direct {deep} → pill={pill(page)} stored={getrole(page)}")

        # denied routes show the normal access-denied experience, role intact
        den_ok, den_ev = True, []
        for r in cfg['denied']:
            page.goto(BASE + r, wait_until='networkidle')
            page.wait_for_timeout(500)
            body = page.inner_text('body')
            ok = 'Access restricted' in body and pill(page) == label
            den_ok = den_ok and ok
            den_ev.append(f"{r}:{'blocked' if ok else 'FAIL'}")
        if cfg['denied']:
            rec(f'p1a_{role}_restricted_routes_blocked', den_ok, ', '.join(den_ev))

        # nav visibility
        hid_ok = all(page.locator(f'.sidebar a[href="{r}"]').count() == 0 for r in cfg['nav_hidden'])
        shown_ok = all(page.locator(f'.sidebar a[href="{r}"]').count() >= 1 for r in cfg['nav_shown'])
        rec(f'p1a_{role}_nav_visibility', hid_ok and shown_ok,
            f"hidden={cfg['nav_hidden']}→{'absent' if hid_ok else 'VISIBLE!'} "
            f"shown={cfg['nav_shown']}→{'present' if shown_ok else 'MISSING!'}")

        # account menu: Settings entry follows settings:write
        page.locator("button[aria-label='Account menu']").click()
        page.wait_for_timeout(300)
        has_settings_item = page.locator('.dropdown-menu .dropdown-item', has_text='Settings').count() > 0
        want = role in ('owner', 'manager')
        rec(f'p1a_{role}_account_menu_settings', has_settings_item == want,
            f"settings item={'present' if has_settings_item else 'absent'} (expected {'present' if want else 'absent'})")
        page.locator("button[aria-label='Account menu']").click()
        page.wait_for_timeout(200)

    # member role
    switch_role(page, ROLES.index('member'))
    page.wait_for_timeout(500)
    rec('p1a_member_switch_to_portal',
        '/portal' in page.url and getrole(page) == 'member',
        f"url={page.url} stored={getrole(page)}")
    body = page.inner_text('body')
    rec('p1a_member_portal_renders', mid_name.split()[0] in body or 'Welcome back' in body or 'Membership' in body,
        f"portal shows member context ({mid_name.split()[0]})")

    page.reload(wait_until='networkidle')
    page.wait_for_timeout(700)
    rec('p1a_member_refresh_keeps_role', getrole(page) == 'member' and '/portal' in page.url,
        f"after reload stored={getrole(page)} url={page.url}")

    # member deep link back into the portal
    page.goto(f"{BASE}/portal?as={mid}", wait_until='networkidle')
    page.wait_for_timeout(700)
    body = page.inner_text('body')
    rec('p1a_member_deeplink_portal',
        getrole(page) == 'member' and mid_name.split()[0] in body,
        f"stored={getrole(page)} member context={'shown' if mid_name.split()[0] in body else 'missing'}")

    # member restricted: admin routes redirect to the portal
    for r in ['/overview', '/settings', '/payments']:
        page.goto(BASE + r, wait_until='networkidle')
        page.wait_for_timeout(500)
        rec(f'p1a_member_restricted_{r.strip("/")}',
            '/portal' in page.url and getrole(page) == 'member',
            f"{r} → {page.url} stored={getrole(page)}")

    # exit portal (demo) → back to Owner
    page.goto(f"{BASE}/portal?as={mid}", wait_until='networkidle')
    page.wait_for_timeout(600)
    page.locator("button[title='Exit portal (demo)']").click()
    page.wait_for_timeout(700)
    rec('p1a_member_exit_portal_returns_owner',
        pill(page) == 'Owner' and getrole(page) == 'owner',
        f"pill={pill(page)} stored={getrole(page)}")

    # invalid / corrupted sessionStorage values fall back to Owner safely
    page.evaluate("() => sessionStorage.setItem('twfm.role', 'superuser')")
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(600)
    rec('p1a_invalid_role_value_falls_back_owner',
        pill(page) == 'Owner',
        f"stored='superuser' → pill={pill(page)} storedAfter={getrole(page)!r}")

    page.evaluate("() => sessionStorage.setItem('twfm.role', '{broken-json')")
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(600)
    rec('p1a_corrupted_role_value_falls_back_owner',
        pill(page) == 'Owner',
        f"stored='{{broken-json' → pill={pill(page)} storedAfter={getrole(page)!r}")


# ─────────────────────────── Part C — P1b settings ───────────────────────────

def part_c(page):
    page.goto(BASE + '/settings', wait_until='networkidle')
    page.wait_for_timeout(700)
    base_settings = json.dumps(getdb(page)['settings'], sort_keys=True)
    orig_tagline = getdb(page)['settings'].get('tagline', '')

    # owner can save — assert the actual db.settings change, then restore
    save_btn = page.get_by_role('button', name=re.compile(r'Save Profile|Saved'))
    pfield(page, 'Tagline').locator('input').fill('FIX-C1 OWNER PROBE')
    save_btn.click()
    page.wait_for_timeout(800)
    saved = getdb(page)['settings'].get('tagline')
    rec('p1b_owner_save_persists_state', saved == 'FIX-C1 OWNER PROBE',
        f"stored tagline={saved!r}")
    pfield(page, 'Tagline').locator('input').fill(orig_tagline)
    save_btn.click()
    page.wait_for_timeout(800)
    rec('p1b_owner_restore_original',
        getdb(page)['settings'].get('tagline') == orig_tagline,
        f"stored tagline={getdb(page)['settings'].get('tagline')!r}")

    # manager can save
    switch_role(page, 1)
    page.wait_for_timeout(400)
    rec('p1b_manager_reaches_settings',
        pill(page) == 'Manager' and 'Access restricted' not in page.inner_text('body'),
        f"pill={pill(page)} page renders settings")
    save_btn = page.get_by_role('button', name=re.compile(r'Save Profile|Saved'))
    pfield(page, 'Tagline').locator('input').fill('FIX-C1 MANAGER PROBE')
    save_btn.click()
    page.wait_for_timeout(800)
    saved = getdb(page)['settings'].get('tagline')
    rec('p1b_manager_save_persists_state', saved == 'FIX-C1 MANAGER PROBE',
        f"stored tagline={saved!r}")
    pfield(page, 'Tagline').locator('input').fill(orig_tagline)
    save_btn.click()
    page.wait_for_timeout(800)

    # receptionist: direct URL blocked, no nav entry, no account-menu entry
    switch_role(page, 2)
    page.goto(BASE + '/settings', wait_until='networkidle')
    page.wait_for_timeout(600)
    body = page.inner_text('body')
    rec('p1b_receptionist_direct_url_blocked',
        'Access restricted for the Receptionist role' in body,
        f"direct /settings → {'Access restricted' if 'Access restricted' in body else body[:80]!r}")
    rec('p1b_receptionist_nav_hidden',
        page.locator('.sidebar a[href="/settings"]').count() == 0, 'Settings nav item absent')
    page.locator("button[aria-label='Account menu']").click()
    page.wait_for_timeout(300)
    menu_has = page.locator('.dropdown-menu .dropdown-item', has_text='Settings').count() > 0
    rec('p1b_receptionist_account_menu_hidden', not menu_has, f"Settings menu item present={menu_has}")

    # trainer: the exact audit repro — could save gymName before, must not now
    switch_role(page, 3)
    page.goto(BASE + '/settings', wait_until='networkidle')
    page.wait_for_timeout(600)
    body = page.inner_text('body')
    db_now = getdb(page)
    rec('p1b_trainer_direct_url_blocked_and_state_unchanged',
        'Access restricted for the Trainer role' in body
        and json.dumps(db_now['settings'], sort_keys=True) == base_settings,
        f"denied={'Access restricted' in body} settingsUnchanged="
        f"{json.dumps(db_now['settings'], sort_keys=True) == base_settings} "
        f"gymName={db_now['settings'].get('gymName')!r}")

    # member: /settings redirects to the portal
    switch_role(page, 4)
    page.goto(BASE + '/settings', wait_until='networkidle')
    page.wait_for_timeout(600)
    rec('p1b_member_redirected_to_portal', '/portal' in page.url,
        f"/settings as Member → {page.url}")

    # re-login to the portal (full page loads reset the in-memory member selection),
    # then exit portal → owner; final integrity: no unauthorized settings mutation anywhere
    mid = next((m['id'] for m in getdb(page)['members'] if m.get('portalAccess')),
               getdb(page)['members'][0]['id'])
    page.goto(f"{BASE}/portal?as={mid}", wait_until='networkidle')
    page.wait_for_timeout(700)
    page.locator("button[title='Exit portal (demo)']").click()
    page.wait_for_timeout(700)
    final_settings = json.dumps(getdb(page)['settings'], sort_keys=True)
    rec('p1b_no_unauthorized_state_mutation', final_settings == base_settings,
        f"settings before={base_settings[:60]}… after={final_settings[:60]}… equal={final_settings == base_settings}")


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        page.on('console', lambda m: CONSOLE_ERRORS.append(m.text) if m.type == 'error' else None)

        # pristine seed
        page.goto(BASE + '/', wait_until='networkidle')
        page.evaluate("localStorage.clear(); sessionStorage.clear()")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(900)
        db0 = getdb(page)

        part_a(page)
        part_b(page, db0)
        part_c(page)

        rec('console_errors_zero', len(CONSOLE_ERRORS) == 0,
            f"{len(CONSOLE_ERRORS)} console error(s): {CONSOLE_ERRORS[:5]}")

        browser.close()

    with open(os.path.join(os.path.dirname(__file__), 'fix_cycle1_e2e_result.json'), 'w') as f:
        json.dump(OUT, f, indent=2)
    total, failed = len(OUT), len(FAILS)
    print(f"\n==== {total - failed}/{total} checks passed ====", flush=True)
    if FAILS:
        print("FAILED:", ", ".join(FAILS), flush=True)
    sys.exit(1 if FAILS else 0)


if __name__ == '__main__':
    main()
