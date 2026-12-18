# Fix Cycle 2 Report — Demo Data Realism, Business Logic Consistency & Presentation Quality

**Project:** TW Fitness Management (gym & fitness SaaS dashboard)
**Executed:** 2026-12-13 (environment clock, UTC; user-local date 2026-12-12, Asia/Karachi)
**Scope:** Focused improvement cycle on the existing application — no rebuild, no module removal, design system preserved, dataset remains fictional and deterministic (seed `20261212`, mulberry32), $500 positioning unchanged.
**Verdict: PASS**

---

## 1. Findings addressed (from the FC2 QA investigation)

| # | Finding (before) | Result (after, measured) |
|---|---|---|
| 1 | 90-day margin **−391%**; expenses **4.9×** revenue | Reports default range (Sep 1 → Dec 13, 2026): revenue **₨720,887**, expenses **₨644,500**, **net +₨76,387, margin 11 %**. Rolling 90-day: revenue ₨704,516 / expenses ₨498,500 → **margin +29 %, expenses = 0.71× revenue**. |
| 2 | **16 / 28** equipment assets overdue | **6 overdue, 7 due soon, 6 serviced within 30 days, 15 not yet due** (28 assets, 59 maintenance records; every asset has ≥1 record, ≥5 assets keep multi-record history). Genuine alerts preserved: 6 "overdue since …" rows visible on *Maintenance log*, 6 past-due date badges in the inventory table. |
| 3 | **Zero** renewals tracked | **60 subscriptions** carry `renewedFromId` (chains of depth ≥3 exist); Plans KPI *Renewals tracked* = 60; member profile shows *Renewed from a previous membership* + full multi-period timeline; **63 renewal invoices** with `amountPaid ≤ total`. |
| 4 | Inconsistent "this week" definitions (Trainers rolling vs Classes/PT Monday-start) | One shared definition `weekStartOf` / `weekEndOf` / `inWeek` (Monday-start, ISO-8601) in `src/lib/business.ts`, used by Trainers, Classes and PT. Browser-verified: Trainers KPI = Classes header = **37** classes, PT = **22** sessions, all over Mon 2026-12-07 → Sun 2026-12-13. Sunday/Monday boundary unit-tested. |
| 5 | Mobile density (banner 68 px, topbar crowded, title spacing) | At 390 px: banner **42 px** (long copy + separator hidden, DEMO label + Reset kept), quick-actions hidden, global search icon retained, page-header tightened, `.station-search` icon pinned to the input at all widths. **No page-level horizontal overflow at 390 / 430 / 768 / 1440**; payment modal **370 × 743 at (10, 25)** fits 390 × 844; charts/tables verified readable (table scrolls inside its own wrapper only). |

---

## 2. What changed (source)

**Phase 2 — believable finances (`src/data/seed.ts`)**
- `makeExpenses` rewritten: fixed monthly contracts (Rent ₨55,000 day 1, Salaries ₨68,000 day 2, Utilities electricity day 6 / internet day 8 with real vendors), 40 % chance of trainer commission (₨7,000–18,000), plus 2–4 varied extras/month across Maintenance / Marketing / Supplies / Equipment / Other with weighted amounts (rounded to ₨100, future dates skipped). Monthly totals land in ₨139,800–205,900 — never a flat figure, never 4.9× revenue.
- New `buildExtraIncome`: PT-session income, registration fees, retail sales, day passes and PT packages as **real payment records** (`invoiceId: null`, future/ancient dates guarded) → revenue reflects counter activity, not just memberships. **Collected-payments-only** revenue unchanged: `revenueInRange` sums `paid` payments only.
- KPIs remain record-derived: no hardcoded totals anywhere (audit_calcs re-derived every displayed figure from storage).

**Phase 3 — historical renewals (`src/data/seed.ts`)**
- Subscription chains (1–3 periods per member, backdated starts) now stamp `renewedFromId` on each successor — pure assignment, **consumes no RNG** (invoice/member streams unchanged). Billing history: each period is invoiced and paid/partial/unpaid exactly as generated; Plans KPI and member-profile lineage render from these records.

**Phase 4 — date-driven maintenance (`src/data/seed.ts`)**
- `makeEquipment`: per-category service cadence (Cardio 60–75 d, Strength 90–120 d, Free Weights 150–210 d, Functional 120–180 d, Flexibility 180–240 d, Other 120–180 d) and a 4-bucket lifecycle (≈17 % overdue, ≈35 % due soon, ≈30 % recently serviced, rest mid-cycle), purchase-date clamping, one record at `lastMaintenance` + 0–2 older records (≥ purchase date). Equipment page badges and *Upcoming & overdue* section were already date-driven — no UI suppression added.

