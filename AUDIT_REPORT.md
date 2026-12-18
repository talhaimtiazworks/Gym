# TW FITNESS MANAGEMENT — INDEPENDENT QA AUDIT REPORT

**Audit date:** 2026-12-12 · **Auditor:** independent QA pass (automated Playwright suites + manual browser review + source inspection)
**Scope:** all 14 modules + member portal · no application code was changed during this audit
**Evidence artifacts:** `scripts/audit_scenarios.py` → `audit_scenarios_result.json` · `scripts/audit_permissions.py` → `audit_permissions_result.json` · `scripts/audit_calcs.py` → `audit_calcs_result.json` · 16 screenshots in `.screenshots/audit-*.png`

---

## 0. Summary of results

| Audit area | Result |
|---|---|
| Business scenarios (14 required) | **13 PASS / 1 FAIL (P0)** |
| Role permission matrix (5 roles × 15 routes + write probes) | Matrix correct **except** 1 unenforced capability (P1) + refresh bypass (P1) |
| Persistence (refresh, succession, export/import, invalid import ×4, reset) | **6/6 PASS** (quota risk noted) |
| Calculation audit (24 independent recomputations vs UI) | **24/24 PASS** |
| Visual review (desktop + 390 px, 20+ states) | No P0–P2 visual defects; 5 P3 notes |
| Console errors during all audit runs | **0** |

**Headline:** the build's own test claims (35/35 unit, 14/14 routes, 13/13 smoke, 22/22 workflows) are honest — they all actually pass — but they **do not prove production readiness**: the suite has a coverage gap that hides one P0 financial defect and two P1 permission gaps.

---

## 1. VERIFIED DEFECTS

### P0 — Critical

#### P0-1 · Recorded payments never reduce invoice balances (financial data corruption)
- **Module:** Payments (PaymentForm) → affects Payments KPIs, Outstanding, Overdue, member Outstanding balance, Reports.
- **Issue:** `src/components/PaymentForm.tsx` new-payment path resolves the invoice **outside** `mutate()`:
  `const inv = invoiceId ? db.invoices.find(...)` then mutates `inv` inside `mutate((d) => …)`.
  `store.mutate()` deep-clones state (`JSON.parse(JSON.stringify(prev))`, `src/store/store.tsx:102`), so `inv` is a **detached object** — `inv.amountPaid = …` is silently discarded while the payment row (with `invoiceId`) is persisted.
- **Reproduction (automated, `audit_scenarios.py` S6):**
  1. Seed DB → invoice `TW-INV-1005` total ₨16,000, `amountPaid` 8,000 (balance 8,000).
  2. Payments → Record Payment → member Talia Hashmi → apply to `TW-INV-1005` → amount **4,000** → status Paid → submit.
  3. Toast: "Payment recorded ₨4,000 · Talia Hashmi"; new payment exists with `invoiceId = inv_02574`.
- **Expected:** `inv.amountPaid = 12,000`, balance → 4,000, status `partial`.
- **Actual:** `amountPaid` stays 8,000, balance stays 8,000 — **forever** (persists across reload). Outstanding KPI stays inflated by the paid amount; invoice can never reach `paid` via this path.
- **Scope confirmation:** Renewal collection works (allocates against `d` inside `mutate`); **payment edit** path works (recalculates from `d`). Only the **new-payment** allocation is broken. The seed data itself is unaffected, which is why all headline KPI checks pass on a fresh DB.
- **Why tests missed it:** smoke/workflow tests assert the toast/row presence, never the resulting `invoiceBalance`. Unit tests cover `invoiceBalance()` as a pure function, not the write path.
- **Recommended fix:** resolve the invoice inside the mutate callback (`const inv = invoiceId ? d.invoices.find(…) : null`) exactly as the edit path does; add a regression test asserting `amountPaid` increases after a recorded payment.

### P1 — High

#### P1-1 · Role permissions are defeated by any full page load (refresh / deep link)
- **Module:** Shell & auth (`StoreProvider` role state, `Require` gate).
- **Issue:** role lives only in React `useState` (`store.tsx:71`, default `'owner'`). Any reload resets the role to **Owner**, so a Receptionist/Trainer who refreshes — or opens a bookmarked `/expenses`, `/reports`, `/payments` URL — silently gets full Owner access.
- **Evidence (`audit_permissions_result.json`):**
  - SPA session: Receptionist denied `/expenses`, `/reports`; Trainer denied `/payments`, `/expenses`, `/reports` ✔
  - Same session after `F5`: `deep_link_refresh_bypass = { spa_denied_before_reload: true, denied_after_reload: false, role_after_reload: "Owner DEMO" }`
  - `role_after_refresh` = "Owner DEMO" for manager/receptionist/trainer on every run.
