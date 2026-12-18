#!/usr/bin/env python3
"""Fix Cycle 2 browser regression — demo-data realism, business-logic consistency,
presentation quality.

Covers:
  A. One shared calendar-week definition across Trainers / Classes / PT.
  B. Historical renewal activity visible on Plans and member profiles.
  C. Date-driven equipment maintenance mixture (genuine overdue alerts kept).
  D. Believable finances on Reports (positive, sane-margin default range).
  E. Demo reset restores the exact deterministic seed (deep compare).
  F. Mobile (390×844) + tablet (768×1024) presentation: no page-level horizontal
     overflow, compact banner, topbar density, modal fits the viewport.

Asserts ACTUAL stored state (localStorage 'twfm.db') — never toasts alone.
Run against the dev server on :5173. Exit 0 = all checks passed.
"""
import json, os, re, sys, datetime, zoneinfo
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5173'
OUT = {}
FAILS = []
CONSOLE_ERRORS = []
MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def rec(name, ok, evidence=''):
    OUT[name] = {'status': 'PASS' if ok else 'FAIL', 'evidence': str(evidence)}
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: {evidence}", flush=True)
    if not ok:
        FAILS.append(name)


def money(n):
    return f"₨{int(n):,}"


def kpi_int(txt):
    return int(re.sub(r'[^\d-]', '', txt))


def getdb(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('twfm.db'))")


def kpi_value(page, label):
    return page.locator(f".kpi:has(.kpi-label:text-is('{label}')) .kpi-value").first.inner_text()


def fmt(iso):
    """Mirrors utils.formatDate medium (en-US): 'Dec 3, 2026'."""
    y, m, d = map(int, iso.split('-'))
    return f"{MON[m - 1]} {d}, {y}"


def monday_of(iso):
    d = datetime.date.fromisoformat(iso)
    return (d - datetime.timedelta(days=d.weekday())).isoformat()


def strip_seed(db):
    """Normalize the fields that legitimately differ between seed runs:
      • seededAt / staff.lastLoginAt / notifications.createdAt — embed new Date()
      • notification ids — the store DERIVES expiry/overdue/maintenance alerts on
        every load with uid() (random), so ids are compared by content instead.
    Everything else must be byte-identical after a reset."""
    d = json.loads(json.dumps(db))
    d.pop('seededAt', None)
    for s in d.get('staff', []):
        s.pop('lastLoginAt', None)
    d['notifications'] = [
        {k: n.get(k) for k in ('type', 'title', 'message', 'read', 'route', 'entityKey') if k in n}
        for n in d.get('notifications', [])
    ]
    d['notifications'].sort(key=lambda n: json.dumps(n, sort_keys=True))
    return json.dumps(d, sort_keys=True)


def record_payment(page, member_id, inv_id, amount, reference=''):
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
    if reference:
        modal.locator(".field:has(label:text-is('Transaction reference')) input").fill(reference)
    modal.get_by_role('button', name='Record Payment').click()
    page.wait_for_timeout(900)


# ───────────────── A — shared calendar week ─────────────────

