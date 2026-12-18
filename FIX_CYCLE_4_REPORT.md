# Fix Cycle 4 — Final Demo Hardening (Audit 2 findings F-A2-002 … F-A2-006)

**Verdict: PASS** — all five findings fixed and independently verified; full regression
battery green against the final source (372 enumerated checks, 0 failures, plus tsc 0,
production build 0, and three exit-0 gates).

No production architecture work was performed. Every FC1–FC3 repair was preserved; no
screen was redesigned; no functionality was removed; no test was weakened or deleted.

| Finding | Title | Verdict |
|---|---|---|
| F-A2-002 | Plans route unprotected | **PASS** |
| F-A2-003 | cancelClass leaves waitlist active | **PASS** |
| F-A2-004 | Portal selection lost on refresh | **PASS** |
| F-A2-005 | Mixed browser-local/UTC business dates | **PASS** |
| F-A2-006 | Storage writes swallow errors | **PASS** |

---

## Fix 1 — F-A2-002 Plans route (navigation ⇔ route)

**Inspection.** The permission matrix grants `plans:write` to Owner and Manager only.
The route `/plans` had no `Require` guard (direct URL reachable by every admin role),
and the sidebar item carried no `perm` field — Audit 2's claim that the nav item was
already hidden for Trainer/Receptionist was inaccurate; it was visible to all roles.
PlansPage write actions were already gated by `can('plans:write')`.

**Fix.**
- `src/App.tsx`: `/plans` wrapped in the existing `<Require perm="plans:write">`
  mechanism used by every other protected route. The matrix itself was **not** changed
  (no permission granted to pass tests).
- `src/layout/AppShell.tsx`: sidebar item "Membership Plans" now carries
  `perm: 'plans:write'` — nav visibility and route guard are the same predicate.

**Evidence — `scripts/fix_cycle4_e2e.py` (5 role checks + refresh):**

| Check | Result |
|---|---|
| Owner: nav visible, direct URL loads, Create Plan present | PASS |
| Manager: nav visible, direct URL loads, Create Plan present | PASS |
| Receptionist: nav hidden, direct URL → "Access restricted for the Receptionist role", no Create Plan | PASS |
| Receptionist: refresh keeps the denial; "Back to Overview" works | PASS |
| Trainer: nav hidden, direct URL → access-denied | PASS |
| Member: direct `/plans` → redirected to `/portal` (never reaches the route) | PASS |

Receptionist/Trainer lose the read-only Plans view they never legitimately had —
this is the mandate's nav ⇔ route model, not a permission change. Overview's
"Create Plan" quick action is intentionally unchanged: unauthorized roles reach the
standard access-denied page (the pre-existing dead-end pattern).

## Fix 2 — F-A2-003 cancelClass / waitlist

**Inspection.** `cancelClass` flipped only `'booked'` bookings; `'waitlist'` rows
survived implying the class still operated. `activeBookingCount` counts
booked+waitlist. No class-level notification records exist anywhere in the data
model (bookings are per-member), so the old toast's "notified in-app" line was
theater. `deleteClass` is a separate explicit action and was left untouched.

**Fix — `src/pages/Classes.tsx`.**
- Cancellation flips **both** `booked` **and** `waitlist` → `cancelled`.
- `attended` / `no-show` rows are historical facts — preserved (nothing deleted).
- Released waitlist members are **not** auto-promoted: the class itself is gone, so
  there is no rebooking target (no rule invented outside the existing model).
- Active capacity frees automatically (`activeBookingCount` counts only
  booked+waitlist → 0).
- Confirm copy documents the behaviour ("confirmed and waitlisted … attended/no-show
  history is kept") and the toast reports the real number of released bookings.

**Evidence — 5 checks:**

| Check | Result |
|---|---|
| Cancel with 2 booked + 2 waitlist + 1 attended + 1 no-show → 4 cancelled, attended/no-show intact, confirm copy mentions waitlist | PASS |
| Class with no bookings cancels cleanly | PASS |
| Attendance history preserved exactly (1069 → 1069 rows, crafted row kept) | PASS |
| Refresh: state persists, zero active bookings on cancelled classes, class stays on schedule (not deleted) | PASS |
| Counts stable: week grid 7→7 days, attendance rows unchanged | PASS |

## Fix 3 — F-A2-004 portal selection persistence

**Inspection.** `currentMemberId` was plain in-memory state — lost on refresh; `?as=`
and the role switcher were the only setters; `exitToAdmin` cleared it.

**Fix.**
- New session-scoped key `twfm.portalMember` (sessionStorage — demo-only, **not** real
  auth, matching the existing `twfm.role` pattern), written/cleared only through the
  store's single `setCurrentMemberId` choke point (covers login pick, `?as=`, member
  switch, exit-clears).
