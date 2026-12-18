#!/usr/bin/env python3
"""TW Fitness Management — independent QA: calculation audit.
Recomputes every headline number from raw records and compares with the UI.
"""
import json, re, os, datetime
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5173'
import zoneinfo
KHI = zoneinfo.ZoneInfo('Asia/Karachi')  # FC4 F-A2-005: configured business zone
TODAY = datetime.datetime.now(KHI).date().isoformat()

def biz_date_of(iso):
    dt = datetime.datetime.fromisoformat(str(iso).replace('Z', '+00:00'))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(KHI).date().isoformat()
OUT = {}

def add_days(iso, n):
    return (datetime.date.fromisoformat(iso) + datetime.timedelta(days=n)).isoformat()

def month_start(iso):
    return iso[:8] + '01'

def fmt(n):
    return f"{n:,}"

def rec(name, expected, ui, ok, extra=''):
    OUT[name] = {'expected': expected, 'ui': ui, 'match': ok, 'extra': extra}
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: expected={expected} ui={ui} {extra}", flush=True)

def parse_money(text):
    m = re.search(r'([$\u20a9Rs]{1,3})\s?([\d,]+)', text.replace('\u20a9', '\u20a9'))
    if not m:
        m = re.search(r'([\d,]+)', text)
        return int(m.group(1).replace(',', '')) if m else None
    return int(m.group(2).replace(',', ''))

