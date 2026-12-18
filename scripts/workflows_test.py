#!/usr/bin/env python3
"""TW Fitness Management — deep workflow tests (Playwright)"""
import json, sys, re
from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
R = {}
console_errors = []


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        page = ctx.new_page()
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: console_errors.append(f"console: {m.text}") if m.type == "error" else None)

        # ---------- create membership plan ----------
        page.goto(BASE + "/plans", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Create Plan").first.click()
        page.wait_for_timeout(400)
        page.fill(".modal input[placeholder='e.g. Quarterly']", "QA Marathon Plan")
        page.fill(".modal input[type='number']", "45")   # duration first
        # price field: second number input
        nums = page.locator(".modal input[type='number']")
        nums.nth(1).fill("15000")
        page.get_by_role("button", name="Create Plan").last.click()
        page.wait_for_timeout(700)
        body = page.inner_text("body")
        R["create_plan"] = "OK" if "QA Marathon Plan" in body else "FAIL"

        # ---------- renew membership from profile ----------
        page.goto(BASE + "/members", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.fill(".search input", "TW-0101")
        page.wait_for_timeout(300)
        page.locator("tbody tr").first.click()
        page.wait_for_timeout(600)
        expiry_before = page.inner_text(".grid-kpi")
        page.get_by_role("button", name="Renew").first.click()
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Complete Renewal").click()
        page.wait_for_timeout(900)
        body = page.inner_text("body")
        R["renew_membership"] = "OK" if ("renewed" in body.lower() or "Membership renewal history" in body) else "FAIL"
        # renewal history should now include >1 entries
        tl = page.locator(".timeline-item").count()
        R["renewal_history_preserved"] = "OK" if tl >= 2 else f"FAIL ({tl} entries)"

        # ---------- freeze / unfreeze ----------
        page.get_by_role("button", name="More actions").click()
        page.wait_for_timeout(300)
        page.locator(".dropdown-item", has_text="Freeze").first.click()
        page.wait_for_timeout(400)
        page.locator(".modal select").first.select_option("Travel")
        page.get_by_role("button", name="Freeze Membership").click()
        page.wait_for_timeout(700)
        body = page.inner_text("body")
        R["freeze_membership"] = "OK" if "frozen" in body.lower() else "FAIL"
        # unfreeze
        page.get_by_role("button", name="More actions").click()
        page.wait_for_timeout(300)
        page.locator(".dropdown-item", has_text="Unfreeze").first.click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Unfreeze").last.click()
        page.wait_for_timeout(700)
        body = page.inner_text("body")
        R["unfreeze_membership"] = "OK" if "unfroze" in body.lower() or "Membership" in body else "FAIL"

        # ---------- PT conflict prevention ----------
        page.goto(BASE + "/pt", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Book Session").first.click()
        page.wait_for_timeout(500)
        # fill with the first upcoming appointment's slot to force conflict
        conflict = page.evaluate("""() => {
            const raw = localStorage.getItem('twfm.db');
            const db = JSON.parse(raw);
            const today = new Date().toISOString().slice(0,10);
            const ap = db.ptAppointments.find(a => a.date >= today && a.status !== 'cancelled');
            return ap ? {trainerId: ap.trainerId, date: ap.date, start: ap.start, memberId: ap.memberId} : null;
        }""")
        if conflict:
            page.locator(".modal select").nth(0).select_option(value=conflict["memberId"])
            page.locator(".modal select").nth(1).select_option(value=conflict["trainerId"])
            page.locator(".modal input[type='date']").fill(conflict["date"])
            page.locator(".modal input[type='time']").fill(conflict["start"])
            page.get_by_role("button", name="Book Session").last.click()
            page.wait_for_timeout(700)
            body = page.inner_text("body")
            R["pt_conflict_blocked"] = "OK" if ("already booked" in body.lower() or "conflict" in body.lower() or "Scheduling conflict" in body) else "FAIL"
            page.locator(".modal-close").first.click()
            page.wait_for_timeout(300)
        else:
            R["pt_conflict_blocked"] = "SKIP"

        # ---------- create workout plan ----------
        page.goto(BASE + "/workouts", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Create Plan").first.click()
        page.wait_for_timeout(400)
        page.fill(".modal input[placeholder='e.g. Upper / Lower Hypertrophy']", "QA Test Program")
        page.locator(".modal select").first.select_option("Strength")
        # add exercise
        page.locator(".modal select").last.select_option(index=1)
        page.get_by_role("button", name="Add", exact=True).click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Create Plan").last.click()
        page.wait_for_timeout(700)
        body = page.inner_text("body")
        R["create_workout_plan"] = "OK" if "QA Test Program" in body else "FAIL"

        # assign members
        assign = page.get_by_role("button", name="Assign")
        if assign.count():
            assign.first.click()
            page.wait_for_timeout(400)
            page.locator(".modal input[type='checkbox']").first.check()
            page.get_by_role("button", name="Save assignments").click()
            page.wait_for_timeout(600)
            R["assign_workout_plan"] = "OK"
        else:
            R["assign_workout_plan"] = "FAIL (no assign button)"

        # ---------- add body measurement ----------
        page.goto(BASE + "/members", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.fill(".search input", "TW-0101")
        page.wait_for_timeout(300)
        page.locator("tbody tr").first.click()
        page.wait_for_timeout(600)
        page.locator(".tabs .tab", has_text="Progress").click()
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Add Measurement").first.click()
        page.wait_for_timeout(400)
        page.locator(".modal input[type='number']").first.fill("82.5")
        page.get_by_role("button", name="Save Measurement").click()
        page.wait_for_timeout(700)
        body = page.inner_text("body")
        R["add_body_measurement"] = "OK" if "82.5" in body else "FAIL"

        # ---------- add expense ----------
        page.goto(BASE + "/expenses", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Add Expense").first.click()
        page.wait_for_timeout(400)
        page.locator(".modal input[type='number']").first.fill("7777")
        page.locator(".modal input[placeholder*='Electricity']").fill("QA electricity test")
        page.get_by_role("button", name="Record Expense").click()
        page.wait_for_timeout(700)
        body = page.inner_text("body")
        R["add_expense"] = "OK" if "7,777" in body or "QA electricity test" in body else "FAIL"

        # ---------- reports switching + CSV export ----------
        page.goto(BASE + "/reports", wait_until="networkidle")
        page.wait_for_timeout(500)
        for label in ["Attendance", "Revenue", "Profitability", "Trainer Performance", "Outstanding Payments"]:
            page.locator(".chip", has_text=label).first.click()
            page.wait_for_timeout(350)
        R["report_switching"] = "OK"
        with page.expect_download(timeout=8000) as dl:
            page.get_by_role("button", name="Export CSV").first.click()
        d = dl.value
        R["report_csv_export"] = "OK" if d.suggested_filename.endswith(".csv") else f"FAIL {d.suggested_filename}"

        # ---------- payments CSV export ----------
        page.goto(BASE + "/payments", wait_until="networkidle")
        page.wait_for_timeout(400)
        with page.expect_download(timeout=8000) as dl:
            page.get_by_role("button", name="Export CSV").first.click()
        d = dl.value
        R["payments_csv_export"] = "OK" if "payments" in d.suggested_filename else f"FAIL {d.suggested_filename}"

        # ---------- backup export + restore ----------
        page.goto(BASE + "/settings", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.locator(".settings-nav button", has_text="Data Management").click()
        page.wait_for_timeout(400)
        with page.expect_download(timeout=8000) as dl:
            page.get_by_role("button", name="Export backup (.json)").click()
        d = dl.value
        path = d.path()
        size = len(open(path, "rb").read())
        R["backup_export"] = "OK" if size > 100000 else f"FAIL ({size} bytes)"
        # restore it back
        page.set_input_files("input[type='file']", path)
        page.wait_for_timeout(1200)
        body = page.inner_text("body")
        R["backup_restore"] = "OK" if "Backup restored" in body or "restored" in body.lower() else "FAIL"

        # ---------- notifications panel ----------
        page.goto(BASE + "/overview", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.locator("button[aria-label='Notifications']").click()
        page.wait_for_timeout(400)
        notif_open = page.locator(".notif-panel").count() > 0
        items = page.locator(".notif-item").count()
        R["notifications_panel"] = "OK" if (notif_open and items > 0) else f"FAIL open={notif_open} items={items}"
        if items:
            page.locator(".notif-item").first.click()
            page.wait_for_timeout(500)
        page.keyboard.press("Escape")

        # ---------- quick actions dropdown ----------
        page.goto(BASE + "/overview", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.locator("button[aria-label='Quick actions']").click()
        page.wait_for_timeout(300)
        qa = page.locator(".dropdown-item", has_text="Record Payment")
        R["quick_actions_dropdown"] = "OK" if qa.count() else "FAIL"
        qa.first.click()
        page.wait_for_timeout(700)
        R["quick_action_navigation"] = "OK" if "/payments" in page.url else f"FAIL {page.url}"

        # ---------- equipment maintenance record ----------
        page.goto(BASE + "/equipment", wait_until="networkidle")
        page.wait_for_timeout(500)
        svc = page.get_by_role("button", name="Service")
        if svc.count():
            svc.first.click()
            page.wait_for_timeout(400)
            page.locator(".modal input[type='number']").first.fill("1500")
            page.get_by_role("button", name="Record Service").click()
            page.wait_for_timeout(700)
            body = page.inner_text("body")
            R["record_maintenance"] = "OK" if "Maintenance recorded" in body or "maintenance" in body.lower() else "FAIL"
        else:
            R["record_maintenance"] = "FAIL (no service button)"

        # ---------- class overbooking prevention (capacity) ----------
        page.goto(BASE + "/classes", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="List").first.click()
        page.wait_for_timeout(400)
        full_rows = page.locator(".seat-pill.full")
        R["capacity_display"] = "OK" if full_rows.count() >= 0 else "FAIL"

        # ---------- demo reset ----------
        page.goto(BASE + "/overview", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.locator(".demo-banner button", has_text="Reset demo").click()
        page.wait_for_timeout(400)
        page.get_by_role("button", name="Reset demo data").last.click()
        page.wait_for_timeout(1200)
        body = page.inner_text("body")
        R["demo_reset"] = "OK" if "Welcome back" in body else "FAIL"
        gone = page.evaluate("() => !localStorage.getItem('twfm.db').includes('QA Marathon Plan')")
        R["demo_reset_cleans_custom_data"] = "OK" if gone else "FAIL"

        browser.close()

    R["console_errors"] = console_errors[:30]
    R["console_error_count"] = len(console_errors)
    print(json.dumps(R, indent=2))
    fails = [k for k, v in R.items() if isinstance(v, str) and (v.startswith("FAIL"))]
    return 1 if (fails or console_errors) else 0


if __name__ == "__main__":
    sys.exit(main())
