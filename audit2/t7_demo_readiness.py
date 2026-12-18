"""Audit 2 — t7: demo readiness as a first-time gym owner.
Observable evidence only — dashboard clarity, discoverability, believable
data, end-to-end workflow without developer help, demo-mode transparency,
portal feel, unfinished/placeholder markers."""
import sys, json, os, datetime, re
sys.path.insert(0, 'audit2')
from common import BASE, rec, save, getdb, today_iso, biz_date_of

OUT = {}
FAILS = []
SHOTS = os.path.join(os.path.dirname(os.path.dirname(__file__)),
                     '.screenshots', 'audit2')
os.makedirs(SHOTS, exist_ok=True)

PLACEHOLDER_RE = re.compile(
    r'\bTODO\b|\bFIXME\b|lorem ipsum|John Doe|Test Member|coming soon|\[object Object\]|'
    r'\bundefined\b|\bNaN\b', re.I)


def body_text(page):
    return page.locator('body').inner_text()


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        # fresh first-time visit
        page.goto(BASE + '/', wait_until='networkidle')
        page.evaluate("localStorage.clear(); sessionStorage.clear()")
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(1100)
        db0 = getdb(page)

        # ---------- 1. dashboard first impression ----------
        body = body_text(page)
        kpis = page.locator('.kpi')
        kpi_vals = [page.locator('.kpi').nth(i).inner_text() for i in range(min(kpis.count(), 12))]
        charts = page.locator('svg.recharts-surface, .recharts-wrapper').count()
        quick = re.findall(r'(New member|Quick check-in|Record payment|Create class|Book session|Add member)',
                           body, re.I)
        h = page.locator('main h1, main h2, .page-header h1, .page-header h2')
        heading = h.first.inner_text() if h.count() else ''
        no_nan = not re.search(r'\bNaN\b|undefined|\[object Object\]', body)
        rec(OUT, FAILS, 'demo_dashboard_first_impression',
            kpis.count() >= 4 and charts >= 1 and len(set(q.lower() for q in quick)) >= 3
            and no_nan and heading != '',
            f"heading={heading!r}, KPI cards={kpis.count()}, charts={charts}, "
            f"quick actions found={sorted(set(q.lower() for q in quick))}, "
            f"no NaN/undefined={[no_nan]}")
        page.screenshot(path=os.path.join(SHOTS, '20_owner_first_view_1440.png'))

        # kpi footnotes explain the numbers
        feet = [page.locator('.kpi').nth(i).inner_text() for i in range(kpis.count())]
        foot_count = sum(1 for t in feet if len(t.split('\n')) >= 3)
        rec(OUT, FAILS, 'demo_kpi_explanations',
            foot_count >= 3,
            f"{foot_count}/{kpis.count()} KPI cards carry a third-line explanation "
            f"(kpi-foot) e.g. {feet[0][:80]!r}" if feet else 'no KPIs')

        # ---------- 2. navigation discoverability ----------
        nav = page.locator('.sidebar nav a')
        groups = page.locator('.sidebar .nav-group-label, .sidebar .group-label, .sidebar h6, .sidebar .nav-label')
        nav_labels = [nav.nth(i).inner_text().strip() for i in range(nav.count())]
        has_portal_link = any('Portal' in x for x in nav_labels)
        rec(OUT, FAILS, 'demo_nav_discoverability',
            nav.count() >= 10 and has_portal_link,
            f"{nav.count()} nav links: {nav_labels}; Member Portal link={has_portal_link}")

        # ---------- 3. data believability ----------
        today = today_iso()
        members = db0['members']
        names = [f"{m['firstName']} {m['lastName']}" for m in members]
        weird = [n for n in names if PLACEHOLDER_RE.search(n)]
        classes_week = [c for c in db0['classSessions']
                        if c['status'] == 'scheduled' and not c.get('archived')]
        expenses = db0.get('expenses', [])
        equipment = db0.get('equipment', [])
        invoices = db0['invoices']
        open_inv = [i for i in invoices if i['status'] in ('issued', 'partial')]
        # date sanity: activity concentrated around today
        recent_att = [a for a in db0['attendance'] if biz_date_of(a['checkInAt']) >=
                      (datetime.date.fromisoformat(today) - datetime.timedelta(days=120)).isoformat()]
        rec(OUT, FAILS, 'demo_data_believable',
            len(members) >= 50 and not weird and len(classes_week) >= 10
            and len(expenses) >= 20 and len(equipment) >= 20 and len(open_inv) >= 5
            and len(recent_att) / max(1, len(db0['attendance'])) > 0.9,
            f"members={len(members)}, placeholder names={weird[:3]}, "
            f"scheduled classes upcoming={len(classes_week)}, expenses={len(expenses)}, "
            f"equipment={len(equipment)}, open invoices={len(open_inv)}, "
            f"attendance within 120d={len(recent_att)}/{len(db0['attendance'])}")

        # scan all modules for unfinished markers
        hits = []
        MODULES = ['/overview', '/members', '/attendance', '/classes', '/pt', '/trainers',
                   '/equipment', '/plans', '/payments', '/expenses', '/reports', '/settings']
        for path in MODULES:
            page.goto(BASE + path, wait_until='networkidle')
            page.wait_for_timeout(500)
            t = body_text(page)
            for m in PLACEHOLDER_RE.finditer(t):
                ctx2 = t[max(0, m.start() - 30):m.end() + 30].replace('\n', ' ')
                hits.append(f'{path}: …{ctx2}…')
        rec(OUT, FAILS, 'demo_no_unfinished_markers',
            len(hits) == 0,
            f"scanned {len(MODULES)} modules; hits={hits[:5] or 'none'}")

        # ---------- 4. workflow: record a payment without developer help ----------
        d = getdb(page)
        target_inv = next(i for i in d['invoices']
                          if i['status'] in ('issued', 'partial')
                          and i['amountPaid'] < i['total']
                          and any(m['id'] == i['memberId'] for m in d['members']))
        member = next(m for m in d['members'] if m['id'] == target_inv['memberId'])
        member_key = member['memberId']
        outstanding_before = target_inv['total'] - target_inv['amountPaid']
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator('input[placeholder*="Search name"]').first.fill(member_key)
        page.wait_for_timeout(500)
        page.locator('tr.clickable, .member-row').first.click()
        page.wait_for_timeout(700)
        on_profile = f"/members/{member['id']}" in page.url
        page.locator('.tabs button.tab', has_text='Payments').first.click()
        page.wait_for_timeout(500)
        pay_btn = page.locator('main button', has_text='Record Payment')
        pay_visible = pay_btn.count() > 0
        pay_btn.first.click()
        page.wait_for_timeout(500)
        modal = page.locator('.modal').last
        inv_sel = modal.locator(".field:has(label:text-is('Apply to invoice')) select")
        linked = False
        if inv_sel.count():
            inv_sel.first.select_option(value=target_inv['id'])
            linked = True
        amt = modal.locator(".field:has(label:text-is('Amount')) input")
        amt_visible = amt.count() > 0
        if amt_visible:
            amt.fill(str(min(500, outstanding_before)))
        modal.locator('.btn').last.click()
        page.wait_for_timeout(700)
        d2 = getdb(page)
        inv2 = next(i for i in d2['invoices'] if i['id'] == target_inv['id'])
        paid_grew = inv2['amountPaid'] > target_inv['amountPaid']
        toast_txt = ''
        toasts = page.locator('[class*="toast"]')
        if toasts.count():
            toast_txt = toasts.last.inner_text()
        rec(OUT, FAILS, 'demo_workflow_record_payment',
            on_profile and pay_visible and amt_visible and linked and paid_grew,
            f"search→profile={on_profile}; payments tab has Record Payment={pay_visible}; "
            f"payment modal amount field={amt_visible}; invoice linked via "
            f"'Apply to invoice'={linked}; "
            f"invoice amountPaid {target_inv['amountPaid']}→{inv2['amountPaid']} "
            f"(outstanding was ₨{outstanding_before}); toast={toast_txt!r}")
        page.screenshot(path=os.path.join(SHOTS, '21_workflow_payment_1440.png'))

        # ---------- 5. demo-mode transparency ----------
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(700)
        body = body_text(page)
        banner = page.locator('.demo-banner')
        banner_txt = banner.inner_text() if banner.count() else ''
        pill = page.locator('.role-pill')
        pill_txt = pill.inner_text() if pill.count() else ''
        page.goto(BASE + '/portal', wait_until='networkidle')
        page.wait_for_timeout(700)
        portal_body = body_text(page)
        rec(OUT, FAILS, 'demo_mode_transparency',
            'demo' in banner_txt.lower() and 'DEMO' in pill_txt
            and 'Demo sign-in' in portal_body,
            f"banner={banner_txt[:100]!r}; role pill={pill_txt!r}; "
            f"portal login explains demo sign-in={'Demo sign-in' in portal_body}")

        # ---------- 6. portal feel ----------
        d = getdb(page)
        portal_member = next(m for m in d['members'] if m.get('portalAccess'))
        page.goto(BASE + f"/portal?as={portal_member['id']}", wait_until='networkidle')
        page.wait_for_timeout(800)
        portal_body = body_text(page)
        sections = re.findall(r'(Membership|Subscription|My bookings|Visits|Check-ins|Plan|Payments|'
                              r'Upcoming|Profile|Workout)', portal_body)
        has_exit = page.locator('[title="Exit portal (demo)"]').count() > 0
        rec(OUT, FAILS, 'demo_portal_feel',
            len(set(s.lower() for s in sections)) >= 3 and has_exit,
            f"portal sections present={sorted(set(s.lower() for s in sections))}; "
            f"exit control (labelled demo)={has_exit}")
        page.screenshot(path=os.path.join(SHOTS, '22_portal_member_home_1440.png'))

        # ---------- 7. reports interpretability ----------
        page.evaluate("sessionStorage.clear()")
        page.goto(BASE + '/reports', wait_until='networkidle')
        page.wait_for_timeout(800)
        tabs = page.locator('button.chip')
        tab_labels = [tabs.nth(i).inner_text() for i in range(tabs.count())]
        body = body_text(page)
        has_range = bool(re.search(r'\b(30|60|90|180)\b.*days|Last \d+ days|custom range|Sep|Dec', body, re.I))
        rec(OUT, FAILS, 'demo_reports_interpretability',
            len(tab_labels) >= 4 and has_range,
            f"report tabs={tab_labels}; range control/date context visible={has_range}")
        page.screenshot(path=os.path.join(SHOTS, '23_reports_1440.png'))

        # ---------- 8. settings discoverability ----------
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(700)
        sec = page.locator('.settings-nav button')
        sec_labels = [sec.nth(i).inner_text().strip() for i in range(sec.count())]
        rec(OUT, FAILS, 'demo_settings_discoverability',
            len(sec_labels) >= 5,
            f"settings sections={sec_labels}")

        rec(OUT, FAILS, 'demo_console_errors_zero', len(errors) == 0, f"errors={errors}")

        b.close()
        return save(OUT, FAILS, 'audit2_t7.json')


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    sys.exit(main())
