/* =====================================================================
   TW Fitness Management — Reports (with date filters & CSV export)
   ===================================================================== */
window.Views = window.Views || {};
window.Views.reports = function ({ view, toast, persist, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney, fmtDate } = window.UI;
  const db = App.db;

  const REPORTS = [
    { id: "growth", label: "Membership Growth", icon: "users", desc: "Member acquisition over time" },
    { id: "expiration", label: "Membership Expiration", icon: "clock", desc: "Expiring & expired members" },
    { id: "attendance", label: "Attendance", icon: "calendarCheck", desc: "Visit volume & peak hours" },
    { id: "revenue", label: "Revenue", icon: "wallet", desc: "Income collection trend" },
    { id: "outstanding", label: "Outstanding Payments", icon: "receipt", desc: "Receivables breakdown" },
    { id: "trainer", label: "Trainer Performance", icon: "medal", desc: "Coach metrics comparison" },
    { id: "retention", label: "Member Retention", icon: "target", desc: "Engagement & churn" },
  ];

  let state = { report: "growth", range: 90 };

  function rangeStart() {
    const d = new Date();
    d.setDate(d.getDate() - state.range);
    return d.toISOString().slice(0, 10);
  }

  function exportCSV(filename, rows) {
    if (!rows.length) { toast("Nothing to export", "warn"); return; }
    const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = rows.map((r) => r.map(escCsv).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast(`Exported ${rows.length - 1} rows to CSV`, "success");
  }

  /* ---- report data builders: return {chartSeries, tableRows, summary} ---- */
  function buildReport() {
    const start = rangeStart();
    const months = S.lastMonths(state.range > 365 ? 12 : Math.min(12, Math.ceil(state.range / 30)));

    switch (state.report) {
      case "growth": {
        const labels = months.map((m) => m.label);
        const data = months.map((m) => db.members.filter((x) => x.joined.startsWith(m.key)).length);
        return {
          summary: [["Total members", db.members.length], ["In range", db.members.filter((m) => m.joined >= start).length]],
          series: { labels, datasets: [{ name: "New members", data, color: "#22A447" }] },
          chart: "bar",
          rows: [["Month", "New Members"], ...months.map((m, i) => [m.key, data[i]])],
          filename: "membership-growth.csv",
        };
      }
      case "expiration": {
        const upcoming = db.members.filter((m) => m.expiry >= start && m.status !== "expired").sort((a, b) => (a.expiry > b.expiry ? 1 : -1));
        const expired = db.members.filter((m) => m.expiry < start && m.status === "expired");
        const months2 = S.lastMonths(6);
        const expData = months2.map((m) => db.members.filter((x) => x.expiry.startsWith(m.key)).length);
        return {
          summary: [["Expiring (upcoming)", upcoming.length], ["Expired", expired.length], ["Renewal rate", db.members.length ? Math.round(db.members.filter((m) => m.status === "active").length / db.members.length * 100) + "%" : "—"]],
          series: { labels: months2.map((m) => m.label), datasets: [{ name: "Expirations", data: expData, color: "#D9871F" }] },
          chart: "bar",
          rows: [["Member", "Plan", "Expiry", "Status"], ...upcoming.map((m) => [`${m.firstName} ${m.lastName}`, S.plan(m.planId)?.name || "—", m.expiry, m.status])],
          filename: "membership-expirations.csv",
        };
      }
      case "attendance": {
        const days = S.lastDays(Math.min(90, state.range));
        return {
          summary: [["Total visits", db.attendance.filter((a) => a.date >= start).length], ["Avg daily visits", Math.round(db.attendance.filter((a) => a.date >= start).length / Math.min(90, state.range))]],
          series: { labels: days.map((d) => d.label), datasets: [{ name: "Visits", data: days.map((d) => db.attendance.filter((a) => a.date === d.key).length), color: "#22A447" }] },
          chart: "line",
          rows: [["Date", "Visits"], ...days.map((d) => [d.key, db.attendance.filter((a) => a.date === d.key).length])],
          filename: "attendance-report.csv",
        };
      }
      case "revenue": {
        const months3 = S.lastMonths(state.range > 365 ? 12 : Math.min(12, Math.ceil(state.range / 30)));
        const rev = months3.map((m) => db.payments.filter((p) => p.status === "paid" && p.date.startsWith(m.key)).reduce((a, p) => a + p.amount, 0));
        return {
          summary: [["Total revenue", fmtMoney(rev.reduce((a, b) => a + b, 0))], ["Avg monthly", fmtMoney(Math.round(rev.reduce((a, b) => a + b, 0) / rev.length))], ["Transactions", db.payments.filter((p) => p.date >= start).length]],
          series: { labels: months3.map((m) => m.label), datasets: [{ name: "Revenue", data: rev, color: "#22A447" }] },
          chart: "line",
          rows: [["Month", "Revenue"], ...months3.map((m, i) => [m.key, rev[i]])],
          filename: "revenue-report.csv",
        };
      }
      case "outstanding": {
        const pend = db.payments.filter((p) => (p.status === "pending" || p.status === "overdue") && p.date >= start);
        return {
          summary: [["Outstanding total", fmtMoney(pend.reduce((a, p) => a + p.amount, 0))], ["Pending", fmtMoney(pend.filter((p) => p.status === "pending").reduce((a, p) => a + p.amount, 0))], ["Overdue", fmtMoney(pend.filter((p) => p.status === "overdue").reduce((a, p) => a + p.amount, 0))]],
          series: null,
          chart: null,
          rows: [["Member", "Amount", "Date", "Status", "Method"], ...pend.map((p) => [S.memberName(p.memberId), p.amount, p.date, p.status, p.method])],
          filename: "outstanding-payments.csv",
        };
      }
      case "trainer": {
        const perf = db.trainers.map((t) => {
          const cls = db.classes.filter((c) => c.trainerId === t.id);
          const rev = db.payments.filter((p) => p.status === "paid" && t.assignedMembers.includes(p.memberId)).reduce((a, p) => a + p.amount, 0);
          return { name: t.name, specialization: t.specialization, members: t.assignedMembers.length, classes: cls.length, rating: t.rating, performance: t.performance, revenue: rev };
        }).sort((a, b) => b.performance - a.performance);
        return {
          summary: [["Top performer", perf[0]?.name || "—"], ["Avg performance", Math.round(perf.reduce((a, t) => a + t.performance, 0) / perf.length) + "%"], ["Total revenue driven", fmtMoney(perf.reduce((a, t) => a + t.revenue, 0))]],
          series: { labels: perf.map((t) => t.name), datasets: [{ name: "Performance %", data: perf.map((t) => t.performance), color: "#22A447" }, { name: "Rating", data: perf.map((t) => Math.round(t.rating * 20)), color: "#2F7DD1" }] },
          chart: "bar",
          rows: [["Trainer", "Specialization", "Members", "Classes", "Rating", "Performance %", "Revenue"], ...perf.map((t) => [t.name, t.specialization, t.members, t.classes, t.rating, t.performance + "%", t.revenue])],
          filename: "trainer-performance.csv",
        };
      }
      case "retention": {
        const months4 = S.lastMonths(6);
        const retained = months4.map((m) => {
          const ids = new Set(db.attendance.filter((a) => a.date.startsWith(m.key)).map((a) => a.memberId));
          return { label: m.label, key: m.key, visits: ids.size, newOnes: db.members.filter((x) => x.joined.startsWith(m.key)).length };
        });
        const active = db.members.filter((m) => m.status === "active").length;
        return {
          summary: [["Active members", active], ["Retention (last 90d)", db.members.length ? Math.round(db.attendance.filter((a) => a.date >= rangeStart()).filter((a, i, arr) => i === arr.findIndex((x) => x.memberId === a.memberId)).length / active * 100) + "%" : "—"], ["Avg monthly visits", Math.round(retained.reduce((a, r) => a + r.visits, 0) / retained.length)]],
          series: { labels: retained.map((r) => r.label), datasets: [{ name: "Visiting members", data: retained.map((r) => r.visits), color: "#22A447" }, { name: "New members", data: retained.map((r) => r.newOnes), color: "#2F7DD1" }] },
          chart: "bar",
          rows: [["Month", "Visiting members", "New members"], ...retained.map((r) => [r.key, r.visits, r.newOnes])],
          filename: "member-retention.csv",
        };
      }
    }
  }

  function render() {
    const r = buildReport();
    const meta = REPORTS.find((x) => x.id === state.report);

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Reports", "Business analytics with date filters and CSV export",
          `<div class="row gap-sm">
            <select class="select-pill" id="rangeSel">
              ${[["30:Last 30 days"], ["90:Last 90 days"], ["180:Last 6 months"], ["365:Last year"]].map((o) =>
                `<option value="${o[0]}" ${state.range == o[0] ? "selected" : ""}>${o[1]}</option>`).join("")}
            </select>
            <button class="btn btn-primary" id="exportCsv">${icon("download")}Export CSV</button>
          </div>`)}

        <div class="toolbar">
          <div class="tabs" id="reportTabs">
            ${REPORTS.map((x) => `<button class="tab ${state.report === x.id ? "active" : ""}" data-report="${x.id}">${icon(x.icon)} ${x.label}</button>`).join("")}
          </div>
        </div>

        <div class="card" style="margin-bottom:16px">
          <div class="card-body" style="padding:18px 20px">
            <div class="row" style="gap:14px;align-items:flex-start">
              <span class="kpi-icon green" style="width:44px;height:44px;flex-shrink:0">${icon(meta.icon)}</span>
              <div style="flex:1">
                <h3 style="font-size:16px;font-weight:750">${esc(meta.label)}</h3>
                <p class="tiny muted" style="margin-top:2px">${esc(meta.desc)} · range: ${state.range} days</p>
              </div>
              <div class="row" style="gap:22px;flex-wrap:wrap">
                ${r.summary.map(([k, v]) => `<div><div class="tiny muted">${esc(k)}</div><div class="strong" style="font-size:17px">${v}</div></div>`).join("")}
              </div>
            </div>
          </div>
        </div>

        ${r.chart ? `<div class="card mb-16" style="margin-bottom:16px">
          <div class="card-head"><div><h3>${esc(meta.label)} Trend</h3></div></div>
          <div class="card-body"><div class="chart-box" id="reportChart" style="height:300px"></div></div>
        </div>` : ""}

        <div class="card">
          <div class="card-head">
            <div><h3>${esc(meta.label)} — Detail</h3><div class="sub">${r.rows.length - 1} record(s)</div></div>
          </div>
          <div class="table-wrap">
            <table class="data">
              <thead><tr>${r.rows[0].map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
              <tbody>
                ${r.rows.slice(1).map((row) => `<tr>${row.map((c, i) => `<td class="${i === 0 ? "cell-strong" : "cell-sub"}">${esc(c)}</td>`).join("")}</tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    if (r.chart && $("#reportChart")) {
      if (r.chart === "line") window.Charts.line($("#reportChart"), r.series, { height: 300 });
      else window.Charts.bar($("#reportChart"), r.series, { height: 300 });
    }

    $$("[data-report]", view).forEach((b) => b.addEventListener("click", () => { state.report = b.dataset.report; render(); }));
    $("#rangeSel").addEventListener("change", (e) => { state.range = Number(e.target.value); render(); });
    $("#exportCsv").addEventListener("click", () => exportCSV(r.filename, r.rows));
  }

  render();
};
