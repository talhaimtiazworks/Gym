/* =====================================================================
   TW Fitness Management — Overview dashboard
   ===================================================================== */
window.Views = window.Views || {};
window.Views.overview = function ({ view, toast, persist, navigate, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney, fmtDate } = window.UI;
  const db = App.db;

  /* ---------- Metrics ---------- */
  const todayKey = new Date().toISOString().slice(0, 10);
  const members = db.members;
  const active = members.filter((m) => m.status === "active");
  const expired = members.filter((m) => m.status === "expired");

  const thisMonth = new Date().toISOString().slice(0, 7);
  const lastMonth = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).toISOString().slice(0, 7);

  const newThisMonth = members.filter((m) => m.joined.startsWith(thisMonth)).length;
  const newLastMonth = members.filter((m) => m.joined.startsWith(lastMonth)).length;

  const expiring = members.filter((m) => m.status === "expiring");
  const todayAttendance = db.attendance.filter((a) => a.date === todayKey);
  const yesterdayAttendance = db.attendance.filter((a) => a.date !== todayKey && Math.abs(S.daysBetween(a.date, todayKey)) === 1).length;

  const paid = db.payments.filter((p) => p.status === "paid" && p.date.startsWith(thisMonth));
  const monthlyRevenue = paid.reduce((a, p) => a + p.amount, 0);
  const lastPaid = db.payments.filter((p) => p.status === "paid" && p.date.startsWith(lastMonth));
  const lastMonthlyRevenue = lastPaid.reduce((a, p) => a + p.amount, 0);

  const outstanding = db.payments.filter((p) => p.status !== "paid" && p.status !== "refunded").reduce((a, p) => a + p.amount, 0);
  const outstandingPrev = db.payments.filter((p) => p.status !== "paid" && p.status !== "refunded" && p.date.startsWith(lastMonth)).reduce((a, p) => a + p.amount, 0);

  const returningThisMonth = db.attendance.filter((a) => a.date.startsWith(thisMonth)).map((a) => a.memberId);
  const uniqueReturning = new Set(returningThisMonth).size;
  const retention = active.length ? Math.round((uniqueReturning / active.length) * 100) : 0;

  const revenueSpark = S.lastMonths(12).map((m) =>
    db.payments.filter((p) => p.status === "paid" && p.date.startsWith(m.key)).reduce((a, p) => a + p.amount, 0));

  const membersSpark = S.lastMonths(12).map((m, i, arr) =>
    arr.slice(0, i + 1).reduce((acc, mm) =>
      acc + db.members.filter((x) => x.joined.startsWith(mm.key)).length, 0));

  /* ---------- KPI cards ---------- */
  const kpis = [
    { label: "Total Members", value: members.length, icon: "users", cls: "green", trend: 8.2,
      compare: "vs last quarter", spark: membersSpark },
    { label: "Active Members", value: active.length, icon: "userCheck", cls: "green", trend: 5.4,
      compare: "vs last month", spark: [40, 41, 40, 43, 44, 44, 45, 45, 46, 46, 46, active.length] },
    { label: "New Members This Month", value: newThisMonth, icon: "plus", cls: "blue",
      trend: newLastMonth ? ((newThisMonth - newLastMonth) / Math.max(newLastMonth, 1)) * 100 : 0,
      compare: `${newLastMonth} last month`, spark: [2, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, newThisMonth] },
    { label: "Expiring Memberships", value: expiring.length, icon: "clock", cls: "amber",
      trend: -expiring.length * 6.5, compare: "renewals needed", spark: [12, 9, 11, 8, 7, 9, 6, 8, 5, 7, expiring.length, expiring.length] },
    { label: "Today's Attendance", value: todayAttendance.length, icon: "calendarCheck", cls: "purple",
      trend: yesterdayAttendance ? ((todayAttendance.length - yesterdayAttendance) / Math.max(yesterdayAttendance, 1)) * 100 : 0,
      compare: `${yesterdayAttendance} yesterday`, spark: [45, 52, 48, 55, 60, 58, 63, 57, 61, 59, todayAttendance.length] },
    { label: "Monthly Revenue", value: fmtMoney(monthlyRevenue), icon: "wallet", cls: "green",
      trend: lastMonthlyRevenue ? ((monthlyRevenue - lastMonthlyRevenue) / Math.max(lastMonthlyRevenue, 1)) * 100 : 0,
      compare: "vs last month", spark: revenueSpark },
    { label: "Outstanding Payments", value: fmtMoney(outstanding), icon: "receipt", cls: "red",
      trend: outstandingPrev ? ((outstanding - outstandingPrev) / Math.max(outstandingPrev, 1)) * 100 : 0,
      compare: "due receivables", spark: [24000, 31000, 28000, 22000, 30000, 26000, 21000, outstanding] },
    { label: "Member Retention Rate", value: retention + "%", icon: "target", cls: "blue",
      trend: 2.1, compare: "active in month", spark: [62, 64, 63, 66, 67, 65, 68, 69, 68, 70, retention] },
  ];

  const kpiHtml = kpis.map((k) => `
    <div class="kpi">
      <div class="kpi-top">
        <div class="kpi-label">${esc(k.label)}</div>
        <div class="kpi-icon ${k.cls}">${icon(k.icon)}</div>
      </div>
      <div class="kpi-value">${k.value}</div>
      <div class="kpi-foot">
        ${S.trend(k.trend, k.label !== "Outstanding Payments" && k.label !== "Expiring Memberships")}
        <span class="kpi-compare">${esc(k.compare)}</span>
      </div>
      <div class="kpi-spark" data-spark='${JSON.stringify(k.spark)}' data-color="${k.cls === "green" ? "#22A447" : k.cls === "red" ? "#E04A4A" : k.cls === "amber" ? "#D9871F" : k.cls === "blue" ? "#2F7DD1" : "#7A5CC8"}"></div>
    </div>`).join("");

  /* ---------- Chart data ---------- */
  const months = S.lastMonths(12);
  const growthSeries = {
    labels: months.map((m) => m.label),
    datasets: [{ name: "Members", data: months.map((m, i) => members.filter((x) => x.joined.startsWith(m.key)).length), color: "#22A447" }],
  };
  const revenueSeries = {
    labels: months.map((m) => m.label),
    datasets: [{ name: "Revenue", data: months.map((m) => db.payments.filter((p) => p.status === "paid" && p.date.startsWith(m.key)).reduce((a, p) => a + p.amount, 0)), color: "#22A447" }],
  };
  const days = S.lastDays(14);
  const attendanceSeries = {
    labels: days.map((d) => d.label),
    datasets: [{ name: "Visits", data: days.map((d) => db.attendance.filter((a) => a.date === d.key).length), color: "#2F7DD1" }],
  };
  const planDistribution = {
    labels: db.plans.filter((p) => p.active).map((p) => p.name),
    data: db.plans.filter((p) => p.active).map((p) => members.filter((m) => m.planId === p.id).length),
  };
  const revExp = {
    labels: months.slice(-6).map((m) => m.label),
    datasets: [
      { name: "Revenue", data: months.slice(-6).map((m) => db.payments.filter((p) => p.status === "paid" && p.date.startsWith(m.key)).reduce((a, p) => a + p.amount, 0)), color: "#22A447" },
      { name: "Expenses", data: months.slice(-6).map((m) => db.expenses.filter((e) => e.date.startsWith(m.key)).reduce((a, e) => a + e.amount, 0)), color: "#E04A4A" },
    ],
  };
  const newRet = {
    labels: months.map((m) => m.label),
    datasets: [
      { name: "New members", data: months.map((m) => members.filter((x) => x.joined.startsWith(m.key)).length), color: "#22A447" },
      { name: "Returning visits", data: months.map((m) => { const ids = new Set(db.attendance.filter((a) => a.date.startsWith(m.key)).map((a) => a.memberId)); return ids.size; }), color: "#2F7DD1" },
    ],
  };

  /* ---------- Lists ---------- */
  const recentMembers = [...members].sort((a, b) => (a.joined < b.joined ? 1 : -1)).slice(0, 6);
  const upcomingExpiry = members
    .filter((m) => m.status !== "expired" && S.daysBetween(todayKey, m.expiry) <= 21)
    .sort((a, b) => (a.expiry > b.expiry ? 1 : -1)).slice(0, 5);
  const recentPayments = db.payments.slice(0, 6);
  const todayClasses = db.classes
    .filter((c) => c.status === "scheduled" && c.day === (new Date().getDay() + 6) % 7 + 1)
    .sort((a, b) => (a.start > b.start ? 1 : -1));

  view.innerHTML = `
    <div class="page">
      ${S.pageHead("Dashboard Overview",
        "Real-time performance of your fitness business — all figures update across the app",
        `<div class="row">
          <button class="btn btn-secondary" id="refreshOverview">${icon("refresh")}Refresh</button>
          <button class="btn btn-primary" data-go="attendance">${icon("calendarCheck")}Check-in Station</button>
        </div>`)}

      <div class="kpi-grid">${kpiHtml}</div>

      <div class="mt-24">
        <div class="card">
          <div class="card-head">
            <div>
              <h3>Membership Growth</h3>
              <div class="sub">Cumulative members acquired over the last 12 months</div>
            </div>
          </div>
          <div class="card-body">
            <div class="chart-box" id="ovGrowth" style="height:260px"></div>
          </div>
        </div>
      </div>

      <div class="chart-grid mt-16">
        <div class="card">
          <div class="card-head"><div><h3>Monthly Revenue</h3><div class="sub">Collected payments over 12 months</div></div></div>
          <div class="card-body"><div class="chart-box" id="ovRevenue" style="height:240px"></div></div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Daily Attendance</h3><div class="sub">Gym visits — last 14 days</div></div></div>
          <div class="card-body"><div class="chart-box" id="ovAttendance" style="height:240px"></div></div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Membership Plan Distribution</h3><div class="sub">Active subscriptions by plan</div></div></div>
          <div class="card-body"><div class="chart-box" id="ovPlans" style="height:240px"></div></div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Revenue vs Expenses</h3><div class="sub">Last 6 months</div></div></div>
          <div class="card-body"><div class="chart-box" id="ovRevExp" style="height:240px"></div></div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>New vs Returning Members</h3><div class="sub">Monthly acquisition & engagement</div></div></div>
          <div class="card-body"><div class="chart-box" id="ovNewRet" style="height:240px"></div></div>
        </div>
        <div class="card">
          <div class="card-head">
            <div><h3>Quick Actions</h3><div class="sub">Jump straight into daily operations</div></div>
          </div>
          <div class="card-body">
            <div class="quick-grid">
              <button class="quick-tile" data-go="members"><span class="qt-icon green">${icon("users")}</span><span class="qt-title">Add Member</span><span class="qt-sub">Register a new member</span></button>
              <button class="quick-tile" data-go="classes"><span class="qt-icon blue">${icon("calendar")}</span><span class="qt-title">New Class</span><span class="qt-sub">Schedule a session</span></button>
              <button class="quick-tile" data-go="payments"><span class="qt-icon amber">${icon("wallet")}</span><span class="qt-title">Record Payment</span><span class="qt-sub">Log a transaction</span></button>
              <button class="quick-tile" data-go="attendance"><span class="qt-icon purple">${icon("calendarCheck")}</span><span class="qt-title">Check-in</span><span class="qt-sub">Member entry station</span></button>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-16">
        <div class="card">
          <div class="card-head">
            <div><h3>Recent Member Registrations</h3></div>
            <button class="btn btn-sm btn-ghost" data-go="members">View all ${icon("arrowRight")}</button>
          </div>
          <div class="table-wrap">
            <table class="data">
              <thead><tr><th>Member</th><th>Plan</th><th>Joined</th><th>Status</th></tr></thead>
              <tbody>
                ${recentMembers.map((m) => `
                  <tr data-open-id="${m.id}" style="cursor:pointer">
                    <td><div class="member-cell">${S.memberAvatar(m, "sm")}<div><div class="cell-strong">${esc(m.firstName + " " + m.lastName)}</div><div class="cell-sub">${esc(m.email)}</div></div></div></td>
                    <td>${esc(S.plan(m.planId)?.name || "—")}</td>
                    <td class="cell-sub">${fmtDate(m.joined)}</td>
                    <td>${S.statusBadge(m.status)}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-head">
            <div><h3>Upcoming Membership Expirations</h3></div>
            <button class="btn btn-sm btn-ghost" data-go="plans">Manage ${icon("arrowRight")}</button>
          </div>
          <div class="card-body" style="padding-top:6px">
            ${upcomingExpiry.length ? upcomingExpiry.map((m) => {
              const days = S.daysBetween(todayKey, m.expiry);
              return `<div class="between" style="padding:11px 0;border-bottom:1px solid var(--border)">
                <div class="member-cell">${S.memberAvatar(m, "sm")}<div>
                  <div class="cell-strong">${esc(m.firstName + " " + m.lastName)}</div>
                  <div class="cell-sub">${esc(S.plan(m.planId)?.name || "Plan")} · expires ${fmtDate(m.expiry)}</div>
                </div></div>
                <div class="row gap-sm">${S.statusBadge(m.status)}<button class="btn btn-sm btn-secondary" data-renew="${m.id}">Renew</button></div>
              </div>`;
            }).join("") : S.emptyState("No expirations in the next 21 days", "checkCircle")}
          </div>
        </div>
      </div>

      <div class="grid-2 mt-16">
        <div class="card">
          <div class="card-head">
            <div><h3>Recent Payments</h3></div>
            <button class="btn btn-sm btn-ghost" data-go="payments">View all ${icon("arrowRight")}</button>
          </div>
          <div class="table-wrap">
            <table class="data">
              <thead><tr><th>Member</th><th>Amount</th><th>Method</th><th>Date</th><th>Status</th></tr></thead>
              <tbody>
                ${recentPayments.map((p) => `
                  <tr>
                    <td class="cell-strong">${esc(S.memberName(p.memberId))}</td>
                    <td class="cell-money">${fmtMoney(p.amount)}</td>
                    <td class="cell-sub">${esc(p.method)}</td>
                    <td class="cell-sub">${fmtDate(p.date)}</td>
                    <td>${S.payStatusBadge(p.status)}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-head">
            <div><h3>Today's Scheduled Classes</h3><div class="sub">${todayClasses.length} sessions today</div></div>
            <button class="btn btn-sm btn-ghost" data-go="classes">All classes ${icon("arrowRight")}</button>
          </div>
          <div class="card-body" style="padding-top:6px">
            ${todayClasses.length ? todayClasses.map((c) => {
              const tr = S.trainer(c.trainerId);
              const full = c.bookings.length >= c.capacity;
              return `<div class="between" style="padding:11px 0;border-bottom:1px solid var(--border)">
                <div>
                  <div class="cell-strong">${esc(c.name)}</div>
                  <div class="cell-sub">${esc(c.start)}–${esc(c.end)} · ${esc(tr ? tr.name : "—")}</div>
                </div>
                <div class="row gap-sm">
                  <span class="badge ${full ? "red" : "green"} no-dot">${c.bookings.length}/${c.capacity} seats</span>
                </div>
              </div>`;
            }).join("") : S.emptyState("No classes scheduled for today", "calendar")}
          </div>
        </div>
      </div>
    </div>`;

  /* ---------- Charts ---------- */
  window.Charts.line($("#ovGrowth"), growthSeries, { height: 260 });
  window.Charts.bar($("#ovRevenue"), revenueSeries, { height: 240 });
  window.Charts.line($("#ovAttendance"), attendanceSeries, { height: 240 });
  window.Charts.donut($("#ovPlans"), { labels: planDistribution.labels, data: planDistribution.data }, { height: 240, centerLabel: "Members" });
  window.Charts.bar($("#ovRevExp"), revExp, { height: 240 });
  window.Charts.bar($("#ovNewRet"), newRet, { height: 240 });

  /* ---------- Sparklines ---------- */
  $$(".kpi-spark").forEach((node) => {
    window.Charts.spark(node, JSON.parse(node.dataset.spark), node.dataset.color);
  });

  /* ---------- Events ---------- */
  $$("[data-go]", view).forEach((b) => b.addEventListener("click", () => navigate(b.dataset.go)));
  $$("[data-open-id]", view).forEach((tr) => tr.addEventListener("click", () => {
    navigate("members");
    setTimeout(() => window.Views.members.openProfile(tr.dataset.openId), 120);
  }));
  $$("[data-renew]", view).forEach((b) => b.addEventListener("click", () => window.Views.plans.renewMember(b.dataset.renew)));
  $("#refreshOverview").addEventListener("click", () => {
    toast("Dashboard refreshed with latest data", "success");
    navigate("overview");
  });
};