- **Expected (per the brief):** roles cannot perform unauthorized actions *through direct routes*.
- **Actual:** direct route after reload = full access.
- **Recommended fix (demo scope):** persist role (sessionStorage) and re-apply on boot; keep the "demo, not security" disclaimer. Production: server-side session + authorization on every request.

#### P1-2 · `settings:write` capability exists but is never enforced
- **Module:** Settings.
- **Issue:** `/settings` route has **no** `Require` (App.tsx), the Settings page only gates the danger zone (`can('settings:danger')`), and the Settings nav item has no `perm`. A **Trainer** (capability list has no `settings:write`) can open Settings and save Business Profile / Preferences.
- **Evidence:** probe `trainer_settings_write`: opened `/settings` as Trainer (not denied), set Gym name → **"TRAINER EDIT PROBE"** persisted to `db.settings.gymName` (`settings_write_enforced: false`).
- **Expected:** Trainer/Receptionist cannot modify settings (`settings:write` held only by Owner/Manager).
- **Actual:** any admin role can edit and save all settings except Reset.
- **Recommended fix:** `<Require perm="settings:write">` around the route (and/or gate Save buttons + nav item `perm: 'settings:write'`), keeping `settings:danger` for reset.

### P2 — Medium (architectural / reliability — separated from UI defects)

#### P2-1 · Authorization is client-side only; no server, no authentication
All permission logic (`src/auth/permissions.ts`, `Require`, `can()` gates) executes in the browser. The role pill, capability matrix, and route gates shape the demo experience only: anyone with DevTools can (a) switch role in memory, (b) edit `localStorage['twfm.db']` directly and inject arbitrary records, (c) call restore with crafted JSON. Source comments state this honestly ("not a security boundary"), and the UI disclaimers say so too — but **no demo-mode control provides production security**. Missing: authentication, server-side authorization, server-side validation, auditability of who did what (activity log is client-generated), and multi-tenant isolation (single `settings.gymName` per install — two gyms on one deployment would share everything).

#### P2-2 · Member Portal has no authentication
`/portal` is a demo member picker: anyone can open any member's profile, payment history, emergency contact and workout plan. Acceptable only while labeled demo; production requires OTP/email auth + server-side ownership checks (currently zero — portal reads the same shared localStorage).

#### P2-3 · Persistence is a single ~694 KB localStorage blob with silent write failure
- Current DB: **710,876 bytes (694 KB)**; typical quota ~5 MB → ~7× headroom, but payments/attendance grow unbounded.
- `localAdapter.write()` catches quota errors and only `console.error`s — **no user-visible warning**, so edits can be accepted in-session and vanish after reload (audit probe: writes persist at current size; failure path exists only in code review).
- Single key (`twfm.db`) = full rewrite per mutation (JSON clone + stringify on every `mutate`) — performance degrades as data grows; no IndexedDB/chunking fallback.
- Browser restart not tested (not practical in this sandbox); refresh + multi-write + export/import round-trips covered instead.

#### P2-4 · Backup import validates shape, not content
`validateBackup()` correctly rejects: non-JSON, missing version, future version (999), missing collections, orphan subscriptions/attendance — **all four invalid-import probes rejected with clear messages and zero data change** (S13). However, well-formed but semantically corrupt data (negative amounts, NaN dates, payments referencing ghost members — allowed by design for deleted members) is accepted verbatim and will surface as broken UI later. Production needs schema validation (e.g. zod) + server-side backups.

### P3 — Low (polish / demo-data realism / consistency)

| # | Finding | Evidence / location |
|---|---|---|
| P3-1 | **Seed realism:** 90-day profitability = revenue ₨467,350 vs expenses ₨2,296,900 → **margin −391%**; Expenses "This month" (₨506,300) is 10× Overview monthly revenue (₨50,500). Calculations are correct; the story it tells is not. | `audit_calcs` reports_profit_margin_pct |
| P3-2 | **Equipment:** 16 of 28 assets have next-service dates months in the past → permanent amber "16 maintenance reminder(s) … overdue since 2026-09-18" banner on load. | `.screenshots/audit-equipment.png` |
| P3-3 | **Plans:** "Renewals tracked 0" forever on a fresh seed (only user renewals set `renewedFromId`), next to the claim "Historical purchases preserved". | `.screenshots/audit-plans.png` |
| P3-4 | **Two different "classes this week" windows:** Trainers KPI uses `today−6..today`, Classes page uses Mon..Sun. Both computed 37 this week (coincidence); they can diverge by day of week. | `Trainers.tsx:33` vs `Classes.tsx:47` |
| P3-5 | **Mobile:** demo banner occupies ~3 lines/120 px at 390 px; topbar packs 6 controls; members table relies on horizontal scroll (works, but EXPIRY column is cut on first paint). | `.screenshots/audit-mobile-*.png` |
| P3-6 | **Role pill resets silently to Owner on reload** (root cause of P1-1) — confusing for demo presenters even when understood as a limitation. | `audit_permissions_result.json` |