def parse_int(text):
    m = re.search(r'([\d,]+)', text)
    return int(m.group(1).replace(',', '')) if m else None

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_context(viewport={'width': 1440, 'height': 900}).new_page()
        page.goto(BASE + '/', wait_until='networkidle')
        page.evaluate("localStorage.clear()")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(1000)
        db = page.evaluate("() => JSON.parse(localStorage.getItem('twfm.db'))")

        members = {m['id']: m for m in db['members']}
        subs = db['subscriptions']
        invs = db['invoices']
        pays = db['payments']
        att = db['attendance']
        exps = db['expenses']
        notify_days = db['settings'].get('notifyExpiryDays', 7)
        ms = month_start(TODAY)

        # ---------- independent computations ----------
        collected_month = sum(p['amount'] for p in pays if p['status'] == 'paid' and ms <= p['date'] <= TODAY)
        outstanding = sum(max(0, i['total'] - i['amountPaid']) for i in invs if i['status'] != 'void')
        overdue = [i for i in invs if i['status'] != 'void' and (i['total'] - i['amountPaid']) > 0 and i.get('dueAt', '9999') < TODAY]
        overdue_risk = sum(max(0, i['total'] - i['amountPaid']) for i in overdue)
        exp_month = sum(e['amount'] for e in exps if ms <= e['date'] <= TODAY)
        today_att = len([a for a in att if biz_date_of(a['checkInAt']) == TODAY])
        open_visits = len([a for a in att if not a.get('checkOutAt')])

        def state(m):
            sub = next((s for s in subs if s['id'] == m.get('currentSubscriptionId')), None)
            if not sub: return 'none'
            if sub['status'] == 'cancelled': return 'expired'
            fs, fe = sub.get('freezeStart'), sub.get('freezeEnd')
            if sub['status'] == 'frozen' or (fs and fe and fs <= TODAY <= fe):
                if fs and fe and fs <= TODAY <= fe: return 'frozen'
            dl = (datetime.date.fromisoformat(sub['endDate']) - datetime.date.fromisoformat(TODAY)).days
            if dl < 0: return 'expired'
            if dl <= notify_days: return 'expiring'
            return 'active'

        states = {mid: state(m) for mid, m in members.items()}
        active_now = {mid for mid, st in states.items() if st in ('active', 'expiring')}
        expiring = sum(1 for st in states.values() if st == 'expiring')
        prev_ms = (datetime.date.fromisoformat(ms) - datetime.timedelta(days=1)).replace(day=1).isoformat()
        prev_me = (datetime.date.fromisoformat(ms) - datetime.timedelta(days=1)).isoformat()
        cohort = [s for s in subs if s['startDate'] <= prev_ms <= s['endDate']]
        retained = len([s for s in cohort if s['memberId'] in active_now])
        retention = round(retained / len(cohort) * 100, 1) if cohort else 100.0

        # FC2: ONE shared calendar-week definition (Monday-start, ISO-8601) used by
        # Trainers, Classes and PT — expected values below use the same window.
        def week_start_iso(iso):
            d = datetime.date.fromisoformat(iso)
            return (d - datetime.timedelta(days=d.weekday())).isoformat()
        cw0, cw1 = week_start_iso(TODAY), add_days(week_start_iso(TODAY), 6)
        ne = add_days(TODAY, 7)  # "upcoming" KPIs (next 7 days) — not the week window

        # trainer workload (same window as app: Mon..Sun calendar week)
        def util(tid):
            mins = 0
            for a in db['ptAppointments']:
                if a['trainerId'] == tid and cw0 <= a['date'] <= cw1 and a['status'] != 'cancelled':
                    sh, sm = map(int, a['start'].split(':')); eh, em = map(int, a['end'].split(':'))
                    mins += (eh * 60 + em) - (sh * 60 + sm)
            days = (datetime.date.fromisoformat(cw1) - datetime.date.fromisoformat(cw0)).days + 1
            total = 8 * 60 * max(1, days) * 0.6
            return min(100, round(mins / total * 100))
        trainer_loads = {t['name']: util(t['id']) for t in db['trainers'] if t['status'] == 'active'}

        classes_week = len([c for c in db['classSessions'] if not c.get('archived') and cw0 <= c['date'] <= cw1])
        # Trainers KPI "Classes this week" — same shared Mon..Sun window (FC2)
        trainers_classes_week = classes_week
        pt_upcoming = len([a for a in db['ptAppointments'] if TODAY <= a['date'] <= ne and a['status'] == 'scheduled'])

        # reports default range
        rf = month_start(add_days(TODAY, -89)); rt = TODAY
        r_visits = len([a for a in att if rf <= biz_date_of(a['checkInAt']) <= rt])
        r_revenue = sum(p['amount'] for p in pays if p['status'] == 'paid' and rf <= p['date'] <= rt)
        r_expenses = sum(e['amount'] for e in exps if rf <= e['date'] <= rt)
        r_net = r_revenue - r_expenses
        r_margin = round(r_net / r_revenue * 100) if r_revenue else 0

        # ---------- UI comparisons ----------
        # 1. Overview KPIs
        page.goto(BASE + '/overview', wait_until='networkidle'); page.wait_for_timeout(1100)
        kpis = [t.split('\n') for t in page.locator('.kpi').all_inner_texts()]
        kmap = {k[0]: k for k in kpis if k}
        def kv(label, idx=1):
            return kmap.get(label, ['','?'])[idx] if label in kmap else None

        ui_total = parse_int(kv('Total Members') or '')
        rec('overview_total_members', len(db['members']), ui_total, ui_total == len(db['members']))
        ui_active = parse_int(kv('Active Members') or '')
        rec('overview_active_members', len(active_now), ui_active, ui_active == len(active_now))
        ui_expiring = parse_int(kv('Expiring Soon') or '')
        rec('overview_expiring_soon', expiring, ui_expiring, ui_expiring == expiring)
        ui_today_att = parse_int(kv("Today's Attendance") or '')
        rec('overview_todays_attendance', today_att, ui_today_att, ui_today_att == today_att)
        ui_rev = parse_money(kv('Monthly Revenue') or '')
        rec('overview_monthly_revenue', collected_month, ui_rev, ui_rev == collected_month)
        ui_out = parse_money(kv('Outstanding Payments') or '')
        rec('overview_outstanding', outstanding, ui_out, ui_out == outstanding)
        ret_txt = kv('Member Retention') or ''
        mret = re.search(r'(\d+\.?\d*)', ret_txt)
        ui_ret = float(mret.group(1)) if mret else None
        rec('overview_retention_pct', retention, ui_ret, ui_ret is not None and abs(ui_ret - retention) < 0.5,
            f'(cohort={len(cohort)}, retained={retained})')

        # 2. Payments page KPIs
        page.goto(BASE + '/payments', wait_until='networkidle'); page.wait_for_timeout(900)
        kp = [t.split('\n') for t in page.locator('.kpi').all_inner_texts()]
        km = {k[0]: k for k in kp if k}
        ui_c = parse_money('\n'.join(km.get('Collected this month', [])))
        rec('payments_collected_month', collected_month, ui_c, ui_c == collected_month)
        ui_o = parse_money('\n'.join(km.get('Outstanding', [])))
        rec('payments_outstanding', outstanding, ui_o, ui_o == outstanding)
        od = km.get('Overdue invoices', ['', '0', ''])
        ui_od_count = parse_int(od[1]) if len(od) > 1 else None
        ui_od_risk = parse_money(od[2]) if len(od) > 2 else None
        rec('payments_overdue_count', len(overdue), ui_od_count, ui_od_count == len(overdue))
        rec('payments_overdue_risk', overdue_risk, ui_od_risk, ui_od_risk == overdue_risk)

        # 3. Expenses page
        page.goto(BASE + '/expenses', wait_until='networkidle'); page.wait_for_timeout(900)
        kp = [t.split('\n') for t in page.locator('.kpi').all_inner_texts()]
        km = {k[0]: k for k in kp if k}
        ui_em = parse_money('\n'.join(km.get('This month', [])))
        rec('expenses_this_month', exp_month, ui_em, ui_em == exp_month)

        # 4. Attendance station
        page.goto(BASE + '/attendance', wait_until='networkidle'); page.wait_for_timeout(900)
        body = page.locator('.station').inner_text()
        m1 = re.search(r"Today's check-ins\s*\n\s*([\d,]+)", body)
        ui_checkins = int(m1.group(1).replace(',', '')) if m1 else None
        rec('attendance_todays_checkins', today_att, ui_checkins, ui_checkins == today_att)
        m2 = re.search(r"In the gym now\s*\n\s*([\d,]+)", body)
        ui_open = int(m2.group(1).replace(',', '')) if m2 else None
        rec('attendance_in_gym_now', open_visits, ui_open, ui_open == open_visits)

        # 5. Trainers workload + KPIs
        page.goto(BASE + '/trainers', wait_until='networkidle'); page.wait_for_timeout(1000)
        cards = page.locator('.grid-3 .card')
        ui_loads = {}
        for i in range(cards.count()):
            txt = cards.nth(i).inner_text()
            name_m = re.search(r'\n([A-Z][a-z]+ [A-Z][a-z]+)\n', '\n' + txt + '\n')
            load_m = re.search(r'Workload\s*\n?\s*(\d+)%', txt)
            if name_m and load_m:
                ui_loads[name_m.group(1)] = int(load_m.group(1))
        bad_loads = {n: (trainer_loads.get(n), ui_loads.get(n)) for n in set(trainer_loads) | set(ui_loads)
                     if trainer_loads.get(n) != ui_loads.get(n)}
        rec('trainer_workload_percent', trainer_loads, ui_loads, not bad_loads, f'mismatches={bad_loads}')
        kp = [t.split('\n') for t in page.locator('.kpi').all_inner_texts()]
        km = {k[0]: k for k in kp if k}
        ui_tc = parse_int('\n'.join(km.get('Classes this week', [])))
        rec('trainers_classes_this_week_kpi', trainers_classes_week, ui_tc, ui_tc == trainers_classes_week,
            f'(shared Mon..Sun calendar week {cw0}..{cw1} — FC2 unified definition)')
        ui_pt = parse_int('\n'.join(km.get('PT sessions upcoming', [])))
        rec('trainers_pt_upcoming', pt_upcoming, ui_pt, ui_pt == pt_upcoming)

        # 6. Classes page week count + seat pills spot-check
        page.goto(BASE + '/classes', wait_until='networkidle'); page.wait_for_timeout(900)
        hdr = page.locator('.page').inner_text()
        m = re.search(r'(\d+) classes this week', hdr)
        ui_cw = int(m.group(1)) if m else None
        rec('classes_this_week_count', classes_week, ui_cw, ui_cw == classes_week,
            f'(Mon {cw0}..Sun {cw1})')
        # seat pills: compare first 8 list rows
        page.get_by_role('button', name='List', exact=True).click(); page.wait_for_timeout(500)
        seat_mismatches = []
        rows = page.locator('tbody tr')
        for i in range(min(rows.count(), 10)):
            txt = rows.nth(i).inner_text()
            name = rows.nth(i).locator('.cell-main').inner_text()
            sm = re.search(r'(\d+)/(\d+)', txt)
            if not sm: continue
            same = [c for c in db['classSessions'] if c['name'] == name]
            if len(same) != 1:
                continue  # weekly template names repeat — skip ambiguous rows
            sess = same[0]
            taken = len([b for b in db['bookings'] if b['sessionId'] == sess['id'] and b['status'] == 'booked'])
            if taken != int(sm.group(1)) or sess['capacity'] != int(sm.group(2)):
                seat_mismatches.append((name, f'ui {sm.group(1)}/{sm.group(2)}', f'db {taken}/{sess["capacity"]}'))
        rec('class_seat_pills_spotcheck', '0 mismatches in first 10 rows',
            f'{len(seat_mismatches)} mismatches', not seat_mismatches, str(seat_mismatches))

        # 7. Reports: attendance + revenue + profitability vs independent math
        page.goto(BASE + '/reports', wait_until='networkidle'); page.wait_for_timeout(900)
        # default report = growth; check total members kpi already matches; switch to attendance
        page.get_by_role('button', name='Attendance', exact=True).click(); page.wait_for_timeout(700)
        body = page.locator('.page').inner_text()
        m = re.search(r'Total visits\s*\n?\s*([\d,]+)', body)
        ui_rv = int(m.group(1).replace(',', '')) if m else None
        rec('reports_attendance_total_visits', r_visits, ui_rv, ui_rv == r_visits, f'range {rf}..{rt}')
        page.get_by_role('button', name='Revenue', exact=True).click(); page.wait_for_timeout(700)
        body = page.locator('.page').inner_text()
        # revenue report KPIs — find 'Collected' style kpi
        m = re.search(r'(?:Collected|Total collected|Revenue)\s*\n?\s*₨?\s?([\d,]+)', body)
        ui_rr = int(m.group(1).replace(',', '')) if m else None
        rec('reports_revenue_in_range', r_revenue, ui_rr, ui_rr == r_revenue, f'range {rf}..{rt}')
        page.get_by_role('button', name='Profitability', exact=True).click(); page.wait_for_timeout(700)
        body = page.locator('.page').inner_text()
        m = re.search(r'Margin\s*\n?\s*(-?\d+)%', body)
        ui_margin = int(m.group(1)) if m else None
        rec('reports_profit_margin_pct', r_margin, ui_margin, ui_margin == r_margin,
            f'revenue={r_revenue} expenses={r_expenses} net={r_net}')

        # 8. Member outstanding spot-check (member with open invoices)
        open_by_member = {}
        for i in invs:
            if i['status'] != 'void' and (i['total'] - i['amountPaid']) > 0:
                open_by_member.setdefault(i['memberId'], 0)
                open_by_member[i['memberId']] += max(0, i['total'] - i['amountPaid'])
        if open_by_member:
            mid, exp_out = max(open_by_member.items(), key=lambda kv: kv[1])
            page.goto(BASE + f'/members/{mid}', wait_until='networkidle'); page.wait_for_timeout(900)
            body = page.locator('.page').inner_text()
            m = re.search(r'Outstanding balance\s*\n?\s*₨?\s?([\d,]+)', body)
            ui_po = int(m.group(1).replace(',', '')) if m else None
            mname = f"{members[mid]['firstName']} {members[mid]['lastName']}"
            rec('member_outstanding_balance', exp_out, ui_po, ui_po == exp_out, f'member={mname}')

        browser.close()

    path = os.path.join(os.path.dirname(__file__), 'audit_calcs_result.json')
    with open(path, 'w') as f:
        json.dump(OUT, f, indent=2, default=str)
    fails = [k for k, v in OUT.items() if not v['match']]
    print('\nSaved', path)
    print('FAILURES:', fails or 'none')

if __name__ == '__main__':
    main()
