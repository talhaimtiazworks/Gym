/* =====================================================================
   TW Fitness Management — Payments & Finances
   ===================================================================== */
window.Views = window.Views || {};
window.Views.payments = function ({ view, toast, persist, navigate, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney, fmtDate } = window.UI;
  const db = App.db;

  let state = { q: "", status: "all", method: "all", page: 1, perPage: 10 };

  const thisMonthKey = new Date().toISOString().slice(0, 7);

  function metrics() {
    const paid = db.payments.filter((p) => p.status === "paid");
    const totalRev = paid.reduce((a, p) => a + p.amount, 0);
    const monthRev = paid.filter((p) => p.date.startsWith(thisMonthKey)).reduce((a, p) => a + p.amount, 0);
    const outstanding = db.payments.filter((p) => p.status === "pending" || p.status === "overdue").reduce((a, p) => a + p.amount, 0);
    const overdue = db.payments.filter((p) => p.status === "overdue").reduce((a, p) => a + p.amount, 0);
    const byMethod = {};
    paid.forEach((p) => { byMethod[p.method] = (byMethod[p.method] || 0) + p.amount; });
    return { totalRev, monthRev, outstanding, overdue, byMethod };
  }

  function filtered() {
    let list = db.payments;
    if (state.q) {
      const q = state.q.toLowerCase();
      list = list.filter((p) => {
        const m = S.member(p.memberId);
        return m && `${m.firstName} ${m.lastName}`.toLowerCase().includes(q);
      });
    }
    if (state.status !== "all") list = list.filter((p) => p.status === state.status);
    if (state.method !== "all") list = list.filter((p) => p.method === state.method);
    return list;
  }

  function render() {
    const m = metrics();
    const months = S.lastMonths(12);
    const revenueSeries = {
      labels: months.map((x) => x.label),
      datasets: [{ name: "Revenue", data: months.map((x) => db.payments.filter((p) => p.status === "paid" && p.date.startsWith(x.key)).reduce((a, p) => a + p.amount, 0)), color: "#22A447" }],
    };
    const revExp = {
      labels: months.slice(-6).map((x) => x.label),
      datasets: [
        { name: "Revenue", data: months.slice(-6).map((x) => db.payments.filter((p) => p.status === "paid" && p.date.startsWith(x.key)).reduce((a, p) => a + p.amount, 0)), color: "#22A447" },
        { name: "Expenses", data: months.slice(-6).map((x) => db.expenses.filter((e) => e.date.startsWith(x.key)).reduce((a, e) => a + e.amount, 0)), color: "#E04A4A" },
      ],
    };
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / state.perPage));
    state.page = Math.min(state.page, pages);
    const slice = list.slice((state.page - 1) * state.perPage, state.page * state.perPage);

    const methodEntries = Object.entries(m.byMethod);
    const methodTotal = methodEntries.reduce((a, [, v]) => a + v, 0) || 1;

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Payments", "Revenue collection, outstanding receivables and membership invoices",
          `<button class="btn btn-primary" id="recordPay">${icon("plus")}Record Payment</button>`)}

        <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:16px">
          <div class="kpi">
            <div class="kpi-top"><div class="kpi-label">Total Revenue</div><div class="kpi-icon green">${icon("wallet")}</div></div>
            <div class="kpi-value">${fmtMoney(m.totalRev)}</div>
            <div class="kpi-foot"><span class="kpi-trend up">${icon("trendingUp")}12.4%</span><span class="kpi-compare">all-time collected</span></div>
          </div>
          <div class="kpi">
            <div class="kpi-top"><div class="kpi-label">Monthly Revenue</div><div class="kpi-icon blue">${icon("chart")}</div></div>
            <div class="kpi-value">${fmtMoney(m.monthRev)}</div>
            <div class="kpi-foot"><span class="kpi-trend up">${icon("trendingUp")}8.1%</span><span class="kpi-compare">vs last month</span></div>
          </div>
          <div class="kpi">
            <div class="kpi-top"><div class="kpi-label">Outstanding Payments</div><div class="kpi-icon red">${icon("receipt")}</div></div>
            <div class="kpi-value">${fmtMoney(m.outstanding)}</div>
            <div class="kpi-foot"><span class="kpi-trend down">${icon("trendingDown")}${m.outstanding > 40000 ? "6.2%" : "2.1%"}</span><span class="kpi-compare">pending + overdue</span></div>
          </div>
          <div class="kpi">
            <div class="kpi-top"><div class="kpi-label">Overdue Amount</div><div class="kpi-icon amber">${icon("alert")}</div></div>
            <div class="kpi-value">${fmtMoney(m.overdue)}</div>
            <div class="kpi-foot"><span class="kpi-compare">requires follow-up</span></div>
          </div>
        </div>

        <div class="chart-grid">
          <div class="card">
            <div class="card-head"><div><h3>Monthly Revenue</h3><div class="sub">Collected over 12 months</div></div></div>
            <div class="card-body"><div class="chart-box" id="payRevenue" style="height:250px"></div></div>
          </div>
          <div class="card">
            <div class="card-head"><div><h3>Payment Methods</h3><div class="sub">Share of collected revenue</div></div></div>
            <div class="card-body">
              <div class="chart-box" id="payMethods" style="height:170px"></div>
              <div class="chart-legend" id="payMethodLegend"></div>
            </div>
          </div>
        </div>

        <div class="card mt-16">
          <div class="card-head">
            <div><h3>Revenue vs Expenses</h3><div class="sub">Profit analysis — last 6 months</div></div>
            <button class="btn btn-sm btn-ghost" data-go="expenses">Expenses ${icon("arrowRight")}</button>
          </div>
          <div class="card-body">
            <div class="chart-box" id="payRevExp" style="height:240px"></div>
            <div class="stat-strip mt-16" style="border:1px solid var(--border);border-radius:12px;overflow:hidden;margin-top:16px">
              <div class="ss-item"><div class="ss-label">6-mo Revenue</div><div class="ss-value">${fmtMoney(revExp.datasets[0].data.reduce((a, b) => a + b, 0))}</div></div>
              <div class="ss-item"><div class="ss-label">6-mo Expenses</div><div class="ss-value">${fmtMoney(revExp.datasets[1].data.reduce((a, b) => a + b, 0))}</div></div>
              <div class="ss-item"><div class="ss-label">Net Profit</div><div class="ss-value" style="color:var(--green)">${fmtMoney(revExp.datasets[0].data.reduce((a, b) => a + b, 0) - revExp.datasets[1].data.reduce((a, b) => a + b, 0))}</div></div>
            </div>
          </div>
        </div>

        <div class="card mt-16">
          <div class="card-head"><div><h3>Payment History</h3><div class="sub">All transactions across members</div></div></div>
          <div class="card-body" style="padding-bottom:0">
            <div class="toolbar" style="margin-bottom:0">
              <div class="tb-search" style="position:relative;flex:1">
                <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-muted)">${icon("search").replace("<svg", '<svg width="17" height="17"')}</span>
                <input id="pSearch" type="text" placeholder="Search by member name…" value="${esc(state.q)}" />
              </div>
              <select class="select-pill" id="pStatus">
                ${["all:All statuses", "paid:Paid", "pending:Pending", "overdue:Overdue", "refunded:Refunded"].map((o) =>
                  `<option value="${o.split(":")[0]}" ${state.status === o.split(":")[0] ? "selected" : ""}>${o.split(":")[1]}</option>`).join("")}
              </select>
              <select class="select-pill" id="pMethod">
                ${["all", "Card", "Cash", "Bank Transfer", "JazzCash"].map((o) =>
                  `<option value="${o}" ${state.method === o ? "selected" : ""}>${o === "all" ? "All methods" : o}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="table-wrap" style="border-top:1px solid var(--border)">
            ${slice.length ? `<table class="data">
              <thead><tr><th>Member</th><th>Type</th><th>Amount</th><th>Method</th><th>Date</th><th>Status</th><th style="text-align:right">Invoice</th></tr></thead>
              <tbody>${slice.map((p) => {
                const mem = S.member(p.memberId);
                return `<tr>
                  <td class="cell-strong">${esc(mem ? mem.firstName + " " + mem.lastName : "—")}</td>
                  <td class="cell-sub">${esc(p.type)}</td>
                  <td class="cell-money">${fmtMoney(p.amount)}</td>
                  <td class="cell-sub">${esc(p.method)}</td>
                  <td class="cell-sub">${fmtDate(p.date)}</td>
                  <td>${S.payStatusBadge(p.status)}</td>
                  <td><div class="row-actions"><button class="row-act" data-invoice="${p.id}" title="Invoice">${icon("receipt")}</button></div></td>
                </tr>`;
              }).join("")}</tbody>
            </table>` : S.emptyState("No payments match your filters", "wallet")}
          </div>
          ${list.length > state.perPage ? `
            <div class="between" style="padding:14px 20px;border-top:1px solid var(--border)">
              <span class="tiny muted">Showing ${(state.page - 1) * state.perPage + 1}–${Math.min(state.page * state.perPage, list.length)} of ${list.length}</span>
              <div class="row gap-sm">
                <button class="btn btn-sm btn-secondary" id="payPrev" ${state.page <= 1 ? "disabled" : ""}>Previous</button>
                <span class="tiny strong">Page ${state.page} / ${pages}</span>
                <button class="btn btn-sm btn-secondary" id="payNext" ${state.page >= pages ? "disabled" : ""}>Next</button>
              </div>
            </div>` : ""}
        </div>
      </div>`;

    window.Charts.line($("#payRevenue"), revenueSeries, { height: 250 });
    window.Charts.bar($("#payRevExp"), revExp, { height: 240 });
    window.Charts.donut($("#payMethods"), { labels: methodEntries.map(([k]) => k), data: methodEntries.map(([, v]) => v) }, { height: 170, centerLabel: "Methods", legend: false });
    /* custom legend for methods */
    const lg = $("#payMethodLegend");
    const colors = window.Charts.PALETTE;
    lg.innerHTML = methodEntries.map(([k, v], i) =>
      `<div class="lg"><span class="sw" style="background:${colors[i % colors.length]}"></span>${esc(k)} <b style="margin-left:4px;color:var(--text)">${Math.round(v / methodTotal * 100)}%</b></div>`).join("");

    $("#pSearch").addEventListener("input", (e) => { state.q = e.target.value.trim(); state.page = 1; render(); $("#pSearch").focus(); });
    $("#pStatus").addEventListener("change", (e) => { state.status = e.target.value; state.page = 1; render(); });
    $("#pMethod").addEventListener("change", (e) => { state.method = e.target.value; state.page = 1; render(); });
    $("#recordPay").addEventListener("click", () => window.Views.payments.recordPaymentModal());
    $$("[data-invoice]", view).forEach((b) => b.addEventListener("click", () => showInvoice(b.dataset.invoice)));
    $$("[data-go]", view).forEach((b) => b.addEventListener("click", () => navigate(b.dataset.go)));
    const pp = $("#payPrev"), nx = $("#payNext");
    if (pp) pp.addEventListener("click", () => { state.page--; render(); });
    if (nx) nx.addEventListener("click", () => { state.page++; render(); });
  }

  /* ---------- Record payment ---------- */
  window.Views.payments.recordPaymentModal = function (presetMember) {
    const body = `
      <form id="payForm">
        <div class="form-grid">
          ${window.UI.field("Member", `<select name="memberId" ${presetMember ? "disabled" : ""}>
            <option value="">Select member…</option>
            ${presetMember ? `<option value="${presetMember}" selected>${esc(S.member(presetMember)?.firstName + " " + S.member(presetMember)?.lastName)}</option>` :
              db.members.map((m) => `<option value="${m.id}">${esc(m.firstName + " " + m.lastName)} — ${esc(S.plan(m.planId)?.name || "Plan")}</option>`).join("")}
          </select>`, { required: true })}
          ${window.UI.field("Amount (PKR)", `<input type="number" name="amount" min="1" value="${presetMember ? S.plan(S.member(presetMember).planId)?.price ?? "" : ""}" required />`, { required: true })}
          ${window.UI.field("Payment Method", `<select name="method">
            <option value="Card">Card</option><option value="Cash">Cash</option>
            <option value="Bank Transfer">Bank Transfer</option><option value="JazzCash">JazzCash</option>
          </select>`)}
          ${window.UI.field("Type", `<select name="type">
            <option value="membership">Membership</option><option value="renewal">Renewal</option>
            <option value="class">Class booking</option><option value="personal">Personal training</option>
          </select>`)}
          ${window.UI.field("Date", `<input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}" required />`, { required: true })}
          ${window.UI.field("Status", `<select name="status">
            <option value="paid">Paid</option><option value="pending">Pending</option><option value="refunded">Refunded</option>
          </select>`)}
        </div>
      </form>`;

    const ctl = openModal({
      title: "Record Payment",
      subtitle: "Log a new payment transaction for a member",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="savePay">${icon("check")}Save Payment</button>`,
    });

    ctl.modal.querySelector("#savePay").addEventListener("click", () => {
      const form = ctl.modal.querySelector("#payForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());
      const rec = {
        id: S.newId("pay", "payment"), memberId: f.memberId, amount: Number(f.amount),
        method: f.method, date: f.date, status: f.status, type: f.type,
      };
      db.payments.unshift(rec);
      const member = S.member(f.memberId);
      if (member) {
        member.payments.unshift(rec);
        if (f.status === "paid") member.paymentStatus = "paid";
        else if (f.status === "pending") member.paymentStatus = "pending";
      }
      persist();
      ctl.close();
      toast(`Payment of ${fmtMoney(rec.amount)} recorded for ${member ? member.firstName + " " + member.lastName : "member"}`, "success");
      render();
    });
  };

  /* ---------- Invoice ---------- */
  function showInvoice(id) {
    const p = db.payments.find((x) => x.id === id);
    if (!p) return;
    const m = S.member(p.memberId);
    const plan = m ? S.plan(m.planId) : null;
    const body = `
      <div style="text-align:center;padding-bottom:16px;border-bottom:2px solid var(--primary);margin-bottom:18px">
        <div class="brand-mark" style="margin:0 auto 10px;width:52px;height:52px">${icon("dumbbell")}</div>
        <h3 style="font-size:19px">TW Fitness</h3>
        <p class="tiny muted">Membership invoice · Demonstration data</p>
      </div>
      <div class="detail-list">
        <div class="dl-item"><span class="dl-label">Invoice #</span><span class="dl-value">INV-${esc(p.id.toUpperCase())}</span></div>
        <div class="dl-item"><span class="dl-label">Member</span><span class="dl-value">${esc(m ? m.firstName + " " + m.lastName : "—")}</span></div>
        <div class="dl-item"><span class="dl-label">Plan</span><span class="dl-value">${esc(plan?.name || "—")}</span></div>
        <div class="dl-item"><span class="dl-label">Description</span><span class="dl-value">${esc(p.type)} payment</span></div>
        <div class="dl-item"><span class="dl-label">Date</span><span class="dl-value">${fmtDate(p.date)}</span></div>
        <div class="dl-item"><span class="dl-label">Method</span><span class="dl-value">${esc(p.method)}</span></div>
      </div>
      <div style="margin-top:18px;border:1px solid var(--border);border-radius:12px;overflow:hidden">
        <div class="between" style="padding:14px 16px"><span class="muted">Subtotal</span><span class="strong">${fmtMoney(p.amount)}</span></div>
        <div class="between" style="padding:14px 16px;border-top:1px solid var(--border)"><span class="muted">Tax</span><span class="strong">₨0</span></div>
        <div class="between" style="padding:14px 16px;background:var(--primary-soft)"><span class="strong">Total</span><span class="strong" style="font-size:18px;color:var(--primary-dark)">${fmtMoney(p.amount)}</span></div>
      </div>
      <div class="between mt-16"><span class="tiny muted">Status</span>${S.payStatusBadge(p.status)}</div>`;

    const ctl = openModal({ title: "Membership Invoice", body, footer: `<button class="btn btn-secondary" data-close>Close</button>` });
  }

  render();
};
