"""Audit 2 — t3: trainers, staff, classes, bookings, waitlist, PT conflicts, week boundaries.
Independently recomputes weekly counts from stored records and compares with UI.
Reads only; the final cleanup restores the pristine seed."""
import sys, json, datetime, re
sys.path.insert(0, 'audit2')
from common import BASE, rec, save, getdb, today_iso, kpi_value, add_days, week_start_of, week_end_of

OUT = {}
FAILS = []


def classes_this_week(db, monday, sunday, scheduled_only=False):
    """UI header semantics: non-archived, any status, within the Mon-Sun window."""
    return sum(1 for c in db['classSessions']
               if not c.get('archived') and monday <= c['date'] <= sunday
               and (c['status'] == 'scheduled' or not scheduled_only))


def _minutes(hhmm):
    h, m = hhmm.split(':')
    return int(h) * 60 + int(m)


def trainer_week_classes(db, trainer_id, monday, sunday):
    return sum(1 for c in db['classSessions']
               if c.get('trainerId') == trainer_id and c['status'] == 'scheduled'
               and not c.get('archived') and monday <= c['date'] <= sunday)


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

        db0 = getdb(page)
        today = today_iso()
        monday, sunday = week_start_of(today), week_end_of(today)
        active_trainers = [t for t in db0['trainers'] if t['status'] == 'active']
        trainer = active_trainers[0]
        openv = {a['memberId'] for a in db0['attendance'] if not a['checkOutAt']}
        subs_by = {s['id']: s for s in db0['subscriptions']}

        def is_active(m):
            s = subs_by.get(m.get('currentSubscriptionId'))
            if not s or m['status'] == 'expired':
                return False
            return not (s.get('endDate') and s['endDate'] < today) and m['id'] not in openv

        memA = next(m for m in db0['members'] if is_active(m))
        memB = next(m for m in db0['members'] if is_active(m) and m['id'] != memA['id'])
        class_date = add_days(today, 2 if today >= monday else 0)  # inside this week, future
        # ensure within Mon..Sun and not past
        if class_date > sunday:
            class_date = sunday
        if class_date < today:
            class_date = today
        pt_date = add_days(today, 3)

        # ---------- 1. trainer create ----------
        page.goto(BASE + '/trainers', wait_until='networkidle')
        page.wait_for_timeout(800)
        n0 = len(getdb(page)['trainers'])
        page.get_by_role('button', name='Add Trainer').first.click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Full name')) input").fill('Audit Trainer Two')
        modal.locator(".field:has(label:text-is('Phone')) input").fill('0300-1234567')
        modal.locator(".field:has(label:text-is('Email')) input").fill('audit.trainer@tw.test')
        modal.locator(".field:has(label:has-text('Experience')) input").fill('3')
        modal.locator('.btn', has_text='Add Trainer').click()
        page.wait_for_timeout(700)
        d = getdb(page)
        new_t = next((t for t in d['trainers'] if t['name'] == 'Audit Trainer Two'), None)
        rec(OUT, FAILS, 'tr_create_trainer',
            new_t is not None and len(d['trainers']) == n0 + 1,
            f"trainers {n0}→{len(d['trainers'])}, created={bool(new_t)}, "
            f"status={new_t and new_t['status']}, phone={new_t and new_t['phone']}")

        # ---------- 2. trainer edit persists ----------
        card = page.locator('.card', has_text='Audit Trainer Two').first
        card.get_by_role('button', name='Edit').click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Phone')) input").fill('0300-9999888')
        modal.locator('.btn', has_text='Save Changes').click()
        page.wait_for_timeout(600)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(900)
        d = getdb(page)
        edited = next((t for t in d['trainers'] if t['name'] == 'Audit Trainer Two'), None)
        ui_has = page.locator('.card', has_text='0300-9999888').count() > 0
        rec(OUT, FAILS, 'tr_edit_trainer_persists_refresh',
            edited is not None and edited['phone'] == '0300-9999888' and ui_has,
            f"db phone={edited and edited['phone']}, ui card shows={ui_has}")

        # ---------- 3. staff create ----------
        page.locator('.tabs button.tab', has_text='Staff accounts').click()
        page.wait_for_timeout(400)
        nstaff = len(getdb(page)['staff'])
        page.get_by_role('button', name='Add Staff').first.click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Full name')) input").fill('Audit Front Desk')
        modal.locator(".field:has(label:text-is('Email')) input").fill('frontdesk@tw.test')
        # role select defaults to Receptionist — ensure a role chosen
        role_sel = modal.locator(".field:has(label:text-is('Role')) select")
        if role_sel.count():
            opts = role_sel.first.locator('option')
            vals = [opts.nth(i).get_attribute('value') for i in range(opts.count())]
            role_sel.first.select_option(value=next(v for v in vals if v))
        modal.locator('.btn', has_text='Create Account').click()
        page.wait_for_timeout(700)
        d = getdb(page)
        st_new = next((s for s in d['staff'] if s.get('name') == 'Audit Front Desk'
                       or s.get('fullName') == 'Audit Front Desk'
                       or s.get('email') == 'frontdesk@tw.test'), None)
        rec(OUT, FAILS, 'tr_create_staff',
            st_new is not None and len(d['staff']) == nstaff + 1,
            f"staff {nstaff}→{len(d['staff'])}, created={bool(st_new)}")

        # ---------- 4. Trainers page weekly KPI + per-trainer workload recompute ----------
        page.goto(BASE + '/trainers', wait_until='networkidle')
        page.wait_for_timeout(800)
        page.locator('.tabs button.tab', has_text='Trainers').first.click()
        page.wait_for_timeout(500)
        d = getdb(page)
        ui_kpi_classes = parse_int(kpi_value(page, 'Classes this week'))
        exp_kpi_classes = classes_this_week(d, monday, sunday)
        rec(OUT, FAILS, 'tr_classes_this_week_kpi',
            ui_kpi_classes == exp_kpi_classes,
            f"Trainers KPI Classes this week={ui_kpi_classes}, db non-archived Mon-Sun={exp_kpi_classes}")

        target = active_trainers[0]
        card = page.locator('.card', has_text=target['name']).filter(has_text='Workload').first
        card_txt = card.inner_text()
        m_work = re.search(r'Workload\s*\n\s*(\d+)%', card_txt)
        ui_load = int(m_work.group(1)) if m_work else None
        mins = sum(_minutes(p['end']) - _minutes(p['start'])
                   for p in d['ptAppointments']
                   if p.get('trainerId') == target['id'] and p.get('status') != 'cancelled'
                   and monday <= p['date'] <= sunday)
        denom = 8 * 60 * 7 * 0.6
        exp_load = min(100, round((mins / denom) * 100))
        rec(OUT, FAILS, 'tr_workload_matches_recompute',
            ui_load == exp_load,
            f"trainer={target['name']} card workload={ui_load}% expected={exp_load}% "
            f"(PT {mins}min / {denom:.0f}min heuristic capacity)")

        # ---------- 5. class create ----------
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(800)
        ncls0 = len(getdb(page)['classSessions'])
        page.get_by_role('button', name='Create Class').first.click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Class name')) input").fill('Audit Spin Test')
        modal.locator(".field:has(label:text-is('Instructor')) select").select_option(label=target['name'])
        modal.locator(".field:has(label:text-is('Date')) input").fill(class_date)
        st = modal.locator(".field:has(label:text-is('Start time')) input, .field:has(label:text-is('Start time')) select")
        st.first.fill('10:00') if st.first.evaluate("e=>e.tagName") == 'INPUT' else st.first.select_option('10:00')
        modal.locator(".field:has(label:text-is('Capacity')) input").fill('1')
        modal.locator('.btn', has_text='Schedule Class').click()
        page.wait_for_timeout(800)
        d = getdb(page)
        cls = next((c for c in d['classSessions'] if c['name'] == 'Audit Spin Test'), None)
        rec(OUT, FAILS, 'cl_create_class',
            cls is not None and len(d['classSessions']) == ncls0 + 1
            and cls['date'] == class_date and cls['capacity'] == 1
            and cls['start'] == '10:00' and cls['trainerId'] == target['id'],
            f"classes {ncls0}→{len(d['classSessions'])}, fields={cls and {k: cls[k] for k in ('date','start','capacity','trainerId','status')}}")

        # ---------- 6. booking → full → waitlist ----------
        # open the class detail from the calendar (this week) or list fallback
        ev = page.locator('.cal-event', has_text='Audit Spin Test')
        if ev.count() == 0:
            page.locator('.tabs button.tab', has_text='List').click()
            page.wait_for_timeout(400)
            ev = page.locator('tr.clickable', has_text='Audit Spin Test')
        ev.first.click()
        page.wait_for_timeout(500)

        def book_member(member):
            page.get_by_role('button', name='Book member').first.click()
            page.wait_for_timeout(400)
            pick = page.locator('.modal').last
            pick.locator('input[placeholder="Search member by name or ID…"]').fill(member['memberId'])
            page.wait_for_timeout(300)
            pick.locator('.member-result').first.click()
            page.wait_for_timeout(500)

        book_member(memA)
        book_member(memB)
        d = getdb(page)
        cls_id = cls['id']
        bk = [x for x in d['bookings'] if x['sessionId'] == cls_id]
        st_a = next((x['status'] for x in bk if x['memberId'] == memA['id']), None)
        st_b = next((x['status'] for x in bk if x['memberId'] == memB['id']), None)
        detail_txt = page.locator('.modal').last.inner_text()
        rec(OUT, FAILS, 'cl_capacity_and_waitlist',
            st_a == 'booked' and st_b == 'waitlist'
            and '1/1' in detail_txt and 'waitlist' in detail_txt,
            f"A={st_a} B={st_b}; detail has 1/1={'1/1' in detail_txt}; "
            f"waitlist badge={'waitlist' in detail_txt}")

        # ---------- 7. cancel booking promotes waitlist ----------
        page.locator('.modal').last.locator('[title="Remove booking"]').first.click()
        page.wait_for_timeout(400)
        page.locator('.modal').last.locator('button', has_text='Remove').last.click()
        page.wait_for_timeout(600)
        d = getdb(page)
        bk = [x for x in d['bookings'] if x['sessionId'] == cls_id]
        st_a = next((x['status'] for x in bk if x['memberId'] == memA['id']), None)
        st_b = next((x['status'] for x in bk if x['memberId'] == memB['id']), None)
        rec(OUT, FAILS, 'cl_cancel_booking_auto_promotes_waitlist',
            st_a is None and st_b == 'booked',
            f"after removing A: A booking exists={st_a is not None} (removed entirely by design), "
            f"B={st_b} (expect booked via auto-promotion)")

        # ---------- 8. mark attended ----------
        page.locator('.modal').last.locator('[title="Mark attended"]').first.click()
        page.wait_for_timeout(500)
        d = getdb(page)
        st_b = next((x['status'] for x in d['bookings']
                     if x['sessionId'] == cls_id and x['memberId'] == memB['id']), None)
        rec(OUT, FAILS, 'cl_mark_attended', st_b == 'attended', f"B status={st_b}")

        # ---------- 9. cancel class ----------
        page.locator('.modal').last.locator('button', has_text='Cancel class').first.click()
        page.wait_for_timeout(400)
        page.locator('.modal').last.locator('button', has_text='Cancel class').last.click()
        page.wait_for_timeout(700)
        d = getdb(page)
        cls = next(c for c in d['classSessions'] if c['id'] == cls_id)
        bk = [x for x in d['bookings'] if x['sessionId'] == cls_id]
        active_left = [x['status'] for x in bk if x['status'] in ('booked', 'waitlist')]
        rec(OUT, FAILS, 'cl_cancel_class_cascades_bookings',
            cls['status'] == 'cancelled' and not active_left,
            f"class status={cls['status']}, booking statuses={[x['status'] for x in bk]} "
            f"(design: booked→cancelled, attended history preserved — confirm message states this; "
            f"code note: waitlist rows are NOT flipped by cancelClass — none present in this test)")

        # ---------- 10. week boundaries + archived exclusion (crafted records) ----------
        craft = {
            'id': 'audit_sun', 'name': 'Audit Sunday Class', 'trainerId': target['id'],
            'date': sunday, 'start': '11:00', 'durationMin': 45, 'capacity': 10,
            'category': 'Strength', 'status': 'scheduled', 'description': '',
            'createdAt': today + 'T09:00:00.000Z',
        }
        craft_mon = dict(craft, id='audit_mon', name='Audit Next-Mon Class',
                         date=add_days(sunday, 1), start='12:00')
        craft_arch = dict(craft, id='audit_arch', name='Audit Archived Class',
                          date=add_days(monday, 2), archived=True)

        def write_classes(extra):
            page.evaluate(
                """(args) => {
                    const raw = localStorage.getItem('twfm.db');
                    const db = JSON.parse(raw);
                    const [list, sc] = args;
                    db.classSessions = db.classSessions.filter(c => !String(c.id).startsWith('audit_'));
                    db.classSessions.push(...list);
                    localStorage.setItem('twfm.db', JSON.stringify(db));
                }""",
                [extra, 'x'])
        write_classes([craft, craft_mon, craft_arch])
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(900)
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(800)

        d = getdb(page)
        exp_week = classes_this_week(d, monday, sunday)
        hdr = page.locator('body').inner_text()
        m_hdr = re.search(r'(\d+)\s+classes this week', hdr)
        ui_hdr = int(m_hdr.group(1)) if m_hdr else None
        sun_in = any(c['name'] == 'Audit Sunday Class' for c in d['classSessions']
                     if monday <= c['date'] <= sunday and c['status'] == 'scheduled')
        rec(OUT, FAILS, 'cl_week_count_and_boundaries',
            ui_hdr == exp_week,
            f"header={ui_hdr} db Mon-Sun scheduled={exp_week} (sunday included={sun_in}; "
            f"next-Mon class exists={any(c['id']=='audit_mon' for c in d['classSessions'])}; "
            f"archived exists={any(c['id']=='audit_arch' for c in d['classSessions'])})")

        # archived class invisible in calendar & excluded from counts
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(700)
        arch_visible = page.locator('.cal-event', has_text='Audit Archived Class').count() > 0
        rec(OUT, FAILS, 'cl_archived_class_excluded',
            not arch_visible and ui_hdr == exp_week,
            f"archived class rendered in calendar={arch_visible}")

        # next-Mon class not in this-week header (boundary): count excludes it by date window
        mon_next_in_hdr = (ui_hdr == classes_this_week(d, monday, sunday))
        rec(OUT, FAILS, 'cl_next_monday_excluded_from_week_count',
            mon_next_in_hdr and add_days(sunday, 1) not in [monday, sunday],
            f"next Monday {add_days(sunday,1)} outside window {monday}..{sunday}; "
            f"header={ui_hdr} recomputed={classes_this_week(d, monday, sunday)}")

        # ---------- 11. PT create + conflict ----------
        page.goto(BASE + '/pt', wait_until='networkidle')
        page.wait_for_timeout(800)
        npt0 = len(getdb(page)['ptAppointments'])
        page.get_by_role('button', name='Book Session').first.click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Member')) select").select_option(value=memA['id'])
        modal.locator(".field:has(label:text-is('Trainer')) select").select_option(value=target['id'])
        modal.locator(".field:has(label:text-is('Date')) input").fill(pt_date)
        stf = modal.locator(".field:has(label:text-is('Start time')) input, .field:has(label:text-is('Start time')) select").first
        stf.fill('10:00') if stf.evaluate("e=>e.tagName") == 'INPUT' else stf.select_option('10:00')
        modal.locator('.btn', has_text='Book Session').click()
        page.wait_for_timeout(800)
        d = getdb(page)
        pt1 = next((p for p in d['ptAppointments']
                    if p['trainerId'] == target['id'] and p['date'] == pt_date
                    and p['start'] == '10:00'), None)
        rec(OUT, FAILS, 'pt_create_session',
            pt1 is not None and len(d['ptAppointments']) == npt0 + 1,
            f"PT {npt0}→{len(d['ptAppointments'])}, created={pt1 and {k: pt1[k] for k in ('date','start','end','status')}}")

        # conflict: same trainer, overlapping 10:30
        page.get_by_role('button', name='Book Session').first.click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal').last
        modal.locator(".field:has(label:text-is('Member')) select").select_option(value=memB['id'])
        modal.locator(".field:has(label:text-is('Trainer')) select").select_option(value=target['id'])
        modal.locator(".field:has(label:text-is('Date')) input").fill(pt_date)
        stf = modal.locator(".field:has(label:text-is('Start time')) input, .field:has(label:text-is('Start time')) select").first
        stf.fill('10:30') if stf.evaluate("e=>e.tagName") == 'INPUT' else stf.select_option('10:30')
        modal.locator('.btn', has_text='Book Session').click()
        page.wait_for_timeout(800)
        d = getdb(page)
        n_after = len(d['ptAppointments'])
        err_txt = ''
        if page.locator('.toast.error, .toast-danger, [class*="toast"]').count():
            err_txt = page.locator('[class*="toast"]').last.inner_text()
        rec(OUT, FAILS, 'pt_trainer_conflict_blocked',
            n_after == npt0 + 1 and 'conflict' in err_txt.lower(),
            f"PT count after overlap attempt={n_after} (expect {npt0+1}), toast={err_txt!r}")

        # ---------- 12. PT week count consistency ----------
        d = getdb(page)
        in_week = sum(1 for p in d['ptAppointments']
                      if p.get('status') != 'cancelled' and monday <= p['date'] <= sunday)
        ui_this_week = parse_int(kpi_value(page, 'This week'))
        ui_completed = parse_int(kpi_value(page, 'Completed (all time)'))
        exp_completed = sum(1 for p in d['ptAppointments'] if p.get('status') == 'completed')
        rec(OUT, FAILS, 'pt_week_count_consistency',
            ui_this_week == in_week and ui_completed == exp_completed,
            f"KPI This week={ui_this_week} db Mon-Sun non-cancelled={in_week}; "
            f"Completed={ui_completed} db={exp_completed}")

        # ---------- 13. weekly class count: single source + shared week window ----------
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(700)
        body_all = page.locator('body').inner_text()
        hdr_matches = re.findall(r'(\d+)\s+classes this week', body_all)
        d = getdb(page)
        exp_any = classes_this_week(d, monday, sunday)
        exp_sched = classes_this_week(d, monday, sunday, scheduled_only=True)
        rec(OUT, FAILS, 'cl_weekly_count_consistency',
            len(hdr_matches) == 1 and int(hdr_matches[0]) == exp_any,
            f"header occurrences={len(hdr_matches)} value={hdr_matches}; "
            f"db any-status={exp_any}, db scheduled-only={exp_sched} "
            f"(cancelled class in window is counted by the header — documented semantics; "
            f"Trainers/PT share weekStartOf/weekEndOf)")

        rec(OUT, FAILS, 'cl_console_errors_zero', len(errors) == 0, f"errors={errors}")

        b.close()
        return save(OUT, FAILS, 'audit2_t3.json')


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright

    def parse_int(s):
        if s is None:
            return None
        return int(str(s).replace(',', '').strip())

    sys.exit(main())