def part_a(page, db0):
    today = datetime.datetime.now(zoneinfo.ZoneInfo('Asia/Karachi')).date().isoformat()  # FC4 F-A2-005 business zone
    week_start = monday_of(today)
    week_end = (datetime.date.fromisoformat(week_start) + datetime.timedelta(days=6)).isoformat()

    cls_count = sum(1 for c in db0['classSessions']
                    if week_start <= c['date'] <= week_end and not c.get('archived'))
    pt_count = sum(1 for a in db0['ptAppointments']
                   if week_start <= a['date'] <= week_end and a['status'] != 'cancelled')

    # Trainers
    page.goto(BASE + '/trainers', wait_until='networkidle')
    page.wait_for_timeout(700)
    trainers_kpi = kpi_int(kpi_value(page, 'Classes this week'))
    foot = page.locator('.kpi:has(.kpi-label:text-is(\'Classes this week\')) .kpi-foot').first.inner_text()
    rec('week_trainers_kpi_calendar_week',
        trainers_kpi == cls_count and 'Mon–Sun' in foot,
        f"KPI={trainers_kpi} db[ {week_start}..{week_end} non-archived ]={cls_count} foot={foot!r}")

    # Classes (header count must equal the Trainers KPI — same shared definition)
    page.goto(BASE + '/classes', wait_until='networkidle')
    page.wait_for_timeout(700)
    hdr = page.get_by_text(re.compile(r'\d+ classes this week')).first.inner_text()
    classes_n = int(re.search(r'(\d+) classes this week', hdr).group(1))
    current_badge = page.get_by_text('Current week', exact=True).count() > 0
    rec('week_classes_header_agrees_with_trainers',
        classes_n == cls_count and current_badge,
        f"Classes header={classes_n} Trainers KPI={trainers_kpi} db={cls_count} currentWeekBadge={current_badge}")

    # PT
    page.goto(BASE + '/pt', wait_until='networkidle')
    page.wait_for_timeout(700)
    pt_kpi = kpi_int(kpi_value(page, 'This week'))
    rec('week_pt_kpi_calendar_week',
        pt_kpi == pt_count,
        f"PT KPI={pt_kpi} db non-cancelled [ {week_start}..{week_end} ]={pt_count}")

    # shared definition evidence across all three pages
    rec('week_shared_definition_evidence',
        trainers_kpi == classes_n == cls_count and 'Mon–Sun' in foot,
        f"trainers={trainers_kpi} classes={classes_n} db={cls_count}; window {week_start} (Mon) → {week_end} (Sun)")


# ───────────────── B — historical renewals ─────────────────

def part_b(page, db0):
    renewed = [s for s in db0['subscriptions'] if s.get('renewedFromId')]
    rec('renewals_tracked_on_plans', len(renewed) > 0,
        f"renewedFromId subscriptions in seed = {len(renewed)}")

    if renewed:
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(700)
        plans_kpi = kpi_int(kpi_value(page, 'Renewals tracked'))
        rec('renewals_kpi_from_records',
            plans_kpi == len(renewed),
            f"Plans 'Renewals tracked'={plans_kpi} db renewedFromId={len(renewed)}")

        # a member with a renewal chain → profile must show the renewal lineage
        sub_by_id = {s['id']: s for s in db0['subscriptions']}
        target = None
        for s in renewed:
            member_subs = [x for x in db0['subscriptions'] if x['memberId'] == s['memberId']]
            if len(member_subs) >= 2:
                target = (s['memberId'], member_subs)
                break
        if target:
            mid, msubs = target
            page.goto(f"{BASE}/members/{mid}", wait_until='networkidle')
            page.wait_for_timeout(800)
            lineage = page.get_by_text('Renewed from a previous membership').count()
            timeline_items = page.locator('.timeline-item').count()
            rec('renewal_lineage_visible_on_profile',
                lineage >= 1 and timeline_items >= 2,
                f"member={mid} lineageLabels={lineage} timelineItems={timeline_items} "
                f"memberSubscriptions={len(msubs)}")
        else:
            rec('renewal_lineage_visible_on_profile', False, 'no multi-period member found')

        # renewal invoices exist and reconcile (billing history consistency)
        renewed_ids = {s['id'] for s in renewed}
        invs = [i for i in db0['invoices'] if i['subscriptionId'] in renewed_ids]
        ok_inv = len(invs) > 0 and all(i['amountPaid'] <= i['total'] for i in invs)
        rec('renewal_invoice_history_consistent', ok_inv,
            f"renewal invoices={len(invs)} allAmountPaidWithinTotal={ok_inv}")


# ───────────────── C — equipment maintenance ─────────────────

