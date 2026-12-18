# AUDIT 3 — TEST EVIDENCE

**Independent QA Audit 3 — Final Demo Release Certification · 2026-12-15 (Asia/Karachi)**
All results below were **executed during this audit** against the final FC4 build. Source integrity: 62/62 files sha256-identical start→end (`audit3/results/integrity_manifest_{start,end}.txt`, empty diff). Raw logs: `audit3/logs/`. Screenshots: `.screenshots/audit3/` (32 PNGs).

**Headline:** new suites **96 checks — 93 PASS / 3 FAIL** (3 FAILs = F-A3-001/002/003). Two further findings (F-A3-004/005) were root-caused from the t2 flake. Regression: **all green except t2's intermittently failing check** (root-caused, reported, test not weakened).

---

## 1. Suite A — Core workflows (`a3_core_workflows.py`) — 21/21 PASS

Result: `audit3/results/a3_core_workflows.json` · Log: `audit3/logs/a3_core.log`

| # | Check | Status | Evidence |
|---|---|---|---|
| 1 | `a3_seed_pristine_baseline` | PASS | members=68 payments=250 tz=Asia/Karachi today=2026-12-15 |
| 2 | `a3_member_create` | PASS | members=69 memberId=TW-0169 subs=1 |
| 3 | `a3_membership_purchase_dates` | PASS | start=2026-12-15 end=2027-01-14 status=active |
| 4 | `a3_member_edit` | PASS | persisted_phone=+92 300 1112233 (survives reload) |
| 5 | `a3_membership_renewal` | PASS | new=1 old_preserved=True start=2027-01-15 end=2027-02-14 |
| 6 | `a3_freeze_membership` | PASS | window 2026-12-15→2026-12-18, ui_frozen=True |
| 7 | `a3_frozen_checkin_blocked` | PASS | flash="Check-in rejected — Membership is frozen…"; attendance rows unchanged |
| 8 | `a3_unfreeze_extends_expiry` | PASS | endDate 2027-02-14→2027-02-17 expected ✓ freeze cleared |
| 9 | `a3_payment_partial` | PASS | amountPaid 0→14000, status=partial, payments 250→251 |
| 10 | `a3_payment_overpay_rejected` | PASS | modal_open=True, error shown, amountPaid & payments unchanged |
| 11 | `a3_payment_full_allocation` | PASS | 28000/28000 status=paid; independent oracle received=28000 |
| 12 | `a3_attendance_manual_checkin` | PASS | "Welcome aboard! · checked in at 07:18 PM (manual)"; rows 1068→1069 |
| 13 | `a3_qr_code_generated` | PASS | present, `data:image/png;base64,…` |
| 14 | `a3_attendance_unknown_id` | PASS | "Unknown member — No member matches TW-9999"; rows unchanged *(logic correct — visibility caveat = F-A3-005)* |
| 15 | `a3_expiry_state_visible` | PASS | endDate→2026-12-10, oracle=expired, ui_expired=True |
| 16 | `a3_attendance_expired_blocked` | PASS | "Membership expired on 2026-12-10. Renew to allow check-in." |
| 17 | `a3_backup_export` | PASS | JSON has members=69 + settings |
| 18 | `a3_member_delete` | PASS | members 69→68, custom member gone |
| 19 | `a3_backup_restore_roundtrip` | PASS | members=69, custom member restored |
| 20 | `a3_demo_reset_restores_seed` | PASS | members=68, ids+invoices match seed, payments==250, tz intact |
| 21 | `a3_console_errors_zero` | PASS | errors=[] |

Screenshots: `a3_member_edited`, `a3_expiry_state`, `a3_frozen_state`, `a3_qr_code`, `a3_overpay_rejected`, `a3_portal_home`, `a3_receptionist_plans_denied`.

---

## 2. Suite B — Ops workflows (`a3_ops_workflows.py`) — 23/23 PASS

Result: `audit3/results/a3_ops_workflows.json` · Log: `audit3/logs/a3_ops.log`

