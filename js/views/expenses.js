/* =====================================================================
   TW Fitness Management — Expenses & Profit Analysis
   ===================================================================== */
window.Views = window.Views || {};
window.Views.expenses = function ({ view, toast, persist, navigate, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney, fmtDate } = window.UI;
  const db = App.db;

  const thisMonthKey = new Date().toISOString().slice(0, 7);
  let state = { cat: "all" };

  function metrics() {
    const total = db.expenses.reduce((a, e) => a + e.amount, 0);
    const month = db.expenses.filter((e) => e.date.startsWith(thisMonthKey)).reduce((a, e) => a + e.amount, 0);
    const months = S.lastMonths(12);
    const revenue = months.map((m) => db.payments.filter((p) => p.status === "paid" && p.date.startsWith(m.key)).reduce((a, p) => a + p.amount, 0));
    const expense = months.map((m) => db.expenses.filter((e) => e.date.startsWith(m.key)).reduce((a, e) => a + e.amount, 0));
    const net = revenue.map((r, i) => r - expense[i]);
    return { total, month, months, revenue, expense, net };
  }

  function cats() { return [...new Set(db.expenses.map((e) => e.category))].sort(); }

  function render() {
    const m = metrics();
    const catsList = cats();
    const catSeries = {
      labels: catsList,
      datasets: [{ name: "Expenses", data: catsList.map((c) => db.expenses.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0)), color: "#22A447" }],
    };
    const revExp = {
      labels: m.months.map((x) => x.label),
      datasets: [
        { name: "Revenue", data: m.revenue, color: "#22A447" },
        { name: "Expenses", data: m.expense, color: "#E04A4A" },
        { name: "Net Profit", data: m.net, color: "#2F7DD1" },
      ],
    };

    const profit = m.revenue.reduce((a, b) => a + b, 0) - m.expense.reduce((a, b) => a + b, 0);
    const margin = m.revenue.reduce((a, b) => a + b, 0) ? Math.round((profit / m.revenue.reduce((a, b) => a + b, 0)) * 100) : 0;

    const filtered = state.cat === "all" ? db.expenses : db.expenses.filter((e) => e.category === state.cat);

    const catAmounts = catsList.map((c) => db.expenses.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0));
    const topCatIdx = catAmounts.indexOf(Math.max(...catAmounts));
    const topCat = catsList[topCatIdx] || "—";

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Expenses", "Track gym costs and monitor overall profitability",
          `<button class="btn btn-primary" id="addExpense">${icon("plus")}Add Expense</button>`)}

        <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:16px">
          <div class="kpi">
            <div class="kpi-top"><div class="kpi-label">Total Expenses</div><div class="kpi-icon red">${icon("receipt")}</div></div>
            <div class="kpi-value">${fmtMoney(m.total)}</div>
            <div class="kpi-foot"><span class="kpi-trend down">${icon("trendingDown")}3.8%</span><span class="kpi-compare">last 12 months</span></div>
          </div>
          <div class="kpi">
            <div class="kpi-top"><div class="kpi-label">This Month</div><div class="kpi-icon amber">${icon("calendar")}</div></div>
            <div class="kpi-value">${fmtMoney(m.month)}</div>
            <div class="kpi-foot"><span class="kpi-compare">${fmtDate(thisMonthKey + "-01")}</span></div>
          </div>
          <div class="kpi">
            <div class="kpi-top"><div class="kpi-label">12-Month Net Profit</div><div class="kpi-icon green">${icon("trendingUp")}</div></div>
            <div class="kpi-value">${fmtMoney(profit)}</div>
            <div class="kpi-foot"><span class="kpi-trend up">${icon("trendingUp")}${margin}%</span><span class="kpi-compare">profit margin</span></div>
          </div>
          <div class="kpi">
            <div class="kpi-top"><div class="kpi-label">Largest Cost Category</div><div class="kpi-icon blue">${icon("layers")}</div></div>
            <div class="kpi-value" style="font-size:19px">${esc(topCat)}</div>
            <div class="kpi-foot"><span class="kpi-compare">top spend area</span></div>
          </div>
        </div>

        <div class="chart-grid">
          <div class="card">
            <div class="card-head"><div><h3>Profit Analysis</h3><div class="sub">Revenue vs expenses vs net — 12 months</div></div></div>
            <div class="card-body"><div class="chart-box" id="expProfit" style="height:260px"></div></div>
          </div>
          <div class="card">
            <div class="card-head"><div><h3>Expenses by Category</h3><div class="sub">All-time distribution</div></div></div>
            <div class="card-body"><div class="chart-box" id="expCats" style="height:260px"></div></div>
          </div>
        </div>

        <div class="card mt-16">
          <div class="card-head">
            <div><h3>Expense Records</h3><div class="sub">${filtered.length} entries</div></div>
          </div>
          <div class="card-body" style="padding-bottom:0">
            <div class="toolbar" style="margin-bottom:0">
              <select class="select-pill" id="expCat">
                <option value="all">All categories</option>
                ${catsList.map((c) => `<option value="${esc(c)}" ${state.cat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="table-wrap" style="border-top:1px solid var(--border)">
            ${filtered.length ? `<table class="data">
              <thead><tr><th>Date</th><th>Category</th><th>Description</th><th style="text-align:right">Amount</th><th style="text-align:right">Actions</th></tr></thead>
              <tbody>${filtered.slice(0, 40).map((e) => `
                <tr>
                  <td class="cell-sub">${fmtDate(e.date)}</td>
                  <td><span class="badge blue no-dot">${esc(e.category)}</span></td>
                  <td class="cell-strong">${esc(e.description)}</td>
                  <td class="cell-money" style="text-align:right">${fmtMoney(e.amount)}</td>
                  <td><div class="row-actions">
                    <button class="row-act" data-edit="${e.id}" title="Edit">${icon("pencil")}</button>
                    <button class="row-act danger" data-del="${e.id}" title="Delete">${icon("trash")}</button>
                  </div></td>
                </tr>`).join("")}</tbody>
            </table>` : S.emptyState("No expenses in this category", "receipt")}
          </div>
        </div>
      </div>`;

    window.Charts.bar($("#expProfit"), revExp, { height: 260 });
    window.Charts.donut($("#expCats"), { labels: catsList, data: catAmounts }, { height: 260, centerLabel: "Expenses" });

    $("#expCat").addEventListener("change", (e) => { state.cat = e.target.value; render(); });
    $("#addExpense").addEventListener("click", () => openForm());
    $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => openForm(b.dataset.edit)));
    $$("[data-del]", view).forEach((b) => b.addEventListener("click", async () => {
      const e = db.expenses.find((x) => x.id === b.dataset.del);
      const ok = await window.UI.confirmDialog({
        title: "Delete Expense", message: `Delete this ${fmtMoney(e.amount)} expense entry from ${e.category}?`,
        confirmText: "Delete", danger: true,
      });
      if (!ok) return;
      db.expenses = db.expenses.filter((x) => x.id !== e.id);
      persist();
      toast("Expense deleted", "success");
      render();
    }));
  }

  function openForm(id) {
    const e = id ? db.expenses.find((x) => x.id === id) : null;
    const catsList = cats();
    const body = `
      <form id="expForm">
        <div class="form-grid">
          ${window.UI.field("Category", `<select name="category">
            ${catsList.map((c) => `<option value="${esc(c)}" ${e?.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            ${!e ? `<option value="Other">Other</option>` : ""}
          </select>`, { required: true })}
          ${window.UI.field("Amount (PKR)", `<input type="number" name="amount" min="1" value="${e?.amount ?? ""}" required />`, { required: true })}
          ${window.UI.field("Date", `<input type="date" name="date" value="${e?.date || new Date().toISOString().slice(0, 10)}" required />`, { required: true })}
          ${window.UI.field("Description", `<input name="description" value="${esc(e?.description || "")}" required />`, { required: true })}
        </div>
      </form>`;

    const ctl = openModal({
      title: e ? "Edit Expense" : "Add Expense",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="saveExp">${icon("check")}${e ? "Save Changes" : "Add Expense"}</button>`,
    });

    ctl.modal.querySelector("#saveExp").addEventListener("click", () => {
      const form = ctl.modal.querySelector("#expForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());
      if (e) {
        Object.assign(e, { category: f.category, amount: Number(f.amount), date: f.date, description: f.description });
        toast("Expense updated", "success");
      } else {
        db.expenses.unshift({ id: S.newId("e", "expense"), category: f.category, amount: Number(f.amount), date: f.date, description: f.description });
        toast("Expense recorded", "success");
      }
      persist();
      ctl.close();
      render();
    });
  }

  render();
};
