# FIX CYCLE 1 — REPORT

**Date:** 2026-12-12 · **Scope:** three confirmed defects from QA Audit 1 (P0 + two P1s) — nothing else was rebuilt, redesigned, or removed.
**Verdict: PASS** (all three acceptance criteria proven with state-change tests; full regression green).

---

## 1. Root causes

### P0 — New payment did not reduce the invoice balance
`PaymentForm.tsx` resolved the target invoice **outside** `store.mutate()` (from the render snapshot), then the mutate callback added the payment row but applied the allocation logic to that snapshot object. `store.mutate` works on a **deep clone** (`JSON.parse(JSON.stringify(prev))`), so every allocation written to the snapshot object was **discarded** while the payment row — created inside the clone — persisted. Result: payments recorded with a valid `invoiceId`, but `invoice.amountPaid` never moved (audit S6: TW-INV-1005 balance 8000 → 8000 after a ₨4,000 payment).

A second, latent defect was found in the **edit path**: its recalculation counted only `status === 'paid'` payments, but the seed allocates four invoices (TW-INV-1005/1045/1052/1098) via payments with status **`'partial'`** — editing any of those would have zeroed their allocation.

### P1 — Demo role silently reset to Owner on refresh
The role lived only in `useState('owner')`. Any full page load (refresh, deep link, direct URL) re-mounted the store and reset the role to Owner — the audit's `deep_link_refresh_bypass` probe showed a Receptionist denied `/expenses`, then **allowed** after reload with pill "Owner".

### P1 — `settings:write` not enforced
The `/settings` route had no `Require` gate, the sidebar Settings item had no `perm`, and the Settings page gated only `settings:danger` (reset). The audit's trainer probe **saved `gymName="TRAINER EDIT PROBE"`** successfully.

### Found while implementing the mandated edit test (pre-existing, in scope)
`Payments.tsx` rendered `<PaymentForm open={formOpen}>` while the row edit button only did `setEditing(p)` — the **edit modal never opened**. No prior test exercised UI payment-edit, so it went unnoticed. The fix-cycle spec requires "editing an existing payment must recalculate the invoice correctly", so this one-line defect was repaired (`open={formOpen || !!editing}`, `onClose` also clears `editing`).

---

## 2. Files modified

| File | Change |
|---|---|
| `src/lib/business.ts` | New pure helpers: `paymentReceived()` (counts `paid` **+** `partial`), `recomputeInvoiceAllocation(d, id)` (clamped, skips `void`, must run inside `mutate`), `exceedsInvoiceAllocation(inv, payments, amount, excludeId?)` |
| `src/components/PaymentForm.tsx` | New-payment path resolves the invoice **inside** `mutate()` and commits payment + allocation as one mutation; edit path replaced its paid-only recalc with the shared helper; validation blocks a received payment beyond the remaining balance (create **and** edit) |
| `src/store/store.tsx` | Role persisted in `sessionStorage` (`twfm.role`) via lazy `useState` initializer (runs before routes render → no hydration flash); `setRole` writes storage; stored values validated against the known role list — invalid/corrupted values are removed and fall back to Owner; still documented as demo-only, not a security boundary |
| `src/App.tsx` | `/settings` route wrapped in `<Require perm="settings:write">` (unauthorized users get the normal PermissionDenied page) |
| `src/layout/AppShell.tsx` | Settings nav item `perm: 'settings:write'` (hidden when unauthorized); account-menu Settings entry gated by `can('settings:write')` (alternate UI path) |
| `src/pages/Settings.tsx` | `saveProfile`/`savePrefs` early-return without `settings:write`; both Save buttons `disabled` without it; `settings:danger` reset gate unchanged |
| `src/pages/Payments.tsx` | Edit modal entry point repaired (see §1) |
| `src/lib/paymentAllocation.test.ts` | **New** — 19 vitest tests |
| `scripts/fix_cycle1_e2e.py` (+ `_result.json`) | **New** — 61-check Playwright suite asserting stored state |
| `scripts/smoke_test.py` | Test-conflict accommodation only — see §6 (no assertion changed) |

**Not changed:** seed dataset, design system, business rules, permission matrix (`src/auth/permissions.ts` untouched), existing tests' assertions, dependencies.

---

## 3. Implementation

**P0.** `recomputeInvoiceAllocation(draft, invoiceId)` derives `amountPaid = min(total, Σ payments with status paid|partial linked to the invoice)` and status `issued/partial/paid`, skipping `void` (write-off) invoices. The new-payment path now looks the invoice up on the **cloned draft inside `mutate()`**, inserts the payment, and calls the helper in the same callback — payment and allocation commit or roll back together. The edit path calls the same helper after applying changes. `exceedsInvoiceAllocation` powers validation: a received payment may not push `Σ others + amount` past the invoice total (edits exclude the row being edited), with the error *"Payment exceeds this invoice's remaining balance — ₨X still due."* Counting `partial` receipts is what keeps the four seed allocations intact (regression-tested as a seed-invariant test).

