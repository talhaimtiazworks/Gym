# INDEPENDENT QA AUDIT 3 — Final Demo Release Certification

**Product:** TW Fitness Management (TWFM)
**Target:** Final FC4 build — `src/` and production `dist/` (`index-Dje-ke_c.js`)
**Audit date:** 2026-12-15 (Asia/Karachi)
**Method:** Independent, evidence-based, read-only on source. Prior reports were treated as claims to verify, not as evidence. No source file was modified during this audit (sha256 integrity manifest: 62/62 files identical start→end).

---

## 1. Verdict

# READY WITH CONDITIONS

**0 P0 · 0 P1 · 0 P2 · 5 P3 findings** (all reported, none silently fixed).
New suites: **96 checks — 93 PASS / 3 FAIL** (the 3 FAILs are findings F-A3-001…003; two further findings, F-A3-004/005, were uncovered while root-causing an intermittent regression failure).

### Conditions

| # | Condition |
|---|-----------|
| **C1** | **F-A3-004** (visit-flash stale auto-clear timer — breaks existing test `t2 → at_invalid_member_id_rejected` intermittently): authorize the one-line `clearTimeout` fix in `Attendance.showFlash` and re-run t2 to stable green — or accept a documented waiver for that one check. |
| **C2** | **F-A3-001** (modal focus not contained/initial-focused) and **F-A3-005** (unknown member ID gives no visible feedback on a fresh station): fix before any external/accessibility-sensitive demonstration, or list as known issues in the demo script. |
| **C3** | **F-A3-002** (labels not programmatically associated) and **F-A3-003** (business-zone date paired with browser-zone time in visit rows): fix or list as known issues. |
| **C4** | Production readiness is **out of demo scope and not claimed**: no server auth/authz, no server-side API validation, no tenant isolation, no payment gateway, no monitoring/ops (Section 8). Never present this build as production-ready. |

None of the five findings corrupts data or blocks a workflow; all demo-critical paths verified green (Sections 3–6).

---

## 2. Audit integrity

