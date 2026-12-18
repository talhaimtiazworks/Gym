"""QA Audit 3 — Suite D: responsive layout (390/430/768/1024/1440), UI states,
keyboard accessibility, reduced-motion behavior, console errors & warnings.
Audit-only; screenshots written to .screenshots/audit3/.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BASE, rec, save, shot, getdb, setdb, biz_today, console_guard

from playwright.sync_api import sync_playwright

OUT: dict = {}
FAILS: list = []

VIEWPORTS = [390, 430, 768, 1024, 1440]


def overflows(page, width):
    sw = page.evaluate("document.documentElement.scrollWidth")
    return sw <= width + 4, sw


def main():
    errors: list = []
    warnings: list = []

    def on_console(msg):
        if msg.type == 'error':
            errors.append(msg.text)
        elif msg.type == 'warning':
            warnings.append(msg.text)

    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ============ RESPONSIVE SWEEP ============
        for w in VIEWPORTS:
            ctx = browser.new_context(viewport={'width': w, 'height': 900},
                                      timezone_id='Asia/Karachi')
            page = ctx.new_page()
            page.on('console', on_console)
            page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
            page.goto(BASE + '/overview', wait_until='networkidle')
            page.wait_for_timeout(800)
            ok_ov, sw = overflows(page, w)
            kpis = page.locator('.kpi').count()
            charts = page.locator('svg.recharts-surface').count()
            shot(page, f'a4_vp{w}_overview')

            page.goto(BASE + '/members', wait_until='networkidle')
            page.wait_for_timeout(700)
            ok_mem, sw2 = overflows(page, w)
            rows = page.locator('tr.clickable').count()
            shot(page, f'a4_vp{w}_members')
            rec(OUT, FAILS, f'a4_resp_{w}_layout',
                ok_ov and ok_mem and kpis >= 4 and rows >= 1 and charts >= 1,
                f"overview_overflow_ok={ok_ov}(scrollW={sw}) "
                f"members_overflow_ok={ok_mem}(scrollW={sw2}) "
                f"kpis={kpis} rows={rows} charts={charts}")

            # navigation chrome expectations per breakpoint
            bottom = page.locator('.bottom-nav')
            bottom_vis = bottom.count() > 0 and bottom.first.is_visible()
            sidebar = page.locator('aside.sidebar')
            sb_box = sidebar.first.bounding_box() if sidebar.count() else None
            sb_in_view = bool(sb_box and sb_box['x'] >= -1 and sb_box['x'] < w - 10
                             and sb_box['width'] > 40)
            burger = page.locator("button[aria-label='Open menu']")
            burger_vis = burger.count() > 0 and burger.first.is_visible()
            if w <= 720:
                rec(OUT, FAILS, f'a4_resp_{w}_mobile_chrome',
                    bottom_vis and not sb_in_view and burger_vis,
                    f"bottom_nav={bottom_vis} sidebar_in_view={sb_in_view} "
                    f"hamburger={burger_vis} (sidebar_box={sb_box})")
            elif 720 < w <= 1024:
                # tablet: off-canvas sidebar + hamburger, no bottom bar
                rec(OUT, FAILS, f'a4_resp_{w}_tablet_chrome',
                    (not bottom_vis) and (not sb_in_view) and burger_vis,
                    f"bottom_nav={bottom_vis} sidebar_in_view={sb_in_view} "
                    f"hamburger={burger_vis} (sidebar_box={sb_box})")
            else:
                rec(OUT, FAILS, f'a4_resp_{w}_desktop_chrome',
                    (not bottom_vis) and sb_in_view and not burger_vis,
                    f"bottom_nav={bottom_vis} sidebar_in_view={sb_in_view} "
                    f"hamburger={burger_vis}")
            ctx.close()

        # ============ MODAL AT MOBILE (390) ============
        ctx = browser.new_context(viewport={'width': 390, 'height': 844},
                                  timezone_id='Asia/Karachi')
        page = ctx.new_page()
        page.on('console', on_console)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.goto(BASE + '/members?action=new', wait_until='networkidle')
        page.wait_for_timeout(800)
        modal = page.locator('.modal')
        modal_ok = modal.count() > 0
        box = modal.first.bounding_box() if modal_ok else None
        fits = bool(box and box['width'] <= 390 + 2 and box['x'] >= -2)
        create_btn = page.locator(".modal button:has-text('Create Member')").count() > 0
        shot(page, 'a4_vp390_member_modal')
        rec(OUT, FAILS, 'a4_resp_390_modal_fits',
            modal_ok and fits and create_btn,
            f"open={modal_ok} box={box} create_btn={create_btn}")
        ctx.close()

        # ============ ERROR STATES (768) ============
        ctx = browser.new_context(viewport={'width': 768, 'height': 900},
                                  timezone_id='Asia/Karachi')
        page = ctx.new_page()
        page.on('console', on_console)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.goto(BASE + '/no-such-page', wait_until='networkidle')
        page.wait_for_timeout(500)
        nf = '404' in page.locator('body').inner_text()
        back = page.locator("button:has-text('Return to Overview')").count() > 0
        shot(page, 'a4_state_404')
        rec(OUT, FAILS, 'a4_state_404_renders', nf and back,
            f"not_found={nf} return_btn={back}")

        # access-denied at tablet width (stored role → receptionist)
        page.evaluate("sessionStorage.setItem('twfm.role', 'receptionist')")
        page.goto(BASE + '/plans', wait_until='networkidle')
        page.wait_for_timeout(600)
        denied = 'Access restricted for the Receptionist role' in page.locator('body').inner_text()
        shot(page, 'a4_state_denied_768')
        rec(OUT, FAILS, 'a4_state_access_denied_768', denied,
            f"denied_rendered={denied}")
        page.evaluate("sessionStorage.removeItem('twfm.role')")
        ctx.close()

        # ============ KEYBOARD / A11Y (desktop) ============
        ctx = browser.new_context(viewport={'width': 1280, 'height': 860},
                                  timezone_id='Asia/Karachi')
        page = ctx.new_page()
        page.on('console', on_console)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.goto(BASE, wait_until='networkidle')
        page.wait_for_timeout(800)

        # tab sequence reaches interactive controls
        stops = []
        for _ in range(8):
            page.keyboard.press('Tab')
            info = page.evaluate("""() => {
                const el = document.activeElement;
                if (!el) return null;
                return { tag: el.tagName.toLowerCase(),
                         cls: (el.className || '').toString().slice(0, 40),
                         txt: (el.innerText || el.value || '').slice(0, 30) };
            }""")
            stops.append(info)
        interactive = [s for s in stops if s and s['tag'] in
                       ('button', 'a', 'input', 'select', 'textarea')]
        rec(OUT, FAILS, 'a4_keyboard_tab_reaches_controls',
            len(interactive) >= 5,
            f"stops={[s['tag'] + ':' + s['txt'][:16] for s in stops if s]}")

        # Ctrl+K palette opens with focused input; Escape closes
        page.keyboard.press('Control+k')
        page.wait_for_timeout(400)
        palette_open = page.locator('.palette').count() > 0
        focus_in = page.evaluate("() => (document.activeElement || {}).className || ''")
        page.keyboard.press('Escape')
        page.wait_for_timeout(300)
        palette_closed = page.locator('.palette').count() == 0
        rec(OUT, FAILS, 'a4_keyboard_ctrl_k_palette',
            palette_open and 'palette-input' in focus_in and palette_closed,
            f"open={palette_open} focus={focus_in!r} closed_on_esc={palette_closed}")

        # modal: initial focus + Tab/Shift+Tab containment + Escape (FC5/F-A3-001)
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(600)
        trigger_btn = page.locator("button:has-text('Add Member')").first
        trigger_btn.click()
        page.locator('.modal').wait_for(timeout=5000)
        page.wait_for_timeout(300)
        focus_inside = page.evaluate("""() => {
            const m = document.querySelector('.modal');
            return !!(m && document.activeElement && m.contains(document.activeElement));
        }""")
        inert_open = page.evaluate(
            "() => document.getElementById('root')?.hasAttribute('inert') ?? False")
        # tab through the dialog — focus must stay inside
        escaped = False
        for _ in range(14):
            page.keyboard.press('Tab')
            inside = page.evaluate("""() => {
                const m = document.querySelector('.modal');
                return !!(m && document.activeElement && m.contains(document.activeElement));
            }""")
            if not inside:
                escaped = True
                break
        # and back with Shift+Tab
        shift_escaped = False
        for _ in range(14):
            page.keyboard.press('Shift+Tab')
            inside = page.evaluate("""() => {
                const m = document.querySelector('.modal');
                return !!(m && document.activeElement && m.contains(document.activeElement));
            }""")
            if not inside:
                shift_escaped = True
                break
        rec(OUT, FAILS, 'a4_modal_background_inert', inert_open is True,
            f"#root inert while modal open={inert_open} (background not keyboard-reachable)")
        page.keyboard.press('Escape')
        page.wait_for_timeout(400)
        esc_closed = page.locator('.modal').count() == 0
        rec(OUT, FAILS, 'a4_keyboard_modal_escape_closes', esc_closed,
            f"escape_closes={esc_closed}")
        rec(OUT, FAILS, 'a4_keyboard_modal_focus_contained',
            focus_inside and not escaped and not shift_escaped,
            f"initial_focus_inside={focus_inside} tab_escaped={escaped} "
            f"shift_tab_escaped={shift_escaped}")
        # focus must return to the trigger after close (FC5/F-A3-001)
        restored = page.evaluate("""() => {
            const a = document.activeElement;
            return !!(a && a.tagName === 'BUTTON' && (a.textContent || '').includes('Add Member'));
        }""")
        rec(OUT, FAILS, 'a4_modal_focus_restored', restored,
            f"focus_on_trigger_after_close={restored}")

        # Enter key on manual check-in input (keyboard-only check-in path)
        db = getdb(page)
        open_visits = {a['memberId'] for a in db['attendance'] if not a.get('checkOutAt')}
        active = next(m for m in db['members']
                      if m['id'] not in open_visits)
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.locator("input[placeholder='TW-0101']").fill(active['memberId'])
        page.keyboard.press('Enter')
        page.wait_for_timeout(600)
        flash = page.locator('.visit-flash').inner_text() if page.locator('.visit-flash').count() else ''
        rec(OUT, FAILS, 'a4_keyboard_enter_checkin',
            'welcome' in flash.lower() or 'rejected' in flash.lower(),
            f"enter_triggered={('welcome' in flash.lower() or 'rejected' in flash.lower())} "
            f"flash={flash[:60]!r}")

        # FC5/F-A3-005: unknown manual ID on a FRESH station (no selection)
        # must render visible, accessible feedback
        page.goto(BASE + '/attendance', wait_until='networkidle')
        page.wait_for_timeout(700)
        man_i = page.locator("input[placeholder='TW-0101']").first
        man_i.fill('TW-9999')
        page.keyboard.press('Enter')
        page.wait_for_timeout(550)
        fl = page.locator('.visit-flash')
        fl_txt = fl.first.inner_text() if fl.count() else ''
        fl_meta = page.evaluate("""() => {
            const f = document.querySelector('.visit-flash');
            return f ? {role: f.getAttribute('role'), live: f.getAttribute('aria-live')} : null;
        }""")
        rec(OUT, FAILS, 'a4_unknown_id_feedback_fresh_station',
            fl.count() > 0 and 'Unknown member' in fl_txt and 'TW-9999' in fl_txt
            and fl_meta and fl_meta.get('role') == 'status',
            f"fresh_station_flash={fl_txt[:70]!r} meta={fl_meta}")

        # FC5/F-A3-004 (e2e layer): rapid valid→duplicate→invalid sequence —
        # every message must still be readable (unit fake-timer tests cover the
        # deterministic timer core; this exercises the real rendering path)
        db = getdb(page)
        open_visits = {a['memberId'] for a in db['attendance'] if not a.get('checkOutAt')}
        active_m = next(m for m in db['members'] if m['id'] not in open_visits)
        man_i.fill(active_m['memberId'])
        page.keyboard.press('Enter')
        page.wait_for_timeout(550)
        t1 = page.locator('.visit-flash').first.inner_text()[:26] if page.locator('.visit-flash').count() else ''
        man_i.fill(active_m['memberId'])
        page.keyboard.press('Enter')
        page.wait_for_timeout(550)
        t2 = page.locator('.visit-flash').first.inner_text()[:26] if page.locator('.visit-flash').count() else ''
        man_i.fill('TW-9994')
        page.keyboard.press('Enter')
        page.wait_for_timeout(550)
        t3 = page.locator('.visit-flash').first.inner_text()[:26] if page.locator('.visit-flash').count() else ''
        seq_ok = (('welcome' in t1.lower() or 'rejected' in t1.lower())
                  and 'rejected' in t2.lower() and 'unknown' in t3.lower())
        rec(OUT, FAILS, 'a4_flash_rapid_sequence_visible', seq_ok,
            f"t1={t1!r} t2={t2!r} t3={t3!r}")

        # programmatic label association (screen-reader critical) — FC5/F-A3-002
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(600)
        labels_len = page.evaluate(
            "() => { const i = document.querySelector('main input.input');"
            " return i && i.labels ? i.labels.length : -1; }")
        settings_stats = page.evaluate("""() => {
            const c = [...document.querySelectorAll('main input, main select, main textarea')];
            return {total: c.length,
                    labeled: c.filter(x => x.labels && x.labels.length > 0).length};
        }""")
        rec(OUT, FAILS, 'a4_a11y_label_association',
            labels_len > 0 and settings_stats['labeled'] == settings_stats['total'],
            f"first_input.labels.length={labels_len} settings={settings_stats} "
            f"(all controls must be programmatically associated — WCAG 1.3.1/3.3.2)")
        # major forms: Member modal + Payment modal fully associated, ids unique
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(600)
        page.locator("button:has-text('Add Member')").first.click()
        page.locator('.modal').wait_for(timeout=5000)
        page.wait_for_timeout(300)
        form_stats = page.evaluate("""() => {
            const c = [...document.querySelectorAll('.modal input, .modal select, .modal textarea')];
            return {total: c.length,
                    labeled: c.filter(x => x.labels && x.labels.length > 0).length};
        }""")
        dup = page.evaluate("""() => {
            const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
            return [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
        }""")
        rec(OUT, FAILS, 'a4_labels_major_forms_unique_ids',
            form_stats['total'] > 10 and form_stats['labeled'] == form_stats['total'] and len(dup) == 0,
            f"member_modal={form_stats} duplicate_ids={dup}")

        # reduced motion: CSS override must neuter animations
        page.emulate_media(reduced_motion='reduce')
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(700)
        dur = page.evaluate("""() => {
            const el = document.querySelector('.route-fade') ||
                       document.querySelector('.kpi') || document.body;
            return getComputedStyle(el).transitionDuration + ' / ' +
                   getComputedStyle(el).animationDuration;
        }""")
        page.emulate_media(reduced_motion='no-preference')
        dur_normal = page.evaluate("""() => {
            const el = document.querySelector('.route-fade') ||
                       document.querySelector('.kpi') || document.body;
            return getComputedStyle(el).transitionDuration + ' / ' +
                   getComputedStyle(el).animationDuration;
        }""")
        # under reduce, durations must be ~0 (0.001ms) — parse first number
        def first_ms(s):
            try:
                t = s.split('/')[0].strip().split(',')[0].strip().split(' ')[0]
                if t.endswith('ms'):
                    return float(t[:-2])
                if t.endswith('s'):
                    return float(t[:-1]) * 1000
                return None
            except Exception:
                return None
        red_ms = first_ms(dur)
        rec(OUT, FAILS, 'a4_reduced_motion_neuters_animations',
            red_ms is not None and red_ms <= 1.0,
            f"reduce_durations={dur!r} normal={dur_normal!r} reduce_ms={red_ms}")

        # runtime warnings (React warnings / deprecations)
        # benign: React Router v7 future-flag advisories (library upgrade notices)
        benign = [w for w in warnings if 'React Router Future Flag Warning' in w]
        react_warns = [w for w in warnings if w not in benign]
        rec(OUT, FAILS, 'a4_runtime_warnings_zero',
            len(react_warns) == 0,
            f"warnings_total={len(warnings)} rr_future_flag_advisories="
            f"{len(benign)} unexpected={react_warns[:3]}")

        rec(OUT, FAILS, 'a4_console_errors_zero', len(errors) == 0,
            f"errors={errors[:5]}")
        shot(page, 'a4_final_desktop')
        ctx.close()

        # ============ TIME-COLUMN ZONE MIX (browser NY, configured KHI) ============
        ctx = browser.new_context(viewport={'width': 1280, 'height': 860},
                                  timezone_id='America/New_York')
        page = ctx.new_page()
        page.goto(BASE, wait_until='networkidle')
        page.wait_for_timeout(800)
        db = getdb(page)
        # visit at KHI midnight boundary: 2026-12-15 00:30 +05:00 = 2026-12-14 19:30Z
        member = db['members'][0]
        db['attendance'].append({'id': 'att_a3_tzmix', 'memberId': member['id'],
                                 'checkInAt': '2026-12-15T00:30:00+05:00',
                                 'checkOutAt': None, 'durationMin': None,
                                 'method': 'manual'})
        setdb(page, db)
        page.goto(BASE + f"/members/{member['id']}", wait_until='networkidle')
        page.wait_for_timeout(700)
        page.locator("button:has-text('Attendance')").first.click()
        page.wait_for_timeout(500)
        # FC5/F-A3-003: crafted row must show the BUSINESS date AND the
        # BUSINESS-zone time of the same instant (KHI 00:30 → 12:30 AM).
        # The old browser-local rendering showed 02:30 PM (NY) next to Dec 15.
        tr_texts = page.locator('tr').all_inner_texts()
        crafted = [r for r in tr_texts
                   if 'Dec 15, 2026' in r or '12/15/2026' in r]
        has_biz_date = len(crafted) > 0
        has_biz_time = any('12:30 AM' in r for r in crafted)
        has_browser_time = any('02:30 PM' in r for r in crafted)
        rec(OUT, FAILS, 'a4_time_column_business_zone_paired',
            has_biz_date and has_biz_time and not has_browser_time,
            f"crafted_rows={len(crafted)} business_date={has_biz_date} "
            f"business_time_1230AM={has_biz_time} browser_time_leaked={has_browser_time} "
            f"(date and time must both come from the configured gym zone)")
        shot(page, 'a4_tz_time_paired')
        ctx.close()

        browser.close()

    return save(OUT, FAILS, 'a3_responsive_a11y.json')


if __name__ == '__main__':
    sys.exit(main())