**P1a.** `readStoredRole()` runs in the `useState` initializer — before any route renders — so refresh/deep-links restore the role with no flash. `setRole` persists every selection; unknown or corrupted values are deleted and fall back to Owner. Member role still redirects to the portal; the demo-not-security disclaimer remains.

**P1b.** Defense in depth: route gate (`Require`), nav item (`perm`), account-menu entry (`can`), and the Save operations themselves (guard + disabled buttons). `settings:danger` (demo reset) untouched; Owner/Manager keep `settings:write` — capability matrix unchanged.

---

## 4. Before → after (evidence)

### P0 — payment balance & status (stored `localStorage` state, not toasts)

| Step (TW-INV-1005, total ₨16,000, ₨8,000 already received → ₨8,000 outstanding) | Before fix | After fix |
|---|---|---|
| Record ₨4,000 paid | payment row only; balance 8000 → **8000** (audit S6 FAIL) | `amountPaid=12000`, `status=partial`, **balance 4000**; KPI Outstanding ₨218,600 → **₨214,600**, Collected ₨50,500 → **₨54,500** |
| Refresh after the payment | n/a | allocation still `12000/partial/4000` after reload |
| Attempt ₨5,000 (over the ₨4,000 remaining) | would corrupt | blocked: *"Payment exceeds this invoice's remaining balance — ₨4,000 still due."*, modal stays open, payments 123 = 123, `amountPaid` unchanged |
| Pay remaining ₨4,000 | — | `amountPaid=16000`, `status=paid`, balance 0; KPI Outstanding **₨210,600**, Collected **₨58,500** |
| Full payment (clean ₨3,500 invoice TW-INV-1079) | — | `3500/3500 paid` |
| Two payments ₨4,000 + ₨5,000 (clean ₨9,000) | — | after 1st: `partial` balance 5000; after 2nd: `9000 paid`, both records linked |
| Payment on already-partial invoice (prior allocation) | risk of reset/double-count | ₨4,000 → `amountPaid 5500…` verified per invoice; prior allocations preserved |
| Edit ₨1,500 → ₨2,500 (+required note) | modal never opened (pre-existing) | `amountPaid=2500 partial`, balance 1000, audit entry written, persists across refresh |
| Reverse (edit status → pending) | — | `amountPaid=0 issued`, balance 3500; payment row **preserved** with `status=pending` |
| Payment with no invoice | — | `invoiceId=null`, serialized `invoices` array byte-identical before/after |
| Reports | — | Outstanding Payments → Total outstanding **₨198,100** = pristine ₨218,600 − ₨20,500 of payments |

Seed-integrity tests: every non-void seed invoice satisfies `amountPaid == Σ(paid+partial linked payments)`, and running the recompute over a pristine seed is a **no-op** (zero drift).

### P1a — five-role persistence (`sessionStorage['twfm.role']` + pill)

For **Owner, Manager, Receptionist, Trainer, Member**: select → navigate allowed pages → **reload** → **deep link (direct URL)** → pill and stored role identical every time (pre-fix: all reset to Owner). Plus:
- Receptionist: `/settings` and `/expenses` direct URLs → "Access restricted"; Settings/Expenses nav absent; account-menu Settings absent.
- Trainer: `/settings` and `/payments` direct URLs → denied; Settings/Payments/Expenses/Reports nav absent.
- Member: `/overview`, `/settings`, `/payments` → all redirect to `/portal`; portal renders member context; portal deep link `?as=` works; refresh keeps `member`.
- Invalid `sessionStorage` values: `'superuser'` and `'{broken-json'` → **Owner**, bad value removed.
- audit_permissions (re-run): `role_after_refresh` = Manager/Receptionist/Trainer (was Owner for all); `deep_link_refresh_bypass.denied_after_reload = true` (was false).

### P1b — settings enforcement

| Actor | Behavior (stored-state evidence) |
|---|---|
| Owner | Saves `tagline="FIX-C1 OWNER PROBE"` → `db.settings.tagline` changes in storage → restored and re-saved |
| Manager | Saves `tagline="FIX-C1 MANAGER PROBE"` → persisted → restored |
| Receptionist | Direct `/settings` → "Access restricted for the Receptionist role"; nav item absent; account-menu entry absent |
| Trainer (the exact audit repro) | Direct `/settings` → denied; `settings` JSON **byte-identical** to baseline; `gymName` still `"TW Fitness Management"` |
| Member | `/settings` → redirected to `/portal` |
| Final | `JSON.stringify(db.settings)` after all attempts **equals** the baseline — zero unauthorized mutation |