| # | Check | Status | Evidence |
|---|---|---|---|
| 1 | `ops_class_create` | PASS | created cap=1 date=2026-12-17 |
| 2 | `ops_booking_and_waitlist` | PASS | statuses {TW-0101: booked, TW-0102: waitlist, TW-0103: waitlist} |
| 3 | `ops_cancel_class_fixed_semantics` | PASS | cancel copy mentions waitlist; session=cancelled; A attended, B/C cancelled; active=0 |
| 4 | `ops_cancel_class_persisted` | PASS | after refresh session=cancelled active=0 |
| 5 | `ops_seat_release_auto_promote` | PASS | A removed → B auto-promoted booked (waitlist promotion ✓) |
| 6 | `ops_waitlist_manual_promote` | PASS | C status after Promote = booked |
| 7 | `ops_trainer_workload_visible` | PASS | workload + next-7-days visible |
| 8 | `ops_trainer_assignment` | PASS | assignedTrainerId=tr_01 expected=tr_01 |
| 9 | `ops_pt_conflict_prevented` | PASS | overlapping PT appts 143→143 (rejected), conflict toast + detail |
| 10 | `ops_pt_booking_ok` | PASS | non-overlapping appts 143→144, "Session booked" |
| 11 | `ops_equipment_maintenance_status` | PASS | Treadmill Pro X3 active→maintenance, ui badge shown (never hard-hidden) |
| 12 | `ops_expense_zero_rejected` | PASS | error shown, expenses 50→50 |
| 13 | `ops_expense_create` | PASS | expenses 50→51 amount=1500 |
| 14 | `ops_reports_collected_matches_oracle` | PASS | page=746705 == independent window oracle [2026-09-01..2026-12-15]=746705 |
| 15 | `ops_reports_expenses_render` | PASS | 4 charts render |
| 16 | `ops_role_owner` | PASS | /plans loads, nav present |
| 17 | `ops_role_manager` | PASS | /plans loads, nav present |
| 18 | `ops_role_receptionist` | PASS | nav=0 for plans, denied, persists after refresh |
| 19 | `ops_role_trainer` | PASS | plans denied, payments denied, classes OK |
| 20 | `ops_role_member_portal` | PASS | member → portal, guard holds, refresh stays, portal key set |
| 21 | `ops_portal_exit_restores_owner` | PASS | exit → role=owner, /overview, portal key cleared |
| 22 | `ops_portal_login_refresh_identity` | PASS | login→home→same member after refresh (TW-0101) |
| 23 | `ops_console_errors_zero` | PASS | errors=[] |

Screenshots: `a3_class_cancelled`, `a3_pt_conflict`, `a3_restore_done`, `a3_demo_reset`, `a3_renewal_done`.

---

## 3. Suite C — FC4 challenge (`a3_fc4_challenge.py`) — 23/23 PASS

Result: `audit3/results/a3_fc4_challenge.json` · Log: `audit3/logs/a3_challenge.log` (unexpected=[], expected_fault_logs=5)