---

## 2. WHAT PASSED — with evidence

### 2.1 Realistic gym business scenarios (13/14)

| Scenario | Result | Evidence |
|---|---|---|
| Member expires **today** → check-in | **PASS** — allowed ("Welcome aboard! … 03:47 PM") | S1 |
| Member expired **yesterday** → check-in | **PASS** — blocked: "Membership expired on 2026-12-11. Renew to allow check-in." | S2 |
| **Frozen** member check-in | **PASS** — blocked: "Membership is frozen. Unfreeze before check-in." | S3 |
| **Renew before expiry** | **PASS** — start = old end + 1 day (2026-12-31), old sub → `expired`, preserved, `renewedFromId` set, invoice + payment created, subs 128→129 | S4 |
| **Renew after expiry** | **PASS** — start = today, member → active, future expiry | S5 |
| **Partial payment** | **FAIL → P0-1** (payment recorded, balance unchanged) | S6 |
| **Multiple outstanding invoices** | **PASS** — member with 2 open invoices; profile Outstanding = Σ balances (₨56,000) matches UI exactly | S7 + calcs |
| **Unpaid invoice not in revenue** | **PASS** — Collected = Σ paid payments only (50,500 = 50,500); ₨218,600 open balances excluded | S8 |
| **Trainer overlap** | **PASS** — overlapping PT booking rejected: "Scheduling conflict — Trainer already booked 6:30 PM–7:15 PM with Iqra Farooq"; 0 records created | S9 |
| **Fully booked class → waitlist** | **PASS** — booking stored `status: waitlist`, warning toast | S10 |
| **Cancelled booking → waitlist promotion** | **PASS** — removing a confirmed booking auto-promoted the waitlisted member to `booked` | S11 |
| **Delete member with financials** | **PASS** — member gone; 3 payments + 3 invoices retained; Payments page renders | S12 |
| **Corrupted backup** | **PASS** — invalid JSON / version 999 / missing collection / orphan subscription all rejected with specific messages, DB byte-identical after each; valid export restores fully (marker member removed, count restored) | S13 |
| **Refresh during unfinished op** | **PASS** — draft form discarded, no partial record, app reloads cleanly | S14 |
| *(extra)* Duplicate check-in | **PASS** — "Member already has an open visit. Check them out first." | manual probe |
| *(extra)* Seed schedule integrity | **PASS** — 0 PT overlaps, 0 trainer-class overlaps in generated data | DB scan |

### 2.2 Role permission audit (5 roles)

- **Owner:** all 15 routes accessible; 14 nav items. ✔
- **Manager:** all routes accessible (correct — lacks only `settings:danger`); 14 nav items. ✔
- **Receptionist:** `/expenses`, `/reports` → "Access restricted for the Receptionist role"; nav hides Expenses/Reports; payments allowed (by design); **Create Plan / Add Equipment / Add Trainer buttons absent**; check-in works. ✔ except P1-2 (settings editable).
- **Trainer:** `/payments`, `/expenses`, `/reports` denied; nav hides Payments; **Add Member / Edit / Delete / Renew buttons all absent** on members; Create Class present (`classes:write` ✔). ✔ except P1-2.
- **Member:** all 14 admin routes redirect to `/portal`; portal accessible. ✔
- Write-gate probes: 11/12 correct (the settings one failed → P1-2).
- Limitations of the demo role system: role not persisted (P1-1), no server enforcement (P2-1), anyone can become Owner via the pill (by design, labeled).

### 2.3 Persistence

- Create → refresh → present (69→69) ✔
- 3 successive expense writes → all persisted (64→67→67 after reload) ✔
- Export (1,025,057 bytes) → valid restore replaces DB exactly ✔
- 4 invalid imports rejected, no data change ✔
- Demo reset → pristine seed (68 members, custom records gone) ✔
- Cross-module consistency spot-checks: member outstanding = Σ invoice balances; seat pills = booking counts; profile visits = attendance records ✔

### 2.4 Calculations — 24/24 independent recomputations matched the UI

