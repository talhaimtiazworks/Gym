# INDEPENDENT QA AUDIT 2 — TW Fitness Management
## Post-Fix-Cycle-2 Demo Readiness Assessment

| | |
|---|---|
| **Date** | 2026-12-13 (Asia/Karachi) |
| **Application** | TW Fitness Management, current build after Fix Cycle 1 + Fix Cycle 2 |
| **Environment** | Vite dev server on `0.0.0.0:5173` (Arena preview), Playwright Chromium, fresh seeded browser profiles |
| **Audit mode** | **Read-only.** No application code, design, or seed data was modified. Test harness lives in `audit2/`; results in `audit2/results/`; screenshots in `.screenshots/audit2/`. |
| **Execution** | 8 scripted suites, **123 checks, 122 passed, 1 failed** (the failure is a confirmed product defect), 79 screenshots. Every claim below is backed by an executed run or explicit code inspection; nothing is inferred from prior reports. |
| **Companion docs** | `AUDIT_2_FINDINGS.json` (machine-readable findings) · `AUDIT_2_TEST_EVIDENCE.md` (all 123 checks with evidence strings) · `.screenshots/audit2/` (79 PNGs) |

---

## 1. Executive summary

The application is in **strong demo condition**. Across finance, lifecycle, attendance, classes/PT, permissions, storage/backup, visual sweep and demo-readiness walkthroughs, **122 of 123 executed checks passed**, including every financial-invariant and every business-rule probe. The single failure is a real but low-severity UX defect in the Member Portal (F-A2-001, P2): after a refresh inside the portal, the login screen's "Back to admin dashboard" button bounces the user back to the portal because the member role is never cleared. Five further P3 observations were recorded (route/nav mismatch on `/plans`, waitlist not cancelled with a class, portal refresh losing the selected member, display-only time zone, silent quota writes).

There are **no P0 or P1 findings**. Nothing found prevents an owner-facing demonstration; one small fix (F-A2-001) is recommended before demos.

Financial integrity was verified by **recomputation from stored records**, never by trusting UI messages: allocation invariants hold across all 133 non-void invoices, revenue counts collected payments only, member outstanding equals invoice outstanding to the rupee, and every Overview/Payments/Expenses/Reports/Equipment/Plans KPI matched an independent recomputation.

---

## 2. Method

1. **Source & configuration inspection (read-only):** `permissions.ts` role matrix, `business.ts` rules, `store.tsx`, `storage.ts` (`validateBackup`, seed fallback, quota handling), route table in `App.tsx`, page components for every module, seed generator, prior fix-cycle reports.
2. **Independent execution against the running app:** eight Playwright suites (`audit2/t1…t8`), each writing JSON results. Fixtures are derived from the live database at run time; boundary cases (expiring-today, expired-yesterday, next-Monday class, archived class, version-99 backup, quota failure, truncated storage) are injected into the test browser profile and restored afterwards.
3. **Recomputation:** all financial and count figures are recomputed in Python from raw records and compared to the UI.
4. **Visual evidence:** 14 modules × 5 viewports plus interaction states (75 sweep screenshots) and 8 walkthrough screenshots.
5. **Restoration:** suites that mutate data restore the canonical seed (t2 explicit restore; t5 ends with Reset demo; t8 begins with a clean profile). The demo seed in the workspace is pristine after the audit.

---

## 3. Results by audit area

### 3.1 Financial integrity — 23/23 PASS (t1)

- **Allocation invariant:** Σ received per invoice == `amountPaid` for **all 133 non-void invoices**; zero over-allocation.
- **Revenue = collected only:** all-time **₨1,990,312**; current month **₨243,754**; pending/failed **₨14,400** correctly excluded.
- **Default report range (2026-09-01…12-13):** revenue **₨720,887**, expenses **₨644,500**, net **₨76,387**, margin **11%** — Reports UI equals recomputation for revenue, expenses, profitability, outstanding (₨162,950 / 17 open), attendance (1,069), growth (68).
- **Member outstanding:** Σ **₨162,950** == invoice outstanding; top debtors mem_005/007/019 at ₨28,000 each.
- **UI equals records:** Overview (68/49/8/243,754/162,950), Payments KPIs (incl. risk foot "₨162,950 at risk"), Expenses month ₨139,800.
- **Flows executed:** multi-payment partial→paid (₨11,200 then ₨16,800 → paid ₨28,000, 2 linked payments, persists); reversal paid→pending (amountPaid 16,800, status partial, persists after refresh); over-pay blocked with exact message *"Payment exceeds this invoice's remaining balance — ₨11,200 still due."*; payment edit recomputes invoice (17,300) + audit entry; KPI outstanding tracks mutations (162,950→145,650); standalone payment leaves invoices byte-identical; zero console errors.