- Restore validates the id against the loaded database; stale/invalid ids are removed
  safely → login fallback.
- `?as=` deep-link rules (`src/pages/Portal.tsx`): valid id selects **only when
  nothing is selected**; once selected, the URL can never switch/override the member
  (blocks simple URL manipulation to another member's data); invalid ids are stripped.
- Synchronous `currentMemberIdRef` in the store so same-tick callers
  (select → `setRole('member')`) can never clobber an explicit pick with the
  first-portal-access fallback — a real bug found by the FC4 e2e and fixed.

**Evidence — 8 checks:** refresh restores identity (role=member, same member, portal
home not login) · portal navigation + refresh keeps identity · exit clears the stored
key and restores Owner · valid deep link selects + strips param · `?as=` to another
member ignored, invalid `?as=` ignored while selected · invalid deep link with no
selection → safe login fallback · member switch works (clicked result shown) ·
crafted stale id dropped safely → login.

### Documented test conflicts (resolved without weakening intent)

1. **`scripts/fix_cycle3_e2e.py`** asserted "refresh shows the login screen". With
   F-A2-004 the correct behaviour is "refresh keeps the signed-in member". The check
   now asserts identity-restored-after-refresh **and** exit restores Owner with no
   `/portal` bounce (the original F-A2-001 intent); exit paths handle both portal-home
   and login buttons; login-screen exit remains covered by
   `fc3_direct_portal_nav_exit`. → **9/9 PASS**.
2. **`audit2/t4_permissions.py` `perm_portal_login_scope`** clears the stored member
   before visiting `/portal` so the login screen it is actually about is shown —
   assertions unchanged. `perm_portal_refresh_stays_in_portal` evidence wording
   updated (still asserts: stays in portal, role member, no admin redirect).
   `perm_trainer_routes` updated: `/plans` is now **denied** for Trainer (the old
   assertion encoded the unguarded-route defect; the note text was stale) → **17/17**.
3. **`audit2/t5_storage_backup.py` `sto_quota_failure_graceful_recovery`**: the old
   expectation (`ui_now == 'Quota Test Gym'`) encoded F-A2-006's defect (in-memory
   change kept after a failed write). New, stronger expectation: readable error toast
   shown, success toast suppressed, UI reverts to the persisted value, storage
   unchanged, still unchanged after adapter recovery + refresh → **13/13**.

## Fix 4 — F-A2-005 time zone authority

**Inspection.** `todayISO()` was browser-local while ~25 sites bucketed stored
timestamps with UTC `slice(0,10)`; AppShell mixed `toISOString().slice(0,10)` with
local dates; the Settings time zone select fed a setting nothing read.

**Fix.**
- `src/lib/utils.ts`: `isValidTimeZone` (memoized Intl probe), `setBusinessTimeZone` /
  `getBusinessTimeZone` (invalid → safe browser-local fallback), pure
  `businessDateAt(instant, tz)`, `todayISO(now?)`, `businessDateOf(isoTimestamp)`,
  `businessHourOf(isoTimestamp)`. DST offsets resolved per instant by Intl — no manual
  arithmetic; correct across transitions for all IANA zones. **All Intl objects are
  memoized** — profiling showed uncached construction made initial render crawl and the
  renderer balloon to ~1 GB (found by FC4 crash diagnosis; memoization fixed it).
- The store applies `db.settings.timeZone` synchronously on every render (idempotent),
  so a Settings zone change takes effect immediately; `buildSeedDatabase` applies the
  seed's own zone **before** the first `todayISO()` — the demo dataset is internally
  consistent (single date authority).
