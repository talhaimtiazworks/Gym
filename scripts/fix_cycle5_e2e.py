"""Fix Cycle 5 E2E — Independent Audit 3 findings F-A3-001…005.

Coverage (36 checks):
  FIX1 F-A3-001  Modal keyboard accessibility: initial focus into dialog,
                  Tab + Shift+Tab containment, Escape, focus restoration to the
                  trigger, background inert, multiple open/close cycles, nested
                  confirm (topmost-only trap + Escape, parent stays open and
                  interactive, focus restored into parent).
  FIX2 F-A3-002  Label association: Member, Payment and Settings forms fully
                  associated (labels.length > 0), unique ids (no duplicates),
                  clicking a label focuses its control, no unlabeled control
                  without an accessible name on station/list pages + palette.
  FIX3 F-A3-003  Visit date/time zone consistency: NY browser/KHI gym,
                  UTC browser/NY gym, midnight boundary, DST transition —
                  date and time always the same instant in the gym zone.
  FIX4 F-A3-004  Flash auto-clear timer: single message expires normally,
                  rapid sequence (valid→duplicate→invalid) each message fully
                  readable, second message survives past the first's deadline.
  FIX5 F-A3-005  Unknown manual member ID feedback: fresh station shows the
                  error, repeated attempts update it, success after invalid,
                  empty ID is a safe no-op, navigation resets the flash.

Read-only against the app; crafts attendance fixtures via localStorage only.
"""
import sys
import json

sys.path.insert(0, 'scripts')
from fix_cycle2_e2e import BASE  # noqa: E402

from playwright.sync_api import sync_playwright  # noqa: E402

OUT = []
FAILS = []


def rec(name, ok, evidence=''):
    OUT.append({'name': name, 'status': 'PASS' if ok else 'FAIL', 'evidence': str(evidence)})
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: {evidence}", flush=True)
    if not ok:
        FAILS.append(name)


def getdb(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('twfm.db'))")


def setdb(page, db):
    page.evaluate("(d) => localStorage.setItem('twfm.db', JSON.stringify(d))", db)


def active_info(page):
    return page.evaluate("""() => {
        const a = document.activeElement;
        if (!a) return null;
        return {tag: a.tagName, cls: (a.className || '').toString().slice(0, 60),
                inModal: !!a.closest('.modal')};
    }""")


def label_stats(page, scope):
    return page.evaluate(f"""() => {{
        const c = [...document.querySelectorAll('{scope} input, {scope} select, {scope} textarea')];
        const unlabeled = c.filter(x => (!x.labels || x.labels.length === 0) &&
                                !x.getAttribute('aria-label') && !x.getAttribute('aria-labelledby'));
        return {{total: c.length, labeled: c.length - unlabeled.length,
                 unnamed: unlabeled.map(x => (x.placeholder || x.className || x.tagName).slice(0, 40))}};
    }}""")


