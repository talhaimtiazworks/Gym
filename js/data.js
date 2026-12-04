/* =====================================================================
   TW Fitness Management — Data layer
   Seeded random demo data, persisted to localStorage.
   =================================================*/
window.Data = (function () {
  const LS_KEY = "twfitness_db_v3";

  /* ---- Seeded RNG for stable demo data ---- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  let rand = mulberry32(20260214);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const rrange = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
  const ri = (min, max) => Math.floor(rand() * (max - min + 1)) + min;

  const today = new Date();
  const now = new Date();
  const DAY = 86400000;

  function dateOffset(days) {
    const d = new Date(today);
    d.setHours(9 + rrange(0, 12), rrange(0, 59), 0, 0);
    d.setDate(d.getDate() + days);
    return d;
  }
  function dateOnly(days) {
    const d = new Date(today);
    d.setDate(d.getDate() + days);
    return d;
  }
  const fmt = (d) => d.toISOString().slice(0, 10);
  const fmtT = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const fmtDT = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${fmtT(d)}:00`;

  const AVATAR_COLORS = ["#22A447", "#2F7DD1", "#7A5CC8", "#D9871F", "#E04A4A", "#3AA9C9", "#6B8E23", "#C2418B", "#0E9F8A", "#8A6D1F"];

  /* ---- Name pools (fictional) ---- */
  const firstM = ["Ahmed", "Hasan", "Bilal", "Omar", "Usman", "Zain", "Rayan", "Farhan", "Musa", "Taimur", "Arham", "Fahad", "Saad", "Danish", "Ibrahim", "Waleed", "Yasin", "Nabeel", "Shabir", "Kareem", "Junaid", "Azeem", "Saleem", "Rashid", "Mansoor", "Irfan", "Shahid", "Nadeem", "Asad", "Kaif"];
  const firstF = ["Aisha", "Fatima", "Zara", "Sana", "Maryam", "Hira", "Amna", "Rida", "Eman", "Mahnoor", "Sidra", "Yusra", "Noor", "Areesh", "Kiran", "Mehwish", "Ramsha", "Ayesha", "Iqra", "Sundus", "Hafsa", "Bibi", "Nadia", "Shazia", "Pari", "Hania"];
  const lastNames = ["Khan", "Sheikh", "Ali", "Ahmed", "Hussain", "Malik", "Butt", "Randhawa", "Qureshi", "Siddiqui", "Ansari", "Javed", "Mirza", "Baig", "Lakhani", "Memon", "Chaudhry", "Gill", "Farooqi", "Narejo", "Shah", "Raza", "Khaliq", "Zaidi", "Aslam"];

  function makeName(i) {
    const female = rand() < 0.44;
    const pool = female ? firstF : firstM;
    const used = new Set();
    let f, l;
    do {
      f = pool[(i * 7 + rrange(0, pool.length - 1)) % pool.length];
      l = lastNames[rrange(0, lastNames.length - 1)];
    } while (used.has(f + l) && used.size < 500);
    used.add(f + l);
    return { first: f, last: l, female };
  }

  /* ---- Membership plans ---- */
  const PLANS_SEED = [
    { id: "p1", name: "Monthly", type: "monthly", price: 2999, durationDays: 30, active: true, popular: false,
      features: ["Full gym access", "Group classes", "Locker usage", "Fitness assessment"] },
    { id: "p2", name: "Quarterly", type: "quarterly", price: 8499, durationDays: 90, active: true, popular: true,
      features: ["Full gym access", "All group classes", "2 PT sessions / month", "Body composition scan", "Priority booking"] },
    { id: "p3", name: "Semi-Annual", type: "semiannual", price: 15999, durationDays: 180, active: true, popular: false,
      features: ["Everything in Quarterly", "4 PT sessions / month", "Injury rehab consultation", "Guest passes ×6"] },
    { id: "p4", name: "Annual", type: "annual", price: 28999, durationDays: 365, active: true, popular: false,
      features: ["Everything in Semi-Annual", "6 PT sessions / month", "Unlimited guest passes", "20% off retail", "Free re-assessment"] },
    { id: "p5", name: "Personal Training", type: "personal", price: 9500, durationDays: 30, active: true, popular: false,
      features: ["12 one-to-one sessions", "Custom nutrition plan", "Weekly progress reviews", "24/7 trainer messaging"] },
    { id: "p6", name: "Student Plan", type: "custom", price: 1799, durationDays: 30, active: true, popular: false,
      features: ["Gym access on weekdays", "Group classes", "Student ID required", "No contract"] },
  ];

  /* ---- Trainers ---- */
  const TRAINER_SEED = [
    { id: "t1", first: "Coach", last: "Nadia", female: true, specialization: "Yoga & Mobility", exp: 9, rating: 4.9, perf: 92, availability: "Mon–Sat · 06:00–14:00", status: "active" },
    { id: "t2", first: "Coach", last: "Rehan", female: false, specialization: "Strength & Powerlifting", exp: 11, rating: 4.8, perf: 94, availability: "Mon–Sat · 05:00–13:00", status: "active" },
    { id: "t3", first: "Coach", last: "Sana", female: true, specialization: "Cardio & HIIT", exp: 7, rating: 4.7, perf: 86, availability: "Mon–Fri · 15:00–21:00", status: "active" },
    { id: "t4", first: "Coach", last: "Omar", female: false, specialization: "Personal Training", exp: 13, rating: 5.0, perf: 97, availability: "Mon–Sat · 07:00–19:00", status: "active" },
    { id: "t5", first: "Coach", last: "Yusra", female: true, specialization: "Zumba & Dance Fitness", exp: 6, rating: 4.8, perf: 88, availability: "Mon–Sat · 17:00–21:00", status: "active" },
    { id: "t6", first: "Coach", last: "Bilal", female: false, specialization: "HIIT & Functional Training", exp: 8, rating: 4.6, perf: 83, availability: "Mon–Fri · 06:00–12:00", status: "inactive" },
    { id: "t7", first: "Coach", last: "Hira", female: true, specialization: "Yoga & Pilates", exp: 10, rating: 4.9, perf: 90, availability: "Mon–Sat · 09:00–17:00", status: "active" },
  ];

  /* ---- Classes ---- */
  const CLASS_SEED = [
    { id: "c1", name: "Sunrise Yoga", category: "Yoga", trainerId: "t1", day: 1, start: "06:30", end: "07:30", capacity: 20 },
    { id: "c2", name: "Power Strength", category: "Strength Training", trainerId: "t2", day: 1, start: "18:00", end: "19:00", capacity: 14 },
    { id: "c3", name: "HIIT Blast", category: "HIIT", trainerId: "t3", day: 2, start: "07:00", end: "07:45", capacity: 18 },
    { id: "c4", name: "Zumba Party", category: "Zumba", trainerId: "t5", day: 2, start: "18:30", end: "19:30", capacity: 25 },
    { id: "c5", name: "Cardio Circuit", category: "Cardio", trainerId: "t3", day: 3, start: "06:30", end: "07:30", capacity: 20 },
    { id: "c6", name: "Strength Fundamentals", category: "Strength Training", trainerId: "t2", day: 3, start: "18:00", end: "19:15", capacity: 12 },
    { id: "c7", name: "Vinyasa Yoga", category: "Yoga", trainerId: "t7", day: 4, start: "07:00", end: "08:00", capacity: 20 },
    { id: "c8", name: "HIIT Inferno", category: "HIIT", trainerId: "t6", day: 4, start: "18:00", end: "18:45", capacity: 16 },
    { id: "c9", name: "Spin & Burn", category: "Cardio", trainerId: "t3", day: 5, start: "06:30", end: "07:30", capacity: 18 },
    { id: "c10", name: "Dance Fitness", category: "Zumba", trainerId: "t5", day: 5, start: "18:30", end: "19:30", capacity: 25 },
    { id: "c11", name: "Functional HIIT", category: "HIIT", trainerId: "t6", day: 6, start: "07:00", end: "07:45", capacity: 16 },
    { id: "c12", name: "Weekend Yoga", category: "Yoga", trainerId: "t1", day: 6, start: "08:00", end: "09:15", capacity: 22 },
    { id: "c13", name: "Personal Training", category: "Personal Training", trainerId: "t4", day: 7, start: "09:00", end: "10:00", capacity: 4 },
    { id: "c14", name: "Strength Camp", category: "Strength Training", trainerId: "t2", day: 7, start: "10:15", end: "11:30", capacity: 14 },
  ];

  /* ---- Equipment ---- */
  const EQUIP_SEED = [
    ["Treadmill Pro", "Cardio", "new"], ["Commercial Elliptical", "Cardio", "good"], ["Air Bike Attack", "Cardio", "good"],
    ["Spin Bike Fleet", "Cardio", "good"], ["Rowing Machine", "Cardio", "fair"],
    ["Free Weights Set", "Strength", "good"], ["Olympic Barbells", "Strength", "good"], ["Adjustable Bench", "Strength", "new"],
    ["Squat Rack", "Strength", "good"], ["Cable Crossover", "Strength", "good"], ["Functional Rig", "Strength", "new"],
    ["Kettlebell Set", "Functional", "good"], ["TRX Bands", "Functional", "good"], ["Battle Ropes", "Functional", "fair"],
    ["Boxing Ring", "Combat", "good"], ["Punching Bags", "Combat", "poor"],
    ["Yoga Mats", "Studio", "new"], ["Mirror Wall", "Studio", "good"], ["Sound System", "Studio", "fair"],
  ];

  /* ---- Build the database ---- */
  function build() {
    rand = mulberry32(20260214); // reset for deterministic build
    const db = {
      meta: {
        gymName: "TW Fitness",
        createdAt: fmt(dateOffset(-730)),
        currency: "PKR",
        seedVersion: 1,
      },
      plans: JSON.parse(JSON.stringify(PLANS_SEED)),
      trainers: [],
      members: [],
      classes: [],
      attendance: [],
      payments: [],
      expenses: [],
      equipment: [],
      notifications: [],
      settings: {
        emailAlerts: true,
        expiryAlerts: true,
        paymentAlerts: true,
        attendanceAlerts: false,
        lowStockAlerts: true,
      },
      counters: { member: 50, trainer: 8, class: 15, payment: 240, expense: 60, equipment: 20, attendance: 900, notif: 6 },
    };

    /* trainers */
    TRAINER_SEED.forEach((t) => {
      const name = `${t.first} ${t.last}`;
      db.trainers.push({
        id: t.id, name, specialization: t.specialization,
        email: `coach.${t.last.toLowerCase()}@twfitness.pk`,
        phone: `+92 3${ri(10, 99)} ${ri(1000000, 9999999)}`,
        experience: t.exp, rating: t.rating, performance: t.perf,
        availability: t.availability, status: t.status,
        assignedMembers: [], schedule: [],
      });
    });

    /* members (46) */
    const DAYS_BACK_MAX = 730;
    for (let i = 0; i < 46; i++) {
      const nm = makeName(i);
      const full = `${nm.first} ${nm.last}`;
      const plan = pick(db.plans);
      /* ensure a healthy stream of recent registrations in the current month */
      const joinedDays = i < 8 ? ri(1, 28) : ri(30, DAYS_BACK_MAX);
      const start = dateOffset(-joinedDays);
      const expired = rand() < 0.18;
      let expiry;
      if (expired) {
        expiry = dateOffset(-ri(3, 120));
      } else {
        /* simulate renewal cycles: active members are on a current subscription */
        const expiringSoon = rand() < 0.22;
        expiry = expiringSoon ? dateOffset(ri(0, 13)) : dateOffset(ri(15, plan.durationDays));
      }
      const status = expiry.getTime() < today.getTime() ? "expired"
        : (expiry.getTime() - today.getTime() < 14 * DAY) ? "expiring" : "active";
      const paymentStatus = status === "expired" ? (rand() < 0.6 ? "overdue" : "pending") : (rand() < 0.12 ? "pending" : "paid");

      const attCount = ri(2, 22);
      const attendance = [];
      for (let a = 0; a < attCount; a++) {
        const d = dateOffset(-ri(1, joinedDays));
        if (attendance.find((x) => x.date === fmt(d))) continue;
        attendance.push({
          id: `a${db.counters.attendance++}`,
          date: fmt(d),
          checkIn: fmtT(dateOffset(0)),
          checkOut: "",
          duration: "",
        });
      }
      attendance.sort((x, y) => (x.date < y.date ? 1 : -1));

      const pCount = ri(1, 8);
      const payments = [];
      for (let p = 0; p < pCount; p++) {
        const d = dateOffset(-ri(0, joinedDays));
        if (payments.find((x) => x.date === fmt(d))) continue;
        payments.push({
          id: `pay${db.counters.payment++}`,
          amount: plan.price,
          method: pick(["Card", "Cash", "Bank Transfer", "JazzCash"]),
          date: fmt(d),
          status: "paid",
          type: "membership",
        });
      }
      if (paymentStatus === "pending" || paymentStatus === "overdue") {
        payments.unshift({
          id: `pay${db.counters.payment++}`,
          amount: plan.price,
          method: "—",
          date: fmt(expiry),
          status: paymentStatus === "overdue" ? "overdue" : "pending",
          type: "renewal",
        });
      }
      payments.sort((x, y) => (x.date < y.date ? 1 : -1));

      const assigned = rand() < 0.35;
      const assignedTrainer = assigned ? pick(db.trainers).id : null;

      db.members.push({
        id: `m${String(db.counters.member - i).padStart(4, "0")}`,
        firstName: nm.first, lastName: nm.last, female: nm.female,
        avatarColor: AVATAR_COLORS[i % AVATAR_COLORS.length],
        email: `${nm.first.toLowerCase()}.${nm.last.toLowerCase().replace(/[^a-z]/g, "")}${ri(10, 99)}@example.com`,
        phone: `+92 3${ri(10, 99)} ${ri(1000000, 9999999)}`,
        planId: plan.id,
        status,
        joined: fmt(start),
        startDate: fmt(start),
        expiry: fmt(expiry),
        paymentStatus,
        assignedTrainer,
        emergencyContact: { name: `${pick(["Father", "Mother", "Brother", "Sister", "Spouse"])} ${pick(lastNames)}`, phone: `+92 3${ri(10, 99)} ${ri(1000000, 9999999)}` },
        notes: rand() < 0.25 ? pick([
          "Prefers corner treadmill.",
          "Recovering from knee strain — avoid heavy leg days.",
          "Training for a marathon in 3 months.",
          "Interested in nutrition coaching.",
          "Prefers morning sessions.",
          "Referred by a friend — ambassador program.",
        ]) : "",
        attendance,
        payments,
      });
      if (assignedTrainer) {
        const tr = db.trainers.find((t) => t.id === assignedTrainer);
        if (tr) tr.assignedMembers.push(`m${String(db.counters.member - i).padStart(4, "0")}`);
      }
    }

    /* classes with bookings */
    db.classes = JSON.parse(JSON.stringify(CLASS_SEED)).map((c) => {
      const bookings = [];
      const fill = Math.min(c.capacity, Math.floor(c.capacity * (0.35 + rand() * 0.6)));
      const shuffled = [...db.members].sort(() => rand() - 0.5);
      for (let i = 0; i < fill && i < shuffled.length; i++) bookings.push(shuffled[i].id);
      const status = rand() < 0.12 ? "cancelled" : "scheduled";
      return { ...c, bookings, status };
    });

    /* attendance history: last 45 days, ~28-62 visits/day */
    for (let d = 45; d >= 0; d--) {
      const day = dateOnly(-d);
      const visitors = rrange(28, 62);
      for (let v = 0; v < visitors; v++) {
        const m = pick(db.members);
        const inD = `${fmt(day)}T${String(rrange(5, 21)).padStart(2, "0")}:${String(rrange(0, 59)).padStart(2, "0")}:00`;
        db.attendance.push({
          id: `a${db.counters.attendance++}`,
          memberId: m.id,
          date: fmt(day),
          checkIn: fmtT(new Date(inD)),
          checkOut: fmtT(dateOffset(0)),
          duration: `${ri(35, 130)} min`,
        });
      }
    }

    /* payments: last 12 months revenue events */
    db.members.forEach((m) => {
      m.payments.forEach((p) => {
        const pm = db.payments.find(
          (x) => x.memberId === m.id && x.date === p.date && x.amount === p.amount
        );
        if (!pm) {
          db.payments.push({
            id: `pay${db.counters.payment++}`,
            memberId: m.id,
            amount: p.amount,
            method: p.method,
            date: p.date,
            status: p.status,
            type: p.type,
          });
        }
      });
    });
    db.payments.sort((a, b) => (a.date < b.date ? 1 : -1));

    /* expenses for last 11 months */
    const expCats = [
      ["Rent & Utilities", [120000, 145000]],
      ["Staff Salaries", [180000, 240000]],
      ["Equipment Maintenance", [18000, 46000]],
      ["Marketing & Ads", [25000, 70000]],
      ["Cleaning & Supplies", [8000, 18000]],
      ["Insurance", [15000, 22000]],
      ["Software & Subscriptions", [6000, 14000]],
    ];
    for (let mth = 11; mth >= 0; mth--) {
      const base = new Date(today.getFullYear(), today.getMonth() - mth, 5);
      expCats.forEach(([cat, [lo, hi]]) => {
        db.expenses.push({
          id: `e${db.counters.expense++}`,
          category: cat,
          description: pick([
            `${cat} — monthly`, `${cat} — scheduled`, `${cat} — vendor payment`, `${cat} — top-up`,
          ]),
          amount: ri(lo, hi),
          date: fmt(base),
        });
      });
    }
    db.expenses.sort((a, b) => (a.date < b.date ? 1 : -1));

    /* equipment */
    EQUIP_SEED.forEach(([name, category, cond], i) => {
      const purch = dateOffset(-ri(60, 900));
      const lastMaint = dateOffset(-ri(1, 90));
      const statusMap = { new: "active", good: "active", fair: "active", poor: "maintenance" };
      db.equipment.push({
        id: `eq${String(i + 1).padStart(3, "0")}`,
        name, category,
        purchaseDate: fmt(purch),
        condition: cond,
        status: cond === "poor" ? "maintenance" : "active",
        lastMaintenance: fmt(lastMaint),
        nextMaintenance: fmt(dateOffset(ri(15, 120))),
        history: [
          { date: fmt(lastMaint), note: pick(["Scheduled inspection", "Belt replacement", "Lubrication service", "Software update", "Parts replacement"]), cost: ri(500, 6000) },
          { date: fmt(dateOffset(-ri(100, 240))), note: "Annual service", cost: ri(800, 5000) },
        ],
      });
    });

    /* notifications */
    const nseed = [
      { text: "5 memberships expire in the next 7 days", type: "amber" },
      { text: "New member registered: completed onboarding", type: "green" },
      { text: "HIIT Inferno booking reached 90% capacity", type: "blue" },
      { text: "Payment received — Monthly plan (PKR 2,999)", type: "green" },
      { text: "Punching Bags flagged for maintenance", type: "red" },
      { text: "New monthly performance report is ready", type: "blue" },
    ];
    nseed.forEach((n, i) => {
      db.notifications.push({
        id: `n${i + 1}`, text: n.text, type: n.type,
        time: fmtDT(dateOffset(-(i + 1))), read: i > 2,
      });
    });

    return db;
  }

  /* ---- Storage ---- */
  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.members && parsed.members.length) {
          parsed.seedVersion = parsed.seedVersion || 1;
          return parsed;
        }
      }
    } catch (e) { /* fall through to rebuild */ }
    const fresh = build();
    save(fresh);
    return fresh;
  }

  function save(db) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(db)); } catch (e) { /* storage full */ }
  }

  function reset() {
    const fresh = build();
    save(fresh);
    return fresh;
  }

  return { load, save, reset, build, LS_KEY };
})();