Total members 68 · Active 49 · Expiring 8 · Today's attendance 28 · Monthly revenue ₨50,500 · Outstanding ₨218,600 · Retention **80.9%** (cohort 47 → retained 38) · Collected/Outstanding/Overdue count 16/Overdue risk ₨218,600 · Expenses this month ₨506,300 · In-gym-now 13 · Trainer workload ×8 (e.g. Zara 9%, Ayesha 12%) · PT upcoming 20 · Classes this week 37 · Seat pills 10/10 rows · Reports: visits 1,086 · revenue in range ₨467,350 · margin −391% · member outstanding ₨56,000.

### 2.5 Visual / UX review (desktop 1440 px + mobile 390 px)

Reviewed: Overview, Members, Member profile, Plans, Attendance (station + analytics), Trainers, Classes (calendar + list), Workouts, PT, Payments, Expenses, Reports, Equipment, Settings, Portal login, Portal home, Command palette, Role dropdown, Permission-denied page, Add/confirm modals (via interaction), mobile views of Overview/Members/Attendance/Classes/Settings.

- **Consistency:** single type scale, spacing rhythm, badge/colour language and card anatomy across all modules; currency ₨ uniform after earlier axis fixes.
- **Tables:** headers, zebra/hover, status pills, row actions aligned; no overflow at 1440 px; horizontal scroll acceptable at 390 px.
- **Charts:** axes formatted (₨50.0K), donut legends contained (earlier overflow fixed), tooltips consistent.
- **Modals/dropdowns:** focusable, ESC/backdrop close, confirm dialogs used for destructive actions; role dropdown shows capability descriptions + disclaimer.
- **Responsive:** grids collapse to 1 column, bottom nav appears, no content overlap found; only P3-5 banner/topbar density notes.
- **Animation:** page-enter stagger, hover lifts, toast stacking, reduced-motion support — coherent, no jank observed in captures.
- **0 console errors/warnings** in all audit browser runs (after earlier uncontrolled-input fixes).

---

## 3. ARCHITECTURAL RECOMMENDATIONS (not defects of the demo as shipped)

1. **Before any production claim:** server API + DB, real authN/authZ mirroring `permissions.ts`, server-side validation, encrypted backups, tenant isolation. The current localStorage adapter should be kept only as an explicit "offline demo mode".
2. **Fix P0-1 first**, then add a regression suite that asserts *post-conditions in the DB* (invoice balances, KPI deltas), not toasts — this class of bug is invisible to text-based assertions.
3. Persist demo role (sessionStorage) so permission previews survive navigation/refresh (closes P1-1 within demo scope).
4. Enforce `settings:write` at the route (closes P1-2).
5. Surface storage write failures to the user; consider IndexedDB + per-collection writes before the dataset outgrows ~5 MB.
6. Schema-validate backups (zod/yup) beyond array-presence checks.
7. Rebalance seed expenses vs revenue (P3-1) so profitability screens tell a credible story; refresh equipment service dates and seed a few `renewedFromId` chains (P3-2/3).
8. Unify the two "classes this week" window definitions (P3-4).

---

## 4. HONEST VERDICT

| Dimension | Rating | Basis |
|---|---|---|
| **Demo quality** | **8.5 / 10** | Polished, deterministic, disclaimers honest; held back by unrealistic financial seed (P3-1) and stale maintenance banners. |
| **Functional quality** | **7 / 10** | 13/14 business scenarios pass; one P0 in the core money flow (payment→invoice allocation) plus P1 permission gaps. |
| **UX quality** | **8.5 / 10** | Consistent design system, clear empty/error states, working responsive layouts, zero console errors; minor mobile density notes. |
| **Architecture quality** | **6 / 10** | Clean layering (pure business rules, capability matrix, versioned storage, validated backups) undermined by the stale-reference `mutate` pattern that caused P0-1, client-only auth, and monolithic storage. |
| **Production readiness** | **NOT READY** | Requires: P0-1 fix + regression test; P1-1/P1-2 fixes; entire P2 list (server auth, validation, storage, tenancy). The demo-role system must never be presented as a security control. |

**Bottom line:** the reported test numbers are real and the product is a strong, visually coherent demo — but the audit found **1 critical financial defect that the existing suite cannot see**, **2 permission gaps**, and the expected client-side-only security posture. Fix P0-1 and P1-1/P1-2, extend tests to assert data post-conditions, and treat the P2 list as the roadmap to production.

*All findings above were reproduced in this session; raw evidence lives in `scripts/audit_*_result.json` and `.screenshots/audit-*.png`. No application code was modified during the audit.*