* **Start manifest:** `audit3/results/integrity_manifest_start.txt` (62 files: all `src/**/*.{ts,tsx,css}` + `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `vercel.json`, all `scripts/*.py`, all `audit2/*.py`).
* **End manifest:** `audit3/results/integrity_manifest_end.txt` — `diff` empty → **source byte-identical**; every result in this report comes from executing the audited code, never from editing it.
* **Environment:** clock Fri Dec 15 2026 (Asia/Karachi); dev server `:5173`; production preview on `dist/` (`:4173`, stopped after use).
* **Independence:** all suites were written for this audit under `audit3/`; screenshots in `.screenshots/audit3/` (**32 PNGs**); raw logs in `audit3/logs/`. Audit-2 and cycle reports were used only as pointers to re-verify.

---

## 3. Critical workflows (independently reproduced)

### 3.1 Suite A — Core member/attendance workflows — **21/21 PASS**
`audit3/results/a3_core_workflows.json` · log `audit3/logs/a3_core.log`

| Area | Verified |
|---|---|
| Seed baseline | 68 members / 250 payments / tz Asia/Karachi / today 2026-12-15, no fixture drift |
| Member create | `?action=new` → profile with correct plan/expiry state |
| Member edit | Search → edit → persistence across reload |
| Membership expiry | Expired-yesterday member blocked (card disabled + rejection flash) |
| Frozen state | Frozen member blocked unless `allowFrozenCheckIn` |
| Expiring-today | Accessible with open-visit edge handled |
| QR check-in | QR code renders; scan-simulation check-in recorded with method `qr` |
| Manual check-in | Welcome flash; attendance row + KPI increments; open-visit count consistent |
| Duplicate check-in | Rejected — `already has an open visit` |
| Invalid member ID | Rejected — `Unknown member` (state unchanged) |
| Check-out | Duration computed; open visits decremented |
| Payments | Invoice numbering, due balance, **overpayment rejected** (F-A1-style guard holds), **partial payment** allocates correctly, **invoice allocation** (payment→invoice) settles balance |
| Screenshots | `a3_member_edited`, `a3_expiry_state`, `a3_frozen_state`, `a3_qr_code`, `a3_overpay_rejected` |

### 3.2 Suite B — Ops workflows — **23/23 PASS**
`audit3/results/a3_ops_workflows.json` · log `audit3/logs/a3_ops.log`

| Area | Verified |
|---|---|
| Class booking | Book member from class → booking appears; capacity respected |
| **Waitlist promotion** | Cancel a confirmed booking → first waitlisted member auto-promoted (position/order correct) |
| Booking cancellation | Cancelled booking released; spot reusable |
| **Class cancellation (FC4)** | Cancelling a class with confirmed + waitlisted members: both cohorts notified/removed correctly, state consistent after reload |
| Trainer assignment | Class assigned to trainer; appears on trainer view |
| Trainer workload | Workload counts/hours update with assignments |
| **PT conflict prevention** | Overlapping PT booking for same trainer rejected with explicit reason; non-overlapping accepted |
| Equipment maintenance | Status change to maintenance hidden from bookable list; never hard-hidden from ops views |
| Expenses | Record expense → totals and category breakdown update; never hides real overdue maintenance |
| Reports | Growth tab default; month window (today−89d) figures reconcile with underlying records; tabs switch without console errors |
| Backup / restore | Settings → Data Management: export produces JSON; restore round-trips; **demo reset** clears custom data and reseeds deterministically (`demo_reset_cleans_custom_data: OK`) |
| Screenshots | `a3_class_cancelled`, `a3_pt_conflict`, `a3_restore_done`, `a3_demo_reset` |

### 3.3 Suite C — FC4 challenge surface — **23/23 PASS**
`audit3/results/a3_fc4_challenge.json` · log `audit3/logs/a3_challenge.log` (`unexpected=[]`, `expected_fault_logs=5`)

| Challenge | Result |
|---|---|
| **Direct-route auth, all five roles** | `/plans` (and other guarded routes) enforced per role: Owner ✓, Admin ✓, Trainer ✓, Receptionist → **denied** (FIX1 `plans:write` holds), Member → **redirected to portal** (FIX3 wrapper holds). Every role lands on its correct home; no role can deep-link into unauthorized UI. |
| **Portal selection persistence** | Chosen member identity survives refresh; portal home renders for the same identity. |
| **Invalid / stale member IDs** | Stale `portalMember` id (deleted/reset) handled gracefully — no crash, returns to login; invalid manual attendance IDs rejected (see F-A3-005 for the feedback-visibility caveat). |
| **Timezone: across midnight** | Business date stays in Asia/Karachi across the 00:00 boundary (crafted timestamps both sides of midnight assert correct business dates). |
| **Timezone: DST** | Timestamps spanning US DST transitions (Nov 1 2026 / Mar 8 2027 equivalents) assert correct business dates; memoized tz (FIX4) holds. |
| **Timezone: different browser zones** | Browser zones America/New_York, Asia/Tokyo, UTC: business dates unchanged (gym zone is source of truth); screenshots `a4_tz_khi_over_ny`, `a4_tz_dst_profile`. |
| **Storage quota failure** | Controlled quota-exceeded injection on a **financial** write (payment save) and a **non-financial** write (profile/settings): FIX5 contract holds — error toast `Couldn't save changes`, **storage unchanged**, form reverted (no fake success). Screenshot `a4_quota_payment`. |
| **Generic write failure** | Forced generic `localStorage.setItem` failure: same contract on financial and non-fancial workflows; expected `[TWFM] Failed to write storage…` console lines (5) are the designed diagnostic, counted as expected. |
| FC4 regression | `scripts/fix_cycle4.py` **37/37** re-run green in this audit. |

### 3.4 Suite D — Responsive + accessibility + console — **20/23 PASS (3 findings)**
`audit3/results/a3_responsive_a11y.json` · log `audit3/logs/a3_resp.log`

| Check | Result |
|---|---|
| Horizontal overflow @390/430/768/1024/1440 | **PASS** — `scrollWidth == viewport` at every width (KPI grids, tables, charts) |
| Chrome per breakpoint | **PASS** — ≤720: bottom nav + off-canvas sidebar + hamburger; 768/1024: hamburger + off-canvas (no bottom nav); ≥1440: sidebar in view, no hamburger |
| Modal fits 390px | **PASS** (box within viewport, x=10 w=370) — `a4_vp390_member_modal` |
| 404 state + permission-denied @768 | **PASS** — `a4_state_404`, `a4_state_denied_768` |
| Tab reaches ≥5 nav controls | **PASS** |
| Ctrl+K palette opens, input focused, Escape closes | **PASS** (`.palette-input` autofocus) |
| Enter on manual check-in input | **PASS** (keyboard path works) |
| Modal initial focus + Tab containment | **FAIL → F-A3-001** (Escape closes ✓) |
| Label association (`input.labels`) | **FAIL → F-A3-002** |
| Visit row date/time zone pairing | **FAIL → F-A3-003** |
| Reduced motion | **PASS** — `prefers-reduced-motion` computed duration `1e-06s` vs `0.3s` normal |
| Console errors | **PASS — 0 errors**; 36 warnings all React Router v7 future-flag advisories (0 unexpected) |
| Runtime warnings (unexpected) | **PASS — 0** |

### 3.5 Suite E — Production bundle serving — **6/6 PASS**
`audit3/results/a3_prodserve.json` · log `audit3/logs/a3_prod.log` (vite preview on `dist/`, port 4173)

* HTTP 200; `index.html` references `assets/index-Dje-ke_c.js` (the audited FC4 bundle);
* role pill + 8 KPIs boot; seed 68 members on SPA deep route;
* `/plans` direct-route: owner loads, receptionist denied — auth guards present in the **built** bundle;
* portal login → home → refresh persists identity;
* FIX5 quota contract observable in the minified bundle (error toast + storage unchanged + form reverted);
* **0 console errors**. Screenshot `a4_prod_overview`.

---

## 4. Regression battery (all rerun this audit)

| Suite | Result | Log |
|---|---|---|
| `tsc --noEmit` | **0 errors** | `reg_vitest.log` context |
| `vitest` unit (incl. timezone 16→84) | **84/84** | `audit3/logs/reg_vitest.log` |
| e2e fix_cycle1 | **61/61** | `reg_fc1.log` |
| e2e fix_cycle2 | **20/20** | `reg_fc2.log` |
| e2e fix_cycle3 | **9/9** | `reg_fc3.log` |
| e2e fix_cycle4 | **37/37** | `reg_fc4.log` |
| audit_calcs (23 checks) | **no failures** | `reg_calcs.log` |
| audit_scenarios (15) | **no failures** | `reg_scenarios.log` |
| audit_permissions | **RC 0** | `reg_permissions.log` |
| smoke | **RC 0, console_error_count 0** | `reg_smoke.log` |
| workflows (incl. demo reset) | **RC 0, console_error_count 0, demo_reset_cleans_custom_data OK** | `reg_workflows.log` |
| audit2 t1 finance | **23/23** | `reg_t1_finance.log` |
| audit2 t2 lifecycle+attendance | **flaky: 3×21/22 (at_invalid_member_id_rejected), then 22/22 canonical + 22/22 instrumented** — root cause **F-A3-004**, see §5 | `reg_t2_lifecycle_attendance.log`, `reg_t2_retry.log`, `reg_t2_final.log`, `reg_t2_canonical.log`, `t2_diag.log`, `t2_diag2.log` |
| audit2 t3 classes+trainers | **18/18** | `reg_t3_classes_trainers.log` |
| audit2 t4 permissions | **17/17** | `reg_t4_permissions.log` |
| audit2 t5 storage+backup | **13/13** | `reg_t5_storage_backup.log` |
| audit2 t6 visual sweep | **16/16** | `reg_t6_visual_sweep.log` |
| audit2 t7 demo readiness | **11/11** | `reg_t7_demo_readiness.log` |
| audit2 t8 module consistency | **3/3** | `reg_t8_module_consistency.log` |

**Total regression:** ~343 green checks across 20 suites; **one intermittently failing check** (`t2 at_invalid_member_id_rejected`), root-caused to product finding F-A3-004 (not a test defect; the test was not modified or weakened).

---

## 5. Findings (all reported, none fixed — awaiting authorization)

Full details, repro steps and evidence pointers: **`AUDIT_3_FINDINGS.json`**.

| ID | Sev | Title | Evidence |
|---|---|---|---|
| **F-A3-001** | P3 | Modal: no initial focus, Tab escapes dialog (Escape ✓) | `a4_keyboard_modal_focus_contained` FAIL; `a4_vp390_member_modal.png` |
| **F-A3-002** | P3 | Field labels not programmatically associated (`labels.length=0`, WCAG 1.3.1/3.3.2) | `a4_a11y_label_association` FAIL |
| **F-A3-003** | P3 | Visit rows pair business-zone date with browser-zone time when zones differ | `a4_time_column_business_zone_paired` FAIL; `a4_tz_time_mix.png` |
| **F-A3-004** | P3 | `showFlash` never `clearTimeout`s its auto-clear timer → newer flash wiped early by an older flash's timer (live-confirmed); **root cause of t2 flake** | `audit3/probe_stale_timer_live.py` → `VERDICT: CONFIRMED`; source `Attendance.tsx` showFlash |
| **F-A3-005** | P3 | Unknown manual member ID gives **no visible feedback** when no member is selected (flash render nested in selected-card) | `audit3/probe_react_health.py` → `flash after click: 0`; single render site confirmed in source |

**t2 root-cause note (reproducible):** rapid valid→duplicate→invalid sequence; the invalid flash is set, then flash1/flash2's stale `4200ms` timer fires and clears it before the assertion reads it — only under slow timelines (3 fails today during heavy load; same script passes when fast: canonical 22/22). Independent probes: `probe_stale_timer_live.py` (wipe demo), `probe_react_health.py` (F-A3-005), `probe_invalid.py`/`probe_invalid2.py` (invalid-ID logic itself correct: `Unknown member` + input cleared), `reg_t2_diag*.py` (instrumented passes with `cards=2` visible).

**Defects found during audit were NOT fixed** (per audit rules). Fixes await authorization (Conditions C1–C3).

---

## 6. UI/UX inspection summary (390 → 1440)

* **Nav:** bottom bar ≤720px, hamburger + off-canvas drawer 768–1024, full sidebar ≥1280 — consistent across Overview/Members/Attendance/Reports (`a4_vp*_overview/members.png` ×10).
* **Forms & modals:** fit all widths; member modal usable at 390; focus behavior = F-A3-001.
* **Charts/tables:** no horizontal page overflow; tables scroll within containers; KPI grids reflow (8 KPIs) — zero overflow checks passed at all five widths.
* **Error states:** 404 (`a4_state_404`), permission-denied (`a4_state_denied_768`), fault-injection error toasts verified in Suite C.
* **Keyboard:** Tab reaches primary nav; Ctrl+K palette fully operable; Enter check-in works; modal trap missing (F-A3-001).
* **Reduced motion:** honored (`1e-06s` vs `0.3s`).
* **Console:** **0 errors** in dev (Suite D) and in the production bundle (Suite E); warnings = RR v7 future-flags only.

---

## 7. FC4 challenge conclusion

All five FC4 areas **PASS** (Suite C 23/23 + FC4 e2e 37/37 + production-bundle Suite E 6/6):
role-based direct-route auth for all five roles · class cancellation propagates to confirmed **and** waitlisted members · portal selection persists and invalid/stale member IDs are handled · timezone correctness across midnight, DST and foreign browser zones (business zone is the source of truth, memoized formatter) · storage quota and generic write failures fail **loudly and reversibly** on both financial and non-financial workflows (no fake success; FIX5 toast contract holds in the minified bundle).

Known cosmetic caveat: F-A3-003 (mixed-zone display pairing) — does not affect any business-date computation (timezone unit suite green).

---

## 8. Production readiness — separate assessment (NOT demo scope)

**This build is a client-side demo. It is NOT production-ready, and demo tests do not make it so.**

| Area | State | Evidence |
|---|---|---|
| Authentication | **Absent** — demo role switcher only, roles held in memory/`sessionStorage`; no credentials, no sessions, no MFA | source recon; role switching is UI-level |
| Authorization | Client-side route guards only (verified working for demo); **no server to enforce** | Suites A/C/E |
| Database persistence | Browser `localStorage` + JSON export/restore; no server DB, no transactions, no concurrency control | Suite B backup/restore |
| Tenant isolation | **None** — single-tenant demo data; Settings UI itself lists multi-tenant isolation as *production roadmap* | `Settings.tsx` production-roadmap note (honest labeling) |
| API / server-side validation | **No API layer** — validation is client-side only (can be bypassed by editing the bundle) | no `fetch`/network calls anywhere in `src/` |
| Payment processing | **No gateway** — JazzCash/Easypaisa/etc. are method *labels* on recorded transactions; no money movement, no PCI surface | `PaymentForm.tsx` method list; no stripe/gateway code |
| Backup/recovery | Client-side export/restore + demo reset only; no automated/remote backups, no point-in-time recovery | Suite B, t5 13/13 |
| Data privacy | PII sits in the browser profile; export contains full dataset; no encryption at rest, no consent/retention tooling | recon |
| Monitoring/ops reliability | **None** — no error tracking, no metrics, no alerting, no log pipeline; `[TWFM]` console diagnostics only | recon (no sentry/analytics/gtag) |
| Hosting | Static SPA (`vercel.json` rewrite → `index.html`); HTTPS/CDN/DDoS = host platform responsibility, not app | `vercel.json` |

Production adoption would require, at minimum: server-side authn/authz, a validated API with server-side authorization checks, a real database with tenant isolation, a payment gateway integration with webhooks/reconciliation, centralized logging/metrics/alerting, automated encrypted backups with restore drills, and a privacy/security review. **None of this is in scope for the demo release and none is claimed.**

---

## 9. Evidence index

* **Suites:** `audit3/results/a3_core_workflows.json` (21/21), `a3_ops_workflows.json` (23/23), `a3_fc4_challenge.json` (23/23), `a3_responsive_a11y.json` (20/23), `a3_prodserve.json` (6/6)
* **Harness:** `audit3/common.py`, suites `a3_*.py`, probes `probe_*.py`, t2 diagnostics `reg_t2_diag*.py`
* **Logs:** `audit3/logs/` (29 files: `a3_*.log`, `reg_*.log`, `t2_diag*.log`)
* **Screenshots:** `.screenshots/audit3/` — 32 PNGs (workflows ×8, challenge ×8, responsive ×10, states ×3, production ×1 … see directory)
* **Integrity:** `audit3/results/integrity_manifest_start.txt` / `_end.txt` (62 files, diff empty)
* **Findings:** `AUDIT_3_FINDINGS.json` · Evidence tables: `AUDIT_3_TEST_EVIDENCE.md`

---

## 10. Statement of independence

This audit was executed against the final FC4 build without modifying product source, without relying on prior reports as proof, and by independently reproducing every critical workflow listed in the audit brief. Every PASS above corresponds to an executed check with a stored log/result/screenshot; every FAIL is reported with reproduction steps and left unfixed pending authorization. Prior-cycle accommodations (test-conflict precedent) were preserved as-is; no assertion was weakened.

**Final verdict: READY WITH CONDITIONS** (conditions C1–C4 in §1).
