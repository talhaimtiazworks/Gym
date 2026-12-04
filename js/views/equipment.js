/* =====================================================================
   TW Fitness Management — Equipment
   ===================================================================== */
window.Views = window.Views || {};
window.Views.equipment = function ({ view, toast, persist, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney, fmtDate } = window.UI;
  const db = App.db;

  let state = { q: "", cat: "all", status: "all" };

  function cats() { return [...new Set(db.equipment.map((e) => e.category))].sort(); }

  function filtered() {
    let list = db.equipment;
    if (state.q) {
      const q = state.q.toLowerCase();
      list = list.filter((e) => e.name.toLowerCase().includes(q) || e.category.toLowerCase().includes(q));
    }
    if (state.cat !== "all") list = list.filter((e) => e.category === state.cat);
    if (state.status !== "all") list = list.filter((e) => e.status === state.status);
    return list;
  }

  function render() {
    const list = filtered();
    const catCounts = {};
    db.equipment.forEach((e) => { catCounts[e.category] = (catCounts[e.category] || 0) + 1; });
    const maintenanceTotal = db.equipment.filter((e) => e.status === "maintenance").length;
    const fairPoor = db.equipment.filter((e) => e.condition === "fair" || e.condition === "poor").length;
    const maintCost = db.equipment.reduce((a, e) => a + e.history.reduce((x, h) => x + h.cost, 0), 0);

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Equipment", `${db.equipment.length} assets tracked · ${maintenanceTotal} in maintenance`,
          `<button class="btn btn-primary" id="addEq">${icon("plus")}Add Equipment</button>`)}

        <div class="stat-strip card" style="margin-bottom:16px">
          <div class="ss-item"><div class="ss-label">Total Assets</div><div class="ss-value">${db.equipment.length}</div></div>
          <div class="ss-item"><div class="ss-label">Operational</div><div class="ss-value" style="color:var(--green)">${db.equipment.filter((e) => e.status === "active").length}</div></div>
          <div class="ss-item"><div class="ss-label">Needs Attention</div><div class="ss-value" style="color:var(--amber)">${fairPoor}</div></div>
          <div class="ss-item"><div class="ss-label">Maintenance Spend</div><div class="ss-value">${fmtMoney(maintCost)}</div></div>
        </div>

        <div class="toolbar">
          <div class="tb-search" style="position:relative;flex:1">
            <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-muted)">${icon("search").replace("<svg", '<svg width="17" height="17"')}</span>
            <input id="eqSearch" type="text" placeholder="Search equipment…" value="${esc(state.q)}" />
          </div>
          <select class="select-pill" id="eqCat">
            <option value="all">All categories</option>
            ${cats().map((c) => `<option value="${esc(c)}" ${state.cat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
          </select>
          <select class="select-pill" id="eqStatus">
            ${["all:All statuses", "active:Operational", "maintenance:Maintenance", "retired:Retired"].map((o) =>
              `<option value="${o.split(":")[0]}" ${state.status === o.split(":")[0] ? "selected" : ""}>${o.split(":")[1]}</option>`).join("")}
          </select>
        </div>

        <div class="card">
          <div class="table-wrap">
            ${list.length ? `<table class="data">
              <thead><tr><th>Equipment</th><th>Category</th><th>Purchased</th><th>Condition</th><th>Status</th><th>Next Maintenance</th><th style="text-align:right">Actions</th></tr></thead>
              <tbody>${list.map((e) => {
                const overdue = e.nextMaintenance < new Date().toISOString().slice(0, 10);
                return `<tr data-open-id="${e.id}">
                  <td class="cell-strong">${esc(e.name)}<div class="cell-sub">${e.history.length} service records</div></td>
                  <td><span class="badge blue no-dot">${esc(e.category)}</span></td>
                  <td class="cell-sub">${fmtDate(e.purchaseDate)}</td>
                  <td>${S.condBadge(e.condition)}</td>
                  <td>${S.eqStatusBadge(e.status)}</td>
                  <td class="cell-sub" style="color:${overdue && e.status !== "maintenance" ? "var(--red)" : "inherit"}">${fmtDate(e.nextMaintenance)}${overdue && e.status !== "maintenance" ? " · overdue" : ""}</td>
                  <td>
                    <div class="row-actions">
                      <button class="row-act" data-maint="${e.id}" title="Log maintenance">${icon("wrench")}</button>
                      <button class="row-act" data-view="${e.id}" title="Details">${icon("eye")}</button>
                      <button class="row-act" data-edit="${e.id}" title="Edit">${icon("pencil")}</button>
                      <button class="row-act danger" data-del="${e.id}" title="Delete">${icon("trash")}</button>
                    </div>
                  </td>
                </tr>`;
              }).join("")}</tbody>
            </table>` : S.emptyState("No equipment matches your filters", "box")}
          </div>
        </div>
      </div>`;

    $("#eqSearch").addEventListener("input", (e) => { state.q = e.target.value.trim(); render(); $("#eqSearch").focus(); });
    $("#eqCat").addEventListener("change", (e) => { state.cat = e.target.value; render(); });
    $("#eqStatus").addEventListener("change", (e) => { state.status = e.target.value; render(); });
    $$("[data-maint]", view).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); openMaintenance(b.dataset.maint); }));
    $$("[data-view]", view).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); openDetail(b.dataset.view); }));
    $$("[data-edit]", view).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); openForm(b.dataset.edit); }));
    $$("[data-del]", view).forEach((b) => b.addEventListener("click", async (e) => {
      e.stopPropagation();
      const eq = db.equipment.find((x) => x.id === b.dataset.del);
      const ok = await window.UI.confirmDialog({
        title: "Delete Equipment", message: `Remove “${eq.name}” from the equipment register?`,
        confirmText: "Delete", danger: true,
      });
      if (!ok) return;
      db.equipment = db.equipment.filter((x) => x.id !== eq.id);
      persist();
      toast("Equipment removed", "success");
      render();
    }));
    $$("[data-open-id]", view).forEach((tr) => tr.addEventListener("click", () => openDetail(tr.dataset.openId)));
    $("#addEq").addEventListener("click", () => openForm());
  }

  /* ---------- Maintenance logging ---------- */
  function openMaintenance(id) {
    const e = db.equipment.find((x) => x.id === id);
    const body = `
      <form id="maintForm">
        <div style="margin-bottom:14px">
          <div class="cell-strong" style="font-size:16px">${esc(e.name)}</div>
          <div class="cell-sub">${esc(e.category)} · last service ${fmtDate(e.lastMaintenance)}</div>
        </div>
        <div class="form-grid">
          ${window.UI.field("Service Date", `<input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}" required />`, { required: true })}
          ${window.UI.field("Cost (PKR)", `<input type="number" name="cost" min="0" value="1500" required />`, { required: true })}
          ${window.UI.field("New Condition", `<select name="condition">
            ${["new", "good", "fair", "poor"].map((c) => `<option value="${c}" ${e.condition === c ? "selected" : ""}>${c[0].toUpperCase() + c.slice(1)}</option>`).join("")}
          </select>`)}
          ${window.UI.field("Status After Service", `<select name="status">
            <option value="active" ${e.status !== "maintenance" ? "selected" : ""}>Operational</option>
            <option value="maintenance" ${e.status === "maintenance" ? "selected" : ""}>Keep in maintenance</option>
          </select>`)}
          ${window.UI.field("Notes", `<textarea name="note">${esc("Routine service completed")}</textarea>`, { full: true })}
        </div>
      </form>`;

    const ctl = openModal({
      title: "Log Maintenance", subtitle: `${e.name} — service record`,
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="saveMaint">${icon("check")}Log Service</button>`,
    });

    ctl.modal.querySelector("#saveMaint").addEventListener("click", () => {
      const form = ctl.modal.querySelector("#maintForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());
      e.history.unshift({ date: f.date, note: f.note, cost: Number(f.cost) });
      e.lastMaintenance = f.date;
      const next = new Date(f.date);
      next.setDate(next.getDate() + (f.condition === "new" ? 120 : f.condition === "good" ? 90 : f.condition === "fair" ? 45 : 20));
      e.nextMaintenance = next.toISOString().slice(0, 10);
      e.condition = f.condition;
      e.status = f.status;
      persist();
      ctl.close();
      toast("Maintenance logged", "success");
      render();
    });
  }

  /* ---------- Detail modal ---------- */
  function openDetail(id) {
    const e = db.equipment.find((x) => x.id === id);
    if (!e) return;
    const body = `
      <div class="profile-hero">
        <span class="avatar avatar-lg" style="background:var(--primary-soft);color:var(--primary-dark)">${icon("box")}</span>
        <div class="ph-info" style="flex:1">
          <h3>${esc(e.name)}</h3>
          <p>${esc(e.category)}</p>
          <div class="row gap-sm mt-8">${S.eqStatusBadge(e.status)} ${S.condBadge(e.condition)}</div>
        </div>
      </div>
      <div class="detail-list">
        <div class="dl-item"><span class="dl-label">Purchase Date</span><span class="dl-value">${fmtDate(e.purchaseDate)}</span></div>
        <div class="dl-item"><span class="dl-label">Last Maintenance</span><span class="dl-value">${fmtDate(e.lastMaintenance)}</span></div>
        <div class="dl-item"><span class="dl-label">Next Maintenance</span><span class="dl-value">${fmtDate(e.nextMaintenance)}</span></div>
        <div class="dl-item"><span class="dl-label">Total Service Cost</span><span class="dl-value">${fmtMoney(e.history.reduce((a, h) => a + h.cost, 0))}</span></div>
      </div>
      <h4 style="margin:20px 0 12px;font-size:13.5px;font-weight:750">Maintenance History</h4>
      ${e.history.length ? `<div class="table-wrap" style="border:1px solid var(--border);border-radius:10px">
        <table class="data">
          <thead><tr><th>Date</th><th>Note</th><th style="text-align:right">Cost</th></tr></thead>
          <tbody>${e.history.map((h) => `
            <tr><td class="cell-strong">${fmtDate(h.date)}</td><td class="cell-sub">${esc(h.note)}</td><td class="cell-money" style="text-align:right">${fmtMoney(h.cost)}</td></tr>`).join("")}
          </tbody>
        </table></div>` : `<div class="tiny muted">No maintenance history.</div>`}`;

    const ctl = openModal({
      title: "Equipment Details", body,
      footer: `<button class="btn btn-secondary" data-close>Close</button>
               <button class="btn btn-primary" id="openMaint">${icon("refresh")}Log maintenance</button>`,
    });
    ctl.modal.querySelector("#openMaint").addEventListener("click", () => { ctl.close(); openMaintenance(id); });
  }

  /* ---------- Add / edit form ---------- */
  function openForm(id) {
    const e = id ? db.equipment.find((x) => x.id === id) : null;
    const catOptions = cats();
    const body = `
      <form id="eqForm">
        <div class="form-grid">
          ${window.UI.field("Equipment Name", `<input name="name" value="${esc(e?.name || "")}" required />`, { required: true })}
          ${window.UI.field("Category", `<select name="category">
            ${[...new Set([...catOptions, "Cardio", "Strength", "Functional", "Combat", "Studio"])].sort().map((c) =>
              `<option value="${esc(c)}" ${e?.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
          </select>`, { required: true })}
          ${window.UI.field("Purchase Date", `<input type="date" name="purchaseDate" value="${esc(e?.purchaseDate || new Date().toISOString().slice(0, 10))}" required />`, { required: true })}
          ${window.UI.field("Condition", `<select name="condition">
            ${["new", "good", "fair", "poor"].map((c) => `<option value="${c}" ${e?.condition === c ? "selected" : "selected"}>${c[0].toUpperCase() + c.slice(1)}</option>`).join("")}
          </select>`, { required: true })}
          ${window.UI.field("Status", `<select name="status">
            <option value="active" ${e?.status !== "maintenance" && e?.status !== "retired" ? "selected" : ""}>Operational</option>
            <option value="maintenance" ${e?.status === "maintenance" ? "selected" : ""}>Maintenance</option>
            <option value="retired" ${e?.status === "retired" ? "selected" : ""}>Retired</option>
          </select>`)}
          ${window.UI.field("Next Maintenance", `<input type="date" name="nextMaintenance" value="${esc(e?.nextMaintenance || new Date().toISOString().slice(0, 10))}" required />`, { required: true })}
        </div>
      </form>`;

    const ctl = openModal({
      title: e ? "Edit Equipment" : "Add Equipment",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="saveEq">${icon("check")}${e ? "Save Changes" : "Add Equipment"}</button>`,
    });

    ctl.modal.querySelector("#saveEq").addEventListener("click", () => {
      const form = ctl.modal.querySelector("#eqForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());
      if (e) {
        Object.assign(e, { name: f.name, category: f.category, purchaseDate: f.purchaseDate, condition: f.condition, status: f.status, nextMaintenance: f.nextMaintenance });
        toast("Equipment updated", "success");
      } else {
        db.equipment.push({
          id: S.newId("eq", "equipment"), name: f.name, category: f.category,
          purchaseDate: f.purchaseDate, condition: f.condition, status: f.status,
          lastMaintenance: f.purchaseDate, nextMaintenance: f.nextMaintenance, history: [],
        });
        toast("Equipment added", "success");
      }
      persist();
      ctl.close();
      render();
    });
  }

  render();
};
