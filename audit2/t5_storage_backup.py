"""Audit 2 — t5: storage, backup, restore, quota, reset, recovery.
All restore-negative cases assert BOTH the rejection message AND that data
remains unchanged. Ends with the canonical seed restored (no permanent
corruption of the demo seed)."""
import sys, json, os, datetime, re
sys.path.insert(0, 'audit2')
from common import BASE, rec, save, getdb, today_iso

OUT = {}
FAILS = []
FIXDIR = os.path.join(os.path.dirname(__file__), 'fixtures')
os.makedirs(FIXDIR, exist_ok=True)


def open_data_section(page):
    page.goto(BASE + '/settings', wait_until='networkidle')
    page.wait_for_timeout(700)
    page.locator('.settings-nav button', has_text='Data Management').first.click()
    page.wait_for_timeout(400)


def restore_file(page, path):
    page.locator('input[type="file"]').set_input_files(path)
    page.wait_for_timeout(800)
    alert = page.locator('.alert-danger')
    alert_txt = alert.first.inner_text() if alert.count() else ''
    toast_txt = ''
    toasts = page.locator('[class*="toast"]')
    if toasts.count():
        toast_txt = toasts.last.inner_text()
    return alert_txt, toast_txt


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

        # ---------- 1. successive writes persist across refresh ----------
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(700)
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        values = ['Iron Works Fitness', 'Iron Works Fitness II', 'Iron Works Fitness III']
        for v in values:
            gym_field.fill(v)
            page.locator('button', has_text='Save Profile').click()
            page.wait_for_timeout(500)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(800)
        d = getdb(page)
        persisted = d['settings']['gymName']
        ui_val = page.locator(".field:has(label:text-is('Gym name')) input").input_value()
        rec(OUT, FAILS, 'sto_successive_writes_persist',
            persisted == values[-1] and ui_val == values[-1],
            f"3 successive saves → refresh: db={persisted!r}, ui={ui_val!r}")

        # ---------- 2. export backup (download event) ----------
        open_data_section(page)
        with page.expect_download() as dl_info:
            page.locator('button', has_text='Export backup').click()
        dl = dl_info.value
        export_path = os.path.join(FIXDIR, 'exported_backup.json')
        dl.save_as(export_path)
        size = os.path.getsize(export_path)
        with open(export_path) as f:
            backup = json.load(f)
        collections_ok = all(isinstance(backup.get(k), list) for k in
                             ('members', 'subscriptions', 'invoices', 'payments', 'attendance'))
        rec(OUT, FAILS, 'sto_export_backup_valid',
            backup.get('version') == 1 and collections_ok and backup.get('settings', {}).get('gymName'),
            f"download={dl.suggested_filename}, bytes={size}, version={backup.get('version')}, "
            f"members={len(backup.get('members', []))}, invoices={len(backup.get('invoices', []))}, "
            f"core collections are arrays={collections_ok}")

        # ---------- 3. restore valid round-trip ----------
        before = getdb(page)
        open_data_section(page)
        alert_txt, toast_txt = restore_file(page, export_path)
        after = getdb(page)
        same = (len(after['members']) == len(before['members'])
                and after['settings']['gymName'] == before['settings']['gymName']
                and len(after['payments']) == len(before['payments']))
        rec(OUT, FAILS, 'sto_restore_valid_roundtrip',
            'Backup restored' in toast_txt and not alert_txt and same,
            f"toast={toast_txt!r}, alert={alert_txt!r}, data identical={same} "
            f"(members {len(before['members'])}→{len(after['members'])})")

        # ---------- 4. invalid JSON rejected, data unchanged ----------
        bad_json = os.path.join(FIXDIR, 'invalid.json')
        with open(bad_json, 'w') as f:
            f.write('{ this is not json !!!')
        open_data_section(page)
        before = getdb(page)
        alert_txt, toast_txt = restore_file(page, bad_json)
        after = getdb(page)
        rec(OUT, FAILS, 'sto_restore_invalid_json',
            'not valid JSON' in alert_txt and after == before,
            f"alert={alert_txt!r}; data unchanged={after == before}")

        # ---------- 5. unsupported schema version rejected ----------
        v99 = os.path.join(FIXDIR, 'version99.json')
        backup['version'] = 99
        with open(v99, 'w') as f:
            json.dump(backup, f)
        open_data_section(page)
        before = getdb(page)
        alert_txt, _ = restore_file(page, v99)
        after = getdb(page)
        rec(OUT, FAILS, 'sto_restore_version_too_new',
            'newer than supported' in alert_txt and after == before,
            f"alert={alert_txt!r}; data unchanged={after == before}")

        # ---------- 6. missing collection rejected ----------
        nocoll = dict(backup)
        nocoll['version'] = 1
        del nocoll['expenses']
        p_nocoll = os.path.join(FIXDIR, 'missing_collection.json')
        with open(p_nocoll, 'w') as f:
            json.dump(nocoll, f)
        open_data_section(page)
        before = getdb(page)
        alert_txt, _ = restore_file(page, p_nocoll)
        after = getdb(page)
        rec(OUT, FAILS, 'sto_restore_missing_collection',
            'missing the "expenses" collection' in alert_txt and after == before,
            f"alert={alert_txt!r}; data unchanged={after == before}")

        # ---------- 7. orphan referential records rejected ----------
        orphan = json.loads(json.dumps(backup))
        orphan['version'] = 1
        orphan['subscriptions'].append({'id': 'ghost_sub', 'memberId': 'ghost_member',
                                        'planId': 'plan_01', 'status': 'active'})
        p_orphan = os.path.join(FIXDIR, 'orphan.json')
        with open(p_orphan, 'w') as f:
            json.dump(orphan, f)
        open_data_section(page)
        before = getdb(page)
        alert_txt, _ = restore_file(page, p_orphan)
        after = getdb(page)
        rec(OUT, FAILS, 'sto_restore_orphan_records',
            'reference members that do not exist' in alert_txt and after == before,
            f"alert={alert_txt!r}; data unchanged={after == before}")

        # ---------- 8. malformed record (missing field) — app must not crash ----------
        page.evaluate(
            """() => {
                const db = JSON.parse(localStorage.getItem('twfm.db'));
                delete db.members[0].firstName;
                localStorage.setItem('twfm.db', JSON.stringify(db));
            }""")
        page.goto(BASE + '/members', wait_until='networkidle')
        page.wait_for_timeout(900)
        body = page.locator('body').inner_text()
        page_errors = [e for e in errors
                       if 'Failed to write storage' not in e
                       and 'Failed to read storage' not in e]
        renders = 'Members' in body and page.locator('table, .card').count() > 0
        rec(OUT, FAILS, 'sto_malformed_record_tolerated',
            renders,
            f"member missing firstName still renders list={renders}; "
            f"console errors so far={page_errors}")

        # ---------- 9. unsupported version on reload → silent seed fallback ----------
        page.evaluate(
            """() => {
                const db = JSON.parse(localStorage.getItem('twfm.db'));
                db.version = 99;
                localStorage.setItem('twfm.db', JSON.stringify(db));
            }""")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(1000)
        d = getdb(page)
        seed_gym = d['settings']['gymName']
        fallback_ok = d.get('version') == 1 and len(d['members']) == 68
        body = page.locator('body').inner_text()
        rec(OUT, FAILS, 'sto_unsupported_version_seed_fallback',
            fallback_ok and 'Overview' in body,
            f"version after reload={d.get('version')}, members={len(d['members'])} (seed=68), "
            f"gymName={seed_gym!r}, app rendered={'Overview' in body}")

        # ---------- 10. localStorage quota failure — graceful, recoverable ----------
        base_gym = getdb(page)['settings']['gymName']
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(700)
        page.evaluate(
            """() => {
                window.__origSetItem = Storage.prototype.setItem;
                Storage.prototype.setItem = function(k, v) {
                    if (k === 'twfm.db') {
                        const e = new Error('QuotaExceededError: simulate full storage');
                        e.name = 'QuotaExceededError';
                        throw e;
                    }
                    return window.__origSetItem.call(this, k, v);
                };
            }""")
        n_err_before = len(errors)
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        gym_field.fill('Quota Test Gym')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(700)
        ui_now = page.locator(".field:has(label:text-is('Gym name')) input").input_value()
        quota_console = any('Failed to write storage' in e for e in errors[n_err_before:])
        app_alive = page.locator(".field:has(label:text-is('Gym name')) input").count() > 0
        # FC4 F-A2-006 documented behavior update (non-weakening): a rejected write
        # must (a) surface a READABLE error notification, (b) never report success,
        # and (c) leave the UI on the last persisted value (no in-memory divergence).
        body_after_save = page.locator('body').inner_text()
        err_toast = "Couldn't save changes" in body_after_save
        no_success_toast = 'Business profile saved' not in body_after_save
        # recover the storage adapter, then verify last-good data survives refresh
        page.evaluate("() => { Storage.prototype.setItem = window.__origSetItem; }")
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(800)
        d = getdb(page)
        reverted = d['settings']['gymName'] == base_gym
        rec(OUT, FAILS, 'sto_quota_failure_graceful_recovery',
            app_alive and quota_console and err_toast and no_success_toast
            and ui_now == base_gym and reverted,
            f"app stayed alive={app_alive}; console logged quota error={quota_console}; "
            f"visible error toast={err_toast}; success toast suppressed={no_success_toast}; "
            f"form shows persisted value (ui={ui_now!r} base={base_gym!r}); after adapter "
            f"recovery+refresh value still last-good={reverted} (db={d['settings']['gymName']!r})")

        # ---------- 11. interrupted write (truncated JSON) → recovery on reload ----------
        page.evaluate("() => localStorage.setItem('twfm.db', '{\"version\":1,\"membe')")
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(1000)
        d = getdb(page)
        recovered = d is not None and d.get('version') == 1 and len(d['members']) == 68
        body = page.locator('body').inner_text()
        rec(OUT, FAILS, 'sto_interrupted_write_recovery',
            recovered and 'Overview' in body,
            f"truncated storage → reload: valid db restored={recovered}, "
            f"members={d and len(d['members'])}, rendered={'Overview' in body}")

        # ---------- 12. reset demo data restores canonical seed ----------
        # custom marker first
        page.goto(BASE + '/settings', wait_until='networkidle')
        page.wait_for_timeout(700)
        gym_field = page.locator(".field:has(label:text-is('Gym name')) input")
        gym_field.fill('Custom Before Reset')
        page.locator('button', has_text='Save Profile').click()
        page.wait_for_timeout(500)
        # also leave a stale custom record via localStorage? profile marker is enough
        open_data_section(page)
        page.locator('button', has_text='Reset demo data').click()
        page.wait_for_timeout(400)
        page.locator('.modal').last.locator('button', has_text='Reset everything').click()
        page.wait_for_timeout(900)
        d = getdb(page)
        reset_toast = ''
        toasts = page.locator('[class*="toast"]')
        if toasts.count():
            reset_toast = toasts.last.inner_text()
        rec(OUT, FAILS, 'sto_reset_demo_restores_seed',
            d['settings']['gymName'] == seed_gym and len(d['members']) == 68
            and 'Demo data reset' in reset_toast,
            f"gymName {d['settings']['gymName']!r} (seed={seed_gym!r}), "
            f"members={len(d['members'])}, toast={reset_toast!r}")

        # ---------- 13. console clean (quota line excluded — expected in test 10) ----------
        unexpected = [e for e in errors
                      if 'Failed to write storage' not in e
                      and 'Failed to read storage' not in e]
        rec(OUT, FAILS, 'sto_console_errors_zero', len(unexpected) == 0,
            f"errors (excluding simulated quota line)={unexpected}")

        b.close()
        return save(OUT, FAILS, 'audit2_t5.json')


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    sys.exit(main())