def dup_ids(page):
    return page.evaluate("""() => {
        const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
        return [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
    }""")


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))

        # ================= FIX1 — modal focus =================
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(700)
        trigger = page.locator("button:has-text('Add Member')").first
        trigger.click()
        page.locator('.modal').wait_for(timeout=5000)
        page.wait_for_timeout(300)

        a0 = active_info(page)
        rec('fc5_modal_initial_focus',
            bool(a0 and a0['inModal']),
            f"activeElement={a0} (expect focus moved into the dialog)")

        inert_open = page.evaluate("() => document.getElementById('root')?.hasAttribute('inert') ?? null")
        rec('fc5_modal_background_inert', inert_open is True,
            f"#root inert while modal open={inert_open}")

        escaped = False
        for _ in range(14):
            page.keyboard.press('Tab')
            a = active_info(page)
            if not (a and a['inModal']):
                escaped = True
                break
        rec('fc5_modal_tab_contained', not escaped,
            f"focus escaped dialog during 14×Tab={escaped}")

        for _ in range(14):
            page.keyboard.press('Shift+Tab')
            a = active_info(page)
            if not (a and a['inModal']):
                escaped = True
                break
        rec('fc5_modal_shift_tab_contained', not escaped,
            f"focus escaped dialog during 14×Shift+Tab={escaped}")

        # typing still works inside the trapped modal
        first_in = page.locator('.modal input').first
        first_in.fill('FC5 Focus Probe')
        rec('fc5_modal_typing_works', first_in.input_value() == 'FC5 Focus Probe',
            f"value={first_in.input_value()!r}")

        page.keyboard.press('Escape')
        page.wait_for_timeout(400)
        closed = page.locator('.modal').count() == 0
        rec('fc5_modal_escape_closes', closed, f"modal count after Escape={page.locator('.modal').count()}")

        a_rest = active_info(page)
        rec('fc5_modal_focus_restored',
            bool(a_rest and not a_rest['inModal'] and a_rest['tag'] == 'BUTTON'),
            f"focus after close={a_rest} (expect the trigger button)")

        inert_closed = page.evaluate("() => document.getElementById('root')?.hasAttribute('inert') ?? 'missing-root'")
        rec('fc5_modal_inert_removed', inert_closed is False,
            f"#root inert after close={inert_closed}")

        # multiple open/close cycles
        cycles_ok = True
        cyc_ev = []
        for i in range(3):
            trigger.click()
            page.locator('.modal').wait_for(timeout=5000)
            page.wait_for_timeout(250)
            a_in = active_info(page)
            page.keyboard.press('Escape')
            page.wait_for_timeout(400)
            a_out = active_info(page)
            ok = bool(a_in and a_in['inModal']) and bool(a_out and a_out['tag'] == 'BUTTON' and not a_out['inModal'])
            cyc_ev.append(f"cycle{i + 1}:in={a_in and a_in['inModal']} out_btn={a_out and a_out['tag'] == 'BUTTON'}")
            if not ok:
                cycles_ok = False
        rec('fc5_modal_open_close_cycles', cycles_ok, '; '.join(cyc_ev))

        # ---- nested confirm over class detail modal ----
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(900)
        page.locator('.cal-event').first.click()
        page.wait_for_timeout(600)
        rec('fc5_modal_nested_opens', page.locator('.modal').count() >= 1,
            "class detail modal opened")
        page.locator(".modal button:has-text('Cancel class')").first.click()
        page.wait_for_timeout(500)
        n2 = page.locator('.modal').count()
        a_top = active_info(page)
        rec('fc5_modal_nested_topmost_focus',
            n2 == 2 and bool(a_top and a_top['inModal'] and 'modal-sm' in (a_top['cls'] or '')),
            f"modals={n2} focus={a_top} (expect confirm dialog focused)")

        nested_escaped = False
        for _ in range(8):
            page.keyboard.press('Tab')
            a = active_info(page)
            # focus must be inside the TOPMOST (confirm) dialog, not the parent
            top_is_sm = page.evaluate("""() => {
                const ms = [...document.querySelectorAll('.modal')];
                const top = ms[ms.length - 1];
                return !!(top && document.activeElement && top.contains(document.activeElement));
            }""")
            if not top_is_sm:
                nested_escaped = True
                break
        rec('fc5_modal_nested_tab_topmost_only', not nested_escaped,
            f"focus escaped the topmost confirm dialog={nested_escaped}")

        page.keyboard.press('Escape')
        page.wait_for_timeout(500)
        n_left = page.locator('.modal').count()
        overlay_classes = page.evaluate("() => [...document.querySelectorAll('.modal-overlay')].map(o => o.className)")
        parent_stuck = any('closing' in c for c in overlay_classes)
        rec('fc5_modal_nested_escape_scope',
            n_left == 1 and not parent_stuck,
            f"modals left={n_left} (expect 1=parent), overlay classes={overlay_classes}")

        parent_btn = page.locator(".modal button:has-text('Cancel class')")
        rec('fc5_modal_nested_parent_interactive', parent_btn.count() > 0,
            f"parent cancel button still present/visible={parent_btn.count() > 0}")

        a_in_parent = active_info(page)
        rec('fc5_modal_nested_focus_restored_to_parent',
            bool(a_in_parent and a_in_parent['inModal']),
            f"focus after confirm closed={a_in_parent} (expect back inside parent modal)")

        # parent still closes on its own Escape (topmost now = parent)
        page.keyboard.press('Escape')
        page.wait_for_timeout(400)
        rec('fc5_modal_parent_escape_closes', page.locator('.modal').count() == 0,
            f"modal count={page.locator('.modal').count()}")

        # ================= FIX2 — labels =================
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.locator("button:has-text('Add Member')").first.click()
        page.locator('.modal').wait_for(timeout=5000)
        page.wait_for_timeout(300)
        mem = label_stats(page, '.modal')
        rec('fc5_labels_member_form',
            mem['total'] > 10 and mem['labeled'] == mem['total'],
            f"member form controls={mem}")
        ids = dup_ids(page)
        rec('fc5_labels_unique_ids', len(ids) == 0, f"duplicate ids={ids}")

        # clicking a label focuses its control (htmlFor wiring)
        lab = page.evaluate("""() => {
            const l = [...document.querySelectorAll('.modal label[for]')].find(x => x.htmlFor);
            if (!l) return null;
            l.click();
            const c = document.getElementById(l.htmlFor);
            return {for: l.htmlFor, target_found: !!c,
                    focused: document.activeElement === c,
                    labels_of_target: c && c.labels ? c.labels.length : -1};
        }""")
        rec('fc5_labels_click_focuses_control',
            bool(lab and lab['target_found'] and lab['focused'] and lab['labels_of_target'] > 0),
            f"label click → {lab}")
        page.keyboard.press('Escape')
        page.wait_for_timeout(400)

        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator("button:has-text('Record payment')").first.click()
        page.locator('.modal').wait_for(timeout=5000)
        page.wait_for_timeout(300)
        pay = label_stats(page, '.modal')
        rec('fc5_labels_payment_form',
            pay['total'] >= 7 and pay['labeled'] == pay['total'],
            f"payment form controls={pay}")
        page.keyboard.press('Escape')
        page.wait_for_timeout(400)

        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(700)
        st = label_stats(page, 'main')
        rec('fc5_labels_settings_form',
            st['total'] > 8 and st['labeled'] == st['total'],
            f"settings controls={st}")

        # accessible names: station/list pages + palette must have zero unnamed controls
        unnamed_total = []
        for route in ['/overview', '/members', '/attendance', '/payments']:
            page.goto(BASE + route, wait_until='networkidle')
            page.wait_for_timeout(500)
            un = page.evaluate("""() => [...document.querySelectorAll('main input, main select, main textarea')]
                .filter(c => (!c.labels || c.labels.length === 0) &&
                             !c.getAttribute('aria-label') && !c.getAttribute('aria-labelledby'))
                .map(c => (c.placeholder || c.className || c.tagName).slice(0, 40))""")
            unnamed_total.extend([f'{route}: {u}' for u in un])
        page.keyboard.press('Control+k')
        page.wait_for_timeout(400)
        pal_un = page.evaluate("""() => {
            const c = document.querySelector('.palette-input');
            if (!c) return ['palette-missing'];
            return (c.labels && c.labels.length > 0) || c.getAttribute('aria-label') || c.getAttribute('aria-labelledby')
                ? [] : ['palette-input'];
        }""")
        page.keyboard.press('Escape')
        page.wait_for_timeout(200)
        unnamed_total.extend(pal_un)
        rec('fc5_a11y_unlabeled_controls_named', len(unnamed_total) == 0,
            f"controls lacking accessible name={unnamed_total}")

        # ================= FIX3 — visit date/time zones =================
        # (a) browser America/New_York, gym Asia/Karachi — the Audit 3 repro
        ctx2 = browser.new_context(viewport={'width': 1440, 'height': 900},
                                   timezone_id='America/New_York')
        pz = ctx2.new_page()
        pz.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pz.goto(BASE, wait_until='networkidle')
        pz.wait_for_timeout(900)
        db = getdb(pz)
        mem0 = db['members'][0]
        db['attendance'].append({'id': 'att_fc5_khi', 'memberId': mem0['id'],
                                 'checkInAt': '2026-12-15T00:30:00+05:00',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(pz, db)
        pz.goto(BASE + f"/members/{mem0['id']}", wait_until='networkidle')
        pz.wait_for_timeout(700)
        pz.locator("button:has-text('Attendance')").first.click()
        pz.wait_for_timeout(500)
        row = pz.evaluate("""() => {
            const hits = [];
            for (const tr of document.querySelectorAll('table tbody tr')) {
                const t = tr.textContent || '';
                if (t.includes('Dec 15, 2026')) {
                    const td = [...tr.querySelectorAll('td')];
                    hits.push({date: td[0].textContent, checkin: td[1].textContent});
                }
            }
            return hits;
        }""")
        matched = [r for r in row if '12:30 AM' in r['checkin']]
        leaked = [r for r in row if '02:30 PM' in r['checkin']]
        rec('fc5_time_khi_ny_pairing',
            len(matched) > 0 and len(leaked) == 0,
            f"NY browser/KHI gym: rows_on_date={row} matched={matched} leaked_ny_time={leaked}")

        # (b) browser UTC, gym America/New_York — fixture must live in THIS context
        ctx3 = browser.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='UTC')
        pu = ctx3.new_page()
        pu.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pu.goto(BASE, wait_until='networkidle')
        pu.wait_for_timeout(900)
        db = getdb(pu)
        mem0 = db['members'][0]
        db['settings']['timeZone'] = 'America/New_York'
        db['attendance'].append({'id': 'att_fc5_ny', 'memberId': mem0['id'],
                                 'checkInAt': '2026-12-15T17:45:00Z',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(pu, db)
        pu.goto(BASE + f"/members/{mem0['id']}", wait_until='networkidle')
        pu.wait_for_timeout(900)
        pu.locator("button:has-text('Attendance')").first.click()
        pu.wait_for_timeout(500)
        row2 = pu.evaluate("""() => {
            const hits = [];
            for (const tr of document.querySelectorAll('table tbody tr')) {
                const t = tr.textContent || '';
                if (t.includes('Dec 15, 2026')) {
                    const td = [...tr.querySelectorAll('td')];
                    hits.push({date: td[0].textContent, checkin: td[1].textContent});
                }
            }
            return hits;
        }""")
        matched2 = [r for r in row2 if '12:45 PM' in r['checkin']]
        rec('fc5_time_utc_browser_ny_gym',
            len(matched2) > 0,
            f"UTC browser/NY gym: rows_on_date={row2} matched={matched2} (expect 12:45 PM)")

        # (c) midnight boundary — gym back to Karachi, instant 19:30Z = 00:30 KHI
        db = getdb(pu)
        db['settings']['timeZone'] = 'Asia/Karachi'
        db['attendance'] = [a for a in db['attendance'] if a['id'] not in ('att_fc5_ny', 'att_fc5_mid')]
        db['attendance'].append({'id': 'att_fc5_mid', 'memberId': mem0['id'],
                                 'checkInAt': '2026-12-14T19:30:00Z',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(pu, db)
        pu.goto(BASE + f"/members/{mem0['id']}", wait_until='networkidle')
        pu.wait_for_timeout(900)
        pu.locator("button:has-text('Attendance')").first.click()
        pu.wait_for_timeout(500)
        row3 = pu.evaluate("""() => {
            const hits = [];
            for (const tr of document.querySelectorAll('table tbody tr')) {
                const t = tr.textContent || '';
                if (t.includes('Dec 15, 2026')) {
                    const td = [...tr.querySelectorAll('td')];
                    hits.push({date: td[0].textContent, checkin: td[1].textContent});
                }
            }
            return hits;
        }""")
        matched3 = [r for r in row3 if '12:30 AM' in r['checkin']]
        rec('fc5_time_midnight_boundary',
            len(matched3) > 0,
            f"midnight rows={row3} matched={matched3} (UTC Dec 14 19:30 must show KHI Dec 15 12:30 AM)")

        # (d) DST fall-back — gym New York, instants either side of 2026-11-01 02:00
        db = getdb(pu)
        db['settings']['timeZone'] = 'America/New_York'
        db['attendance'] = [a for a in db['attendance'] if not a['id'].startswith('att_fc5_')]
        db['attendance'].append({'id': 'att_fc5_dst1', 'memberId': mem0['id'],
                                 'checkInAt': '2026-11-01T04:30:00Z',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        db['attendance'].append({'id': 'att_fc5_dst2', 'memberId': mem0['id'],
                                 'checkInAt': '2026-11-01T06:30:00Z',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        db['attendance'].append({'id': 'att_fc5_dst3', 'memberId': mem0['id'],
                                 'checkInAt': '2026-11-01T03:30:00Z',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(pu, db)
        pu.goto(BASE + f"/members/{mem0['id']}", wait_until='networkidle')
        pu.wait_for_timeout(900)
        pu.locator("button:has-text('Attendance')").first.click()
        pu.wait_for_timeout(500)
        dst_rows = pu.evaluate("""() => {
            const out = {oct31: [], nov1: []};
            for (const tr of document.querySelectorAll('table tbody tr')) {
                const t = tr.textContent || '';
                const td = [...tr.querySelectorAll('td')];
                if (t.includes('Oct 31, 2026')) out.oct31.push(td[1] && td[1].textContent);
                if (t.includes('Nov 1, 2026')) out.nov1.push(td[1] && td[1].textContent);
            }
            return out;
        }""")
        # 03:30Z = Oct 31 23:30 EDT (before), 04:30Z = Nov 1 00:30 EDT (still EDT),
        # 06:30Z = Nov 1 01:30 EST (after fall-back) — each instant rendered with
        # ITS OWN offset; a fixed-offset bug would show 11:30 PM for 04:30Z.
        pre_ok = any('11:30 PM' in (x or '') for x in dst_rows.get('oct31', []))
        mid_ok = any('12:30 AM' in (x or '') for x in dst_rows.get('nov1', []))
        post_ok = any('01:30 AM' in (x or '') for x in dst_rows.get('nov1', []))
        rec('fc5_time_dst_transition', pre_ok and mid_ok and post_ok,
            f"DST rows={dst_rows} (expect Oct31 11:30 PM EDT | Nov1 12:30 AM EDT | Nov1 01:30 AM EST)")
        ctx2.close()
        ctx3.close()

        # ================= FIX4 — flash timer (e2e layer) =================
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        db = getdb(page)
        open_visits = {a['memberId'] for a in db['attendance'] if not a.get('checkOutAt')}
        m_ok = next(m for m in db['members'] if m['id'] not in open_visits)
        man = page.locator("input[placeholder='TW-0101']").first
        btn = page.locator("button:has-text('Check in')").last

        # single message still expires normally (4.2s window preserved)
        man.fill(m_ok['memberId'])
        btn.click()
        page.wait_for_timeout(600)
        f1 = page.locator('.visit-flash')
        visible_600 = f1.count() > 0
        page.wait_for_timeout(4400)  # t≈5000 > 4200 deadline
        f1b = page.locator('.visit-flash')
        rec('fc5_flash_single_expires_normally',
            visible_600 and f1b.count() == 0,
            f"visible_at_600ms={visible_600} still_visible_at_5s={f1b.count() > 0} (expect gone)")

        # rapid sequence: valid → duplicate → invalid, every message readable
        seq_ok = True
        seq_ev = []
        for _ in range(3):
            man.fill(m_ok['memberId'])
            btn.click()
            page.wait_for_timeout(550)
            t1 = page.locator('.visit-flash').first.inner_text()[:24] if page.locator('.visit-flash').count() else ''
            man.fill(m_ok['memberId'])
            btn.click()
            page.wait_for_timeout(550)
            t2 = page.locator('.visit-flash').first.inner_text()[:24] if page.locator('.visit-flash').count() else ''
            man.fill('TW-9999')
            btn.click()
            page.wait_for_timeout(550)
            t3 = page.locator('.visit-flash').first.inner_text()[:24] if page.locator('.visit-flash').count() else ''
            ok = ('Welcome' in t1 or 'rejected' in t1.lower()) and 'rejected' in t2.lower() and 'Unknown' in t3
            seq_ev.append(f"[{t1.strip()!r}|{t2.strip()!r}|{t3.strip()!r}]")
            if not ok:
                seq_ok = False
            # let the sequence's timers settle before next loop
            page.wait_for_timeout(4400)
        rec('fc5_flash_rapid_sequence_visible', seq_ok, ' | '.join(seq_ev))

        # second message survives past the FIRST message's deadline
        man.fill(m_ok['memberId'])
        btn.click()  # flash1 at T0 (deadline T0+4200)
        page.wait_for_timeout(2000)
        man.fill('TW-9996')
        btn.click()  # flash2 at ~T0+2100 (own deadline ~T0+6300)
        page.wait_for_timeout(2600)  # read ≈ T0+4700: AFTER flash1's deadline, BEFORE flash2's
        f2 = page.locator('.visit-flash')
        t2_txt = f2.first.inner_text()[:30] if f2.count() else ''
        rec('fc5_flash_second_message_full_window',
            f2.count() > 0 and 'Unknown' in t2_txt,
            f"at ~T0+4700 (past flash1's T0+4200): count={f2.count()} text={t2_txt!r} — stale timer would have wiped it")

        # ================= FIX5 — unknown ID feedback =================
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        man = page.locator("input[placeholder='TW-0101']").first
        man.fill('TW-9999')
        page.keyboard.press('Enter')
        page.wait_for_timeout(550)
        fl = page.locator('.visit-flash')
        fl_txt = fl.first.inner_text() if fl.count() else ''
        fl_meta = page.evaluate("""() => {
            const f = document.querySelector('.visit-flash');
            return f ? {role: f.getAttribute('role'), live: f.getAttribute('aria-live')} : null;
        }""")
        rec('fc5_unknown_id_fresh_station',
            fl.count() > 0 and 'Unknown member' in fl_txt and 'TW-9999' in fl_txt,
            f"fresh-station flash={fl_txt[:70]!r} meta={fl_meta}")
        rec('fc5_unknown_id_accessible_live_region',
            bool(fl_meta and fl_meta.get('role') == 'status' and fl_meta.get('live') == 'polite'),
            f"flash container={fl_meta}")

        man.fill('TW-9998')
        page.keyboard.press('Enter')
        page.wait_for_timeout(550)
        fl2 = page.locator('.visit-flash')
        t98 = fl2.first.inner_text() if fl2.count() else ''
        rec('fc5_unknown_id_repeated_updates',
            fl2.count() > 0 and 'TW-9998' in t98,
            f"second attempt text={t98[:70]!r}")

        man.fill(m_ok['memberId'])
        page.keyboard.press('Enter')
        page.wait_for_timeout(600)
        fl3 = page.locator('.visit-flash')
        t_ok = fl3.first.inner_text() if fl3.count() else ''
        rec('fc5_unknown_id_then_success',
            fl3.count() > 0 and ('Welcome' in t_ok or 'rejected' in t_ok.lower()),
            f"success/rejection after invalid={t_ok[:70]!r}")

        # empty ID = safe no-op (no flash, no crash)
        page.wait_for_timeout(4400)
        man.fill('')
        page.keyboard.press('Enter')
        page.wait_for_timeout(500)
        fl4 = page.locator('.visit-flash').count()
        rec('fc5_unknown_id_empty_noop', fl4 == 0,
            f"empty-ID attempt flash count={fl4} (expect 0, silent no-op)")

        # navigation resets the flash; no stale timer fires after leaving the page
        man.fill('TW-9995')
        page.keyboard.press('Enter')
        page.wait_for_timeout(500)
        had = page.locator('.visit-flash').count()
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(900)
        gone = page.locator('.visit-flash').count()
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        back = page.locator('.visit-flash').count()
        rec('fc5_flash_navigation_reset',
            had == 1 and gone == 0 and back == 0,
            f"before_nav={had} other_page={gone} back={back} (expect 1/0/0)")

        # ================= cross =================
        rec('fc5_console_errors_zero', len(errors) == 0, f"errors={errors[:5]}")

        failed = [o for o in OUT if o['status'] == 'FAIL']
        print(f"\n==== {len(OUT) - len(failed)}/{len(OUT)} checks passed ====", flush=True)
        if FAILS:
            print('FAILED: ' + ', '.join(FAILS), flush=True)
        with open('scripts/fix_cycle5_e2e_result.json', 'w') as f:
            json.dump({'checks': OUT, 'failures': FAILS}, f, indent=2)
        browser.close()
        return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main())