def part_c(page, db0):
    today = datetime.datetime.now(zoneinfo.ZoneInfo('Asia/Karachi')).date().isoformat()  # FC4 F-A2-005 business zone
    active = [e for e in db0['equipment'] if not e.get('archived')]
    overdue = [e for e in active if e.get('nextMaintenance') and e['nextMaintenance'] < today]
    soon = [e for e in active if e.get('nextMaintenance') and today <= e['nextMaintenance'] <=
            (datetime.date.fromisoformat(today) + datetime.timedelta(days=14)).isoformat()]

    page.goto(BASE + '/equipment', wait_until='networkidle')
    page.wait_for_timeout(800)

    # mixture visible in the asset-inventory table (due-date badges, not all green)
    danger_badges = page.locator('.table .badge-danger').count()
    rec('equipment_table_shows_past_due_dates',
        danger_badges >= len(overdue),
        f"table danger (past-due date) badges={danger_badges} db overdue={len(overdue)}")

    # 'Upcoming & overdue' reminders live on the Maintenance log tab
    page.locator('button', has_text='Maintenance log').first.click()
    page.wait_for_timeout(600)
    overdue_shown = page.locator('.list-item', has_text=re.compile(r'· overdue since')).count()
    total_shown = page.locator('.list-item').count()
    rec('equipment_overdue_alerts_visible_not_hidden',
        overdue_shown == len(overdue) and len(overdue) >= 1,
        f"section 'overdue since' items={overdue_shown} db overdue={len(overdue)} of {len(active)} assets")
    rec('equipment_due_soon_reminders_visible',
        total_shown == len(overdue) + len(soon) and len(soon) >= 1,
        f"section total={total_shown} db overdue+soon={len(overdue)}+{len(soon)}={len(overdue)+len(soon)}")


# ───────────────── D — believable finances (Reports) ─────────────────

def part_d(page, db0):
    today = datetime.datetime.now(zoneinfo.ZoneInfo('Asia/Karachi')).date().isoformat()  # FC4 F-A2-005 business zone
    rev90_start = (datetime.date.fromisoformat(today) - datetime.timedelta(days=90)).isoformat()
    revenue = sum(p['amount'] for p in db0['payments']
                  if p['status'] == 'paid' and rev90_start <= p['date'] <= today)
    expenses = sum(e['amount'] for e in db0['expenses'] if rev90_start <= e['date'] <= today)

    page.goto(BASE + '/reports', wait_until='networkidle')
    page.wait_for_timeout(800)
    page.get_by_text('Profitability', exact=True).first.click()
    page.wait_for_timeout(600)
    net_txt = kpi_value(page, 'Net result')
    margin_txt = kpi_value(page, 'Margin')
    net = kpi_int(net_txt)
    margin = kpi_int(margin_txt)
    rec('reports_profitability_net_positive',
        net > 0,
        f"Net result={net_txt} (parsed {net}); db 90d collected={money(revenue)} expenses={money(expenses)}")
    rec('reports_margin_in_believable_band',
        0 < margin < 60,
        f"Margin={margin_txt} (parsed {margin}%); 90d db ratio expenses/revenue="
        f"{round(expenses / revenue, 2) if revenue else 'n/a'}")


# ───────────────── E — demo reset determinism ─────────────────

def part_e(page, db0):
    pristine = strip_seed(db0)
    # mutate: one extra payment record
    inv = next((i for i in db0['invoices'] if i['amountPaid'] == 0 and i['status'] == 'issued'), None)
    member_id = inv['memberId'] if inv else db0['members'][0]['id']
    record_payment(page, member_id, inv['id'] if inv else None, 700, reference='FIXC2-R')
    db_mut = getdb(page)
    mutated = strip_seed(db_mut) != pristine
    has_fix = any(p.get('reference') == 'FIXC2-R' for p in db_mut['payments'])

    page.goto(BASE + '/settings', wait_until='networkidle')
    page.wait_for_timeout(700)
    page.locator('.settings-nav button', has_text='Data Management').click()
    page.wait_for_timeout(400)
    page.get_by_role('button', name='Reset demo data').click()
    page.wait_for_timeout(400)
    # store-level confirm dialog (confirmLabel: 'Reset everything')
    modal = page.locator('.modal').last
    modal.get_by_role('button', name='Reset everything').click()
    page.wait_for_timeout(1200)
    # reload: the store re-derives expiry/overdue/maintenance alerts on hydrate,
    # so the restored seed must reproduce the exact same derived set
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(900)
    db_reset = getdb(page)
    restored = strip_seed(db_reset) == pristine
    gone = not any(p.get('reference') == 'FIXC2-R' for p in db_reset['payments'])
    rec('demo_reset_restores_exact_deterministic_seed',
        mutated and has_fix and restored and gone,
        f"mutationApplied={mutated and has_fix} deepEqualAfterReset={restored} "
        f"mutationGone={gone} payments now={len(db_reset['payments'])} pristine={len(db0['payments'])}")