### 3.2 Membership lifecycle — 12/12 lifecycle checks PASS (t2)

- **Create:** new member → subscription + invoice only (revenue unchanged — no premature recognition); correct +30-day window; persists across refresh.
- **Renewal chain:** `renewedFromId` linkage set; **two generations** verified (sub → sub → sub, start = previous end + 1); UI lineage label rendered; previous sub marked `expired`.
- **Renewal after expiry:** expired sub (end 2026-11-30) → new sub starting today, member reactivated.
- **Plan change via renewal:** plan_01 → plan_02, `pricePaid` ₨9,000, invoice item "Quarterly renewal (90 days)".
- **Freeze/unfreeze:** freeze sets window + `frozen` state and **blocks check-in** ("Membership is frozen. Unfreeze before check-in."); unfreeze clears fields and **extends expiry by exactly the freeze duration** (+7 days verified).
- **Date boundaries:** endDate = today → `expiring`, check-in **allowed** (and executed); endDate = yesterday → `expired`, check-in **blocked** with "Membership expired on 2026-12-12. Renew to allow check-in."
- **Deletion with financials:** member + subscriptions + attendance removed; **invoices and payments preserved** (2/2, 3/3).
- **Time zone:** setting exists and is visible; **code inspection confirms it is display metadata only** — `todayISO()` uses the browser clock (finding F-A2-005).

### 3.3 Attendance & access — 10/10 PASS (t2)

Valid manual check-in (flash + open visit + persistence) · duplicate open-visit rejected ("Member already has an open visit…") · unknown ID rejected ("No member matches “TW-9999”…") · expired blocked · frozen blocked · **in-gym count equals records (15/15) across refresh** · checkout writes `checkOutAt` + duration · station "Today's check-ins" and Analytics "Today" (27) and "Last 7 days" (156) equal record counts · **Trainer role can operate the station** (attendance:check) · zero console errors. No invalid check-in path succeeded.

### 3.4 Trainers / staff / classes — 18/18 PASS (t3)

- Trainer create (status active) + edit persists across refresh; staff account create (7→8).
- Trainers KPI "Classes this week" (37) == independent Mon–Sun recompute; per-trainer **Workload %** equals `PT minutes / (8×60×7×0.6)` recompute (3% = 60 min / 2016 min).
- Class create writes exact fields (date/start/capacity/trainer/status); **capacity=1 → second booking goes to waitlist** with "1/1 · +1 waitlist" badge; **removing the booked member auto-promotes the waitlist member**; mark-attended works; **Cancel class** cascades `booked→cancelled` and preserves `attended` history (confirm dialog says so).
- **Week boundaries:** Sunday 12-13 included in this week's count; next Monday 12-14 excluded; **archived class excluded** from calendar and counts; header equals recompute (39) with documented any-status semantics (consistent with the Trainers page, which uses the same non-archived/Mon–Sun rule).
- **PT:** session created (141→142); overlapping booking for the same trainer **blocked** with exact toast *"Scheduling conflict — Trainer already booked 10:00 AM–11:00 AM with Omar Siddiqui on this date."*; "This week" KPI (22) and "Completed" (52) equal recomputes.

### 3.5 Permissions — 16/17 (t4; the failure is F-A2-001)

Full matrix verified for **Owner, Manager, Receptionist, Trainer, Member**:

