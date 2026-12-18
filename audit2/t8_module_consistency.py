"""Audit 2 — t8: Equipment + Plans module figures vs independent recompute."""
import sys, json, os, datetime, re
sys.path.insert(0, 'audit2')
from common import BASE, rec, save, getdb, today_iso, kpi_value

OUT = {}
FAILS = []


def parse_money(s):
    digits = re.sub(r'[^\d]', '', s or '')
    return int(digits) if digits else None


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        page.goto(BASE + '/', wait_until='networkidle')
        page.evaluate("localStorage.clear(); sessionStorage.clear()")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(900)

        # ---------- equipment ----------
        page.goto(BASE + '/equipment', wait_until='networkidle')
        page.wait_for_timeout(800)
        d = getdb(page)
        today = today_iso()
        active = [e for e in d['equipment'] if not e.get('archived')]
        exp_total = len(active)
        exp_in_service = sum(1 for e in active if e['status'] == 'active')
        exp_maint = sum(1 for e in active if e['status'] == 'maintenance')
        exp_retired = sum(1 for e in d['equipment'] if e['status'] == 'retired')
        exp_value = sum(e['purchasePrice'] for e in active)

        def due_state(e):
            nm = e.get('nextMaintenance')
            if not nm:
                return 'none'
            delta = (datetime.date.fromisoformat(nm) - datetime.date.fromisoformat(today)).days
            if delta < 0:
                return 'overdue'
            if delta <= 14:
                return 'soon'
            return 'ok'

        exp_due = sum(1 for e in active if due_state(e) in ('overdue', 'soon'))

        ui_total = int(kpi_value(page, 'Total assets'))
        ui_service = int(kpi_value(page, 'In service'))
        ui_due = int(kpi_value(page, 'Maintenance due'))
        ui_value = parse_money(kpi_value(page, 'Asset value'))
        foot_retired = f"{exp_retired} retired" in page.locator('.kpi', has_text='Total assets').inner_text()

        rec(OUT, FAILS, 'eq_kpis_match_recompute',
            ui_total == exp_total and ui_service == exp_in_service
            and ui_due == exp_due and ui_value == exp_value,
            f"Total assets {ui_total}/{exp_total}; In service {ui_service}/{exp_in_service}; "
            f"Maintenance due {ui_due}/{exp_due} (overdue or within 14d); "
            f"Asset value ₨{ui_value}/₨{exp_value}; retired foot matches={foot_retired} "
            f"(retired={exp_retired}, under maintenance={exp_maint})")

        # ---------- plans ----------
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(800)
        d = getdb(page)
        sub_by_id = {s['id']: s for s in d['subscriptions']}
        mem_by_id = {m['id']: m for m in d['members']}
        plan_ids_active = {p['id'] for p in d['plans'] if not p.get('archived')}
        exp_active_plans = len(plan_ids_active)
        exp_renewals = sum(1 for s in d['subscriptions'] if s.get('renewedFromId'))
        exp_active_subs = 0
        for s in d['subscriptions']:
            if s['planId'] not in plan_ids_active:
                continue
            m = mem_by_id.get(s['memberId'])
            if m and m.get('currentSubscriptionId') == s['id'] \
                    and s.get('endDate', '') >= today and s.get('status') != 'cancelled':
                exp_active_subs += 1

        ui_active_plans = int(kpi_value(page, 'Active plans'))
        ui_active_subs = int(kpi_value(page, 'Active subscriptions'))
        ui_renewals = int(kpi_value(page, 'Renewals tracked'))
        rec(OUT, FAILS, 'plans_kpis_match_recompute',
            ui_active_plans == exp_active_plans and ui_active_subs == exp_active_subs
            and ui_renewals == exp_renewals,
            f"Active plans {ui_active_plans}/{exp_active_plans}; "
            f"Active subscriptions {ui_active_subs}/{exp_active_subs}; "
            f"Renewals tracked {ui_renewals}/{exp_renewals} "
            f"(subs carrying renewedFromId)")

        rec(OUT, FAILS, 'mod_console_errors_zero', len(errors) == 0, f"errors={errors}")
        b.close()
        return save(OUT, FAILS, 'audit2_t8.json')


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    sys.exit(main())