**Phase 5 — one calendar week (`src/lib/business.ts`, `Classes.tsx`, `PT.tsx`, `Trainers.tsx`)**
- `weekStartOf` (Monday), `weekEndOf` (Sunday), `inWeek` added; all three pages derive their "this week" windows from them; Trainers foot now reads *Mon–Sun calendar week*. "Upcoming" metrics (next 7 days) intentionally remain rolling — they are labelled upcoming, not "week".

**Phase 6 — mobile presentation (`src/layout/AppShell.tsx`, `src/styles/layout.css`)**
- Banner copy wrapped in `.banner-copy`; quick-actions wrapper marked `.hide-sm`; ≤720 px block hides copy/separator and quick-actions, tightens `.page-header`; `.station-search > svg` absolutely positioned (icon no longer jumps above the input at any width).

---

## 3. Test-conflict accommodations (standing rule: minimal, non-weakening)

1. **FC1 exact-invoice pins broke on day rollover — root cause independent of FC2 edits.** The seed is date-relative (`todayISO()`); class/trainer weekday filtering shifts the payment RNG stream each new day. E.g. TW-INV-1005 was 16,000/8,000 on 2026-12-12 and 14,400/7,200 on 2026-12-13 with no code change between. *Accommodation:* fixtures in `paymentAllocation.test.ts` and `fix_cycle1_e2e.py` now resolve **by shape** (partial invoice with balance > ₨4,000 allocated by a `partial` payment; clean unpaid invoices of any total; payment amounts derived from the fixture). **Assertions keep the exact arithmetic** (prior + 4,000 → partial, balance − 4,000; overpay = remaining + 1 blocked with state unchanged; Σ received == `amountPaid` per invoice …). Two check names generalized (`p0_fixture_partial_invoice`, `p0_partial_4000_reduces_outstanding`); the suite remains exactly **61 checks**.
2. **`audit_calcs.py` expected windows assumed the old rolling definitions** (workload today−6..today+7; Trainers KPI today−6..today) and even carried a note tolerating the Trainers/Classes mismatch. *Accommodation:* expected values now use the **shared Mon–Sun week** (`week_start_iso`); comparison stays strict equality; the "upcoming PT" check keeps its next-7-days window (it measures *upcoming*, not *week*). Assertion strength unchanged — the audit now proves consistency instead of documenting divergence.

No test assertions were deleted or weakened; no production-auth/cloud work; no unrelated modules; overdue maintenance not hidden; dashboard totals not hardcoded.

---

## 4. New tests added (FC2)

- **`src/lib/seedRealism.test.ts` — 14 unit tests:** expense category coverage + monthly band ₨100k–300k; 90-day collected-vs-expense reconciliation (positive margin, ratio 0.5–1.3); revenue == Σ paid payments with paid/partial/unpaid invoice mixture; outstanding ↔ invoice reconciliation; monthly revenue variation (max > 1.15 × min); renewal chains resolve backwards with depth ≥3 and invoice history; all 28 assets have in-lifetime maintenance records with preserved history; equipment mixture (≥3 in each bucket) and genuine ≥3-day overdue alerts; `weekStartOf` cross-checked against independent Date-math over 12 anchors; `weekEndOf` + 7-day window; **Sunday/Monday boundary** (Sunday and the next Monday are in different weeks; both boundary days included/excluded correctly).
- **`scripts/fix_cycle2_e2e.py` — 20 browser checks** (dynamic, date-robust).

---

## 5. Executed results (all runs actually executed)