| Area | Result |
|---|---|
| Nav filtering | Receptionist: no Settings/Reports/Expenses, has Payments/Members ✓ · Trainer: no Payments/Settings/Reports/Expenses, has Members/Classes/PT/Equipment ✓ |
| Direct routes | Receptionist: /settings, /reports, /expenses → "Access restricted for the Receptionist role"; /payments, /members OK ✓ · Trainer: /payments, /expenses, /reports, /settings all denied; /members OK ✓ |
| CRUD | Receptionist: "Add member" visible, "Record payment" available, **no "Delete member"** ✓ · Trainer: no Record payment, no Delete, no page-level "Record Payment" ✓ |
| Settings danger | Manager sees Settings but **not** "Reset demo data" (settings:danger is Owner-only) ✓ · Owner sees it ✓ |
| Member role | Any admin route → `/portal` redirect; sessionStorage `twfm.role=member` ✓ |
| Portal scope | Login lists only `portalAccess` members (61/68); non-access member hidden ✓ |
| Deep link | `/portal?as=<id>` selects the member, strips the param, sets role ✓ |
| Persistence | Role survives refresh and deep links; Receptionist still denied /settings after refresh ✓ |
| **Defect** | **F-A2-001 — portal login exit loop after refresh (P2)** ✗ |

Observation (F-A2-002): `/plans` has no `Require` guard — Trainer/Receptionist can open it by direct URL although the nav item is hidden. Demo roles remain **client-side only** and the app labels them as such; this audit does not treat them as security.

### 3.6 Storage / backup / recovery — 13/13 PASS (t5)

- Successive writes (3 saves) persist across refresh.
- **Export:** valid v1 backup, **1,077,614 bytes**, all core collections arrays, 68 members / 133 invoices.
- **Valid restore:** round-trips identical data + success toast.
- **Negative restores all rejected with exact messages AND data unchanged:** invalid JSON → "File is not valid JSON." · version 99 → "Backup version 99 is newer than supported (1)." · missing collection → 'Backup is missing the "expenses" collection.' · orphan subscription → "1 membership(s) reference members that do not exist."
- **Malformed record** (member missing `firstName`) renders without crash.
- **Unsupported version (99) and truncated JSON** on reload → silent fallback to canonical seed (v1, 68 members) with app rendered.
- **Quota failure (injected):** app stays alive, in-memory UI updates, console logs the write failure, and after adapter recovery + refresh the last-good state survives — graceful (missing user notice = F-A2-006).
- **Reset demo data** → confirm "Reset everything" → toast "Demo data reset" → seed gym name + 68 members restored. **The demo seed was not permanently corrupted by this audit.**

### 3.7 Reports & module consistency — covered in t1/t3/t8

Reports: 10 report tabs (Member Growth, Expirations, Membership Distribution, Attendance, Class Participation, Trainer Performance, Revenue, Expenses, Profitability, Outstanding Payments) with visible range context; all numeric reports equal recomputation (t1). Equipment: 28 assets / 23 in service / **13 maintenance due** / ₨5,723,000 value — all equal recomputation (t8). Plans: 8 active plans / 57 active subscriptions / **60 renewals tracked** (subs carrying `renewedFromId`) — equal recomputation (t8). Cross-screen weekly class counts use one shared Mon–Sun definition (`weekStartOf`/`weekEndOf`) — verified consistent.

### 3.8 Visual / UX — 16/16 PASS (t6) + screenshot review

- **Zero horizontal overflow** on all 14 modules at **390, 430, 768, 1024, 1440** (70 screenshots).
- Mobile (390): bottom nav visible with **5 items at 49 px touch targets** (≥44 px) · hamburger drawer opens with overlay, navigates, auto-closes · demo banner visible with copy condensed (`.hide-sm` hidden) · Add-Modal fits 390×844 (370×743) and shows **6 field errors** on empty submit · empty search shows "No members match these filters" · notification panel opens.
- Tablet/desktop (768/1024/1440): bottom nav hidden, sidebar present.
- Route transition hook (`.route-fade`) present; **zero console errors across all 70 sweep loads**.
- Screenshot review (Overview desktop/mobile, portal home, mobile modal): consistent dark-green design system, breadcrumb + page headers, KPI cards with explanatory footnotes, readable charts, clear modal hierarchy, distinct customer-facing portal styling.

### 3.9 Demo readiness (first-time gym owner) — 11/11 PASS (t7)

