/* =====================================================================
   TW Fitness Management — Membership Plans
   ===================================================================== */
window.Views = window.Views || {};
window.Views.plans = function ({ view, toast, persist, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney, fmtDate } = window.UI;
  const db = App.db;
  const todayKey = new Date().toISOString().slice(0, 10);

  const tabs = [
    { id: "active", label: "Active Subscriptions" },
    { id: "expired", label: "Expired" },
    { id: "expiring", label: "Upcoming Renewals" },
  ];
  let state = { tab: "active", plan: "all" };

  function counts() {
    return {
      active: db.members.filter((m) => m.status === "active").length,
      expired: db.members.filter((m) => m.status === "expired").length,
      expiring: db.members.filter((m) => m.status === "expiring").length,
    };
  }

  function render() {
    const c = counts();
    const activePlans = db.plans.filter((p) => p.active);

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Membership Plans", "Configure plans, manage subscriptions and process renewals",
          `<button class="btn btn-primary" id="addPlan">${icon("plus")}New Plan</button>`)}

        <div class="grid-3">
          ${activePlans.map((p) => {
            const subs = db.members.filter((m) => m.planId === p.id);
            const revenue = db.payments.filter((x) => x.status === "paid" && x.memberId && subs.some((m) => m.id === x.memberId)).reduce((a, x) => a + x.amount, 0);
            return `<div class="plan-card" ${p.popular ? 'style="border-color:var(--primary);box-shadow:0 0 0 1px var(--primary)"' : ""}>
              <div class="pc-top">
                <div>
                  <div class="row gap-sm"><span class="badge ${p.popular ? "solid-green" : "gray"} no-dot">${esc(p.type)}</span>${p.popular ? '<span class="badge green">Popular</span>' : ""}</div>
                  <div class="pc-price mt-8">${fmtMoney(p.price)} <small>/ ${p.durationDays} days</small></div>
                </div>
                <div class="row gap-sm">
                  <button class="row-act" data-plan-edit="${p.id}" title="Edit plan">${icon("pencil")}</button>
                </div>
              </div>
              <div class="pc-feats">
                ${p.features.map((f) => `<div class="pc-feat">${icon("check")}${esc(f)}</div>`).join("")}
              </div>
              <div class="between" style="border-top:1px solid var(--border);padding-top:12px">
                <div><div class="tiny muted">Subscriptions</div><div class="strong">${subs.length}</div></div>
                <div><div class="tiny muted">Plan revenue</div><div class="strong">${fmtMoney(revenue)}</div></div>
              </div>
            </div>`;
          }).join("")}
          ${db.plans.filter((p) => !p.active).length ? db.plans.filter((p) => !p.active).map((p) => `
            <div class="plan-card" style="opacity:.7">
              <div class="pc-top"><div><span class="badge gray no-dot">${esc(p.type)}</span>
                <div class="pc-price mt-8">${fmtMoney(p.price)} <small>/ ${p.durationDays} days</small></div></div>
                <span class="badge red">Inactive</span></div>
              <div class="pc-feats">${p.features.slice(0, 3).map((f) => `<div class="pc-feat">${icon("check")}${esc(f)}</div>`).join("")}</div>
              <div class="row gap-sm"><button class="btn btn-sm btn-secondary" data-plan-edit="${p.id}">${icon("pencil")}Reactivate</button></div>
            </div>`).join("") : ""}
        </div>

        <div class="card mt-24">
          <div class="card-head" style="padding:18px 20px 0">
            <div><h3>Subscriptions</h3><div class="sub">Manage membership status and renewals</div></div>
          </div>
          <div class="card-body" style="padding-bottom:0">
            <div class="tabs">
              ${tabs.map((t) => `<button class="tab ${state.tab === t.id ? "active" : ""}" data-tab="${t.id}">${t.label}<span class="count">${c[t.id]}</span></button>`).join("")}
            </div>
          </div>
          <div class="card-body" style="padding-top:0">
            <div class="toolbar" style="margin-bottom:10px">
              <select class="select-pill" id="planFilter">
                <option value="all">All plans</option>
                ${db.plans.map((p) => `<option value="${p.id}" ${state.plan === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
              </select>
            </div>
            <div class="table-wrap" style="border:1px solid var(--border);border-radius:10px">
              ${subList().length ? `<table class="data">
                <thead><tr><th>Member</th><th>Plan</th><th>Start</th><th>Expiry</th><th>Payment</th><th style="text-align:right">Actions</th></tr></thead>
                <tbody>${subList().map((m) => `
                  <tr data-open-id="${m.id}">
                    <td><div class="member-cell">${S.memberAvatar(m, "sm")}<div><div class="cell-strong">${esc(m.firstName + " " + m.lastName)}</div><div class="cell-sub">${esc(m.phone)}</div></div></div></td>
                    <td>${esc(S.plan(m.planId)?.name || "—")}</td>
                    <td class="cell-sub">${fmtDate(m.startDate)}</td>
                    <td class="cell-sub">${fmtDate(m.expiry)}</td>
                    <td>${S.payStatusBadge(m.paymentStatus)}</td>
                    <td>
                      <div class="row-actions">
                        ${m.status === "expired" || m.status === "expiring" ? `<button class="btn btn-sm btn-primary" data-renew="${m.id}">Renew</button>` : `<button class="row-act" data-open="${m.id}" title="View">${icon("eye")}</button>`}
                        <button class="row-act" data-toggle="${m.id}" title="${m.status === "active" ? "Freeze" : "Activate"}">${icon("clock")}</button>
                      </div>
                    </td>
                  </tr>`).join("")}
              </tbody></table>` : S.emptyState("No subscriptions in this view", "card")}
            </div>
          </div>
        </div>
      </div>`;

    $$("[data-tab]", view).forEach((b) => b.addEventListener("click", () => { state.tab = b.dataset.tab; render(); }));
    $("#planFilter").addEventListener("change", (e) => { state.plan = e.target.value; render(); });
    $$("[data-plan-edit]", view).forEach((b) => b.addEventListener("click", () => openPlanForm(b.dataset.planEdit)));
    $$("[data-renew]", view).forEach((b) => b.addEventListener("click", () => window.Views.plans.renewMember(b.dataset.renew)));
    $$("[data-toggle]", view).forEach((b) => b.addEventListener("click", () => toggleStatus(b.dataset.toggle)));
    $$("[data-open]", view).forEach((b) => b.addEventListener("click", () => window.Views.members.openProfile(b.dataset.open)));
    $("#addPlan").addEventListener("click", () => openPlanForm());
  }

  function subList() {
    let list = db.members;
    if (state.tab === "active") list = list.filter((m) => m.status === "active");
    if (state.tab === "expired") list = list.filter((m) => m.status === "expired");
    if (state.tab === "expiring") list = list.filter((m) => m.status === "expiring");
    if (state.plan !== "all") list = list.filter((m) => m.planId === state.plan);
    return list;
  }

  /* ---------- Plan form ---------- */
  function openPlanForm(id) {
    const p = id ? db.plans.find((x) => x.id === id) : null;
    const body = `
      <form id="planForm">
        <div class="form-grid">
          ${window.UI.field("Plan Name", `<input name="name" value="${esc(p?.name || "")}" required />`, { required: true })}
          ${window.UI.field("Plan Type", `<select name="type">
            ${["monthly", "quarterly", "semiannual", "annual", "personal", "custom"].map((t) =>
              `<option value="${t}" ${p?.type === t ? "selected" : ""}>${t[0].toUpperCase() + t.slice(1)}</option>`).join("")}
          </select>`, { required: true })}
          ${window.UI.field("Price (PKR)", `<input type="number" name="price" min="0" value="${p?.price ?? ""}" required />`, { required: true })}
          ${window.UI.field("Duration (days)", `<input type="number" name="durationDays" min="1" value="${p?.durationDays ?? 30}" required />`, { required: true })}
          ${window.UI.field("Mark as Popular", `<select name="popular">
            <option value="0" ${!p?.popular ? "selected" : ""}>No</option><option value="1" ${p?.popular ? "selected" : ""}>Yes</option>
          </select>`)}
          ${window.UI.field("Status", `<select name="active">
            <option value="1" ${!p || p.active ? "selected" : ""}>Active</option><option value="0" ${p && !p.active ? "selected" : ""}>Inactive</option>
          </select>`)}
          ${window.UI.field("Features (one per line)", `<textarea name="features">${esc((p?.features || []).join("\n"))}</textarea>`, { full: true, hint: "Each line becomes a plan feature shown to members" })}
        </div>
      </form>`;

    const ctl = openModal({
      title: p ? "Edit Plan" : "Create Membership Plan",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="savePlan">${icon("check")}${p ? "Save Plan" : "Create Plan"}</button>`,
    });

    ctl.modal.querySelector("#savePlan").addEventListener("click", () => {
      const form = ctl.modal.querySelector("#planForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());
      const features = f.features.split("\n").map((x) => x.trim()).filter(Boolean);
      if (p) {
        Object.assign(p, { name: f.name, type: f.type, price: Number(f.price), durationDays: Number(f.durationDays), features, popular: f.popular === "1", active: f.active === "1" });
        toast("Plan updated", "success");
      } else {
        db.plans.push({
          id: S.newId("p", "plan"), name: f.name, type: f.type, price: Number(f.price),
          durationDays: Number(f.durationDays), features, popular: f.popular === "1", active: f.active === "1",
        });
        toast("Plan created", "success");
      }
      persist();
      ctl.close();
      render();
    });
  }

  /* ---------- Renewal ---------- */
  window.Views.plans.renewMember = function (id) {
    const m = S.member(id);
    if (!m) return;
    const plan = S.plan(m.planId);
    const start = new Date(m.expiry);
    start.setDate(start.getDate() + 1);
    const newExpiry = new Date(start);
    newExpiry.setDate(newExpiry.getDate() + plan.durationDays - 1);

    const body = `
      <div class="confirm-text">
        <div class="confirm-icon green">${icon("refresh")}</div>
        <div class="member-cell" style="justify-content:center;margin-bottom:14px">${S.memberAvatar(m, "md")}<div>
          <div class="strong" style="font-size:16px">${esc(m.firstName + " " + m.lastName)}</div>
          <div class="tiny muted">${esc(plan.name)} · ${fmtMoney(plan.price)}</div>
        </div></div>
      </div>
      <div class="detail-list" style="text-align:left">
        <div class="dl-item"><span class="dl-label">Current expiry</span><span class="dl-value">${fmtDate(m.expiry)}</span></div>
        <div class="dl-item"><span class="dl-label">New expiry</span><span class="dl-value" style="color:var(--green)">${fmtDate(newExpiry.toISOString().slice(0, 10))}</span></div>
        <div class="dl-item"><span class="dl-label">Payment due</span><span class="dl-value">${fmtMoney(plan.price)}</span></div>
      </div>`;

    const ctl = openModal({
      title: "Renew Membership",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="confirmRenew">${icon("check")}Confirm renewal</button>`,
    });

    ctl.modal.querySelector("#confirmRenew").addEventListener("click", () => {
      m.expiry = newExpiry.toISOString().slice(0, 10);
      m.startDate = new Date(m.expiry).toISOString().slice(0, 10);
      const t0 = new Date(m.expiry); t0.setDate(t0.getDate() - plan.durationDays + 1);
      m.startDate = t0.toISOString().slice(0, 10);
      m.status = "active";
      m.paymentStatus = "paid";
      /* add payment record */
      db.payments.unshift({
        id: S.newId("pay", "payment"), memberId: m.id, amount: plan.price,
        method: "Card", date: new Date().toISOString().slice(0, 10), status: "paid", type: "renewal",
      });
      persist();
      ctl.close();
      toast(`Membership renewed — new expiry ${fmtDate(m.expiry)}`, "success");
      render();
    });
  };

  /* ---------- Freeze / activate ---------- */
  async function toggleStatus(id) {
    const m = S.member(id);
    if (!m) return;
    const next = m.status === "active" ? "expiring" : "active";
    m.status = next;
    persist();
    toast(`Membership ${next === "active" ? "activated" : "set to expiring"}`, "success");
    render();
  }

  render();
};