| # | Check | Status | Evidence |
|---|---|---|---|
| 1 | `c4_plans_owner` | PASS | nav=1, direct route loads, after refresh |
| 2 | `c4_plans_manager` | PASS | nav=1, direct route loads |
| 3 | `c4_plans_receptionist` | PASS | nav=0, denied page, after refresh, no create button |
| 4 | `c4_plans_trainer` | PASS | nav=0, denied, after refresh |
| 5 | `c4_plans_member_bounced` | PASS | member deep-link /plans → bounced to `/portal` |
| 6 | `c4_portal_valid_as_selects` | PASS | valid `?as=` selects member on /portal |
| 7 | `c4_portal_as_cannot_override` | PASS | m1 visible, m2 NOT injectable via URL |
| 8 | `c4_portal_invalid_as_ignored` | PASS | invalid `?as=` ignored safely, m1 visible |
| 9 | `c4_portal_stale_key_safe_fallback` | PASS | stale portal key → login shown, key cleared, no crash |
| 10 | `c4_tz_midnight_boundary_khi_over_ny_browser` | PASS | browser=America/New_York, business date KHI correct (kpi=23 == oracle, UTC slice=26 differs → discriminator works) |
| 11 | `c4_tz_dst_boundary_dates` | PASS | DST-transition dates: oracle newest=2026-10-31 (NY), spring=2026-03-07; KPI matches |
| 12 | `c4_tz_invalid_zone_safe_fallback` | PASS | invalid zone → boots, KPI=28, 0 new console errors |
| 13 | `c4_tz_restore_valid_zone` | PASS | restored zone → kpi=23 == oracle, tz=Asia/Karachi |
| 14 | `c4_quota_settings_save` | PASS | quota fault: error toast ✓, success suppressed, form reverted, storage unchanged |
| 15 | `c4_quota_settings_recovery` | PASS | after clearing fault, marker persisted (`A3 Quota Marker`) |
| 16 | `c4_quota_payment_recording` | PASS | **financial** write fault: error toast, modal stays open, payments 250→250 (no fake success) |
| 17 | `c4_quota_payment_recovery` | PASS | recovery: payments 250→251, modal closed |
| 18 | `c4_quota_member_edit` | PASS | edit fault: toast, modal open, stored phone unchanged |
| 19 | `c4_quota_member_edit_recovery` | PASS | persisted_phone=+92 300 9990001 |
| 20 | `c4_generic_exception_settings` | PASS | generic write fault: toast, revert, storage unchanged |
| 21 | `c4_quota_demo_reset_blocked` | PASS | reset blocked under fault: gymName still `A3 Quota Marker` |
| 22 | `c4_quota_demo_reset_recovery` | PASS | recovery: gymName=TW Fitness Management, members=68 |
| 23 | `c4_console_errors_zero` | PASS | unexpected=[] ; expected `[TWFM] Failed to write storage…` fault logs = 5 |

Also: **FC4 e2e `scripts/fix_cycle4.py` re-run: 37/37** (`reg_fc4.log`).

---

## 4. Suite D — Responsive / a11y / console (`a3_responsive_a11y.py`) — 20/23

Result: `audit3/results/a3_responsive_a11y.json` · Log: `audit3/logs/a3_resp.log`

| # | Check | Status | Evidence |
|---|---|---|---|
| 1–2 | `a4_resp_390_layout` / `a4_resp_390_mobile_chrome` | PASS | scrollW=390 (no overflow), KPIs=8; bottom_nav=True, sidebar off-canvas (x=-264), hamburger=True |
| 3–4 | `a4_resp_430_layout` / `_mobile_chrome` | PASS | scrollW=430; same mobile chrome |
| 5–6 | `a4_resp_768_layout` / `_tablet_chrome` | PASS | scrollW=768; bottom_nav=False, hamburger=True, sidebar off-canvas |
| 7–8 | `a4_resp_1024_layout` / `_tablet_chrome` | PASS | scrollW=1024; hamburger + off-canvas, no bottom nav |
| 9–10 | `a4_resp_1440_layout` / `_desktop_chrome` | PASS | scrollW=1440; sidebar in view, hamburger=False |
| 11 | `a4_resp_390_modal_fits` | PASS | modal box x=10 w=370 within 390 viewport; create button present |
| 12 | `a4_state_404_renders` | PASS | not-found page + return button |
| 13 | `a4_state_access_denied_768` | PASS | Receptionist denied state renders at 768 |
| 14 | `a4_keyboard_tab_reaches_controls` | PASS | Tab stops: Overview, Members, Membership Plans, Attendance, Trainers… |
| 15 | `a4_keyboard_ctrl_k_palette` | PASS | opens, focus=`palette-input`, Escape closes |
| 16 | `a4_keyboard_modal_escape_closes` | PASS | Escape closes dialog ✓ |
| 17 | `a4_keyboard_modal_focus_contained` | **FAIL → F-A3-001** | initial_focus_inside=False, focus escaped during tabs |
| 18 | `a4_keyboard_enter_checkin` | PASS | Enter → "Welcome aboard! … 08:02 PM (manual)" |
| 19 | `a4_a11y_label_association` | **FAIL → F-A3-002** | first profile input `labels.length=0` |
| 20 | `a4_reduced_motion_neuters_animations` | PASS | reduce='1e-06s / 1e-06s' vs normal='0s / 0.3s' |
| 21 | `a4_runtime_warnings_zero` | PASS | 36 warnings, all 36 React Router v7 future-flag advisories, unexpected=[] |
| 22 | `a4_console_errors_zero` | PASS | errors=[] |
| 23 | `a4_time_column_business_zone_paired` | **FAIL → F-A3-003** | crafted row: business date shown, browser-local time paired (America/New_York context) |