- **Dashboard:** "Welcome back, Talha 👋", 8 KPI cards (all with third-line explanations), 16 chart surfaces, quick actions (new member / add member / record payment), no NaN/undefined.
- **Navigation:** 14 labeled links with live badge counts (Members 8, Equipment 6, Payments 17), group headers (Main/Operations/Finance/System), Member Portal reachable.
- **Believable data:** 68 plausible member names (zero placeholder names), 113 scheduled classes, 54 expenses, 28 assets, 17 open invoices, **100% of attendance within 120 days**; **zero TODO/FIXME/lorem/undefined/NaN/"coming soon" markers across 12 modules**.
- **Workflow without developer help:** search member → open profile → Payments tab → Record Payment → link "Apply to invoice" → ₨500 recorded → invoice amountPaid 0→500, toast "Payment recorded".
- **Demo transparency:** banner "DEMO MODE · Fictional sample data — every record is generated for demonstration only." · role pill carries a **DEMO** tag · portal login states "Demo sign-in: pick any member profile… Production replaces this with secure phone/email authentication."
- **Portal feel:** distinct dark customer UI with Home/Membership/Classes/Training/Workouts/Progress/Attendance/Payments nav, membership progress bar, days remaining, balance due, upcoming bookings with statuses, next PT session, trainer card, "Today at the gym".
- **Settings discoverability:** 5 labeled sections (Business Profile, Preferences, Users & Roles, Data Management, About).

---

## 4. Findings (P0–P3)

Full detail (repro steps, expected, actual, evidence, remediation) in `AUDIT_2_FINDINGS.json`.

| ID | Sev | Status | Title | Module |
|---|---|---|---|---|
| **F-A2-001** | **P2** | Confirmed (executed) | Portal login "Back to admin dashboard" loops back to the portal when role=member (after refresh) | Member Portal / AppShell guard |
| F-A2-002 | P3 | Confirmed (executed + code) | `/plans` route unguarded while nav hidden for Trainer/Receptionist | Router / Plans |
| F-A2-003 | P3 | Confirmed (code inspection) | `cancelClass` flips only `booked` → `cancelled`; waitlist rows stay `waitlist` | Classes |
| F-A2-004 | P3 | Confirmed (executed) | Portal refresh returns to member picker, not portal home (`currentMemberId` in-memory) | Member Portal |
| F-A2-005 | P3 | Confirmed (executed + code) | Settings "Time zone" is display-only; date logic uses browser clock | Settings / business.ts |
| F-A2-006 | P3 | Confirmed (executed) | Quota write failure silent to user — "Saved" shown, only console logs the failure | Storage adapter |

**Severity rationale:** no P0 (nothing corrupts data or blocks all demos), no P1 (no financial or business-rule error; no data loss under normal use). F-A2-001 is P2 because it is a functional dead-end on a mislabeled button that a demo viewer can realistically reach — with a working workaround. Everything else is P3 (edge cases, consistency, or observability).

**F-A2-001 — condensed repro:** switch role to Member (or refresh inside the portal) → PortalLogin shown → click "Back to admin dashboard" → `navigate('/overview')` → AdminShell sees `role==='member'` → `<Navigate to="/portal">` → same login screen, role unchanged. **Expected:** admin dashboard. **Actual:** bounce loop. **Evidence:** `audit2/results/audit2_t4.json → perm_portal_login_exit_loop` (FAIL, full trace). **Fix:** clear the member role in `PortalLogin.onExit` exactly as the portal-home exit does (`setRole('owner')` + `setCurrentMemberId(null)`).

---

## 5. Limitations of this audit

- Client-side demo roles were tested as **demo behavior**, never as a security boundary (the app itself states this).
- Single-browser (Chromium) automation; cross-browser rendering was not executed — screenshots and CSS are standard, but Safari/Firefox were not run.
- Subjective aesthetics are grounded in 79 screenshots plus structured checks, not in customer interviews; demo-readiness statements cite observable evidence only.
- F-A2-003 rests on code inspection of the exact cascade line (the executed cancel path had no waitlist row at cancel time).
- Quota and corruption scenarios were injected deliberately; they prove recovery behavior, not their natural frequency.

---

## 6. Ratings (1–10, evidence-based)

