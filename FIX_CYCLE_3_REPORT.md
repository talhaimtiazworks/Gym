# FIX CYCLE 3 REPORT — TW Fitness Management
## Independent QA Audit 2 Remediation (F-A2-001)

| | |
|---|---|
| **Date** | 2026-12-14 (Asia/Karachi) |
| **Scope** | Implement the confirmed P2 defect **F-A2-001 — Member Portal exit loop** only. F-A2-002 through F-A2-006 were NOT implemented. No new features, no design changes, no financial-seed changes, no production architecture work. |
| **Source change set** | Exactly two files: `src/pages/Portal.tsx` (the assigned fix) and `src/data/seed.ts` (one loop-termination guard — see §3, required to execute the mandated regression suite after the date rollover). |
| **Verdict** | **PASS** |

---

## 1. F-A2-001 — implemented fix

### Root cause (confirmed by inspection)
`PortalLogin`'s "Back to admin dashboard" button called `onExit={() => navigate('/overview')}` — it navigated **without changing the persisted demo role**. With `twfm.role='member'` in sessionStorage, `AdminShell` correctly redirected `role === 'member'` back to `/portal`, creating a navigation loop. The portal-home exit (`setRole('owner')` + `setCurrentMemberId(null)` + navigate) worked; the login-screen exit did not.

### Change (`src/pages/Portal.tsx`)
A single shared handler is now defined **before** both portal early-returns and used by every exit path:

```tsx
// F-A2-001: leaving the portal must restore the Owner demo role BEFORE navigating —
// otherwise AdminShell (role === 'member' → /portal) bounces the user back in a loop.
// setRole persists to sessionStorage (ROLE_STORAGE_KEY), so the role survives the
// navigation and any subsequent refresh. Shared by every portal exit path.
const exitToAdmin = () => {
  setCurrentMemberId(null);
  setRole('owner');
  navigate('/overview');
};
```

- `PortalLogin onExit={exitToAdmin}` — login-screen exit now restores Owner **before** navigating (requirement 3–5: existing `setRole` mechanism, existing sessionStorage persistence, navigate last).
- The portal-disabled screen's identical "Back to admin" button now uses the same handler (same root cause, same one-line class of fix).
- The portal-home exit now aliases the same handler (`const exit = exitToAdmin`) — behavior unchanged (it already did exactly this).
- `onPick` (member sign-in), the `?as=` deep-link effect, and **all route guards are untouched** — `AdminShell`'s member redirect and every `<Require>` guard remain exactly as they were (requirement 7).

### Mandatory tests — executed (`scripts/fix_cycle3_e2e.py`) → **9/9 PASS**

| Check | Result | Evidence |
|---|---|---|
| fc3_direct_portal_nav_exit | PASS | Owner → `/portal` login → exit → `/overview`, role=owner |
| **fc3_portal_login_exit_restores_owner** (the F-A2-001 sequence) | PASS | entered portal as member → **refresh** → login shown → click "Back to admin dashboard" → **sessionStorage `twfm.role='owner'`**, pill='Owner', url=`/overview` ("Welcome back"), **bounced back=False** |
| fc3_member_switch_returns_portal | PASS | switching to Member again → `/portal`, role=member |
| fc3_portal_home_exit_regression | PASS | pick member → portal home → Exit → owner + `/overview` |
| fc3_as_deep_link_regression | PASS | `/portal?as=<id>` selects member, strips param, role=member |
| fc3_member_route_guard_intact | PASS | role=member direct `/settings` → redirected to `/portal` (guard NOT weakened) |
| fc3_exit_before_role_loop | PASS | clean Owner end state before role loop |
| **fc3_all_roles_persist_refresh** | PASS | `{Owner: True, Manager: True, Receptionist: True, Trainer: True, Member: True}` — all five roles persist across refresh |
| fc3_console_errors_zero | PASS | 0 console errors |

Audit-2's own permission suite was re-run as the before/after probe: **`perm_portal_login_exit_loop` now PASSES** (`bounced back to portal=False, role after click='owner'`) and the full suite went **16/17 → 17/17** (`audit2/results/audit2_t4.json`).

---

## 2. Regression battery — all executed, no assertions weakened

| Suite | Result |
|---|---|
| Unit tests (`npx vitest run`) | **68/68** (business 35, paymentAllocation 19, seedRealism 14) |
| Fix Cycle 1 E2E (`fix_cycle1_e2e.py`) | **61/61** |
| Fix Cycle 2 E2E (`fix_cycle2_e2e.py`) | **20/20** |
| **Fix Cycle 3 E2E (`fix_cycle3_e2e.py`)** | **9/9** |
| Smoke tests (`smoke_test.py`) | **EXIT 0** (portal-exit accommodation included; console_error_count 0) |
| Workflow tests (`workflows_test.py`) | **EXIT 0** incl. `demo_reset: OK`, `demo_reset_cleans_custom_data: OK` |
| Audit calculations (`audit_calcs.py`) | **FAILURES: none** — independent recomputes matched the live UI (attendance 1,103; in-range revenue ₨712,519; margin 4%; outstanding ₨91,200 for the current date window) |
| Audit permissions (`audit_permissions.py`) | **EXIT 0** |
| Lifecycle & attendance (`audit2/t2_lifecycle_attendance.py`) | **22/22** |
| Permissions + Member Portal (`audit2/t4_permissions.py`) | **17/17** (includes portal login scope, `?as=` deep link, refresh persistence, route guards) |
| TypeScript (`tsc --noEmit`) | **0 errors** |
| Production build (`npm run build`) | **exit 0** (`dist/` rebuilt) |

