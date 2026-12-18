"""Audit 2 — t6: visual/UX sweep — 14 modules × 5 viewports (390/430/768/1024/1440).
Screenshots + horizontal-overflow assertions + mobile navigation, touch
targets, modals, empty states, notifications. Evidence in .screenshots/audit2/."""
import sys, json, os, datetime, re
sys.path.insert(0, 'audit2')
from common import BASE, rec, save, getdb, today_iso

OUT = {}
FAILS = []
SHOTS = os.path.join(os.path.dirname(os.path.dirname(__file__)),
                     '.screenshots', 'audit2')
os.makedirs(SHOTS, exist_ok=True)

VIEWPORTS = [(390, 844), (430, 932), (768, 1024), (1024, 768), (1440, 900)]


def overflow(page):
    return page.evaluate(
        """() => ({
            sw: document.documentElement.scrollWidth,
            cw: document.documentElement.clientWidth,
            bodySw: document.body.scrollWidth
        })""")


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        errors = []
        all_shots = []

        # resolve member profile id once
        ctx0 = b.new_context(viewport={'width': 1440, 'height': 900})
        p0 = ctx0.new_page()
        p0.goto(BASE + '/', wait_until='networkidle')
        p0.evaluate("localStorage.clear(); sessionStorage.clear()")
        p0.goto(BASE + '/', wait_until='networkidle')
        p0.wait_for_timeout(900)
        db0 = getdb(p0)
        member_id = db0['members'][0]['id']
        portal_id = next(m['id'] for m in db0['members'] if m.get('portalAccess'))
        ctx0.close()

        MODULES = [
            ('01_overview', '/overview'),
            ('02_members', '/members'),
            ('03_member_profile', f'/members/{member_id}'),
            ('04_attendance', '/attendance'),
            ('05_classes', '/classes'),
            ('06_pt', '/pt'),
            ('07_trainers', '/trainers'),
            ('08_equipment', '/equipment'),
            ('09_plans', '/plans'),
            ('10_payments', '/payments'),
            ('11_expenses', '/expenses'),
            ('12_reports', '/reports'),
            ('13_settings', '/settings'),
            ('14_portal_home', f'/portal?as={portal_id}'),
        ]

        for w, h in VIEWPORTS:
            ctx = b.new_context(viewport={'width': w, 'height': h})
            page = ctx.new_page()
            page.on('console', lambda m: errors.append(f'{m.text}') if m.type == 'error' else None)
            overflowing = []
            for name, path in MODULES:
                page.goto(BASE + path, wait_until='networkidle')
                page.wait_for_timeout(800)
                ov = overflow(page)
                if ov['sw'] > ov['cw'] + 1:
                    overflowing.append(f'{name}(sw={ov["sw"]},cw={ov["cw"]})')
                shot = os.path.join(SHOTS, f'{name}_{w}.png')
                page.screenshot(path=shot, full_page=False)
                all_shots.append(shot)
            rec(OUT, FAILS, f'vis_no_h_overflow_{w}',
                len(overflowing) == 0,
                f"{len(MODULES)} modules @ {w}x{h}; overflowing={overflowing or 'none'}")

            # portal module left role=member in this context — reset to Owner for chrome checks
            page.evaluate("sessionStorage.clear()")

            # ---- mobile-specific checks at 390 ----
            if w == 390:
                page.goto(BASE + '/overview', wait_until='networkidle')
                page.wait_for_timeout(700)
                bn = page.locator('.bottom-nav')
                bn_vis = bn.is_visible()
                items = page.locator('.bottom-nav a')
                heights = [items.nth(i).bounding_box()['height'] for i in range(items.count())]
                rec(OUT, FAILS, 'vis_mobile_bottom_nav',
                    bn_vis and items.count() >= 4 and min(heights) >= 44,
                    f"visible={bn_vis}, items={items.count()}, "
                    f"item heights={heights} (min 44px touch target)")

                # hamburger opens drawer, link navigates, drawer closes
                page.locator('button[aria-label="Open menu"]').click()
                page.wait_for_timeout(400)
                drawer_open = page.locator('.sidebar.mobile-open').count() > 0
                overlay = page.locator('.sidebar-overlay').count() > 0
                shot = os.path.join(SHOTS, '15_mobile_drawer_390.png')
                page.screenshot(path=shot)
                all_shots.append(shot)
                page.locator('.sidebar.mobile-open a', has_text='Members').first.click()
                page.wait_for_timeout(700)
                on_members = '/members' in page.url
                drawer_closed = page.locator('.sidebar.mobile-open').count() == 0
                rec(OUT, FAILS, 'vis_mobile_drawer_nav',
                    drawer_open and overlay and on_members and drawer_closed,
                    f"drawer opened={drawer_open}, overlay={overlay}, "
                    f"navigated to members={on_members}, auto-closed={drawer_closed}")

                # demo banner visible, condensed (hide-sm content hidden)
                banner_vis = page.locator('.demo-banner').is_visible()
                hide_sm_visible = page.evaluate(
                    """() => {
                        const el = document.querySelector('.hide-sm');
                        if (!el) return 'absent';
                        return getComputedStyle(el).display !== 'none';
                    }""")
                rec(OUT, FAILS, 'vis_mobile_banner',
                    banner_vis,
                    f"banner visible={banner_vis}; .hide-sm content displayed={hide_sm_visible} "
                    f"(FC2 hides banner copy/quick-actions on mobile)")

                # modal fits the viewport (Add member)
                page.goto(BASE + '/members', wait_until='networkidle')
                page.wait_for_timeout(700)
                page.get_by_role('button', name='Add member').first.click()
                page.wait_for_timeout(500)
                mbox = page.locator('.modal').last.bounding_box()
                fits = mbox and mbox['width'] <= w + 1 and mbox['height'] <= h + 1
                shot = os.path.join(SHOTS, '16_modal_390.png')
                page.screenshot(path=shot)
                all_shots.append(shot)
                # submit empty → field errors visible (form validation state)
                foot_btns = page.locator('.modal').last.locator('.modal-footer button, .modal .btn')
                foot_btns.last.click()
                page.wait_for_timeout(400)
                err_count = page.locator('.field-error, .field:has(.field-error)').count()
                shot = os.path.join(SHOTS, '17_form_errors_390.png')
                page.screenshot(path=shot)
                all_shots.append(shot)
                page.keyboard.press('Escape')
                page.wait_for_timeout(300)
                rec(OUT, FAILS, 'vis_mobile_modal_fits_and_validation',
                    fits and err_count > 0,
                    f"modal box={mbox and {k: round(v) for k, v in mbox.items()}}, "
                    f"viewport={w}x{h}, fits={fits}; field errors shown on empty submit={err_count}")

                # empty search state
                page.goto(BASE + '/members', wait_until='networkidle')
                page.wait_for_timeout(700)
                page.locator('input[placeholder*="Search name"]').first.fill('zzzqqqxyz')
                page.wait_for_timeout(500)
                rows = page.locator('table tbody tr').count()
                shot = os.path.join(SHOTS, '18_empty_search_390.png')
                page.screenshot(path=shot)
                all_shots.append(shot)
                body = page.locator('main').inner_text()
                msg = re.search(r'(No [^\n]{3,60})', body)
                rec(OUT, FAILS, 'vis_empty_state_search',
                    rows == 0 and msg is not None,
                    f"rows after gibberish search={rows}; message={msg.group(1) if msg else body[:120]!r}")

                # notification panel opens
                page.locator('button[aria-label="Notifications"]').click()
                page.wait_for_timeout(400)
                notif_open = page.locator('.notif-panel').count() > 0
                shot = os.path.join(SHOTS, '19_notifications_390.png')
                page.screenshot(path=shot)
                all_shots.append(shot)
                rec(OUT, FAILS, 'vis_notification_panel', notif_open,
                    f"notif panel opens at 390={notif_open}")

            # ---- desktop/tablet: bottom nav hidden, sidebar present ----
            if w in (768, 1024, 1440):
                page.evaluate("sessionStorage.clear()")
                page.goto(BASE + '/overview', wait_until='networkidle')
                page.wait_for_timeout(600)
                bn_vis = page.locator('.bottom-nav').is_visible()
                side_vis = page.locator('.sidebar').is_visible()
                rec(OUT, FAILS, f'vis_chrome_{w}',
                    (not bn_vis) and side_vis,
                    f"bottom-nav visible={bn_vis} (expect False >720px), sidebar visible={side_vis}")

            ctx.close()

        # route transition animation hook present (once, desktop)
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        page.goto(BASE + '/overview', wait_until='networkidle')
        page.wait_for_timeout(600)
        has_fade = page.locator('.route-fade').count() > 0
        rec(OUT, FAILS, 'vis_page_transition_hook', has_fade,
            f".route-fade wrapper present on route change={has_fade}")
        ctx.close()

        unexpected = [e for e in errors]
        rec(OUT, FAILS, 'vis_console_errors_zero', len(unexpected) == 0,
            f"errors across {len(VIEWPORTS)}x{len(MODULES)} loads={unexpected[:5]}")

        b.close()
        print(f"screenshots: {len(all_shots)} files in {SHOTS}")
        return save(OUT, FAILS, 'audit2_t6.json')


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    sys.exit(main())