# ───────────────── F — mobile & tablet presentation ─────────────────

def check_overflow(page, path, width):
    page.goto(BASE + path, wait_until='networkidle')
    page.wait_for_timeout(700)
    sw = page.evaluate('() => document.documentElement.scrollWidth')
    return sw <= width + 1, sw


def part_f(ctx_mobile, ctx_tablet):
    page = ctx_mobile.new_page()
    page.on('console', lambda m: CONSOLE_ERRORS.append(m.text) if m.type == 'error' else None)

    results = []
    details = []
    for path in ['/', '/payments', '/equipment']:
        ok, sw = check_overflow(page, path, 390)
        results.append(ok)
        details.append(f"{path}:scrollW={sw}")
    rec('mobile_no_horizontal_overflow', all(results), '; '.join(details))

    page.goto(BASE + '/overview', wait_until='networkidle')
    page.wait_for_timeout(700)
    banner = page.locator('.demo-banner')
    bbox = banner.bounding_box()
    copy_visible = page.locator('.banner-copy').is_visible()
    demo_label = page.get_by_text('DEMO MODE').first.is_visible()
    reset_visible = page.locator('.demo-banner button').first.is_visible()
    rec('mobile_banner_compact',
        bbox is not None and bbox['height'] <= 52 and copy_visible and 'fictional' in page.locator('.banner-copy').inner_text().lower() and demo_label and reset_visible,
        f"height={bbox and round(bbox['height'])}px (≤52) copyVisible={copy_visible} "
        f"demoLabel={demo_label} resetBtn={reset_visible}")

    search_visible = page.locator('.global-search-btn').first.is_visible()
    quick_hidden = not page.locator('.hide-sm').first.is_visible()
    rec('mobile_topbar_density',
        search_visible and quick_hidden,
        f"globalSearchBtn={search_visible} quickActionsHidden={quick_hidden}")

    page.goto(BASE + '/payments', wait_until='networkidle')
    page.wait_for_timeout(700)
    page.get_by_role('button', name='Record Payment').first.click()
    page.wait_for_timeout(500)
    modal = page.locator('.modal').last
    mb = modal.bounding_box()
    confirm_visible = modal.get_by_role('button', name='Record Payment').is_visible()
    fits = mb is not None and mb['width'] <= 390 and mb['height'] <= 844 and mb['x'] >= -1 and mb['y'] >= -1
    rec('mobile_payment_modal_fits_viewport',
        fits and confirm_visible,
        f"modal={mb and (round(mb['width']), round(mb['height']))} at ({mb and round(mb['x'])},{mb and round(mb['y'])}) "
        f"confirmVisible={confirm_visible}")
    modal.get_by_role('button', name='Cancel').click()
    page.wait_for_timeout(300)
    page.close()

    page_t = ctx_tablet.new_page()
    page_t.on('console', lambda m: CONSOLE_ERRORS.append(m.text) if m.type == 'error' else None)
    ok, sw = check_overflow(page_t, '/', 768)
    rec('tablet_no_horizontal_overflow', ok, f"/:scrollW={sw} at 768 viewport")
    page_t.close()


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

        part_a(page, db0)
        part_b(page, db0)
        part_c(page, db0)
        part_d(page, db0)
        part_e(page, db0)  # mutates + resets; runs last on this context

        ctx_m = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        ctx_t = browser.new_context(viewport={'width': 768, 'height': 1024})
        part_f(ctx_m, ctx_t)

        rec('console_errors_zero', len(CONSOLE_ERRORS) == 0,
            f"{len(CONSOLE_ERRORS)} console error(s): {CONSOLE_ERRORS[:5]}")

        browser.close()

    with open(os.path.join(os.path.dirname(__file__), 'fix_cycle2_e2e_result.json'), 'w') as f:
        json.dump(OUT, f, indent=2)
    total, failed = len(OUT), len(FAILS)
    print(f"\n==== {total - failed}/{total} checks passed ====", flush=True)
    if FAILS:
        print("FAILED: " + ", ".join(FAILS), flush=True)
    sys.exit(1 if FAILS else 0)


if __name__ == '__main__':
    main()