Screenshots: `a4_vp{390,430,768,1024,1440}_{overview,members}` (10), `a4_vp390_member_modal`, `a4_state_404`, `a4_state_denied_768`, `a4_tz_time_mix`, `a4_tz_khi_over_ny`, `a4_tz_dst_profile`, `a4_final_desktop`.

---

## 5. Suite E — Production bundle (`a3_prodserve.py`, vite preview :4173) — 6/6 PASS

Result: `audit3/results/a3_prodserve.json` · Log: `audit3/logs/a3_prod.log`

| # | Check | Status | Evidence |
|---|---|---|---|
| 1 | `prod_bundle_boots` | PASS | HTTP 200, `index-Dje-ke_c.js` referenced, role pill + 8 KPIs |
| 2 | `prod_spa_route_and_seed` | PASS | deep route serves SPA; rows=12, members=68 |
| 3 | `prod_plans_guard` | PASS | built bundle: owner loads, receptionist denied |
| 4 | `prod_portal_identity_persist` | PASS | portal login → home → persists after refresh |
| 5 | `prod_fix5_quota_contract` | PASS | minified bundle: error toast + storage unchanged + form reverted |
| 6 | `prod_console_errors_zero` | PASS | errors=[] |

Screenshot: `a4_prod_overview`. Preview server stopped after suite.

---

## 6. Regression battery (rerun this audit)

| Suite | Result | Log |
|---|---|---|
| `tsc --noEmit` | **0 errors** | (batch with vitest) |
| `vitest` unit suites | **84/84** | `reg_vitest.log` |
| e2e `fix_cycle1.py` | **61/61** | `reg_fc1.log` |
| e2e `fix_cycle2.py` | **20/20** | `reg_fc2.log` |
| e2e `fix_cycle3.py` | **9/9** | `reg_fc3.log` |
| e2e `fix_cycle4.py` | **37/37** | `reg_fc4.log` |
| `scripts/audit_calcs.py` (23) | **no failures** | `reg_calcs.log` |
| `scripts/audit_scenarios.py` (15) | **no failures** | `reg_scenarios.log` |
| `scripts/audit_permissions.py` | **RC 0** | `reg_permissions.log` |
| `scripts/smoke.py` | **RC 0, console_error_count 0** | `reg_smoke.log` |
| `scripts/workflows.py` | **RC 0, console_error_count 0, demo_reset_cleans_custom_data OK** | `reg_workflows.log` |
| `audit2/t1_lifecycle_finance.py` | **23/23** | `reg_t1_finance.log` |
| `audit2/t2_lifecycle_attendance.py` | **FLAKY — see §7** | `reg_t2_*.log`, `t2_diag*.log` |
| `audit2/t3_classes_trainers.py` | **18/18** | `reg_t3_classes_trainers.log` |
| `audit2/t4_permissions.py` | **17/17** | `reg_t4_permissions.log` |
| `audit2/t5_storage_backup.py` | **13/13** | `reg_t5_storage_backup.log` |
| `audit2/t6_visual_sweep.py` | **16/16** | `reg_t6_visual_sweep.log` |
| `audit2/t7_demo_readiness.py` | **11/11** | `reg_t7_demo_readiness.log` |
| `audit2/t8_module_consistency.py` | **3/3** | `reg_t8_module_consistency.log` |

---

## 7. t2 flake — full evidence trail (root cause F-A3-004)

`at_invalid_member_id_rejected` — assertion reads `.visit-flash.fail` text after valid→duplicate→invalid rapid sequence.