- Every former `checkInAt.slice(0,10)` / `toISOString().slice(0,10)` /
  `new Date(...).getHours()` site now routes through `businessDateOf` /
  `businessHourOf` / `todayISO` (business.ts, Attendance, Overview, MemberProfile,
  Portal, Reports, Trainers, PaymentForm, AppShell, seed PT-status hour).
- ISO instants (`checkInAt: toISOString()`) unchanged — history/timestamps preserved;
  only the calendar-date derivation changed.
- Rolling windows "Last 7/30 days" gained an explicit `<= today` upper bound
  (`Attendance`, `Portal`) — tz bucketing made future-dated business dates possible and
  "last N days" must never count them (found by t2; matches the harness computation).
- Python harnesses (`audit2/common.py::today_iso/biz_date_of`, `audit_calcs`,
  `audit_scenarios`, `fix_cycle2_e2e`) compute the business zone (Asia/Karachi =
  seed default) so expectations match the app's authority at any run time.

**Evidence.**
- **Unit: `src/lib/timezone.test.ts` — 16/16** covering UTC / Asia/Karachi /
  America/New_York, midnight-UTC day boundary, DST spring-forward (02:00 gap) and
  fall-back (repeated hour), invalid-zone fallback, browser-zone ≠ configured-zone,
  `memberAccessState` expiry boundary under the configured zone, and `weekStartOf`
  class-week boundary (Sunday 20:00Z = Monday in Karachi).
- **E2E — 6 checks:** Settings zone change persists across reload (Karachi →
  New_York → back) · invalid stored zone boots safely with zero console errors ·
  browser=America/New_York + configured=Asia/Karachi with a crafted 00:30-Karachi
  (= 19:30 UTC previous day) attendance record: Overview "Today's Attendance" = 23 =
  business-zone computation, **≠ 26 under UTC bucketing** (discriminating) ·
  Attendance analytics "Today" KPI = same business-zone count · NY context console
  clean.
- **audit_calcs (23 checks)** report ranges/month windows recomputed with
  `biz_date_of` — FAILURES: none. **t2 (22)** lifecycle/attendance dates green.

## Fix 5 — F-A2-006 storage write visibility

**Inspection.** `localAdapter.write` swallowed every error (console only, `void`);
`mutate` only did `setDb` (persistence was a post-render effect); Settings,
PaymentForm and MemberForm reported success unconditionally.

**Fix.**
- `src/lib/storage.ts`: `write(db): boolean` — completes → true; QuotaExceededError
  or any other failure → logged (`[TWFM] Failed to write storage`) **and** returned
  false. Never thrown, never silently swallowed.
- `src/store/store.tsx` — write-first pipeline: draft from the latest committed
  state → `adapter.write(draft)` **first** → failure: store raises a readable error
  toast, returns `false`, **no** `setDb` (in-memory ≡ persisted — no divergence, no
  phantom activity entry) → success: commit `dbRef` + `setDb`, return `true`.
  First-run seed write, `restoreBackup` (persisted before success),
  `resetDemo` and `replaceDb` gate on the write result; the `[db, ready]` effect stays
  as a safety net for direct-state paths (syncAlerts) and now surfaces its own error
  toast. `StoreValue.mutate` / `replaceDb` return `boolean`.
- Success UI gated on the boolean: Settings `saveProfile`/`savePrefs` (form reverts to
  persisted values), PaymentForm (stays open, input preserved), MemberForm (stays
  open), plus every other mutate→success-toast pair — 40 automated gates plus
  hand-gated non-adjacent flows (freeze, notes, renew, deletes, write-off,
  check-in/out, class cancel/booking, portal booking).
- Controlled fault injection only: tests patch `Storage.prototype.setItem` per-check
  and restore it — real storage is never filled.

**Evidence — 9 checks:** normal write succeeds end-to-end (toast + persisted) ·
QuotaExceededError on Settings: error toast, success suppressed, UI reverts, storage
unchanged, refresh keeps previous persisted state · quota on payment recording: error
toast, no success, modal stays open, payments 243→243 · quota on member editing: error
toast, no success, modal stays open, stored name unchanged · generic storage exception
handled identically · recovery after unpatch: success toast + persisted · export
backup available and downloadable after a failed write · quota error logged to console
· **audit_scenarios P4 quota probe** also green.

