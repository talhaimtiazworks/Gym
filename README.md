# TW Fitness Management

A premium, fully-functional **Gym & Fitness Management SaaS dashboard** — the second
application in the TalhaImtiazWorks professional dashboard portfolio.

Built as a self-contained static web application: **no build step, no framework, no
external dependencies**. All UI, charts, data and persistence run in the browser.

## Features

- 11 fully-working sections: Overview, Members, Membership Plans, Attendance,
  Trainers, Classes & Bookings, Payments, Expenses, Equipment, Reports, Settings
- Premium glassmorphism design system (white + green brand, animated mesh background)
- Custom interactive SVG charts (line, bar, donut, sparklines) with draw-in animations
- Full CRUD with search, filters, confirmation dialogs and form validation
- Functional membership renewals, attendance check-in/out, payments, class bookings
- Reports with date filters and CSV export
- Responsive desktop / tablet / mobile layouts
- Demo data persisted in the browser via `localStorage`

> **Note:** All data is fictional demonstration data, stored locally in the browser.

## Deploy on Vercel

1. Go to **https://vercel.com/new**
2. Import this project (drag the folder or connect the repository)
3. Vercel auto-detects it as a static site — no build settings needed
4. Click **Deploy**

The site will be available at your assigned `*.vercel.app` URL immediately.

## Local preview

Serve the folder with any static server, e.g.:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Project structure

```
.
├── index.html        # App shell + script loader
├── vercel.json       # Vercel static-hosting config
├── css/
│   └── styles.css    # Full glassmorphism design system
└── js/
    ├── icons.js      # SVG icon library
    ├── charts.js     # Custom interactive SVG chart engine
    ├── data.js       # Seeded demo data + localStorage persistence
    ├── app.js        # Shell, router, modals, toasts, search, animations
    └── views/        # All 11 section views
```
