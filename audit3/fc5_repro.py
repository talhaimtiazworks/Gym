#!/usr/bin/env python3
"""FC5 pre-fix reproduction of Audit 3 findings F-A3-001..005. Read-only."""
import sys, os, json, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE, getdb, console_guard, save
from common import rec as _crec
from playwright.sync_api import sync_playwright

SHOTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '.screenshots', 'fix5')
os.makedirs(SHOTS, exist_ok=True)
OUT = {}
FAILS = []

def rec(key, ok, ev):
    # semantics: PASS = defect/sanity behavior successfully observed
    _crec(OUT, FAILS, key, ok, ev)

def active_info(page):
    return page.evaluate("""() => {
        const a = document.activeElement;
        if (!a) return null;
        return {tag: a.tagName, cls: (a.className||'').toString().slice(0,60),
                text: (a.textContent||'').trim().slice(0,40),
                inModal: !!a.closest('.modal')};
    }""")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    ERRORS = []
    console_guard(page, ERRORS)

    # ============ F-A3-001: modal focus ============
    page.goto(BASE + '/members', wait_until='networkidle')
    page.wait_for_timeout(700)
    trigger = page.locator("button:has-text('Add member')").first
    trigger.click()
    page.wait_for_selector('.modal', state='visible', timeout=5000)
    page.wait_for_timeout(300)
    a0 = active_info(page)
    rec('f5_repro_F1_initial_focus',
        not (a0 and a0['inModal']),
        f'defect reproduced when focus NOT in modal; on open activeElement={a0}')
    # tab escape check (8 tabs)
    escaped = False
    path = []
    for _ in range(8):
        page.keyboard.press('Tab')
        a = active_info(page)
        path.append((a['tag'], a['cls'][:24], a['inModal']) if a else None)
        if a and not a['inModal']:
            escaped = True
    rec('f5_repro_F1_tab_escapes', escaped,
        f'focus left dialog during Tab cycle; path={path}')
    page.keyboard.press('Escape')
    page.wait_for_timeout(400)
    closed = page.locator('.modal').count() == 0
    rec('f5_repro_F1_escape_closes', closed, f'modal count after Escape={page.locator(".modal").count()}')
    # focus restoration check
    trigger.click()
    page.wait_for_selector('.modal', state='visible', timeout=5000)
    page.wait_for_timeout(200)
    page.keyboard.press('Escape')
    page.wait_for_timeout(400)
    a_rest = active_info(page)
    rec('f5_repro_F1_focus_not_restored',
        (a_rest is None or a_rest['tag'] == 'BODY'),
        f'defect reproduced when focus NOT restored to trigger; after close activeElement={a_rest}')
    page.screenshot(path=os.path.join(SHOTS, 'fc5_repro_f1_modal.png'))

    # nested: class detail modal -> Cancel class confirm
    page.goto(BASE + '/classes', wait_until='networkidle')
    page.wait_for_timeout(800)
    ev = page.locator('.cal-event').first
    ev.click()
    page.wait_for_timeout(600)
    detail_open = page.locator('.modal').count()
    cancel_btn = page.locator(".modal button:has-text('Cancel class')")
    nested_ok = cancel_btn.count() > 0
    if nested_ok:
        cancel_btn.first.click()
        page.wait_for_timeout(500)
        modals = page.locator('.modal').count()
        a_nested = active_info(page)
        rec('f5_repro_F1_nested_confirm_opens', modals >= 2,
            f'parent modal open + confirm opened; .modal count={modals}; focus={a_nested}')
        page.screenshot(path=os.path.join(SHOTS, 'fc5_repro_f1_nested.png'))
        # current Escape behavior: does ONLY confirm close, or both?
        page.keyboard.press('Escape')
        page.wait_for_timeout(500)
        left = page.locator('.modal').count()
        rec('f5_repro_F1_nested_escape_scope',
            left == 0,
            f'defect reproduced when parent ALSO closed; modals left after Escape={left} (1=only confirm closed)')
        # cleanup: escape remaining
        page.keyboard.press('Escape')
        page.wait_for_timeout(400)
    else:
        rec('f5_repro_F1_nested_confirm_opens', False, 'Cancel class button not found in detail modal')

    # ============ F-A3-002: labels ============
    def label_audit(page, where):
        return page.evaluate("""() => {
            const ctrls = [...document.querySelectorAll('.modal input, .modal select, .modal textarea, main input, main select, main textarea')];
            const withLabel = ctrls.filter(c => c.labels && c.labels.length > 0).length;
            const ariaOnly = ctrls.filter(c => (!c.labels || c.labels.length===0) && (c.getAttribute('aria-label') || c.getAttribute('aria-labelledby'))).length;
            const none = ctrls.filter(c => (!c.labels || c.labels.length===0) && !c.getAttribute('aria-label') && !c.getAttribute('aria-labelledby'));
            return {total: ctrls.length, withLabel, ariaOnly,
                    unnamed: none.map(c => ({tag: c.tagName, ph: (c.placeholder||'').slice(0,30), type: c.type||''}))};
        }""")

    page.goto(BASE + '/members', wait_until='networkidle')
    page.wait_for_timeout(600)
    page.locator("button:has-text('Add member')").first.click()
    page.wait_for_selector('.modal', state='visible')
    page.wait_for_timeout(300)
    a_mem = label_audit(page, 'member')
    rec('f5_repro_F2_member_form_unassociated',
        a_mem['withLabel'] == 0 and a_mem['total'] > 3,
        f"member form: {a_mem}")
    page.keyboard.press('Escape'); page.wait_for_timeout(400)

    page.goto(BASE + '/payments', wait_until='networkidle')
    page.wait_for_timeout(700)
    rec_btn = page.locator("button:has-text('Record payment')").first
    if rec_btn.count():
        rec_btn.click()
        page.wait_for_selector('.modal', state='visible')
        page.wait_for_timeout(300)
        a_pay = label_audit(page, 'payment')
        rec('f5_repro_F2_payment_form_unassociated',
            a_pay['withLabel'] == 0 and a_pay['total'] > 2,
            f"payment form: {a_pay}")
        page.keyboard.press('Escape'); page.wait_for_timeout(400)

    page.goto(BASE + '/settings', wait_until='networkidle')
    page.wait_for_timeout(700)
    a_set = label_audit(page, 'settings')
    rec('f5_repro_F2_settings_unassociated',
        a_set['withLabel'] == 0 and a_set['total'] > 2,
        f"settings: {a_set}")

    # unlabeled controls w/o aria-label across station + palette
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    unnamed_station = page.evaluate("""() => {
        const ctrls = [...document.querySelectorAll('main input, main select')];
        return ctrls.filter(c => (!c.labels || c.labels.length===0) && !c.getAttribute('aria-label'))
                    .map(c => ({ph: (c.placeholder||'').slice(0,26), cls: (c.className||'').slice(0,26)}));
    }""")
    page.keyboard.press('Control+k')
    page.wait_for_timeout(400)
    pal = page.evaluate("""() => {
        const c = document.querySelector('.palette-input');
        return c ? {labels: c.labels ? c.labels.length : -1, aria: c.getAttribute('aria-label')} : null;
    }""")
    page.keyboard.press('Escape'); page.wait_for_timeout(300)
    rec('f5_repro_F2_unlabeled_controls_exist',
        len(unnamed_station) > 0 and (pal is None or (not pal['aria'] and pal['labels'] == 0)),
        f"station unnamed={unnamed_station}; palette={pal}")

    # ============ F-A3-005: unknown ID fresh station ============
    page.goto(BASE + '/attendance', wait_until='networkidle')
    page.wait_for_timeout(700)
    man = page.locator('input[placeholder="TW-0101"]').first
    man.fill('TW-9999')
    page.keyboard.press('Enter')
    page.wait_for_timeout(600)
    n_flash = page.locator('.visit-flash').count()
    rec('f5_repro_F5_unknown_no_feedback_fresh',
        n_flash == 0,
        f'fresh station (no selection): visit-flash count={n_flash} after unknown ID (0 = defect)')
    page.screenshot(path=os.path.join(SHOTS, 'fc5_repro_f5_fresh_station.png'))
    # with selection it should show (scoped behavior)
    db = getdb(page)
    m = db['members'][0]
    man.fill(m['memberId']); page.keyboard.press('Enter')
    page.wait_for_timeout(600)
    man.fill('TW-9998'); page.keyboard.press('Enter')
    page.wait_for_timeout(600)
    fl = page.locator('.visit-flash')
    rec('f5_repro_F5_unknown_with_selection_shows',
        fl.count() > 0,
        f'after selection: flash count={fl.count()} text={fl.first.inner_text()[:60] if fl.count() else ""}')

    ctx.close()

    # ============ F-A3-003: visit row mixed zones ============
    ctx2 = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='America/New_York')
    p2 = ctx2.new_page()
    p2.goto(BASE, wait_until='networkidle')
    p2.wait_for_timeout(1000)
    db2 = getdb(p2)
    member = db2['members'][0]
    db2['attendance'].append({'id': 'att_fc5_tzmix', 'memberId': member['id'],
                              'checkInAt': '2026-12-15T00:30:00+05:00',
                              'checkOutAt': None, 'durationMin': None, 'method': 'manual'})
    from common import setdb
    setdb(p2, db2)
    p2.goto(BASE + f"/members/{member['id']}", wait_until='networkidle')
    p2.wait_for_timeout(800)
    p2.locator("button:has-text('Attendance')").first.click()
    p2.wait_for_timeout(500)
    row = p2.evaluate("""() => {
        const rows = [...document.querySelectorAll('table tbody tr')];
        for (const tr of rows) {
            const t = tr.textContent || '';
            if (t.includes('Dec 15, 2026') || t.includes('12/15/2026')) {
                const tds = [...tr.querySelectorAll('td')];
                return {date: tds[0] && tds[0].textContent,
                        checkin: tds[1] && tds[1].textContent,
                        checkout: tds[2] && tds[2].textContent};
            }
        }
        return null;
    }""")
    # expected: KHI 00:30 -> NY shows 02:30 PM (Dec 14); business date Dec 15
    tz_mismatch = None
    if row:
        shown = (row['checkin'] or '').strip()
        tz_mismatch = {
            'row': row,
            'instant': '2026-12-15T00:30:00+05:00 (KHI 00:30 → NY 14:30 prev day)',
            'shown_time': shown,
            'shown_is_browser_ny_time': '02:30 PM' in shown,
            'date_is_business_khi': 'Dec 15' in (row['date'] or '') or '12/15' in (row['date'] or ''),
        }
    rec('f5_repro_F3_mixed_zone_row',
        tz_mismatch is not None and tz_mismatch['shown_is_browser_ny_time']
        and tz_mismatch['date_is_business_khi'],
        f'NY browser, KHI gym: {tz_mismatch}')
    p2.screenshot(path=os.path.join(SHOTS, 'fc5_repro_f3_time_mix.png'))
    ctx2.close()
    b.close()

OUT['f5_repro_console_errors'] = {'status': 'PASS' if ERRORS == [] else 'FAIL', 'evidence': str(ERRORS)}
print('console errors:', ERRORS, flush=True)
rc = save(OUT, FAILS, 'fc5_repro.json')
print('REPRO DONE — reproduced/sanity checks failing:', len(FAILS), flush=True)