| Gate | Result |
|---|---|
| Unit tests (`npx vitest run`) | **68 / 68 passed** (35 business + 19 payment-allocation + 14 new seed-realism; the original 54 preserved) |
| TypeScript (`npx tsc --noEmit`) | **0 errors** |
| Production build (`npm run build`) | **exit 0** (index.js 1,048 kB / gzip 290 kB, css 51 kB) |
| FC1 browser regression (`fix_cycle1_e2e.py`) | **61 / 61 checks passed**, 0 console errors |
| FC2 browser regression (`fix_cycle2_e2e.py`) | **20 / 20 checks passed**, 0 console errors |
| Smoke test (`smoke_test.py`) | **EXIT 0**, 0 console errors |
| Workflow test (`workflows_test.py`) | **EXIT 0** — includes `demo_reset: OK`, `demo_reset_cleans_custom_data: OK` |
| Calculation audit (`audit_calcs.py`) | **FAILURES: none** (23 checks — members, payments, overdue, expenses, attendance, workload, week KPIs, reports revenue 720887 = UI, margin 11 % = UI, member outstanding) |
| Permission audit (`audit_permissions.py`) | **EXIT 0, no FAIL lines**; deep-link/refresh probes pass (`member_portal_ok=false` is the pre-existing informational login-screen text probe, not an assertion) |
| Scenario audit (`audit_scenarios.py`) | **FAILURES: none** (S1–S14: partial payment, multi-open-invoices, unpaid-invoice exclusion from revenue — UI ₨243,754 = Σ paid while ₨162,950 open stays out, PT overlap, waitlist fill/promotion, delete-member financials kept, backup lifecycle, mid-operation refresh) |
| Responsive inspection | 9 screenshots (390/430/768/1440); `scrollWidth == viewport` on every shot; banner 42 px; modal fits; mobile overview visually verified |

### FC2 e2e highlights (evidence strings)
- `week_*`: Trainers 37 = Classes 37 = db 37 (Mon 2026-12-07 → Sun 2026-12-13), foot "Mon–Sun calendar week"; PT 22 = db 22.
- `renewals_*`: Plans KPI 60 = db 60; member mem_001 lineage labels 2, timeline items 3; 63 renewal invoices all within total.
- `equipment_*`: inventory past-due badges 6 = db 6; Maintenance-log reminders 13 = 6 overdue + 7 due soon.
- `reports_*`: Net result ₨76,387 ("profitable"), Margin 11 %.
- `demo_reset_restores_exact_deterministic_seed`: mutation applied → reset → reload → **deep-equal to the pristine seed** (wall-clock fields `seededAt`, `staff.lastLoginAt`, notification `createdAt`/ids normalized — notification *content* compared exactly; derived expiry/overdue alerts regenerate identically).
- `mobile_*` / `tablet_*`: no overflow, banner compact, topbar density correct, modal fits; `console_errors_zero` = 0 on desktop + mobile + tablet contexts.

### Monthly books (seed, collected payments vs expenses)

| Month | Collected | Expenses | Net |
|---|---:|---:|---:|
| 2026-06 | 72,940 | 161,200 | −88,260 |
| 2026-07 | 224,165 | 188,000 | +36,165 |
| 2026-08 | 157,153 | 162,500 | −5,347 |
| 2026-09 | 74,703 | 162,100 | −87,397 |
| 2026-10 | 168,748 | 175,100 | −6,352 |
| 2026-11 | 233,682 | 167,500 | +66,182 |
| 2026-12 (partial) | 243,754 | 139,800 | +103,954 |

Plausible variation with a soft September and a profitable finish; outstanding ₨162,950 across 17 open invoices (11 issued, 6 partial; payments 248 paid / 6 partial / 3 pending).

---

## 6. Evidence & artifacts

- Unit: `src/lib/seedRealism.test.ts` (new), `src/lib/paymentAllocation.test.ts` (fixtures generalized), `src/lib/business.test.ts` (untouched 35).
- Browser: `scripts/fix_cycle2_e2e.py` + `scripts/fix_cycle2_e2e_result.json` (20/20); `scripts/fix_cycle1_e2e.py` + result (61/61).
- Screenshots: `.screenshots/fixc2-*.png` (9 files — overview/payments/equipment/members/classes/trainers/reports/attendance across 390, 430, 768, 1440).
- Audit updates: `scripts/audit_calcs.py` (shared-week expected values).

## 7. Limitations / notes

- The seed is intentionally **date-relative**: exact record pins (invoice numbers/amounts) change at day rollover by design; all regression fixtures are therefore shape-based and re-verified each run. Same-day demo reset is byte-identical (modulo documented wall-clock stamps).
- "Upcoming" widgets (next 7 days) remain rolling windows by label and intent; only "this week" figures were unified.
- The workspace image viewer intermittently returned cached pictures during visual inspection; screenshots were verified programmatically (dimensions, `scrollWidth`, DOM assertions) and the mobile overview was confirmed visually.

---

**Verdict: PASS** — all FC2 phases implemented; every listed gate executed and green (68/68 unit, tsc 0, build 0, FC1 61/61, FC2 20/20, smoke 0, workflows 0, calcs/permissions/scenarios green, responsive inspection clean); report, updated tests and Vercel-ready ZIP delivered.