Total across the battery: **220 enumerated checks passing** (68 + 61 + 20 + 9 + 22 + 17 + 23) with **zero failures**, plus three pass/fail gates — audit-permissions (exit 0, 5-role probe matrix), smoke (exit 0) and workflows (exit 0) — plus `tsc` 0 errors and a clean production build. No test was deleted, skipped, or loosened.

---

## 3. Scope-adjacent blocker: seed generator termination (documented per the test-conflict precedent)

**Conflict discovered while running the mandated regressions:** as of the system date rolling to **2026-12-14**, `buildSeedDatabase()` entered an infinite loop and the app could not seed at all (fresh profile = frozen loading screen; every suite that reseeds hung).

**Root cause (diagnosed with an instrumented throwaway copy of the generator, then removed):**
`makeWorkoutPlans` builds exercise pools by concatenating overlapping muscle-group lists — e.g. `[...core, ...byGroup('Flexibility')]` where `core` already contains `Full Body` items that also appear in every other group. The "Mobility & Core Reset" pool had **13 entries but only 7 distinct exercise ids**, while `count = Math.min(pool.length, randInt(rng, 5, 8))` requested **8** — so `while (chosen.length < count)` could never terminate. Whether `randInt` asks for 8 depends on the rng path, which is date-dependent (earlier stages consume rng over date windows) — which is why every run before 2026-12-14 succeeded and every run after hung.

**Minimal accommodation (seed.ts, `makeWorkoutPlans` only):**

```ts
const requested = randInt(rng, 5, 8);
const distinctIds = new Set(pool.map((e) => e.id)).size;
const count = Math.min(pool.length, distinctIds, requested);   // was: Math.min(pool.length, randInt(...))
let guard = 0;
while (chosen.length < count) {
  if (++guard > 100000) break;  // absolute safety net — never hit once count <= distinctIds
  ...
}
```

**Why this does not weaken or alter the seed where it previously worked:**
`randInt` is still consumed exactly once per call (identical rng sequence). The new count equals `min(oldCount, distinctIds)`. The old loop terminated **iff** `distinctIds ≥ oldCount` — in every such case `min(oldCount, distinctIds) = oldCount`, so the output is **byte-identical to the previous formula on every input where that formula terminated**. The change only converts a hang into a result on inputs that previously produced nothing.
`randInt`/`pick` semantics, ids, financial generators (payments/invoices/expenses), plan/member/trainer data, and all other seed stages are untouched. Post-fix structural counts are unchanged: members 68, subscriptions 128, invoices 133, equipment 28, plans 8, renewals 60, trainers 8, staff 7, workoutPlans 6 (build time 49 ms). Date-windowed collections (attendance, PT, classes, month revenue) shift with the new day exactly as they do on any date change — verified by `audit_calcs.py`, which recomputes independently rather than hardcoding.

**Why this was in scope:** the mandate requires running the full regression battery and delivering a demoable ZIP; both are impossible while the seed cannot build. This is the standing test-conflict accommodation: minimal, non-weakening, explained — not a feature, not a design change, and not a change to the financial seed's data or generators.

---

## 4. Scope control confirmation

- **F-A2-002 … F-A2-006:** not implemented (open findings remain documented in `AUDIT_2_FINDINGS.json`).
- **No new features.** UI copy, navigation, modules, and workflows are unchanged except the exit-handler behavior required by F-A2-001.
- **Financial seed unmodified:** no payment/invoice/expense generator line changed; `makeWorkoutPlans` (non-financial, exercise selection) received only the termination clamp described in §3.
- **Design system unmodified:** `src/styles/*`, `src/auth/permissions.ts`, and every other `src/` file are untouched (verified: complete FC3 change set = `src/pages/Portal.tsx` + `src/data/seed.ts`).
- **No production architecture work.** Demo roles remain client-side and labeled as such; route guards unchanged.

---

## 5. Deliverables

1. **Updated source** — `src/pages/Portal.tsx` (F-A2-001), `src/data/seed.ts` (termination guard, §3).
2. **Regression tests** — `scripts/fix_cycle3_e2e.py` + `scripts/fix_cycle3_e2e_result.json` (9/9); full battery results in §2; audit harness re-runs in `audit2/results/`.
3. **`FIX_CYCLE_3_REPORT.md`** — this document.
4. **Fresh Vercel-ready ZIP** — `/home/user/TW-Fitness-Management.zip` (rebuilt: source, `dist/`, configs, all four cycle/audit reports, audit-2 deliverables, test scripts + results).
5. **SHA-256 checksum** — `/home/user/TW-Fitness-Management.zip.sha256`, verified after creation (recorded in the final response).

---

## 6. Verdict

# **PASS**

- The assigned P2 defect (F-A2-001) is fixed and proven by the mandated before/after sequence: portal → refresh → login → "Back to admin dashboard" → **Owner role restored in sessionStorage, `/overview` loads, no bounce**, with direct-navigation repeat, member re-switch, all-five-role refresh persistence, and intact route guards.
- The full regression battery passes: **68 unit + 61 FC1 + 20 FC2 + 9 FC3 + 23 audit calcs + 22 lifecycle/attendance + 17 permissions/portal = 220 enumerated checks, 0 failures**, plus audit-permissions, smoke and workflows all exit 0, `tsc` 0 and build 0.
- One out-of-scope blocker (date-dependent seed loop, §3) was fixed with a provably output-preserving guard so the app boots and the mandated tests can run; it is documented here rather than hidden.
- Scope discipline held: two source files touched, no features, no design changes, no financial-seed changes, no production work, F-A2-002…006 untouched.
