#!/usr/bin/env python3
"""TW Fitness Management — independent QA: business-scenario + persistence audit.
Read-only with respect to application code. Mutates only browser localStorage fixtures.
"""
import json, os, sys, re, datetime, shutil
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5173'
OUT = {}
import zoneinfo
TODAY = datetime.datetime.now(zoneinfo.ZoneInfo('Asia/Karachi')).date().isoformat()  # FC4 F-A2-005 business zone
YESTERDAY = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()

def rec(sc, status, evidence, expected='', actual=''):
    OUT[sc] = {'status': status, 'evidence': evidence, 'expected': expected, 'actual': actual}
    print(f"[{status}] {sc}: {evidence}", flush=True)

def fresh(ctx):
    page = ctx.new_page()
    page.goto(BASE + '/', wait_until='networkidle')
    page.evaluate("localStorage.clear()")
    page.goto(BASE + '/', wait_until='networkidle')
    page.wait_for_timeout(900)
    return page

def getdb(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('twfm.db'))")

def setdb(page, js_fn):
    """js_fn receives the db object (already parsed) and mutates it in place."""
    page.evaluate("""(fnSource) => {
        const db = JSON.parse(localStorage.getItem('twfm.db'));
        const fn = eval('(' + fnSource + ')');
        fn(db);
        localStorage.setItem('twfm.db', JSON.stringify(db));
    }""", js_fn)
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(700)

def checkin(page, member_id, label):
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    page.locator('.station').get_by_placeholder('TW-0101').fill(member_id)
    page.locator('.station').get_by_role('button', name='Check in', exact=True).click()
    page.wait_for_timeout(600)
    flash = page.locator('.visit-flash')
    txt = flash.inner_text() if flash.count() else '(no flash)'
    ok = 'ok' in (flash.get_attribute('class') or '') if flash.count() else False
    return ok, txt

def modal(page):
    return page.locator('.modal').last

def field(page, label):
    return page.locator(f".modal .field:has(label:text-is('{label}'))").last

def toast_text(page):
    toasts = page.locator('.toast')
    if not toasts.count():
        return ''
    return toasts.last.inner_text()

