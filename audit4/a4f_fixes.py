#!/usr/bin/env python3
"""INDEPENDENT QA AUDIT 4 — Area A: final FC5 fixes (F-A3-001…005).

Independent re-verification against the release candidate source (byte-identical
to the RC ZIP, verified by diff). Fresh browser contexts; own crafted fixtures
(deliberately different instants than Fix Cycle 5 used where possible).
Read-only; screenshots to .screenshots/audit4/.
"""
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'audit3'))
from common import BASE, getdb, setdb, console_guard, rec, save
from playwright.sync_api import sync_playwright

OUT, FAILS = {}, []
SHOTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                     '.screenshots', 'audit4')
os.makedirs(SHOTS, exist_ok=True)

def shot(page, name):
    page.screenshot(path=os.path.join(SHOTS, name + '.png'))

def active(page):
    return page.evaluate("""() => { const a = document.activeElement; return a
        ? {tag: a.tagName, cls: (a.className||'').toString().slice(0,50),
           inModal: !!a.closest('.modal')} : null; }""")

def flash_txt(page):
    f = page.locator('.visit-flash')
    return f.first.inner_text() if f.count() else ''

def main():
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch()

        # ============ F-A3-001 modal focus ============
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        console_guard(page, errors)

        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(700)
        trig = page.locator("button:has-text('Add Member')").first
        trig.click()
        page.locator('.modal').wait_for(timeout=5000)
        page.wait_for_timeout(300)
        a0 = active(page)
        rec(OUT, FAILS, 'a4f_modal_initial_focus_inside',
            bool(a0 and a0['inModal']), f'activeElement={a0}')
        inert_on = page.evaluate("() => document.getElementById('root')?.hasAttribute('inert') ?? None")
        rec(OUT, FAILS, 'a4f_modal_background_inert', inert_on is True, f'#root inert={inert_on}')
        esc = False
        for _ in range(12):
            page.keyboard.press('Tab')
            a = active(page)
            if not (a and a['inModal']):
                esc = True; break
        for _ in range(12):
            page.keyboard.press('Shift+Tab')
            a = active(page)
            if not (a and a['inModal']):
                esc = True; break
        rec(OUT, FAILS, 'a4f_modal_tab_shifttab_contained', not esc,
            f'focus escaped during 12×Tab+12×Shift+Tab={esc}')
        # form inside modal still usable
        fi = page.locator('.modal input').first
        fi.fill('A4 Focus Check')
        rec(OUT, FAILS, 'a4f_modal_typing_works', fi.input_value() == 'A4 Focus Check',
            f'value={fi.input_value()!r}')
        page.keyboard.press('Escape')
        page.wait_for_timeout(400)
        a_rest = active(page)
        rec(OUT, FAILS, 'a4f_modal_escape_and_focus_restore',
            page.locator('.modal').count() == 0 and bool(a_rest and a_rest['tag'] == 'BUTTON'),
            f'closed={page.locator(".modal").count() == 0} focus_after={a_rest}')
        inert_off = page.evaluate("() => document.getElementById('root')?.hasAttribute('inert') ?? None")
        rec(OUT, FAILS, 'a4f_modal_inert_removed_after_close', inert_off is False, f'#root inert={inert_off}')

        # nested dialog: class detail → Cancel class → confirm
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(900)
        page.locator('.cal-event').first.click()
        page.wait_for_timeout(600)
        page.locator(".modal button:has-text('Cancel class')").first.click()
        page.wait_for_timeout(500)
        n2 = page.locator('.modal').count()
        a_top = active(page)
        rec(OUT, FAILS, 'a4f_nested_confirm_topmost_focus',
            n2 == 2 and bool(a_top and a_top['inModal'] and 'modal-sm' in (a_top['cls'] or '')),
            f'modals={n2} focus={a_top}')
        nested_esc = False
        for _ in range(8):
            page.keyboard.press('Tab')
            ok = page.evaluate("""() => { const ms=[...document.querySelectorAll('.modal')];
                const t=ms[ms.length-1]; return !!(t && document.activeElement && t.contains(document.activeElement)); }""")
            if not ok:
                nested_esc = True; break
        shot(page, 'a4f_nested_confirm')
        page.keyboard.press('Escape')
        page.wait_for_timeout(500)
        left = page.locator('.modal').count()
        stuck = page.evaluate("() => [...document.querySelectorAll('.modal-overlay')].some(o => o.className.includes('closing'))")
        rec(OUT, FAILS, 'a4f_nested_escape_closes_only_confirm',
            not nested_esc and left == 1 and not stuck,
            f'tab_escaped={nested_esc} modals_left={left} parent_overlay_stuck={stuck}')
        a_parent = active(page)
        rec(OUT, FAILS, 'a4f_nested_focus_back_to_parent',
            bool(a_parent and a_parent['inModal']), f'focus={a_parent}')
        page.keyboard.press('Escape')
        page.wait_for_timeout(400)
        rec(OUT, FAILS, 'a4f_nested_parent_closes_after', page.locator('.modal').count() == 0,
            f'modals={page.locator(".modal").count()}')

        # ============ F-A3-002 labels ============
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.locator("button:has-text('Add Member')").first.click()
        page.locator('.modal').wait_for(timeout=5000)
        page.wait_for_timeout(300)
        mem = page.evaluate("""() => { const c=[...document.querySelectorAll('.modal input, .modal select, .modal textarea')];
            return {total: c.length, labeled: c.filter(x => x.labels && x.labels.length > 0).length}; }""")
        dup = page.evaluate("""() => { const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);
            return [...new Set(ids.filter((x,i)=>ids.indexOf(x)!==i))]; }""")
        rec(OUT, FAILS, 'a4f_labels_member_form_all_associated',
            mem['total'] > 10 and mem['labeled'] == mem['total'], f'member_modal={mem}')
        rec(OUT, FAILS, 'a4f_labels_no_duplicate_ids', len(dup) == 0, f'dup_ids={dup}')
        lab = page.evaluate("""() => { const l=[...document.querySelectorAll('.modal label[for]')].find(x=>x.htmlFor);
            if(!l) return null; l.click(); const c=document.getElementById(l.htmlFor);
            return {found: !!c, focused: document.activeElement===c, n: c&&c.labels?c.labels.length:0}; }""")
        rec(OUT, FAILS, 'a4f_labels_click_focuses_control',
            bool(lab and lab['found'] and lab['focused'] and lab['n'] > 0), f'label_click={lab}')
        shot(page, 'a4f_member_form_labels')
        page.keyboard.press('Escape'); page.wait_for_timeout(400)

        page.goto(BASE + '/payments', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator("button:has-text('Record payment')").first.click()
        page.locator('.modal').wait_for(timeout=5000)
        page.wait_for_timeout(300)
        pay = page.evaluate("""() => { const c=[...document.querySelectorAll('.modal input, .modal select, .modal textarea')];
            return {total: c.length, labeled: c.filter(x => x.labels && x.labels.length > 0).length}; }""")
        rec(OUT, FAILS, 'a4f_labels_payment_form_all_associated',
            pay['total'] >= 7 and pay['labeled'] == pay['total'], f'payment_modal={pay}')
        page.keyboard.press('Escape'); page.wait_for_timeout(400)

        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(700)
        st = page.evaluate("""() => { const c=[...document.querySelectorAll('main input, main select, main textarea')];
            return {total: c.length, labeled: c.filter(x => x.labels && x.labels.length > 0).length}; }""")
        rec(OUT, FAILS, 'a4f_labels_settings_all_associated',
            st['total'] > 8 and st['labeled'] == st['total'], f'settings={st}')

        unnamed = []
        for route in ['/overview', '/members', '/attendance', '/payments', '/classes', '/reports']:
            page.goto(BASE + route, wait_until='networkidle')
            page.wait_for_timeout(450)
            un = page.evaluate("""() => [...document.querySelectorAll('main input, main select, main textarea')]
                .filter(c => (!c.labels || c.labels.length===0) && !c.getAttribute('aria-label')
                             && !c.getAttribute('aria-labelledby'))
                .map(c => (c.placeholder || c.className || c.tagName).slice(0,40))""")
            unnamed.extend([f'{route}:{u}' for u in un])
        page.keyboard.press('Control+k'); page.wait_for_timeout(400)
        pal = page.evaluate("""() => { const c=document.querySelector('.palette-input');
            return c && ((c.labels && c.labels.length>0) || c.getAttribute('aria-label')) ? [] : ['palette']; }""")
        page.keyboard.press('Escape'); page.wait_for_timeout(200)
        unnamed.extend(pal)
        rec(OUT, FAILS, 'a4f_accessible_names_complete', len(unnamed) == 0,
            f'controls_without_name={unnamed}')

        # documented limitation confirmed (FC5 report §Limitations #2): button-group
        # Fields have a label with no form control to bind — inputs are unaffected
        page.goto(BASE + '/classes', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.locator("button:has-text('New Class')").first.click() if page.locator("button:has-text('New Class')").count() else None
        page.wait_for_timeout(400)
        dangling = page.evaluate("""() => [...document.querySelectorAll('label[for]')]
            .filter(l => !document.getElementById(l.htmlFor))
            .map(l => (l.textContent||'').trim().slice(0,30))""")
        rec(OUT, FAILS, 'a4f_limit_dangling_labels_match_documentation',
            all(t in ('Repeat weekly', 'Collect payment', 'Card color') for t in dangling) and len(dangling) <= 3,
            f'dangling_labels={dangling} (documented: button-group fields only; no input affected)')
        if page.locator('.modal').count():
            page.keyboard.press('Escape'); page.wait_for_timeout(300)

        # ============ F-A3-003 visit date/time zones ============
        # Independent fixture: KHI 22:45 on Jun 10 2026, NY browser
        ctx2 = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='America/New_York')
        pz = ctx2.new_page()
        console_guard(pz, errors)
        pz.goto(BASE, wait_until='networkidle')
        pz.wait_for_timeout(1000)
        db = getdb(pz)
        m = db['members'][0]
        db['attendance'].append({'id': 'att_a4_tz1', 'memberId': m['id'],
                                 'checkInAt': '2026-06-10T22:45:00+05:00',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(pz, db)
        pz.goto(BASE + f"/members/{m['id']}", wait_until='networkidle')
        pz.wait_for_timeout(700)
        pz.locator("button:has-text('Attendance')").first.click()
        pz.wait_for_timeout(500)
        rows = pz.evaluate("""() => [...document.querySelectorAll('table tbody tr')]
            .map(tr => tr.textContent).filter(t => t.includes('Jun 10, 2026'))""")
        paired = any('10:45 PM' in r for r in rows)          # KHI wall clock
        leaked = any('12:45 PM' in r for r in rows)          # NY wall clock (old bug)
        rec(OUT, FAILS, 'a4f_tz_ny_browser_khi_gym_paired',
            len(rows) > 0 and paired and not leaked,
            f'rows={rows} (expect Jun 10 + 10:45 PM business time)')
        shot(pz, 'a4f_tz_ny_khi_pairing')

        # UTC browser + NY gym, midnight boundary in KHI, DST spring-forward —
        # run sequentially in a UTC context with settings switched via storage
        ctx3 = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='UTC')
        pu = ctx3.new_page()
        console_guard(pu, errors)
        pu.goto(BASE, wait_until='networkidle')
        pu.wait_for_timeout(1000)
        db = getdb(pu)
        m = db['members'][0]
        db['settings']['timeZone'] = 'America/New_York'
        db['attendance'].append({'id': 'att_a4_tz2', 'memberId': m['id'],
                                 'checkInAt': '2026-07-04T18:20:00Z',  # NY 14:20 Jul 4
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(pu, db)
        pu.goto(BASE + f"/members/{m['id']}", wait_until='networkidle')
        pu.wait_for_timeout(900)
        pu.locator("button:has-text('Attendance')").first.click()
        pu.wait_for_timeout(500)
        rows2 = pu.evaluate("""() => [...document.querySelectorAll('table tbody tr')]
            .map(tr => tr.textContent).filter(t => t.includes('Jul 4, 2026'))""")
        rec(OUT, FAILS, 'a4f_tz_utc_browser_ny_gym_paired',
            any('02:20 PM' in r for r in rows2),
            f'rows={rows2} (expect Jul 4 + 02:20 PM NY)')

        # midnight boundary back in KHI: 19:30Z Mar 31 → Apr 1 00:30 KHI
        db = getdb(pu)
        db['settings']['timeZone'] = 'Asia/Karachi'
        db['attendance'].append({'id': 'att_a4_tz3', 'memberId': m['id'],
                                 'checkInAt': '2026-03-31T19:30:00Z',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(pu, db)
        pu.goto(BASE + f"/members/{m['id']}", wait_until='networkidle')
        pu.wait_for_timeout(900)
        pu.locator("button:has-text('Attendance')").first.click()
        pu.wait_for_timeout(500)
        rows3 = pu.evaluate("""() => [...document.querySelectorAll('table tbody tr')]
            .map(tr => tr.textContent).filter(t => t.includes('Apr 1, 2026'))""")
        rec(OUT, FAILS, 'a4f_tz_midnight_boundary_khi',
            any('12:30 AM' in r for r in rows3),
            f'rows={rows3} (UTC date Mar 31 must render as KHI Apr 1 12:30 AM)')

        # DST spring-forward, NY gym: 07:30Z Mar 8 2026 → 03:30 EDT
        db = getdb(pu)
        db['settings']['timeZone'] = 'America/New_York'
        db['attendance'].append({'id': 'att_a4_tz4', 'memberId': m['id'],
                                 'checkInAt': '2026-03-08T07:30:00Z',
                                 'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
        setdb(pu, db)
        pu.goto(BASE + f"/members/{m['id']}", wait_until='networkidle')
        pu.wait_for_timeout(900)
        pu.locator("button:has-text('Attendance')").first.click()
        pu.wait_for_timeout(500)
        rows4 = pu.evaluate("""() => [...document.querySelectorAll('table tbody tr')]
            .map(tr => tr.textContent).filter(t => t.includes('Mar 8, 2026'))""")
        rec(OUT, FAILS, 'a4f_tz_dst_spring_forward',
            any('03:30 AM' in r for r in rows4),
            f'rows={rows4} (07:30Z on DST day → 03:30 AM EDT)')
        ctx2.close(); ctx3.close()

        # ============ F-A3-004 flash timer ============
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(800)
        db = getdb(page)
        openv = {a['memberId'] for a in db['attendance'] if not a.get('checkOutAt')}
        m_ok = next(x for x in db['members'] if x['id'] not in openv)
        man = page.locator("input[placeholder='TW-0101']").first
        btn = page.locator("button:has-text('Check in')").last

        # single message expires normally (4.2 s window preserved)
        man.fill(m_ok['memberId']); btn.click()
        page.wait_for_timeout(600)
        vis = flash_txt(page)
        page.wait_for_timeout(4400)
        gone = page.locator('.visit-flash').count() == 0
        rec(OUT, FAILS, 'a4f_flash_single_expires_normally',
            bool(vis) and gone, f'visible_at_600ms={bool(vis)} gone_by_5s={gone}')

        # second message keeps full window past first's deadline
        man.fill(m_ok['memberId']); btn.click()      # flash1 @T0 (rejected — open visit)
        page.wait_for_timeout(2000)
        man.fill('TW-8891'); btn.click()             # flash2 @~T0+2100
        page.wait_for_timeout(2600)                  # read @~T0+4700 (past T0+4200)
        t2 = flash_txt(page)
        rec(OUT, FAILS, 'a4f_flash_second_message_survives_stale_deadline',
            'Unknown' in t2, f'read_at_T0+4700 text={t2[:50]!r} (stale timer would show empty)')

        # rapid sequence valid → duplicate → invalid, twice
        seq_ok = True; ev = []
        for _ in range(2):
            man.fill(m_ok['memberId']); btn.click(); page.wait_for_timeout(550)
            s1 = flash_txt(page)
            man.fill(m_ok['memberId']); btn.click(); page.wait_for_timeout(550)
            s2 = flash_txt(page)
            man.fill('TW-8892'); btn.click(); page.wait_for_timeout(550)
            s3 = flash_txt(page)
            ok = (('welcome' in s1.lower() or 'rejected' in s1.lower())
                  and 'rejected' in s2.lower() and 'unknown' in s3.lower())
            ev.append(f'[{s1[:16]!r}|{s2[:16]!r}|{s3[:16]!r}]')
            if not ok: seq_ok = False
            page.wait_for_timeout(4400)
        rec(OUT, FAILS, 'a4f_flash_rapid_sequence_all_readable', seq_ok, ' '.join(ev))

        # ============ F-A3-005 unknown ID feedback ============
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(800)
        man = page.locator("input[placeholder='TW-0101']").first
        man.fill('TW-7771'); page.keyboard.press('Enter')
        page.wait_for_timeout(550)
        f1 = flash_txt(page)
        meta = page.evaluate("""() => { const f=document.querySelector('.visit-flash');
            return f ? {role:f.getAttribute('role'), live:f.getAttribute('aria-live')} : null; }""")
        rec(OUT, FAILS, 'a4f_unknown_id_visible_on_fresh_station',
            'Unknown member' in f1 and 'TW-7771' in f1 and meta and meta.get('role') == 'status',
            f'flash={f1[:60]!r} meta={meta}')
        shot(page, 'a4f_unknown_id_feedback')
        man.fill('TW-7772'); page.keyboard.press('Enter'); page.wait_for_timeout(550)
        f2 = flash_txt(page)
        rec(OUT, FAILS, 'a4f_unknown_id_repeated_updates', 'TW-7772' in f2,
            f'second={f2[:60]!r}')
        man.fill(m_ok['memberId']); page.keyboard.press('Enter'); page.wait_for_timeout(600)
        f3 = flash_txt(page)
        rec(OUT, FAILS, 'a4f_unknown_id_then_valid_attempt',
            'welcome' in f3.lower() or 'rejected' in f3.lower(), f'after_valid={f3[:60]!r}')
        page.wait_for_timeout(4400)
        man.fill(''); page.keyboard.press('Enter'); page.wait_for_timeout(500)
        rec(OUT, FAILS, 'a4f_unknown_id_empty_is_noop',
            page.locator('.visit-flash').count() == 0,
            f'empty attempt flash count={page.locator(".visit-flash").count()}')
        man.fill('TW-7773'); page.keyboard.press('Enter'); page.wait_for_timeout(500)
        had = page.locator('.visit-flash').count()
        page.goto(BASE + '/overview', wait_until='networkidle'); page.wait_for_timeout(900)
        mid = page.locator('.visit-flash').count()
        page.goto(BASE + '/attendance', wait_until='networkidle'); page.wait_for_timeout(700)
        back = page.locator('.visit-flash').count()
        rec(OUT, FAILS, 'a4f_flash_resets_on_navigation', had == 1 and mid == 0 and back == 0,
            f'before={had} other={mid} back={back}')

        rec(OUT, FAILS, 'a4f_console_errors_zero', len(errors) == 0, f'errors={errors[:5]}')
        ctx.close()
        b.close()

    return save(OUT, FAILS, 'a4_fixes.json')

if __name__ == '__main__':
    sys.exit(main())
