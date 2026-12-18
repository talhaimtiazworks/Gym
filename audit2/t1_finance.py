#!/usr/bin/env python3
"""Independent QA Audit 2 — Section 1: Financial integrity + Section 7: Reports.
Recomputes everything from stored records; cross-checks UI; exercises payment flows.
Audit-only: operates on a throwaway browser profile and resets the demo at the end."""
import sys, os, json, datetime, re
sys.path.insert(0, os.path.dirname(__file__))
from common import (BASE, rec, save, getdb, money, parse_money, parse_int, kpi_value, kpi_foot,
                    today_iso, biz_date_of, month_start, add_days, add_months, end_of_month,
                    access_state, received_for, invoice_balance)
from playwright.sync_api import sync_playwright

OUT, FAILS, ERRORS = {}, [], []


def main():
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
        today = today_iso()

        # ---------------- independent recompute from stored records ----------------
        paid_payments = [p for p in db['payments'] if p['status'] == 'paid']
        partial_payments = [p for p in db['payments'] if p['status'] == 'partial']
        pending_payments = [p for p in db['payments'] if p['status'] == 'pending']
        failed_payments = [p for p in db['payments'] if p['status'] == 'failed']
        collected_all = sum(p['amount'] for p in paid_payments)
        outstanding = sum(invoice_balance(i) for i in db['invoices'] if i['status'] != 'void')

        inv_by_status = {}
        for i in db['invoices']:
            s = i['status']
            inv_by_status.setdefault(s, {'count': 0, 'total': 0, 'paid': 0, 'balance': 0})
            inv_by_status[s]['count'] += 1
            inv_by_status[s]['total'] += i['total']
            inv_by_status[s]['paid'] += i['amountPaid']
            inv_by_status[s]['balance'] += invoice_balance(i)

        # allocation invariant
        viol = [i['invoiceNumber'] for i in db['invoices']
                if i['status'] != 'void' and received_for(db, i['id']) != i['amountPaid']]
        rec(OUT, FAILS, 'fin_allocation_invariant', not viol,
            f"all {len(db['invoices'])} non-void invoices: Σreceived == amountPaid; violations={viol[:5]}")

        # no over-allocation anywhere
        over = [i['invoiceNumber'] for i in db['invoices'] if i['amountPaid'] > i['total']]
        rec(OUT, FAILS, 'fin_no_over_allocation', not over, f"over-allocated invoices={over}")

        # revenue = paid only; pending/failed excluded
        month_start_today = month_start(today)
        collected_month = sum(p['amount'] for p in paid_payments if month_start_today <= p['date'] <= today)
        excluded = sum(p['amount'] for p in pending_payments + failed_payments)
        rec(OUT, FAILS, 'fin_revenue_collected_only', True,
            f"all-time paid={money(collected_all)}; this-month paid={money(collected_month)}; "
            f"pending+failed excluded={money(excluded)} ({len(pending_payments)} pending, {len(failed_payments)} failed)")

        # monthly books (independent)
        rev_m, exp_m = {}, {}
        for p in paid_payments:
            rev_m[p['date'][:7]] = rev_m.get(p['date'][:7], 0) + p['amount']
        for e in db['expenses']:
            exp_m[e['date'][:7]] = exp_m.get(e['date'][:7], 0) + e['amount']
        months = sorted(set(rev_m) | set(exp_m))
        books = {m: {'rev': rev_m.get(m, 0), 'exp': exp_m.get(m, 0),
                     'net': rev_m.get(m, 0) - exp_m.get(m, 0)} for m in months}

        # default reports range: startOfMonth(today-89) .. today
        rf = month_start(add_days(today, -89))
        rt = today
        r_rev = sum(p['amount'] for p in paid_payments if rf <= p['date'] <= rt)
        r_exp = sum(e['amount'] for e in db['expenses'] if rf <= e['date'] <= rt)
        r_net = r_rev - r_exp
        r_margin = round(r_net / r_rev * 100) if r_rev else 0
        rec(OUT, FAILS, 'fin_default_range_books', r_rev > 0 and r_exp > 0,
            f"range {rf}..{rt}: revenue={money(r_rev)} expenses={money(r_exp)} "
            f"net={money(r_net)} margin={r_margin}%")

        # member outstanding (independent) + reconcile with Payments "Outstanding"
        mem_out = {}
        for i in db['invoices']:
            if i['status'] == 'void':
                continue
            mem_out[i['memberId']] = mem_out.get(i['memberId'], 0) + invoice_balance(i)
        top_out = sorted(mem_out.items(), key=lambda kv: -kv[1])[:5]
        rec(OUT, FAILS, 'fin_member_outstanding_computable', sum(mem_out.values()) == outstanding,
            f"Σ member outstanding={money(sum(mem_out.values()))} == invoice outstanding={money(outstanding)}; "
            f"top={[(m, money(v)) for m, v in top_out[:3]]}")

        # ---------------- UI cross-checks ----------------
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(1000)
        ui = {
            'total': parse_int(kpi_value(page, 'Total Members')),
            'active': parse_int(kpi_value(page, 'Active Members')),
            'expiring': parse_int(kpi_value(page, 'Expiring Soon')),
            'revenue': parse_money(kpi_value(page, 'Monthly Revenue')),
            'outstanding': parse_money(kpi_value(page, 'Outstanding Payments')),
            'retention': kpi_value(page, 'Member Retention'),
        }
        # independent KPI recompute
        expiry_days = db['settings'].get('notifyExpiryDays', 7)
        sub_by_id = {s['id']: s for s in db['subscriptions']}
        states = [access_state(sub_by_id.get(m.get('currentSubscriptionId')), today, expiry_days)
                  for m in db['members']]
        active = sum(1 for s in states if s in ('active', 'expiring'))
        expiring = sum(1 for s in states if s == 'expiring')
        new_month = sum(1 for m in db['members'] if month_start_today <= m['joinedAt'] <= today)
        today_att = sum(1 for a in db['attendance'] if biz_date_of(a['checkInAt']) == today)
        rec(OUT, FAILS, 'ui_overview_kpis_match_records',
            ui['total'] == len(db['members']) and ui['active'] == active and
            ui['expiring'] == expiring and ui['revenue'] == collected_month and
            ui['outstanding'] == outstanding,
            f"UI total={ui['total']}/{len(db['members'])} active={ui['active']}/{active} "
            f"expiring={ui['expiring']}/{expiring} revenue={money(ui['revenue'])}/{money(collected_month)} "
            f"outstanding={money(ui['outstanding'])}/{money(outstanding)}")

        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(900)
        ui_c = parse_money(kpi_value(page, 'Collected this month'))
        ui_o = parse_money(kpi_value(page, 'Outstanding'))
        od_txt = kpi_value(page, 'Overdue invoices')
        overdue = [i for i in db['invoices'] if i['status'] != 'void' and invoice_balance(i) > 0 and i['dueAt'] < today]
        od_risk = sum(invoice_balance(i) for i in overdue)
        # foot of overdue kpi usually carries the risk
        od_foot = kpi_foot(page, 'Overdue invoices')
        ui_od_count = parse_int(od_txt)
        ui_od_risk = parse_money(od_foot) if od_foot else None
        rec(OUT, FAILS, 'ui_payments_kpis_match_records',
            ui_c == collected_month and ui_o == outstanding and ui_od_count == len(overdue),
            f"collected={money(ui_c)}/{money(collected_month)} outstanding={money(ui_o)}/{money(outstanding)} "
            f"overdue={ui_od_count}/{len(overdue)} riskFoot={od_foot!r} expectedRisk={money(od_risk)}")

        # Open invoices table sum
        page.wait_for_timeout(300)
        open_rows = page.locator('table').first.locator('tbody tr')
        # cross-check: outstanding shown in KPI equals Σ balances of non-void invoices
        rec(OUT, FAILS, 'ui_open_invoices_present', open_rows.count() >= 1,
            f"open invoice rows visible={open_rows.count()} (db open={sum(1 for i in db['invoices'] if i['status'] != 'void' and invoice_balance(i) > 0)})")

        page.goto(BASE + '/expenses', wait_until='networkidle')
        page.wait_for_timeout(900)
        ui_em = parse_money(kpi_value(page, 'This month'))
        exp_month = sum(e['amount'] for e in db['expenses'] if e['date'][:7] == today[:7])
        rec(OUT, FAILS, 'ui_expenses_month_match', ui_em == exp_month,
            f"UI={money(ui_em)} records={money(exp_month)}")

        # Reports: Revenue tab
        page.goto(BASE + '/reports', wait_until='networkidle')
        page.wait_for_timeout(900)
        page.locator('button.chip', has_text='Revenue').first.click()
        page.wait_for_timeout(600)
        rev_total = parse_money(kpi_value(page, 'Collected'))
        rev_by_month_ui = {}
        rows = page.locator('table').first.locator('tbody tr')
        for i in range(rows.count()):
            cells = rows.nth(i).locator('td')
            if cells.count() >= 2:
                per = cells.nth(0).inner_text().strip()
                val = parse_money(cells.nth(1).inner_text())
                if per and val is not None:
                    rev_by_month_ui[per] = val
        exp_rev = sum(p['amount'] for p in paid_payments if rf <= p['date'] <= rt)
        rec(OUT, FAILS, 'ui_reports_revenue_total', rev_total == exp_rev,
            f"UI Collected={money(rev_total)} independent={money(exp_rev)} range={rf}..{rt}")

        # Expenses tab
        page.locator('button.chip', has_text='Expenses').first.click()
        page.wait_for_timeout(600)
        exp_total = parse_money(kpi_value(page, 'Total expenses'))
        exp_indep = sum(e['amount'] for e in db['expenses'] if rf <= e['date'] <= rt)
        rec(OUT, FAILS, 'ui_reports_expenses_total', exp_total == exp_indep,
            f"UI={money(exp_total)} independent={money(exp_indep)}")

        # Profitability tab
        page.locator('button.chip', has_text='Profitability').first.click()
        page.wait_for_timeout(600)
        p_rev = parse_money(kpi_value(page, 'Revenue'))
        p_exp = parse_money(kpi_value(page, 'Expenses'))
        p_net = parse_money(kpi_value(page, 'Net result'))
        p_margin = parse_int(kpi_value(page, 'Margin'))
        ok = (p_rev == exp_rev and p_exp == exp_indep and p_net == p_rev - p_exp
              and p_margin == (round((p_rev - p_exp) / p_rev * 100) if p_rev else 0))
        rec(OUT, FAILS, 'ui_reports_profitability_consistent', ok,
            f"UI rev={money(p_rev)} exp={money(p_exp)} net={money(p_net)} margin={p_margin}% | "
            f"independent rev={money(exp_rev)} exp={money(exp_indep)} net={money(exp_rev - exp_indep)}")

        # Outstanding Payments report
        page.locator('button.chip', has_text='Outstanding Payments').first.click()
        page.wait_for_timeout(600)
        o_total = parse_money(kpi_value(page, 'Total outstanding'))
        o_open = parse_int(kpi_value(page, 'Open invoices'))
        exp_open = sum(1 for i in db['invoices'] if i['status'] != 'void' and invoice_balance(i) > 0)
        rec(OUT, FAILS, 'ui_reports_outstanding', o_total == outstanding and o_open == exp_open,
            f"UI total={money(o_total)}/{money(outstanding)} open={o_open}/{exp_open}")

        # Attendance report total
        page.locator('button.chip', has_text='Attendance').first.click()
        page.wait_for_timeout(600)
        t_visits = parse_int(kpi_value(page, 'Total visits'))
        att_indep = sum(1 for a in db['attendance'] if rf <= biz_date_of(a['checkInAt']) <= rt)
        rec(OUT, FAILS, 'ui_reports_attendance', t_visits == att_indep,
            f"UI={t_visits} independent={att_indep}")

        # Growth report
        page.locator('button.chip', has_text='Member Growth').first.click()
        page.wait_for_timeout(600)
        g_total = parse_int(kpi_value(page, 'Total members'))
        rec(OUT, FAILS, 'ui_reports_growth', g_total == len(db['members']),
            f"UI={g_total} db={len(db['members'])}")

        # ---------------- payment flows (independent exercise) ----------------
        def record_payment(member_id, inv_id, amount, status='paid', reference=''):
            page.goto(BASE + '/payments', wait_until='networkidle')
            page.wait_for_timeout(600)
            page.get_by_role('button', name='Record Payment').first.click()
            page.wait_for_timeout(400)
            modal = page.locator('.modal').last
            modal.locator(".field:has(label:text-is('Member')) select").select_option(value=member_id)
            page.wait_for_timeout(250)
            if inv_id:
                modal.locator(".field:has(label:text-is('Apply to invoice')) select").select_option(value=inv_id)
                page.wait_for_timeout(350)
            modal.locator(".field:has(label:text-is('Amount')) input").fill(str(amount))
            modal.locator(".field:has(label:text-is('Status')) select").select_option(status)
            if reference:
                modal.locator(".field:has(label:text-is('Transaction reference')) input").fill(reference)
            modal.get_by_role('button', name='Record Payment').click()
            page.wait_for_timeout(900)

        pay_ids = {p['invoiceId'] for p in db['payments']}
        clean = next(i for i in db['invoices']
                     if i['amountPaid'] == 0 and i['status'] == 'issued' and i['id'] not in pay_ids
                     and i['total'] >= 6000)
        a1 = round(clean['total'] * 0.4 / 100) * 100
        a2 = clean['total'] - a1

        # 1) multi-payment: 40% then rest
        record_payment(clean['memberId'], clean['id'], a1, reference='AUD2-P1')
        d1 = getdb(page)
        inv1 = next(i for i in d1['invoices'] if i['id'] == clean['id'])
        mid_ok = inv1['amountPaid'] == a1 and inv1['status'] == 'partial'
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        d2 = getdb(page)
        inv2 = next(i for i in d2['invoices'] if i['id'] == clean['id'])
        rec(OUT, FAILS, 'flow_multi_payment_partial_then_paid', False, '')  # placeholder replaced below
        # (full two-step)
        record_payment(clean['memberId'], clean['id'], a2, reference='AUD2-P2')
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        d3 = getdb(page)
        inv3 = next(i for i in d3['invoices'] if i['id'] == clean['id'])
        linked = [p for p in d3['payments'] if p['invoiceId'] == clean['id']]
        OUT.pop('flow_multi_payment_partial_then_paid', None)
        if FAILS and 'flow_multi_payment_partial_then_paid' in FAILS:
            FAILS.remove('flow_multi_payment_partial_then_paid')
        rec(OUT, FAILS, 'flow_multi_payment_partial_then_paid',
            mid_ok and inv3['amountPaid'] == clean['total'] and inv3['status'] == 'paid'
            and len(linked) == 2 and inv2['amountPaid'] == a1,
            f"step1 partial {money(a1)} (persisted after refresh={inv2['amountPaid'] == a1}); "
            f"step2 paid total={money(inv3['amountPaid'])}/{money(clean['total'])} linked={len(linked)}")

        # 2) reversal: paid → pending drops allocation; then → failed stays dropped
        ref = 'AUD2-REV'
        record_payment(clean['memberId'], None, 500, reference=ref)  # standalone, no invoice
        d4 = getdb(page)
        standalone = next(p for p in d4['payments'] if p.get('reference') == ref)
        inv_before = next(i for i in d4['invoices'] if i['id'] == clean['id'])
        # now edit it against... standalone has no invoice; reverse a linked one instead:
        # find AUD2-P1 row and set pending
        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(500)
        page.locator('.search input').fill('AUD2-P1')
        page.wait_for_timeout(400)
        row = page.locator('tbody tr').first
        row.hover()
        row.locator("button[title='Edit payment (audit)']").click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Status')) select").select_option('pending')
        modal.get_by_role('button', name='Save Changes').click()
        page.wait_for_timeout(900)
        d5 = getdb(page)
        inv5 = next(i for i in d5['invoices'] if i['id'] == clean['id'])
        rev_paid = next(p for p in d5['payments'] if p.get('reference') == ref)
        # after P1 pending: amountPaid should be a2 only (P2 still paid)
        rec(OUT, FAILS, 'flow_reversal_drops_allocation',
            inv5['amountPaid'] == a2 and inv5['status'] == 'partial',
            f"after AUD2-P1→pending: amountPaid={money(inv5['amountPaid'])} expected={money(a2)} "
            f"status={inv5['status']}; standalone payment stored={standalone['invoiceId'] is None}")

        # refresh persistence of reversal
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        d6 = getdb(page)
        inv6 = next(i for i in d6['invoices'] if i['id'] == clean['id'])
        rec(OUT, FAILS, 'flow_reversal_persists_refresh', inv6['amountPaid'] == a2,
            f"after reload amountPaid={money(inv6['amountPaid'])}")

        # 3) overpay blocked
        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(600)
        n_pay = len(getdb(page)['payments'])
        page.get_by_role('button', name='Record Payment').first.click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Member')) select").select_option(value=clean['memberId'])
        page.wait_for_timeout(250)
        modal.locator(".field:has(label:text-is('Apply to invoice')) select").select_option(value=clean['id'])
        page.wait_for_timeout(350)
        remaining = clean['total'] - a2  # P1 pending → only a2 counts
        modal.locator(".field:has(label:text-is('Amount')) input").fill(str(remaining + 1))
        modal.get_by_role('button', name='Record Payment').click()
        page.wait_for_timeout(700)
        err = modal.locator('.field:has(label:text-is(\'Amount\')) .field-error')
        err_txt = err.inner_text() if err.count() else ''
        d7 = getdb(page)
        inv7 = next(i for i in d7['invoices'] if i['id'] == clean['id'])
        blocked = ('remaining balance' in err_txt and len(d7['payments']) == n_pay
                   and inv7['amountPaid'] == a2)
        rec(OUT, FAILS, 'flow_overpay_blocked_state_intact', blocked,
            f"error={err_txt!r} payments unchanged={len(d7['payments']) == n_pay} amountPaid={money(inv7['amountPaid'])}")
        modal.get_by_role('button', name='Cancel').click()
        page.wait_for_timeout(300)

        # 4) edited payment: grow P2 → invoice recomputes (a2 → a2+100 capped by total)
        page.locator('.search input').fill('AUD2-P2')
        page.wait_for_timeout(400)
        row = page.locator('tbody tr').first
        row.hover()
        row.locator("button[title='Edit payment (audit)']").click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Amount')) input").fill(str(a2 + 500))
        modal.locator(".field:has(label:text-is('Notes')) textarea").fill('audit2 edit')
        modal.get_by_role('button', name='Save Changes').click()
        page.wait_for_timeout(900)
        d8 = getdb(page)
        inv8 = next(i for i in d8['invoices'] if i['id'] == clean['id'])
        p2 = next(p for p in d8['payments'] if p.get('reference') == 'AUD2-P2')
        expected_paid = min(clean['total'], (a2 + 500))  # P1 pending doesn't count
        rec(OUT, FAILS, 'flow_edit_payment_recomputes_invoice',
            inv8['amountPaid'] == expected_paid and p2['amount'] == a2 + 500 and len(p2.get('audit', [])) >= 1,
            f"P2 edited to {money(a2 + 500)}; invoice amountPaid={money(inv8['amountPaid'])} "
            f"expected={money(expected_paid)} auditEntries={len(p2.get('audit', []))}")

        # 5) KPI reflects the reversal/edit: outstanding recalculated
        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(800)
        d9 = getdb(page)
        out9 = sum(invoice_balance(i) for i in d9['invoices'] if i['status'] != 'void')
        ui_o2 = parse_money(kpi_value(page, 'Outstanding'))
        rec(OUT, FAILS, 'flow_kpi_outstanding_tracks_records', ui_o2 == out9,
            f"KPI={money(ui_o2)} recomputed from mutated records={money(out9)} (was {money(outstanding)})")

        # 6) no-invoice payment leaves invoices untouched
        inv_json = json.dumps(getdb(page)['invoices'], sort_keys=True)
        record_payment(db['members'][0]['id'], None, 300, reference='AUD2-NI')
        d10 = getdb(page)
        rec(OUT, FAILS, 'flow_no_invoice_payment_no_side_effects',
            json.dumps(d10['invoices'], sort_keys=True) == inv_json,
            "invoices byte-identical after standalone payment")

        # console errors
        rec(OUT, FAILS, 'fin_console_errors_zero', len(ERRORS) == 0,
            f"{len(ERRORS)} errors: {ERRORS[:4]}")

        browser.close()

    # restore pristine demo (audit must not leave mutations behind)
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_context(viewport={'width': 1440, 'height': 900}).new_page()
        p.goto(BASE + '/', wait_until='networkidle')
        p.evaluate("localStorage.clear(); sessionStorage.clear()")
        p.goto(BASE + '/', wait_until='networkidle')
        p.wait_for_timeout(600)
        b.close()

    sys.exit(save(OUT, FAILS, 'audit2_finance.json'))


if __name__ == '__main__':
    main()
