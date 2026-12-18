#!/usr/bin/env python3
"""
TW Fitness Management — browser smoke test (Playwright)
Covers: route loading, console errors, core CRUD workflows, persistence,
navigation, responsive overflow.
"""
import json, sys, re, time
from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
ROUTES = [
    ("/overview", "Welcome back"),
    ("/members", "Members"),
    ("/plans", "Membership Plans"),
    ("/attendance", "Attendance"),
    ("/trainers", "Trainers & Staff"),
    ("/classes", "Classes & Bookings"),
    ("/workouts", "Workout Plans"),
    ("/pt", "Personal Training"),
    ("/equipment", "Equipment"),
    ("/payments", "Payments"),
    ("/expenses", "Expenses"),
    ("/reports", "Reports"),
    ("/settings", "Settings"),
]

results = {"routes": {}, "workflows": {}, "console_errors": [], "responsive": {}}
console_errors = []


def attach(page):
    page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: console_errors.append(f"console.error: {m.text}") if m.type == "error" else None)


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        attach(page)

        # ---------- 1. seed & routes ----------
        page.goto(BASE + "/overview", wait_until="networkidle")
        page.wait_for_timeout(800)
        # grab an active member id from persisted storage for later flows
        active_member = page.evaluate("""() => {
            const raw = localStorage.getItem('twfm.db');
            if (!raw) return null;
            const db = JSON.parse(raw);
            const today = new Date().toISOString().slice(0,10);
            const m = db.members.find(x => {
              const s = db.subscriptions.find(s => s.id === x.currentSubscriptionId);
              return s && s.endDate >= today && s.status === 'active';
            });
            return m ? { id: m.id, memberId: m.memberId, name: m.firstName + ' ' + m.lastName } : null;
        }""")
        results["active_member"] = active_member

        for path, expect in ROUTES:
            page.goto(BASE + path, wait_until="networkidle")
            page.wait_for_timeout(450)
            body = page.inner_text("body")
            ok = expect in body
            results["routes"][path] = "OK" if ok else f"MISSING '{expect}'"
            if not ok:
                results["routes"][path] += f" | head: {body[:120]}"

        # portal route
        page.goto(BASE + "/portal", wait_until="networkidle")
        page.wait_for_timeout(500)
        results["routes"]["/portal"] = "OK" if "Member Portal" in page.inner_text("body") else "FAIL"

        # ---------- 2. create member workflow ----------
        page.goto(BASE + "/members", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.get_by_role("button", name="Add Member").first.click()
        page.wait_for_timeout(400)
        page.fill("input[placeholder='e.g. Ahmed']", "Smoke")
        page.fill("input[placeholder='e.g. Khan']", "Tester")
        page.fill("input[name], input[placeholder='+92 300 1234567']", "+92 300 9999999")
        page.get_by_role("button", name="Create Member").click()
        page.wait_for_timeout(1200)
        url = page.url
        ok_url = "/members/" in url
        hero = page.inner_text("body")
        ok_name = "Smoke Tester" in hero
        results["workflows"]["create_member"] = "OK" if (ok_url and ok_name) else f"FAIL url={url}"

        # ---------- 3. persistence after reload ----------
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(600)
        persisted = "Smoke Tester" in page.inner_text("body")
        results["workflows"]["persistence_after_reload"] = "OK" if persisted else "FAIL"

        # ---------- 4. edit member ----------
        page.goto(BASE + "/members", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.fill(".search input", "Smoke Tester")
        page.wait_for_timeout(300)
        page.locator("tbody tr").first.hover()
        page.locator("tbody tr .row-actions button[title='Edit member']").first.click()
        page.wait_for_timeout(400)
        page.fill("input[placeholder='e.g. Ahmed']", "SmokeEdited")
        page.get_by_role("button", name="Save Changes").click()
        page.wait_for_timeout(700)
        results["workflows"]["edit_member"] = "OK" if "SmokeEdited" in page.inner_text("body") else "FAIL"

        # ---------- 5. check-in workflow ----------
        page.goto(BASE + "/attendance", wait_until="networkidle")
        page.wait_for_timeout(500)
        if active_member:
            page.fill(".station-search input", active_member["memberId"])
            page.wait_for_timeout(400)
            page.locator(".member-result").first.click()
            page.wait_for_timeout(400)
            btn = page.get_by_role("button", name="Check In", exact=True)
            if btn.count() and btn.first.is_enabled():
                btn.first.click()
                page.wait_for_timeout(600)
                flash_ok = page.locator(".visit-flash.ok").count() > 0
                results["workflows"]["check_in"] = "OK" if flash_ok else "FAIL (no success flash)"
                # duplicate check-in must be blocked (button disabled or error)
                btn2 = page.get_by_role("button", name="Check In", exact=True)
                blocked = (btn2.count() == 0) or (not btn2.first.is_enabled())
                results["workflows"]["duplicate_checkin_blocked"] = "OK" if blocked else "FAIL"
                # check out
                out_btn = page.get_by_role("button", name=re.compile(r"Check Out"))
                if out_btn.count():
                    out_btn.first.click()
                    page.wait_for_timeout(600)
                    results["workflows"]["check_out"] = "OK" if page.locator(".visit-flash.ok").count() > 0 else "FAIL"
            else:
                results["workflows"]["check_in"] = "SKIP (member not check-in-able)"
        else:
            results["workflows"]["check_in"] = "SKIP (no active member)"

        # ---------- 6. record payment ----------
        page.goto(BASE + "/payments", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.get_by_role("button", name="Record Payment").first.click()
        page.wait_for_timeout(400)
        page.locator(".modal input[type='number']").first.fill("2500")
        page.get_by_role("button", name="Record Payment").last.click()
        page.wait_for_timeout(800)
        body = page.inner_text("body")
        results["workflows"]["record_payment"] = "OK" if "2,500" in body or "Payment recorded" in body or "2500" in body else "FAIL"

        # ---------- 7. class booking ----------
        page.goto(BASE + "/classes", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="List").first.click()
        page.wait_for_timeout(400)
        book_btns = page.get_by_role("button", name="Book")
        if book_btns.count():
            book_btns.first.click()
            page.wait_for_timeout(500)
            add_btn = page.get_by_role("button", name="Book member")
            if add_btn.count():
                add_btn.first.click()
                page.wait_for_timeout(500)
                rows = page.locator(".member-result")
                if rows.count():
                    rows.first.click()
                    page.wait_for_timeout(600)
                    results["workflows"]["book_member_into_class"] = "OK"
                else:
                    results["workflows"]["book_member_into_class"] = "FAIL (no members)"
            else:
                results["workflows"]["book_member_into_class"] = "FAIL (no book button)"
        else:
            results["workflows"]["book_member_into_class"] = "FAIL (no sessions)"

        # ---------- 8. global search palette ----------
        page.goto(BASE + "/overview", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.keyboard.press("Control+k")
        page.wait_for_timeout(400)
        palette_open = page.locator(".palette").count() > 0
        if palette_open:
            page.fill(".palette-input", active_member["memberId"] if active_member else "TW-01")
            page.wait_for_timeout(400)
            hits = page.locator(".palette-item").count()
            results["workflows"]["global_search"] = "OK" if hits > 0 else "FAIL (no hits)"
            page.keyboard.press("Escape")
        else:
            results["workflows"]["global_search"] = "FAIL (palette did not open)"

        # ---------- 9. browser back/forward ----------
        page.goto(BASE + "/overview", wait_until="networkidle")
        page.click("a[href='/members']")
        page.wait_for_timeout(500)
        page.go_back()
        page.wait_for_timeout(500)
        back_ok = "/overview" in page.url
        page.go_forward()
        page.wait_for_timeout(500)
        fwd_ok = "/members" in page.url
        results["workflows"]["back_forward"] = "OK" if (back_ok and fwd_ok) else f"FAIL back={back_ok} fwd={fwd_ok}"

        # ---------- 10. direct deep link refresh ----------
        page.goto(BASE + "/settings", wait_until="networkidle")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(400)
        results["workflows"]["deep_link_refresh"] = "OK" if "Settings" in page.inner_text("body") else "FAIL"

        # ---------- 11. demo role switch ----------
        page.goto(BASE + "/overview", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.locator(".role-pill").click()
        page.wait_for_timeout(300)
        page.locator(".dropdown-item", has_text="Trainer").first.click()
        page.wait_for_timeout(700)
        body = page.inner_text("body")
        restricted = "restricted" in body.lower() or "Trainer" in body
        results["workflows"]["role_switch_trainer"] = "OK" if restricted else "FAIL"
        # back to owner
        page.locator(".role-pill").click()
        page.wait_for_timeout(300)
        page.locator(".dropdown-item", has_text="Owner").first.click()
        page.wait_for_timeout(500)

        # ---------- 12. member portal ----------
        page.goto(BASE + "/portal", wait_until="networkidle")
        page.wait_for_timeout(500)
        pick = page.locator(".member-result")
        if pick.count():
            pick.first.click()
            page.wait_for_timeout(700)
            body = page.inner_text("body")
            results["workflows"]["portal_login"] = "OK" if ("Welcome back" in body or "Membership" in body) else "FAIL"
        else:
            results["workflows"]["portal_login"] = "FAIL (no members)"

        # Return to the admin shell before the mobile checks. The demo role now persists
        # across page loads by design (Fix Cycle 1 P1 fix) — previously this step only
        # worked because a reload silently reset the role to Owner (the P1 defect).
        # Exit through the portal's own demo-exit control; no assertion is changed.
        exit_btn = page.locator("button[title='Exit portal (demo)']")
        if exit_btn.count():
            exit_btn.first.click()
            page.wait_for_timeout(700)
        else:
            page.evaluate("() => sessionStorage.setItem('twfm.role', 'owner')")
        if "/portal" in page.url:
            page.goto(BASE + "/overview", wait_until="networkidle")
            page.wait_for_timeout(500)

        # ---------- 13. responsive (mobile) ----------
        page.set_viewport_size({"width": 390, "height": 844})
        for path in ["/overview", "/members", "/attendance", "/payments"]:
            page.goto(BASE + path, wait_until="networkidle")
            page.wait_for_timeout(500)
            overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            results["responsive"][path] = "OK" if overflow <= 2 else f"OVERFLOW +{overflow}px"
        # mobile menu opens
        page.goto(BASE + "/overview", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.locator("button[aria-label='Open menu']").click()
        page.wait_for_timeout(500)
        sidebar_visible = page.evaluate("""() => {
            const el = document.querySelector('.sidebar');
            return el && el.classList.contains('mobile-open');
        }""")
        results["responsive"]["mobile_menu"] = "OK" if sidebar_visible else "FAIL"

        browser.close()

    results["console_errors"] = console_errors[:40]
    results["console_error_count"] = len(console_errors)
    print(json.dumps(results, indent=2))
    fails = [k for k, v in results["routes"].items() if v != "OK"]
    fails += [k for k, v in results["workflows"].items() if isinstance(v, str) and v.startswith("FAIL")]
    fails += [k for k, v in results["responsive"].items() if v != "OK"]
    return 1 if (fails or console_errors) else 0


if __name__ == "__main__":
    sys.exit(main())