| Run | Script | Result | Log |
|---|---|---|---|
| 1 | original `audit2/t2…py` | **21/22 FAIL** `flash=''` | `reg_t2_lifecycle_attendance.log` |
| 2 | original (retry) | **21/22 FAIL** same | `reg_t2_retry.log` |
| 3 | original (final) | **21/22 FAIL** same | `reg_t2_final.log` |
| 4 | instrumented copy (prints only) | **22/22 PASS** — `inputs=1 btns=1 value_after_fill='TW-9999'`, flash after click = "Unknown member…" | `t2_diag.log` |
| 5 | instrumented copy (step diagnostics) | **22/22 PASS** — `[D-INVALID before] cards=2 flash=fail`, after: value cleared + "Unknown member" | `t2_diag2.log` |
| 6 | original (canonical, quiet machine) | **22/22 PASS** | `reg_t2_canonical.log` |

**Diagnosis (all independently reproduced):**

1. Product logic for unknown IDs is correct — `probe_invalid.py`, `probe_invalid2.py`: flash shows "Unknown member — No member matches…", input clears, rows unchanged.
2. **F-A3-004 (confirmed, live):** `showFlash` schedules `setTimeout(setFlash(null), 4200)` **without clearing the previous timer**. Probe `audit3/probe_stale_timer_live.py`:
   * flash1 "Welcome aboard!" @T0+500 → flash2 "Check-in rejected…" @T0+1300 → **flash2 GONE @T0+4600** though its own timer was due ~T0+5100 → `VERDICT: CONFIRMED — flash2 wiped early by flash1 stale timer`.
   * Under slow timelines (heavy FS/CDP load), the stale timer fires between the invalid flash being set and the assertion read → `flash=''`. Fast timelines pass — hence 3 fails then passes. The **test is correct and was not modified**; the product timer bug is reported as F-A3-004 (Condition C1).
3. **F-A3-005 (confirmed):** on a fresh station (no selection) the same unknown-ID attempt renders **no message at all** — `probe_react_health.py`: handler ran (input cleared) but `flash after click: 0`; the single `.visit-flash` render site is nested inside the selected-member card. Reported separately (Condition C2).

---

## 8. Defect-finding probes (audit3 harness)

| Probe | Purpose | Outcome |
|---|---|---|
| `probe_invalid.py` / `probe_invalid2.py` | unknown-ID product logic | PASS — correct rejection messages |
| `probe_flash_timer.py` / `2` / `3` / `4` | flash timer/render behavior | led to F-A3-004/005 root cause |
| `probe_render_latency.py` | flash render latency | never renders without selection → F-A3-005 |
| `probe_reload.py` | reload vs handler execution | marker survives (no reload); handler runs, no flash → F-A3-005 |
| `probe_react_health.py` | React health + flash visibility | React healthy (search updates work); unknown-ID flash count=0 → F-A3-005 |
| `probe_stale_timer_live.py` | stale-timer wipe demo | **CONFIRMED** → F-A3-004 |
| `reg_t2_diag.py` / `reg_t2_diag2.py` | t2 ground truth (original untouched) | 22/22 with instrumentation |
| `a3_prodserve.py` + preview | built bundle behavior | 6/6 |

---

## 9. Integrity & inventory

* **Source integrity:** `integrity_manifest_start.txt` == `integrity_manifest_end.txt` (62 files, diff empty).
* **Screenshots (32):** `a3_*` (12): class_cancelled, demo_reset, expiry_state, frozen_state, member_edited, overpay_rejected, portal_home, pt_conflict, qr_code, receptionist_plans_denied, renewal_done, restore_done — plus `a4_*` (20): vp{390,430,768,1024,1440}×{overview,members} (10), vp390_member_modal, state_404, state_denied_768, tz_time_mix, tz_khi_over_ny, tz_dst_profile, portal_stale_login, quota_payment, final_desktop, prod_overview.
* **Logs:** 29 files under `audit3/logs/`.
* **Results:** 5 JSON files under `audit3/results/`.

---

## 10. Evidence-based conclusions

1. **Every PASS above** corresponds to an executed check with stored JSON + log (and screenshot where applicable).
2. **Every FAIL** is a confirmed product finding (F-A3-001…005), reported with reproduction steps, **not fixed** (awaiting authorization).
3. **No claim of a passing test that was not executed**; the single red regression check (t2) is reported as flaky with its full run matrix and root cause.
4. **Demo vs production strictly separated:** demo verdict `READY WITH CONDITIONS` (INDEPENDENT_QA_AUDIT_3.md §1); production assessment `NOT production-ready` by design (§8 of main report).