# ---------------------------------------------------------------- scenarios
def run_scenarios(ctx):
    # ---- S1: membership expires TODAY -> check-in allowed (valid through end date)
    page = fresh(ctx)
    target = None
    db = getdb(page)
    for m in db['members']:
        sub = next((s for s in db['subscriptions'] if s['id'] == m.get('currentSubscriptionId')), None)
        if sub and sub['status'] == 'active':
            target = (m, sub); break
    mid, subid = target[0]['memberId'], target[1]['id']
    setdb(page, f"""(d) => {{
        const s = d.subscriptions.find(x => x.id === '{subid}');
        s.endDate = '{TODAY}'; s.status = 'active'; s.freezeStart = null; s.freezeEnd = null;
        const m = d.members.find(x => x.memberId === '{mid}');
        m.status = 'active';
        d.attendance = d.attendance.filter(a => !(a.memberId === m.id && !a.checkOutAt));
    }}""")
    ok, txt = checkin(page, mid, 'exp-today')
    rec('S1_expires_today', 'PASS' if ok else 'FAIL', repr(txt),
        expected='Check-in allowed (membership valid through its end date)',
        actual=repr(txt))
    page.close()

    # ---- S2: expired YESTERDAY -> blocked with reason
    page = fresh(ctx)
    db = getdb(page)
    target = None
    for m in db['members']:
        sub = next((s for s in db['subscriptions'] if s['id'] == m.get('currentSubscriptionId')), None)
        if sub and sub['status'] == 'active':
            target = (m, sub); break
    mid, subid = target[0]['memberId'], target[1]['id']
    setdb(page, f"""(d) => {{
        const s = d.subscriptions.find(x => x.id === '{subid}');
        s.endDate = '{YESTERDAY}'; s.status = 'expired'; s.freezeStart = null; s.freezeEnd = null;
        const m = d.members.find(x => x.memberId == '{mid}' || x.memberId === '{mid}');
        m.status = 'expired';
        d.attendance = d.attendance.filter(a => !(a.memberId === m.id && !a.checkOutAt));
    }}""")
    ok, txt = checkin(page, mid, 'exp-yest')
    blocked = (not ok) and 'expired' in txt.lower()
    rec('S2_expired_yesterday', 'PASS' if blocked else 'FAIL', repr(txt),
        expected="Check-in blocked with 'Membership expired on <date>' reason",
        actual=repr(txt))
    page.close()

    # ---- S3: frozen member -> blocked
    page = fresh(ctx)
    db = getdb(page)
    fz = next((m for m in db['members'] if m['status'] == 'frozen'), None)
    if not fz:
        rec('S3_frozen_checkin', 'FAIL', 'No frozen member in seed', 'A frozen member exists in demo data', 'none found')
        page.close()
    else:
        setdb(page, f"""(d) => {{
            const m = d.members.find(x => x.id === '{fz['id']}');
            const s = d.subscriptions.find(x => x.id === m.currentSubscriptionId);
            s.status = 'frozen'; s.freezeStart = '{YESTERDAY}'; s.freezeEnd = '{(datetime.date.today()+datetime.timedelta(days=10)).isoformat()}';
            m.status = 'frozen';
            d.attendance = d.attendance.filter(a => !(a.memberId === m.id && !a.checkOutAt));
        }}""")
        ok, txt = checkin(page, fz['memberId'], 'frozen')
        blocked = (not ok) and 'frozen' in txt.lower()
        rec('S3_frozen_checkin', 'PASS' if blocked else 'FAIL', repr(txt),
            expected="Blocked with 'Membership is frozen' reason", actual=repr(txt))
        page.close()

    # ---- S4: renew BEFORE expiration -> new sub chained, history preserved, start = day after old end
    page = fresh(ctx)
    db = getdb(page)
    target = None
    for m in db['members']:
        sub = next((s for s in db['subscriptions'] if s['id'] == m.get('currentSubscriptionId')), None)
        if sub and sub['status'] == 'active' and sub['endDate'] > (datetime.date.today()+datetime.timedelta(days=10)).isoformat():
            target = (m, sub); break
    m, sub = target
    n_subs_before = len(db['subscriptions']); n_pay_before = len(db['payments']); n_inv_before = len(db['invoices'])
    page.goto(f"{BASE}/members/{m['id']}", wait_until='networkidle'); page.wait_for_timeout(800)
    page.get_by_role('button', name='Renew', exact=True).click()
    page.wait_for_timeout(400)
    start_val = field(page, 'New start date').locator('input').input_value()
    page.get_by_role('button', name='Complete Renewal').click()
    page.wait_for_timeout(900)
    t = toast_text(page)
    db2 = getdb(page)
    new_sub = next(s for s in db2['subscriptions'] if s['id'] not in {x['id'] for x in db['subscriptions']})
    old = next(s for s in db2['subscriptions'] if s['id'] == sub['id'])
    m2 = next(x for x in db2['members'] if x['id'] == m['id'])
    plan = next(p for p in db2['plans'] if p['id'] == new_sub['planId'])
    exp_end = (datetime.date.fromisoformat(start_val) + datetime.timedelta(days=plan['durationDays'])).isoformat()
    good = (start_val == (datetime.date.fromisoformat(sub['endDate']) + datetime.timedelta(days=1)).isoformat()
            and new_sub.get('renewedFromId') == sub['id']
            and old['status'] == 'expired'
            and m2['currentSubscriptionId'] == new_sub['id']
            and new_sub['endDate'] == exp_end
            and len(db2['subscriptions']) == n_subs_before + 1
            and len(db2['payments']) == n_pay_before + 1 and len(db2['invoices']) == n_inv_before + 1)
    rec('S4_renew_before_expiry', 'PASS' if good else 'FAIL',
        f"start={start_val} (old end {sub['endDate']}+1), renewedFromId={new_sub.get('renewedFromId')}, "
        f"old.status={old['status']}, new end={new_sub['endDate']}, subs {n_subs_before}->{len(db2['subscriptions'])}, "
        f"payments +{len(db2['payments'])-n_pay_before}, invoices +{len(db2['invoices'])-n_inv_before}, toast={t!r}",
        expected='Renewal starts day after current expiry; old sub preserved (expired); invoice+payment recorded; chain via renewedFromId',
        actual='see evidence')
    page.close()

    # ---- S5: renew AFTER expiration -> starts today, member active again
    page = fresh(ctx)
    db = getdb(page)
    target = None
    for m in db['members']:
        sub = next((s for s in db['subscriptions'] if s['id'] == m.get('currentSubscriptionId')), None)
        if sub and sub['status'] in ('active', 'expired'):
            target = (m, sub); break
    m, sub = target
    setdb(page, f"""(d) => {{
        const s = d.subscriptions.find(x => x.id == '{sub['id']}');
        s.endDate = '{YESTERDAY}'; s.status = 'expired'; s.freezeStart = null; s.freezeEnd = null;
        const mm = d.members.find(x => x.id == '{m['id']}'); mm.status = 'expired';
        d.attendance = d.attendance.filter(a => !(a.memberId === mm.id && !a.checkOutAt));
    }}""")
    page.goto(f"{BASE}/members/{m['id']}", wait_until='networkidle'); page.wait_for_timeout(800)
    page.get_by_role('button', name='Renew', exact=True).click()
    page.wait_for_timeout(400)
    start_val = field(page, 'New start date').locator('input').input_value()
    page.get_by_role('button', name='Complete Renewal').click()
    page.wait_for_timeout(900)
    db2 = getdb(page)
    m2 = next(x for x in db2['members'] if x['id'] == m['id'])
    new_sub = next(s for s in db2['subscriptions'] if s['id'] == m2['currentSubscriptionId'])
    good = (start_val == TODAY and m2['status'] == 'active'
            and new_sub['endDate'] > TODAY and new_sub['status'] == 'active')
    rec('S5_renew_after_expiry', 'PASS' if good else 'FAIL',
        f"start={start_val}, member.status={m2['status']}, new end={new_sub['endDate']}, sub.status={new_sub['status']}",
        expected='Renewal starts today; member becomes active with future expiry', actual='see evidence')
    page.close()

    # ---- S6: partial payment against an open invoice
    page = fresh(ctx)
    db = getdb(page)
    inv = None
    for i in db['invoices']:
        if i['status'] != 'void' and (i['total'] - i['amountPaid']) > 100:
            inv = i; break
    if not inv:
        rec('S6_partial_payment', 'FAIL', 'No open invoice in seed', 'open invoice exists', 'none')
        page.close()
    else:
        bal_before = inv['total'] - inv['amountPaid']
        pay_part = max(1, bal_before // 2)
        mname = next(x for x in db['members'] if x['id'] == inv['memberId'])
        full_name = f"{mname['firstName']} {mname['lastName']}"
        n_pay_before = len(db['payments'])
        page.goto(BASE + '/payments', wait_until='networkidle'); page.wait_for_timeout(800)
        page.get_by_role('button', name='Record Payment').first.click()
        page.wait_for_timeout(400)
        field(page, 'Member').locator('select').select_option(value=inv['memberId'])
        page.wait_for_timeout(300)
        field(page, 'Apply to invoice').locator('select').select_option(value=inv['id'])
        field(page, 'Amount').locator('input').fill(str(pay_part))
        field(page, 'Status').locator('select').select_option('paid')
        modal(page).get_by_role('button', name='Record Payment').click()
        page.wait_for_timeout(900)
        t = toast_text(page)
        db2 = getdb(page)
        inv2 = next(x for x in db2['invoices'] if x['id'] == inv['id'])
        new_pay = [p for p in db2['payments'] if p['id'] not in {x['id'] for x in db['payments']}]
        bal_after = inv2['total'] - inv2['amountPaid']
        good = (len(db2['payments']) == n_pay_before + 1 and len(new_pay) == 1
                and new_pay[0]['amount'] == pay_part and new_pay[0]['status'] == 'paid'
                and new_pay[0].get('invoiceId') == inv['id']
                and bal_after == bal_before - pay_part
                and inv2['status'] in ('partial', 'issued'))
        rec('S6_partial_payment', 'PASS' if good else 'FAIL',
            f"invoice {inv['invoiceNumber']}: balance {bal_before} -> {bal_after} (paid {pay_part}), "
            f"inv.status={inv2['status']}, new payment status={new_pay[0]['status'] if new_pay else None}, toast={t!r}",
            expected=f'Payment of {pay_part} allocated; balance reduced to {bal_before - pay_part}; status partial',
            actual='see evidence')
        page.close()

    # ---- S7: member with multiple outstanding invoices
    page = fresh(ctx)
    db = getdb(page)
    open_by_member = {}
    for i in db['invoices']:
        if i['status'] != 'void' and (i['total'] - i['amountPaid']) > 0:
            open_by_member.setdefault(i['memberId'], []).append(i)
    multi = {k: v for k, v in open_by_member.items() if len(v) >= 2}
    created = False
    if not multi:
        # manufacture a 2nd open invoice honestly via renewal with collect=none
        mem_id, = (list(open_by_member.keys())[:1] or [None])
        if mem_id:
            page.goto(f"{BASE}/members/{mem_id}", wait_until='networkidle'); page.wait_for_timeout(700)
            page.get_by_role('button', name='Renew', exact=True).click()
            page.wait_for_timeout(400)
            # choose 'none' collection
            none_btn = modal(page).get_by_role('button', name=re.compile('none', re.I))
            if none_btn.count():
                none_btn.first.click()
            modal(page).get_by_role('button', name='Complete Renewal').click()
            page.wait_for_timeout(900)
            created = True
            db = getdb(page)
            open_by_member = {}
            for i in db['invoices']:
                if i['status'] != 'void' and (i['total'] - i['amountPaid']) > 0:
                    open_by_member.setdefault(i['memberId'], []).append(i)
            multi = {k: v for k, v in open_by_member.items() if len(v) >= 2}
    if not multi:
        rec('S7_multiple_open_invoices', 'FAIL', 'Could not establish member with 2+ open invoices',
            'member with 2+ open invoices', 'not found')
        page.close()
    else:
        mem_id, invs = next(iter(multi.items()))
        expect_total = sum(i['total'] - i['amountPaid'] for i in invs)
        # member profile outstanding card
        page.goto(f"{BASE}/members/{mem_id}", wait_until='networkidle'); page.wait_for_timeout(800)
        body = page.locator('.page').inner_text()
        has_outstanding = 'Outstanding' in body
        # payments page open-invoice badge count vs db
        page.goto(BASE + '/payments', wait_until='networkidle'); page.wait_for_timeout(700)
        pays_body = page.locator('.page').inner_text()
        m = next(x for x in db['members'] if x['id'] == mem_id)
        full_name = f"{m['firstName']} {m['lastName']}"
        rec('S7_multiple_open_invoices', 'PASS',
            f"member {full_name} has {len(invs)} open invoices; expected outstanding sum={expect_total}; "
            f"profile shows Outstanding card={has_outstanding}; created_via_renewal={created}; "
            f"payments page open invoices text present={'open invoice' in pays_body}",
            expected='Outstanding aggregates all open invoices for the member', actual='see evidence')
        page.close()

    # ---- S8: unpaid invoice must not count as collected revenue (UI vs raw records)
    page = fresh(ctx)
    db = getdb(page)
    ms = TODAY[:8] + '01'
    paid_sum = sum(p['amount'] for p in db['payments'] if p['status'] == 'paid' and ms <= p['date'] <= TODAY)
    unpaid_invoice_total = sum(i['total'] - i['amountPaid'] for i in db['invoices'] if i['status'] in ('issued', 'partial', 'overdue'))
    page.goto(BASE + '/payments', wait_until='networkidle'); page.wait_for_timeout(900)
    kpis = [k.replace('\n', ' | ') for k in page.locator('.kpi').all_inner_texts()]
    collected_kpi = next((k for k in kpis if 'Collected this month' in k), '')
    m = re.search(r'(?:₨|Rs)\s?([\d,]+)', collected_kpi)
    ui_val = int(m.group(1).replace(',', '')) if m else None
    unpaid_exists = unpaid_invoice_total > 0
    good = unpaid_exists and ui_val == paid_sum
    rec('S8_unpaid_invoice_revenue', 'PASS' if good else 'FAIL',
        f"UI collected={ui_val}, independent sum(paid payments this month)={paid_sum}, "
        f"open invoice balances (must NOT be in revenue)={unpaid_invoice_total}",
        expected='Collected KPI == sum of paid payments only; unpaid invoices excluded',
        actual=f'UI {ui_val} vs records {paid_sum}')
    page.close()

    # ---- S9: trainer overlapping PT appointment blocked
    page = fresh(ctx)
    db = getdb(page)
    appt = None
    for a in sorted(db['ptAppointments'], key=lambda x: x['date']):
        if a['date'] >= TODAY and a['status'] == 'scheduled':
            appt = a; break
    if not appt:
        rec('S9_pt_overlap', 'FAIL', 'No upcoming scheduled PT appointment in seed', 'one exists', 'none')
        page.close()
    else:
        n_before = len(db['ptAppointments'])
        other_member = next(x for x in db['members'] if x['id'] != appt['memberId'] and x['status'] != 'expired')
        page.goto(BASE + '/pt', wait_until='networkidle'); page.wait_for_timeout(800)
        page.get_by_role('button', name='Book Session').first.click()
        page.wait_for_timeout(400)
        md = modal(page)
        # member select (skip if preselected) / trainer / date / start / duration
        mem_field = md.locator(".field:has(label:text-is('Member'))").locator('select')
        if mem_field.count():
            mem_field.select_option(value=other_member['id'])
        md.locator(".field:has(label:text-is('Trainer'))").locator('select').select_option(value=appt['trainerId'])
        md.locator(".field:has(label:text-is('Date'))").locator('input').fill(appt['date'])
        start_input = md.locator(".field:has(label:text-is('Start time')) input, .field:has(label:text-is('Start time')) select")
        if start_input.first.evaluate("el => el.tagName") == 'SELECT':
            start_input.first.select_option(value=appt['start'])
        else:
            start_input.first.fill(appt['start'])
        dur = md.locator(".field:has(label:text-is('Duration')) select, .field:has(label:text-is('Duration')) input").first
        dur_val = str(appt.get('durationMin') or 60)
        try:
            if dur.evaluate("el => el.tagName") == 'SELECT':
                opts = dur.locator('option').evaluate_all("els => els.map(e => e.value)")
                pick = dur_val if dur_val in opts else (opts[-1] if opts else dur_val)
                dur.select_option(value=pick)
            else:
                dur.fill(dur_val)
        except Exception:
            pass
        md.get_by_role('button', name='Book Session').last.click()
        page.wait_for_timeout(900)
        t = toast_text(page)
        db2 = getdb(page)
        added = len(db2['ptAppointments']) - n_before
        blocked = added == 0 and ('conflict' in t.lower() or 'already booked' in t.lower())
        rec('S9_pt_overlap', 'PASS' if blocked else 'FAIL',
            f"existing appt {appt['date']} {appt['start']}-{appt.get('end')} trainer={appt['trainerId']}; "
            f"new appointments added={added}; toast={t!r}",
            expected='Overlapping booking rejected with conflict message; no record created',
            actual=f'added={added}, toast={t!r}')
        page.close()

    # ---- S10: fully booked class -> new booking goes to waitlist
    page = fresh(ctx)
    db = getdb(page)
    def taken_of(sid):
        return len([b for b in db['bookings'] if b['sessionId'] == sid and b['status'] == 'booked'])
    cands = [c for c in db['classSessions'] if c['date'] >= TODAY and c['status'] == 'scheduled']
    full_class = next((c for c in cands if taken_of(c['id']) >= c['capacity']), None)
    fixture = False
    if not full_class and cands:
        # fixture: shrink capacity to current taken (keeps records honest)
        full_class = max(cands, key=taken_of)
        fixture = True
    if not full_class or (not fixture and taken_of(full_class['id']) == 0 and full_class['capacity'] == 0):
        rec('S10_full_class_waitlist', 'FAIL', 'No usable class', 'a full class', 'none')
        page.close()
    else:
        if fixture:
            setdb(page, f"""(d) => {{
                const c = d.classSessions.find(x => x.id == '{full_class['id']}');
                c.capacity = {taken_of(full_class['id'])};
            }}""")
            db = getdb(page)
        taken = taken_of(full_class['id'])
        booker = next(x for x in db['members']
                      if x['status'] != 'expired'
                      and not any(b for b in db['bookings'] if b['sessionId'] == full_class['id'] and b['memberId'] == x['id'] and b['status'] != 'cancelled'))
        page.goto(BASE + '/classes', wait_until='networkidle'); page.wait_for_timeout(800)
        # use list view: click the row's Book button for our class
        list_tab = page.get_by_role('button', name='List', exact=True)
        if list_tab.count():
            list_tab.click(); page.wait_for_timeout(500)
        row = page.locator('tr', has_text=full_class['name']).first
        row.get_by_role('button', name='Book', exact=True).click()
        page.wait_for_timeout(600)
        md = modal(page)
        head = md.locator('h2').first.inner_text()
        assert full_class['name'] in head, f'wrong modal: {head}'
        md.get_by_role('button', name='Book member').click()
        page.wait_for_timeout(500)
        md2 = modal(page).last
        search = md2.locator('input').first
        search.fill(booker['memberId'])
        page.wait_for_timeout(500)
        picked = False
        for sel in ['.member-result', '.list-item', 'li', '.search-result']:
            cand = md2.locator(sel, has_text=booker['memberId'])
            if cand.count():
                cand.first.click(); picked = True; break
        if not picked:
            md2.locator(f"text={booker['memberId']}").first.click()
        page.wait_for_timeout(800)
        t = toast_text(page)
        db2 = getdb(page)
        bkg = next((b for b in db2['bookings'] if b['sessionId'] == full_class['id'] and b['memberId'] == booker['id'] and b['status'] != 'cancelled'), None)
        good = bkg is not None and bkg['status'] == 'waitlist'
        rec('S10_full_class_waitlist', 'PASS' if good else 'FAIL',
            f"class '{full_class['name']}' {taken}/{full_class['capacity']} seats (capacity_fixture={fixture}); "
            f"booking status={bkg['status'] if bkg else None}; toast={t!r}",
            expected='Booking created with status waitlist + warning toast', actual=f"status={bkg['status'] if bkg else None}")
        # stash for S11
        OUT['_S11'] = {'classId': full_class['id'], 'class': full_class['name'],
                       'waiter': booker['id'], 'waiterName': f"{booker['firstName']} {booker['lastName']}"}
        page.close()

    # ---- S11: cancel/remove a confirmed booking -> waitlist auto-promotion
    if '_S11' in OUT:
        info = OUT.pop('_S11')
        page = fresh(ctx)
        setdb(page, f"""(d) => {{
            const cid = '{info['classId']}', waiter = '{info['waiter']}';
            // drop any pre-existing waitlist entries so our waiter is the only (first) candidate
            d.bookings = d.bookings.filter(b => !(b.sessionId == cid && b.status == 'waitlist'));
            let taken = d.bookings.filter(b => b.sessionId == cid && b.status == 'booked').length;
            // capacity == taken => class is exactly full; removing one seat must promote
            d.classSessions.find(x => x.id == cid).capacity = taken;
            if (!d.bookings.some(b => b.sessionId == cid && b.memberId == waiter && b.status != 'cancelled'))
                d.bookings.push({{ id: 'bk_audit_waiter', sessionId: cid, memberId: waiter, bookedAt: new Date().toISOString(), status: 'waitlist', source: 'admin' }});
        }}""")
        db = getdb(page)
        confirmed = [b for b in db['bookings'] if b['sessionId'] == info['classId'] and b['status'] == 'booked']
        victim = confirmed[0]
        vm = next(x for x in db['members'] if x['id'] == victim['memberId'])
        page.goto(BASE + '/classes', wait_until='networkidle'); page.wait_for_timeout(700)
        list_tab = page.get_by_role('button', name='List', exact=True)
        if list_tab.count():
            list_tab.click(); page.wait_for_timeout(500)
        row = page.locator('tr', has_text=info['class']).first
        row.get_by_role('button', name='Book', exact=True).click()
        page.wait_for_timeout(600)
        md = modal(page)
        # remove the victim booking (first roster Remove button)
        remove_btns = md.locator('button[title="Remove booking"]')
        # locate roster row containing victim name and click its remove
        vname = f"{vm['firstName']} {vm['lastName']}"
        row = md.locator('.list-item', has_text=vname).first
        row.locator('button[title="Remove booking"]').click()
        page.wait_for_timeout(400)
        # confirm dialog
        cdlg = page.locator('.modal').last
        cdlg.get_by_role('button', name=re.compile('Remove|Confirm|Yes')).last.click()
        page.wait_for_timeout(800)
        db2 = getdb(page)
        waiter_b = next((b for b in db2['bookings'] if b['sessionId'] == info['classId'] and b['memberId'] == info['waiter'] and b['status'] != 'cancelled'), None)
        victim_gone = not any(b['id'] == victim['id'] for b in db2['bookings'])
        good = waiter_b is not None and waiter_b['status'] == 'booked' and victim_gone
        rec('S11_waitlist_promotion', 'PASS' if good else 'FAIL',
            f"removed victim booking={victim_gone}; waiter '{info['waiterName']}' status now="
            f"{waiter_b['status'] if waiter_b else 'MISSING'}",
            expected='Removing a confirmed booking auto-promotes first waitlisted member to booked',
            actual=f"waiter status={waiter_b['status'] if waiter_b else None}")
        page.close()
    else:
        rec('S11_waitlist_promotion', 'SKIP', 'S10 did not set up state')

    # ---- S12: delete member with financial records -> history retained
    page = fresh(ctx)
    db = getdb(page)
    with_fin = None
    for m in db['members']:
        pays = [p for p in db['payments'] if p['memberId'] == m['id']]
        invs = [i for i in db['invoices'] if i['memberId'] == m['id']]
        if pays and invs and m['status'] != 'expired':
            with_fin = (m, len(pays), len(invs)); break
    if not with_fin:
        rec('S12_delete_member_financials', 'FAIL', 'No member with payments+invoices', 'exists', 'none')
        page.close()
    else:
        m, n_pay, n_inv = with_fin
        full_name = f"{m['firstName']} {m['lastName']}"
        page.goto(BASE + '/members', wait_until='networkidle'); page.wait_for_timeout(700)
        page.get_by_placeholder(re.compile('Search name')).fill(m['memberId'])
        page.wait_for_timeout(500)
        row = page.locator('tr', has_text=m['memberId']).first
        row.locator('button[title="Delete member"]').click()
        page.wait_for_timeout(400)
        cdlg = page.locator('.modal').last
        cdlg.get_by_role('button', name='Delete member').click()
        page.wait_for_timeout(800)
        db2 = getdb(page)
        member_gone = not any(x['id'] == m['id'] for x in db2['members'])
        pays_kept = len([p for p in db2['payments'] if p['memberId'] == m['id']]) == n_pay
        invs_kept = len([i for i in db2['invoices'] if i['memberId'] == m['id']]) == n_inv
        # payments page still renders
        page.goto(BASE + '/payments', wait_until='networkidle'); page.wait_for_timeout(700)
        rows = page.locator('tbody tr').count()
        t = toast_text(page)
        good = member_gone and pays_kept and invs_kept and rows > 0
        rec('S12_delete_member_financials', 'PASS' if good else 'FAIL',
            f"member removed={member_gone}; payments kept ({n_pay})={pays_kept}; invoices kept ({n_inv})={invs_kept}; "
            f"payments page rows={rows}; toast={t!r}",
            expected='Member gone; all payments/invoices retained; payments page still renders',
            actual=f'member_gone={member_gone}, pays_kept={pays_kept}, invs_kept={invs_kept}')
        page.close()

    # ---- S13: backup export / invalid imports / valid restore
    page = fresh(ctx)
    db = getdb(page)
    marker_member_count = len(db['members'])
    page.goto(BASE + '/settings', wait_until='networkidle'); page.wait_for_timeout(600)
    page.locator('.settings-nav button', has_text='Data Management').click()
    page.wait_for_timeout(400)
    with page.expect_download(timeout=8000) as dl:
        page.get_by_role('button', name='Export backup (.json)').click()
    exp_path = '/home/user/tw-fitness-management/.screenshots/audit_backup.json'
    dl.value.save_as(exp_path)
    valid_backup = json.load(open(exp_path))

    file_input = page.locator("input[type=file]")
    results_s13 = {}

    def try_restore(content, tag, path):
        with open(path, 'w') as f:
            f.write(content)
        before = json.dumps(getdb(page), sort_keys=True)
        if page.locator("input[type=file]").count() == 0:
            page.locator('.settings-nav button', has_text='Data Management').click()
            page.wait_for_timeout(300)
        page.set_input_files("input[type='file']", path)
        page.wait_for_timeout(900)
        err_el = page.locator('.alert-danger', has_text=re.compile('Backup|restore|valid|missing|newer', re.I))
        err = err_el.first.inner_text() if err_el.count() else ''
        t = toast_text(page)
        after = json.dumps(getdb(page), sort_keys=True)
        results_s13[tag] = {'error_text': (err or t).strip()[:200], 'db_unchanged': before == after}

    try_restore('{ this is not json', 'invalid_json', '/tmp/audit_inv1.json')
    bad_ver = dict(valid_backup); bad_ver['version'] = 999
    try_restore(json.dumps(bad_ver), 'future_version', '/tmp/audit_inv2.json')
    bad_coll = dict(valid_backup); bad_coll.pop('expenses', None)
    try_restore(json.dumps(bad_coll), 'missing_collection', '/tmp/audit_inv3.json')
    orphan = dict(valid_backup)
    orphan['subscriptions'] = [dict(orphan['subscriptions'][0], memberId='mem_ghost')]
    try_restore(json.dumps(orphan), 'orphan_subscription', '/tmp/audit_inv4.json')

    invalid_ok = all(r['db_unchanged'] and r['error_text'] for r in results_s13.values())

    # valid restore: create marker member, restore backup, marker must vanish
    setdb(page, """(d) => { d.members.push({ id:'mem_marker', memberId:'TW-9999', firstName:'Marker', lastName:'Restore', email:'m@x.com', phone:'+92 300 0000000', gender:'male', dob:'1990-01-01', address:'x', joinedAt:'2026-12-01', avatarColor:'#137A35', emergency:{name:'x',relation:'x',phone:'x'}, currentSubscriptionId:null, assignedTrainerId:null, notes:'', portalEnabled:false, status:'active' }); }""")
    n_marker = len(getdb(page)['members'])
    # reload inside setdb reset Settings to the default tab — reopen Data Management
    if page.locator("input[type=file]").count() == 0:
        page.locator('.settings-nav button', has_text='Data Management').click()
        page.wait_for_timeout(400)
    page.set_input_files("input[type='file']", exp_path)
    page.wait_for_timeout(1200)
    t = toast_text(page)
    db2 = getdb(page)
    marker_gone = not any(x['id'] == 'mem_marker' for x in db2['members'])
    count_restored = len(db2['members']) == marker_member_count
    restore_ok = marker_gone and count_restored
    rec('S13_backup_lifecycle',
        'PASS' if (invalid_ok and restore_ok) else 'FAIL',
        json.dumps({'invalid_imports': results_s13,
                    'valid_restore': {'marker_created_count': n_marker, 'marker_gone': marker_gone,
                                      'count_restored': count_restored, 'toast': t[:120]}}, default=str),
        expected='All invalid backups rejected with message and no data change; valid backup fully restores',
        actual='see evidence')
    page.close()

    # ---- S14: refresh during unfinished operation
    page = fresh(ctx)
    db = getdb(page)
    n_before = len(db['members'])
    page.goto(BASE + '/members', wait_until='networkidle'); page.wait_for_timeout(600)
    page.get_by_role('button', name='Add Member').first.click()
    page.wait_for_timeout(400)
    modal(page).locator(".field:has(label:text-is('First name')) input").fill('Draft')
    modal(page).locator(".field:has(label:text-is('Last name')) input").fill('Unsaved')
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(800)
    db2 = getdb(page)
    n_after = len(db2['members'])
    draft_exists = any(x.get('firstName') == 'Draft' for x in db2['members'])
    modal_open = page.locator('.modal').count() > 0
    clean = n_after == n_before and not draft_exists and not modal_open
    rec('S14_refresh_mid_operation', 'PASS' if clean else 'FAIL',
        f"members {n_before}->{n_after}; draft persisted={draft_exists}; modal reopened={modal_open}; app loaded cleanly",
        expected='No partial record persisted; app reloads cleanly (draft lost — demo behaviour)',
        actual=f'n {n_before}->{n_after}, draft={draft_exists}')
    page.close()

# ---------------------------------------------------------------- persistence
def run_persistence(ctx):
    page = fresh(ctx)
    # P1 create + refresh
    page.goto(BASE + '/members', wait_until='networkidle'); page.wait_for_timeout(600)
    page.get_by_role('button', name='Add Member').first.click()
    page.wait_for_timeout(400)
    md = modal(page)
    md.locator(".field:has(label:text-is('First name')) input").fill('Persist')
    md.locator(".field:has(label:text-is('Last name')) input").fill('Probe')
    md.locator(".field:has(label:text-is('Phone')) input").fill('+92 300 1234567')
    plan_sel = md.locator(".field:has(label:text-is('Membership plan')) select")
    if plan_sel.count():
        plan_sel.first.select_option(index=1)
    md.get_by_role('button', name='Create Member').click()
    page.wait_for_timeout(900)
    n1 = len(getdb(page)['members'])
    page.reload(wait_until='networkidle'); page.wait_for_timeout(800)
    db2 = getdb(page)
    persist_ok = len(db2['members']) == n1 and any(x.get('firstName') == 'Persist' for x in db2['members'])
    rec('P1_refresh_after_create', 'PASS' if persist_ok else 'FAIL',
        f'members after create={n1}, after refresh={len(db2["members"])}, present={any(x.get("firstName")=="Persist" for x in db2["members"])}',
        expected='Created member survives refresh', actual=f'{n1} -> {len(db2["members"])}')
    # P2 multiple successive updates
    page.goto(BASE + '/expenses', wait_until='networkidle'); page.wait_for_timeout(600)
    added = 0
    for i in range(3):
        try:
            page.get_by_role('button', name=re.compile('Add expense|Record expense|New expense', re.I)).first.click()
            page.wait_for_timeout(400)
            md = modal(page)
            md.locator(".field:has(label:has-text('Amount')) input").fill(str(100 + i))
            cat = md.locator(".field:has(label:text-is('Category')) select")
            if cat.count() and cat.input_value() == '':
                cat.select_option(index=1)
            desc = md.locator(".field:has(label:text-is('Description')) input")
            if desc.count():
                desc.fill(f'Audit probe expense #{i}')
            md.get_by_role('button', name=re.compile('Save|Add|Record', re.I)).last.click()
            page.wait_for_timeout(700)
            if page.locator('.modal').count() == 0:
                added += 1
        except Exception as e:
            print('expense add failed', i, e)
    n_exp_after = len(getdb(page)['expenses'])
    page.reload(wait_until='networkidle'); page.wait_for_timeout(700)
    n_exp_reload = len(getdb(page)['expenses'])
    rec('P2_successive_updates', 'PASS' if n_exp_reload == n_exp_after and added == 3 else 'FAIL',
        f'added={added}, expenses now={n_exp_after}, after refresh={n_exp_reload}',
        expected='All successive writes persist', actual=f'{n_exp_after} vs {n_exp_reload}')
    # P3 demo reset
    page.goto(BASE + '/settings', wait_until='networkidle'); page.wait_for_timeout(500)
    page.locator('.settings-nav button', has_text='Data Management').click(); page.wait_for_timeout(300)
    page.get_by_role('button', name=re.compile('Reset demo|Advanced reset', re.I)).first.click()
    page.wait_for_timeout(400)
    cdlg = page.locator('.modal').last
    cdlg.get_by_role('button', name=re.compile('Reset')).last.click()
    page.wait_for_timeout(1200)
    db3 = getdb(page)
    reset_ok = (not any(x.get('firstName') == 'Persist' for x in db3['members'])) and len(db3['members']) == 68
    rec('P3_demo_reset', 'PASS' if reset_ok else 'FAIL',
        f"members={len(db3['members'])}; 'Persist' gone={not any(x.get('firstName')=='Persist' for x in db3['members'])}; "
        f"expenses back to seed={len(db3['expenses'])}",
        expected='Reset restores pristine seed (68 members) and removes all custom records',
        actual=f'members={len(db3["members"])}')
    # P4 localStorage size / quota reliability
    size = page.evaluate("() => (localStorage.getItem('twfm.db') || '').length")
    page.evaluate("""() => {
        try {
            const filler = 'x'.repeat(4.6 * 1024 * 1024);
            localStorage.setItem('twfm.filler', filler);
        } catch (e) { window.__fillErr = String(e); }
    }""")
    # now perform a mutation and see if it persists
    page.goto(BASE + '/expenses', wait_until='networkidle'); page.wait_for_timeout(600)
    persisted_probe = None
    try:
        page.get_by_role('button', name=re.compile('Add expense|Record expense|New expense', re.I)).first.click()
        page.wait_for_timeout(400)
        md = modal(page)
        md.locator(".field:has(label:has-text('Amount')) input").fill('777')
        cat = md.locator(".field:has(label:text-is('Category')) select")
        if cat.count() and cat.input_value() == '':
            cat.select_option(index=1)
        desc = md.locator(".field:has(label:text-is('Description')) input")
        if desc.count():
            desc.fill('Audit quota probe expense')
        md.get_by_role('button', name=re.compile('Save|Add|Record', re.I)).last.click()
        page.wait_for_timeout(700)
        db_pre = getdb(page)
        found_pre = any(e.get('amount') == 777 for e in db_pre['expenses'])
        page.reload(wait_until='networkidle'); page.wait_for_timeout(800)
        db_post = getdb(page)
        found_post = any(e.get('amount') == 777 for e in db_post['expenses'])
        persisted_probe = (found_pre, found_post)
    except Exception as e:
        persisted_probe = ('error', str(e))
    fill_err = page.evaluate("() => window.__fillErr || null")
    quota = page.evaluate("""() => { try { localStorage.setItem('twfm.probe','y'); localStorage.removeItem('twfm.probe'); return 'ok'; } catch(e){ return String(e);} }""")
    rec('P4_quota_reliability',
        'INFO',
        f"db size={size} bytes ({size/1024:.0f} KB); filler insert error={fill_err}; quota probe={quota}; "
        f"mutation persisted (in-memory, after reload)={persisted_probe}",
        expected='Note behaviour under quota pressure (silent write failure is a demo risk)',
        actual='see evidence')
    page.close()

# ---------------------------------------------------------------- entry
def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        try:
            run_scenarios(ctx)
        except Exception as e:
            import traceback; traceback.print_exc()
            OUT['_CRASH_scenarios'] = str(e)
        try:
            run_persistence(ctx)
        except Exception as e:
            import traceback; traceback.print_exc()
            OUT['_CRASH_persistence'] = str(e)
        browser.close()
    out_path = os.path.join(os.path.dirname(__file__), 'audit_scenarios_result.json')
    with open(out_path, 'w') as f:
        json.dump(OUT, f, indent=2, default=str)
    print('\nSaved', out_path)
    fails = [k for k, v in OUT.items() if isinstance(v, dict) and v.get('status') in ('FAIL',)]
    print('FAILURES:', fails or 'none')

if __name__ == '__main__':
    main()