---

## 5. Test names & results (all executed this cycle)

| Suite | Result |
|---|---|
| `npm test` — `business.test.ts` (35) + `paymentAllocation.test.ts` (19: partial/full/two-payment/already-partial/pending/no-invoice/clamp/edit/reverse/seed-partial-edit/void/seed-invariants ×4/over-allocation ×5) | **54/54 pass** |
| `npx tsc --noEmit` | **0 errors** |
| `npm run build` | **exit 0** (1,045.59 kB JS / gzip 289.26 kB) |
| `scripts/smoke_test.py` | **EXIT 0** — 14/14 routes, 13/13 workflows, 5/5 responsive, 0 console errors |
| `scripts/workflows_test.py` | **22/22 OK**, 0 console errors |
| `scripts/fix_cycle1_e2e.py` (new) | **61/61 checks PASS**, 0 console errors → `scripts/fix_cycle1_e2e_result.json` |
| `scripts/audit_calcs.py` (re-run) | **FAILURES: none** |
| `scripts/audit_permissions.py` (re-run) | exit 0; settings denied for receptionist/trainer; roles persist; deep-link denial persists |
| `scripts/audit_scenarios.py` (re-run) | **15/15 scenarios PASS — S6 flipped to PASS**: *"invoice TW-INV-1005: balance 8000 → 4000 (paid 4000), inv.status=partial"*; P1–P3 persistence PASS; P4 INFO; **FAILURES: none** |
| Visual inspection (6 new screenshots in `.screenshots/fixc1-*.png`) | over-allocation error in modal; KPIs after partial payment; edit modal; settings as Owner; Trainer denied after refresh with pill intact; Receptionist pill persists on denied page — all correct |

e2e check groups: `p0_*` (14), `p1a_*` (38), `p1b_*` (8), `console_errors_zero` (1).

---

## 6. Test conflict explained (smoke)

Smoke step 12 logs into the Member Portal; step 13 then `page.goto('/overview')` for mobile checks. Pre-fix that only worked because **a reload silently reset the role to Owner — the very P1 defect**. Post-fix the member role correctly persists, so `/overview` redirects to `/portal` (no admin hamburger) and step 13 timed out. **Accommodation (no assertion changed):** after portal login, smoke now exits the portal through the app's own demo-exit control (`button[title='Exit portal (demo)']`, with a sessionStorage fallback) before the mobile section — the exact flow a real user follows. All route, workflow, responsive and console-error assertions are untouched; the suite still runs every check it ran before.

---

## 7. Remaining limitations (honest)

1. **Demo-only role** — `sessionStorage` is convenience, not security; production still requires server-side authn/authz (stated in code comments and PermissionDenied copy). Client-side gates can be bypassed by a determined user; that is unchanged and by design for a demo.
2. **Portal member selection** (`currentMemberId`) was and remains in-memory: after a full refresh the portal shows its login picker (role itself still persists as Member, and `?as=` deep links re-select). Pre-existing, out of Fix Cycle 1 scope.
3. **No payment deletion exists** in the product (by design — audit history); "delete/reverse" per the spec is exercised as **status reversal to pending**, which drops the allocation while preserving the record.
4. Audit-scripts' informational `member_portal_ok=false` is a literal text probe (looks for the string "Member Portal" on the portal login screen); Portal.tsx was not modified and this is not an assertion in any suite.
5. P2–P3 items from the QA audit (seed-reality polish, architectural items) remain untouched per scope.

---

## 8. Deliverables

- Updated source: `/home/user/tw-fitness-management/` (regenerated `dist/` included)
- Updated regression tests: `src/lib/paymentAllocation.test.ts`, `scripts/fix_cycle1_e2e.py` (+ `fix_cycle1_e2e_result.json`), smoke accommodation (§6)
- This report: `/home/user/tw-fitness-management/FIX_CYCLE_1_REPORT.md`
- ZIP: `/home/user/TW-Fitness-Management.zip`
- SHA-256: `/home/user/TW-Fitness-Management.zip.sha256`

## Verdict: **PASS**

- **P0** — a payment now actually reduces the invoice balance and flips its status (state-change tested: partial → remaining → paid, plus KPI/report post-conditions, refresh persistence, over-allocation block, edit/reverse/no-invoice rules). ✔
- **P1a** — refresh never silently resets the role to Owner for any of the five roles (state-change tested incl. invalid stored values). ✔
- **P1b** — no user without `settings:write` can reach or save Settings through any UI path (state-change tested: settings byte-identical after all denied attempts). ✔