---

## Full regression battery (executed against the final source)

| Suite | Result |
|---|---|
| `tsc --noEmit` | **0 errors** |
| vitest unit (`business` 35 + `paymentAllocation` 19 + `seedRealism` 14 + `timezone` 16) | **84/84** |
| `scripts/fix_cycle1_e2e.py` | **61/61** |
| `scripts/fix_cycle2_e2e.py` | **20/20** |
| `scripts/fix_cycle3_e2e.py` (documented conflict update) | **9/9** |
| `scripts/fix_cycle4_e2e.py` (new) | **37/37** |
| `scripts/audit_calcs.py` (financial + report ranges, KHI-aware) | **23 checks — FAILURES: none** |
| `scripts/audit_scenarios.py` (incl. quota scenario) | **15 checks — FAILURES: none** |
| `scripts/audit_permissions.py` | **exit 0** |
| `scripts/smoke_test.py` | **exit 0, 0 console errors** |
| `scripts/workflows_test.py` (incl. demo reset) | **exit 0, 0 console errors** |
| `audit2/t1_finance.py` | **23/23** |
| `audit2/t2_lifecycle_attendance.py` | **22/22** |
| `audit2/t3_classes_trainers.py` | **18/18** |
| `audit2/t4_permissions.py` (documented conflict updates) | **17/17** |
| `audit2/t5_storage_backup.py` (documented quota-expectation update) | **13/13** |
| `audit2/t6_visual_sweep.py` (responsive 390–1440 + visuals) | **16/16** |
| `audit2/t7_demo_readiness.py` | **11/11** |
| `audit2/t8_module_consistency.py` | **3/3** |
| `vite build` (production) | **0 errors** — `dist/index-Dje-ke_c.js` |

**Total: 372 enumerated checks, 0 failures** + 5 exit-0 gates (tsc, audit_permissions,
smoke, workflows, build). Deterministic seed re-verified inside FC4
(`f4_seed_deterministic_reload`: two fresh seeds → identical ids, 68 members).
Zero console errors across every browser suite.

## Scope check

FC4 source changes are confined to: `src/App.tsx`, `src/layout/AppShell.tsx`,
`src/pages/{Classes,Settings,Attendance,Overview,MemberProfile,Portal,Payments,Members,Plans,Reports,Trainers,PT,Equipment,Expenses,Workouts}.tsx`,
`src/components/{PaymentForm,MemberForm}.tsx`, `src/store/store.tsx`,
`src/lib/{utils,storage,business}.ts`, `src/data/seed.ts`, plus tests
(`src/lib/timezone.test.ts`, `scripts/fix_cycle4_e2e.py`) and harness updates
(`scripts/fix_cycle{1,2,3}_*`-adjacent helpers, `audit2/common.py`,
`audit2/t2/t4/t5`, `scripts/audit_calcs.py`, `scripts/audit_scenarios.py`,
`scripts/fix_cycle2_e2e.py`). No rebuild, no redesign, no removed functionality.

## Known limitations (updated)

1. **Demo-only auth**: `sessionStorage` role/member selections are not a security
   boundary — permission gates + route guards are the enforcement (by design; matches
   the Audit 2 position).
2. **Production readiness unchanged**: server-side auth/authz, cloud persistence, real
   portal login and a payment gateway are still required (Audit 2 conclusions stand).
3. **Seed check-in *times***: seed attendance instants are constructed from
   wall-clock components in the browser's zone; date STRINGS (expiry, scheduling,
   reports) and the bucketing of instants are business-zone authoritative. A user
   whose browser zone differs from the gym zone may see seed check-in *times*
   rendered in their local zone (cosmetic only — all dates/KPIs are correct).
4. **`syncAlerts` notifications** persist through the safety-net write; if that one
   write fails, the (derived, non-critical) notifications regenerate on the next
   trigger. The store raises a visible error toast either way.
5. **Time zone list** in Settings offers five curated zones; any IANA id stored in
   `settings.timeZone` is honoured (validated), invalid ids fall back safely to
   browser-local.