| Dimension | Score | Basis |
|---|---|---|
| **Functional quality** | **9** | 122/123 executed checks pass; every scripted workflow completes; 1 UX defect (P2) + 5 P3 observations |
| **Financial correctness** | **9** | Allocation invariants across 133 invoices, exact recomputations of every money figure, blocked over-pay, reversal/edit/persistence all verified; nothing short of production payment infrastructure (gateway, concurrency) |
| **Business logic** | **9** | Lifecycle chains, freeze/expiry boundaries, attendance rules, capacity/waitlist/promotion, week boundaries all enforced exactly as specified; minor waitlist-cancel cascade gap (F-A2-003) |
| **Permission behavior** | **8** | Full 5-role matrix enforced consistently on nav, routes, CRUD and settings; weakened by F-A2-001 (portal exit), F-A2-002 (plans route), and the inherent client-side nature of demo roles |
| **Visual quality** | **9** | 70/70 module-viewport screenshots free of overflow; consistent design system; KPI footnotes, clear hierarchy; screenshot review confirms polish |
| **Mobile usability** | **9** | 390/430 clean, 49 px touch targets, working drawer + bottom nav, modals fit, forms validate; small screens only spot-checked for interaction depth beyond navigation/forms |
| **Demo experience** | **9** | First-run dashboard legible, discoverable nav, end-to-end workflow works unaided, believable seed, transparent demo labeling, attractive portal; minor portal refresh friction (F-A2-004) |
| **Architecture** | **8** | Clear separation (pure `business.ts` rules, swappable storage adapter, declarative permission matrix, single store), strong test surface (unit + e2e); held back by localStorage-only persistence and sync-write design |
| **Production readiness** | **6** | As a **demo product** it is ready; as production software it deliberately lacks server auth/authz, cloud persistence, real login, gateway payments, timezone-aware dates and operational hardening (see production requirements in the findings JSON) |

---

## 7. Answers to the assessment questions

**1. Is the product ready to demonstrate to gym owners?**
**Yes.** 122/123 checks pass, financial figures are provably consistent, every core workflow runs end-to-end, the UI is clean at all five viewports, and demo limitations are transparently labeled. Recommendation: apply the small F-A2-001 fix before demos (or instruct presenters to exit the portal via the member home "Exit" button).

**2. Which defects must be fixed before demos?**
- **F-A2-001 (P2)** — portal login "Back to admin dashboard" loop. Small, localized fix; it is the only must-fix.
- No other finding blocks a demo; F-A2-002…006 can ship in a later pass.

**3. Which improvements can wait?**
F-A2-002 (align `/plans` route with nav), F-A2-003 (cancel waitlist rows with the class), F-A2-004 (persist portal member across refresh), F-A2-005 (wire or relabel time zone), F-A2-006 (surface quota write failures), plus cosmetic polish discovered in screenshot review.

**4. What remains necessary before real production deployment?**
Server-side authentication and authorization (demo roles are client-side and labeled as such); a cloud database with real concurrency, backups and monitoring (the storage adapter is already isolated for swap-in); real member login for the portal; payment gateway + invoicing compliance; timezone-aware business dates; error surfaces for persistence failures; data-protection compliance for member personal data; load/ops hardening and cross-browser test coverage.

**5. Is it suitable for a $500 one-time customized product demonstration?**
**Yes.** The evidence supports selling it as a polished, financially sound, vertically complete gym-management product: 14 modules, verified money handling, believable demo data, responsive design, and honest demo-mode labeling. Customization (gym name/branding, currency, plans, invoice prefix, portal toggle) is exposed through Settings without code changes. Budget the F-A2-001 fix into the delivery, and keep the production-gap list explicit so the buyer understands what the $500 tier does and does not include.

---

## 8. Deliverables

| File | Contents |
|---|---|
| `INDEPENDENT_QA_AUDIT_2.md` | This report |
| `AUDIT_2_FINDINGS.json` | 6 findings with P-severity, repro, expected, actual, evidence, remediation + verified-no-finding list + production requirements |
| `AUDIT_2_TEST_EVIDENCE.md` | All 123 executed checks with evidence strings, screenshot inventory, code-inspection notes |
| `.screenshots/audit2/` (79 PNGs) | 14 modules × 5 viewports + mobile interaction states + walkthrough evidence |
| `audit2/results/*.json` | Raw machine-readable results of the 8 suites |
| `audit2/*.py` | The audit harness itself (read-only against the app) |

*End of Independent QA Audit 2.*
