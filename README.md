# TW FITNESS MANAGEMENT

**Gym & fitness business management suite** — by **TalhaImtiazWorks**
Commercial-grade, demo-ready product · One-time installation **$500** · Pakistan & international

A complete front-desk-to-finance operating system for gyms, fitness studios and personal-training businesses: memberships, attendance with QR check-in, class scheduling, trainer rosters, workout plans, payments, expenses, reporting, a member-facing portal — all driven by realistic, deterministic demo data.

---

## Highlights

- **14 working modules** — Overview, Members, Membership Plans, Attendance (QR + manual), Trainers & Staff, Classes & Bookings, Workout Plans, Personal Training, Payments, Expenses, Reports (10 report types), Member Portal, Equipment, Settings.
- **Real business rules** — expired/frozen memberships are blocked at check-in with human-readable reasons; duplicate check-ins and duplicate payments are rejected; class capacity enforces waitlists with automatic promotion; trainer bookings are conflict-checked (including recurrences); revenue counts only recorded payments; financial history is preserved when members are deleted.
- **Deterministic demo data** — 68 members, 8 trainers, 7 staff, 8 plans, 14 class templates, 28 equipment items, ~200 payments, 7 months of expenses, 70 days of attendance, workout plans, PT sessions and notifications. Seeded PRNG (seed `20261212`), regenerated identically on every reset; dates are anchored to today.
- **Role-based permission preview** — Owner, Manager, Receptionist, Trainer and Member roles with a real capability matrix enforced in navigation, routes and actions (`src/auth/permissions.ts`).
- **Premium motion system** — page transitions, staggered card entrances, animated KPI counters, chart draw-ins, hover lifts, toast stacking and a reduced-motion fallback.
- **Global command palette** — `Ctrl/⌘ K` searches members, trainers, classes, payments, plans and equipment across the whole system.
- **Persistence** — all edits persist to `localStorage` (schema-versioned, backup export/import with validation). *This is a demo persistence layer, not a security boundary — production deployments must move data to a server-side database.*

---

## Quick start

```bash
npm install
npm run dev        # Vite dev server → http://localhost:5173
npm run build      # production build → dist/
npm run preview    # serve the production build
npm test           # vitest unit suite (business rules, seed integrity, validation)
```

**Requirements:** Node.js ≥ 18.

---

## Demo sign-ins & roles

| Role | What changes |
|---|---|
| **Owner** | Everything, including finance, reports, settings and data management. |
| **Manager** | Operations + finance, no settings/data reset. |
| **Receptionist** | Front desk: members, attendance, check-ins, bookings — finance hidden. |
| **Trainer** | Roster, classes, workout plans, assigned clients — finance hidden. |
| **Member** | Personal portal only: profile, membership, bookings, workout plan, payments. |

Switch roles from the top-right role pill (or `R`). The switcher is a **permission preview** — it re-renders the app against the same capability matrix the server would enforce in production.

**Member portal:** `/portal` — pick any member to explore the customer experience (demo sign-in; production replaces this with secure phone/email authentication).

**Check-in station:** `/attendance` — search, QR scan (camera via `BarcodeDetector`, manual member-ID fallback), in-gym roster with visit durations.

---

## Business rules implemented

- `memberAccessState()` gates check-ins: expired, frozen, or already-checked-in members are blocked with an explicit reason shown at the station.
- Renewals create a new subscription linked via `renewedFromId` — prior history is never overwritten. Freeze → unfreeze extends the expiry by the frozen duration.
- Deleting a member keeps their payments and invoices (financial audit trail); the member is soft-removed from operational views.
- Class bookings respect capacity → overflow goes to a waitlist; a cancellation auto-promotes the first waitlisted member.
- PT bookings block overlapping sessions per trainer (single + recurrence); portal PT requests run the same conflict check.
- Payments: only `paid` entries count as revenue; invoices track their own balance and overdue state; write-offs void the invoice without deleting it.
- Equipment service/maintenance records roll the next-due date forward (+90 days).
- Reports are computed live from the same records the rest of the app mutates — no hard-coded report numbers.

---

## Integrations & production notes

Everything below is delivered as a working **demo workflow** and labelled where an external service is required:

| Area | Demo behaviour | Production requirement |
|---|---|---|
| Authentication | Role switcher + portal member picker | Real auth (OTP/email/magic link), server-side sessions |
| QR scanning | `BarcodeDetector` (Chromium) + manual member-ID entry | Cross-browser scanner (e.g. `html5-qrcode`) or native app |
| Payments | Manual entry of cash/JazzCash/EasyPaisa/card/bank | Payment gateway (Stripe, JazzCash, EasyPaisa) + webhooks |
| Notifications | In-app panel | Push/SMS/email (FCM, Twilio, SES) |
| Data storage | `localStorage`, schema v1, JSON backup export/import | Server database (Postgres/MySQL) + API |
| Multi-tenant | Single gym per install | Tenant isolation + billing |

---

## Deployment (Vercel)

The repository is Vercel-ready:

```bash
npx vercel        # or import the repo in the Vercel dashboard
```

`vercel.json` configures the Vite framework preset with an SPA rewrite. Any static host works (`dist/` is fully static).

---

## Testing

| Suite | Command | Coverage |
|---|---|---|
| Unit (vitest) | `npm test` | Seed determinism & referential integrity, backup validation, expiry/freeze rules, check-in blocks, booking capacity/waitlist, trainer conflicts, revenue/invoice rules, KPI sanity, form/email/phone validation, maintenance due dates, global search |
| Browser smoke | `python3 scripts/smoke_test.py` | 14 routes, 13 end-to-end workflows, back/forward, deep-link refresh, responsive 390 px, zero console errors |
| Browser workflows | `python3 scripts/workflows_test.py` | 22 deep flows: plan create, renew, freeze/unfreeze, PT conflicts, workout assignment, measurements, expenses, report/CSV exports, backup export+restore, notifications, quick actions, maintenance, demo reset |

Browser suites require Playwright (`pip install playwright && playwright install chromium`) and the dev server running on port 5173.

---

## Project structure

```
src/
  data/        types + deterministic seed generator
  lib/         utils, business rules (pure functions), storage adapter, unit tests
  auth/        roles & capability matrix
  store/       React context store (db, role, permissions, confirm, toasts, backup)
  components/  UI kit, charts, member/payment forms
  layout/      app shell — sidebar, topbar, command palette, notifications
  pages/       the 14 modules + member portal
  styles/      design tokens, base motion system, components, layout
scripts/       Playwright smoke & workflow suites
```

---

## Legal

Demo data is fictional and generated locally. © TalhaImtiazWorks — TW FITNESS MANAGEMENT. One-time installation licence ($500); source provided with the purchase.
