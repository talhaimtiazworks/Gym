/* =====================================================================
   TW Fitness Management — Members management
   ===================================================================== */
window.Views = window.Views || {};
window.Views.members = function ({ view, toast, persist, navigate, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney, fmtDate } = window.UI;
  const db = App.db;

  const state = { q: "", status: "all", plan: "all", page: 1, perPage: 10 };

  function filtered() {
    let list = db.members;
    if (state.q) {
      const q = state.q.toLowerCase();
      list = list.filter((m) =>
        `${m.firstName} ${m.lastName}`.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) || m.phone.includes(q));
    }
    if (state.status !== "all") list = list.filter((m) => m.status === state.status);
    if (state.plan !== "all") list = list.filter((m) => m.planId === state.plan);
    return list;
  }

  function render() {
    const list = filtered();
    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / state.perPage));
    state.page = Math.min(state.page, pages);
    const slice = list.slice((state.page - 1) * state.perPage, state.page * state.perPage);

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Members", `${total} members in the directory · ${db.members.filter((m) => m.status === "active").length} active`,
          `<button class="btn btn-primary" id="addMember">${icon("plus")}Add Member</button>`)}

        <div class="toolbar">
          <div class="tb-search">
            ${icon("search")}
            <input id="mSearch" type="text" placeholder="Search by name, email or phone…" value="${esc(state.q)}" />
          </div>
          <select class="select-pill" id="mStatus">
            ${["all:All statuses", "active:Active", "expiring:Expiring soon", "expired:Expired"].map((o) =>
              `<option value="${o.split(":")[0]}" ${state.status === o.split(":")[0] ? "selected" : ""}>${o.split(":")[1]}</option>`).join("")}
          </select>
          <select class="select-pill" id="mPlan">
            <option value="all">All plans</option>
            ${db.plans.filter((p) => p.active).map((p) => `<option value="${p.id}" ${state.plan === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
          </select>
        </div>

        <div class="card">
          <div class="table-wrap">
            ${total ? `
            <table class="data">
              <thead><tr>
                <th>Member</th><th>Plan</th><th>Status</th><th>Payment</th>
                <th>Expiry</th><th>Joined</th><th style="text-align:right">Actions</th>
              </tr></thead>
              <tbody>
                ${slice.map((m) => `
                  <tr data-open-id="${m.id}">
                    <td><div class="member-cell">${S.memberAvatar(m)}<div>
                      <div class="cell-strong">${esc(m.firstName + " " + m.lastName)}</div>
                      <div class="cell-sub">${esc(m.phone)}</div>
                    </div></div></td>
                    <td>${esc(S.plan(m.planId)?.name || "—")}</td>
                    <td>${S.statusBadge(m.status)}</td>
                    <td>${S.payStatusBadge(m.paymentStatus)}</td>
                    <td class="cell-sub">${fmtDate(m.expiry)}</td>
                    <td class="cell-sub">${fmtDate(m.joined)}</td>
                    <td>
                      <div class="row-actions">
                        <button class="row-act" data-view="${m.id}" title="View profile">${icon("eye")}</button>
                        <button class="row-act" data-edit="${m.id}" title="Edit">${icon("pencil")}</button>
                        <button class="row-act danger" data-del="${m.id}" title="Delete">${icon("trash")}</button>
                      </div>
                    </td>
                  </tr>`).join("")}
              </tbody>
            </table>` : S.emptyState("No members match your filters", "users")}
          </div>
          ${total > state.perPage ? `
            <div class="between" style="padding:14px 20px;border-top:1px solid var(--border)">
              <span class="tiny muted">Showing ${(state.page - 1) * state.perPage + 1}–${Math.min(state.page * state.perPage, total)} of ${total}</span>
              <div class="row gap-sm">
                <button class="btn btn-sm btn-secondary" id="prevPage" ${state.page <= 1 ? "disabled" : ""}>Previous</button>
                <span class="tiny strong">Page ${state.page} / ${pages}</span>
                <button class="btn btn-sm btn-secondary" id="nextPage" ${state.page >= pages ? "disabled" : ""}>Next</button>
              </div>
            </div>` : ""}
        </div>
      </div>`;

    /* wire */
    $("#mSearch").addEventListener("input", (e) => { state.q = e.target.value.trim(); state.page = 1; render(); $("#mSearch").focus(); });
    $("#mStatus").addEventListener("change", (e) => { state.status = e.target.value; state.page = 1; render(); });
    $("#mPlan").addEventListener("change", (e) => { state.plan = e.target.value; state.page = 1; render(); });
    $("#addMember").addEventListener("click", () => openForm());
    $$("[data-view]", view).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); window.Views.members.openProfile(b.dataset.view); }));
    $$("[data-edit]", view).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); openForm(b.dataset.edit); }));
    $$("[data-del]", view).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); confirmDelete(b.dataset.del); }));
    $$("[data-open-id]", view).forEach((tr) => tr.addEventListener("click", () => window.Views.members.openProfile(tr.dataset.openId)));
    const prev = $("#prevPage"), next = $("#nextPage");
    if (prev) prev.addEventListener("click", () => { state.page--; render(); });
    if (next) next.addEventListener("click", () => { state.page++; render(); });
  }

  /* ---------- Profile modal ---------- */
  window.Views.members.openProfile = function (id) {
    const m = S.member(id);
    if (!m) return;
    const plan = S.plan(m.planId);
    const tr = m.assignedTrainer ? S.trainer(m.assignedTrainer) : null;

    const body = `
      <div class="profile-hero">
        ${S.memberAvatar(m, "lg")}
        <div class="ph-info" style="flex:1">
          <h3>${esc(m.firstName + " " + m.lastName)}</h3>
          <p>${esc(m.email)} · ${esc(m.phone)}</p>
          <div class="row gap-sm mt-8">${S.statusBadge(m.status)} ${S.payStatusBadge(m.paymentStatus)}</div>
        </div>
        <button class="btn btn-secondary btn-sm" data-edit-prof>${icon("pencil")}Edit</button>
      </div>
      <div class="detail-list">
        <div class="dl-item"><span class="dl-label">Registration Date</span><span class="dl-value">${fmtDate(m.joined)}</span></div>
        <div class="dl-item"><span class="dl-label">Membership Plan</span><span class="dl-value">${esc(plan?.name || "—")} ${plan ? fmtMoney(plan.price) : ""}</span></div>
        <div class="dl-item"><span class="dl-label">Membership Start</span><span class="dl-value">${fmtDate(m.startDate)}</span></div>
        <div class="dl-item"><span class="dl-label">Membership Expiry</span><span class="dl-value">${fmtDate(m.expiry)}</span></div>
        <div class="dl-item"><span class="dl-label">Assigned Trainer</span><span class="dl-value">${tr ? esc(tr.name) : "Unassigned"}</span></div>
        <div class="dl-item"><span class="dl-label">Emergency Contact</span><span class="dl-value">${esc(m.emergencyContact.name)} · ${esc(m.emergencyContact.phone)}</span></div>
        <div class="dl-item full"><span class="dl-label">Notes</span><span class="dl-value">${m.notes ? esc(m.notes) : "—"}</span></div>
      </div>

      <h4 style="margin:22px 0 12px;font-size:13.5px;font-weight:750">Attendance History (${m.attendance.length} visits)</h4>
      ${m.attendance.length ? `<div class="table-wrap" style="border:1px solid var(--border);border-radius:10px">
        <table class="data">
          <thead><tr><th>Date</th><th>Check-in</th><th>Check-out</th><th>Duration</th></tr></thead>
          <tbody>${m.attendance.slice(0, 12).map((a) => `
            <tr><td class="cell-strong">${fmtDate(a.date)}</td><td class="cell-sub">${esc(a.checkIn)}</td><td class="cell-sub">${esc(a.checkOut || "—")}</td><td class="cell-sub">${esc(a.duration || "—")}</td></tr>`).join("")}
          </tbody>
        </table></div>` : `<div class="tiny muted">No attendance records.</div>`}

      <div class="between mt-16">
        <h4 style="font-size:13.5px;font-weight:750">Payment Records (${m.payments.length})</h4>
        <button class="btn btn-sm btn-secondary" data-pay-member="${m.id}">${icon("plus")}Record payment</button>
      </div>
      ${m.payments.length ? `<div class="table-wrap" style="border:1px solid var(--border);border-radius:10px;margin-top:12px">
        <table class="data">
          <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead>
          <tbody>${m.payments.slice(0, 8).map((p) => `
            <tr><td class="cell-strong">${fmtDate(p.date)}</td><td class="cell-sub">${esc(p.type)}</td><td class="cell-money">${fmtMoney(p.amount)}</td><td class="cell-sub">${esc(p.method)}</td><td>${S.payStatusBadge(p.status)}</td></tr>`).join("")}
          </tbody>
        </table></div>` : `<div class="tiny muted mt-16">No payment records.</div>`}
    `;

    const ctl = window.UI.openModal ? openModal({ title: "Member Profile", body, footer: `<button class="btn btn-secondary" data-close>Close</button>` }) : null;
    const { modal } = ctl;
    modal.querySelector("[data-edit-prof]").addEventListener("click", () => {
      ctl.close();
      openForm(id);
    });
    const payBtn = modal.querySelector("[data-pay-member]");
    if (payBtn) payBtn.addEventListener("click", () => {
      ctl.close();
      window.Views.payments.recordPaymentModal(id);
    });
  };

  /* ---------- Add / Edit form ---------- */
  function openForm(id) {
    const m = id ? S.member(id) : null;
    const editing = !!m;
    const body = `
      <form id="memberForm">
        <div class="form-grid">
          ${window.UI.field("First Name", `<input name="firstName" value="${esc(m?.firstName || "")}" required />`, { required: true })}
          ${window.UI.field("Last Name", `<input name="lastName" value="${esc(m?.lastName || "")}" required />`, { required: true })}
          ${window.UI.field("Email", `<input type="email" name="email" value="${esc(m?.email || "")}" required />`, { required: true })}
          ${window.UI.field("Phone", `<input name="phone" value="${esc(m?.phone || "")}" required />`, { required: true })}
          ${window.UI.field("Membership Plan", `<select name="planId">
            ${db.plans.filter((p) => p.active).map((p) => `<option value="${p.id}" ${m?.planId === p.id ? "selected" : ""}>${esc(p.name)} — ${fmtMoney(p.price)} (${p.durationDays}d)</option>`).join("")}
          </select>`, { required: true })}
          ${window.UI.field("Assigned Trainer", `<select name="assignedTrainer">
            <option value="">Unassigned</option>
            ${db.trainers.map((t) => `<option value="${t.id}" ${m?.assignedTrainer === t.id ? "selected" : ""}>${esc(t.name)} — ${esc(t.specialization)}</option>`).join("")}
          </select>`)}
          ${window.UI.field("Membership Start", `<input type="date" name="startDate" value="${esc(m?.startDate || new Date().toISOString().slice(0, 10))}" required />`, { required: true })}
          ${window.UI.field("Membership Expiry", `<input type="date" name="expiry" value="${esc(m?.expiry || "")}" required />`, { required: true, hint: "Auto-calculated from plan duration" })}
          ${window.UI.field("Payment Status", `<select name="paymentStatus">
            ${["paid", "pending", "overdue"].map((s) => `<option value="${s}" ${m?.paymentStatus === s ? "selected" : ""}>${s[0].toUpperCase() + s.slice(1)}</option>`).join("")}
          </select>`)}
          ${window.UI.field("Status", `<select name="status">
            ${["active", "expiring", "expired"].map((s) => `<option value="${s}" ${m?.status === s ? "selected" : ""}>${s === "expiring" ? "Expiring soon" : s[0].toUpperCase() + s.slice(1)}</option>`).join("")}
          </select>`)}
          ${window.UI.field("Emergency Contact Name", `<input name="eName" value="${esc(m?.emergencyContact.name || "")}" />`)}
          ${window.UI.field("Emergency Contact Phone", `<input name="ePhone" value="${esc(m?.emergencyContact.phone || "")}" />`)}
          ${window.UI.field("Notes", `<textarea name="notes">${esc(m?.notes || "")}</textarea>`, { full: true })}
        </div>
      </form>`;

    const ctl = openModal({
      title: editing ? "Edit Member" : "Add New Member",
      subtitle: editing ? `Member ID ${m.id}` : "Register a new member at TW Fitness",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="saveMember">${icon("check")}${editing ? "Save Changes" : "Register Member"}</button>`,
    });

    /* auto-expiry from plan & start */
    const planSel = ctl.modal.querySelector("[name=planId]");
    const startInp = ctl.modal.querySelector("[name=startDate]");
    const expInp = ctl.modal.querySelector("[name=expiry]");
    function syncExpiry() {
      const plan = db.plans.find((p) => p.id === planSel.value);
      if (!plan || !startInp.value) return;
      const d = new Date(startInp.value);
      d.setDate(d.getDate() + plan.durationDays);
      expInp.value = d.toISOString().slice(0, 10);
    }
    if (!editing) { planSel.addEventListener("change", syncExpiry); startInp.addEventListener("change", syncExpiry); syncExpiry(); }

    ctl.modal.querySelector("#saveMember").addEventListener("click", () => {
      const form = ctl.modal.querySelector("#memberForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());

      if (editing) {
        Object.assign(m, {
          firstName: f.firstName, lastName: f.lastName, email: f.email, phone: f.phone,
          planId: f.planId, assignedTrainer: f.assignedTrainer || null,
          startDate: f.startDate, expiry: f.expiry, paymentStatus: f.paymentStatus, status: f.status,
          emergencyContact: { name: f.eName, phone: f.ePhone },
          notes: f.notes || "",
        });
        /* adjust trainer assignment lists */
        db.trainers.forEach((t) => { t.assignedMembers = t.assignedMembers.filter((x) => x !== m.id); });
        if (m.assignedTrainer) {
          const tr = db.trainers.find((t) => t.id === m.assignedTrainer);
          if (tr) tr.assignedMembers.push(m.id);
        }
        toast("Member updated successfully", "success");
      } else {
        const colors = ["#22A447", "#2F7DD1", "#7A5CC8", "#D9871F", "#E04A4A", "#3AA9C9"];
        const newM = {
          id: S.newId("m", "member"),
          firstName: f.firstName, lastName: f.lastName, female: /[aeiouAEIOU]$/.test(f.firstName) && rand_bool(),
          avatarColor: colors[db.members.length % colors.length],
          email: f.email, phone: f.phone,
          planId: f.planId, assignedTrainer: f.assignedTrainer || null,
          status: f.status, joined: new Date().toISOString().slice(0, 10),
          startDate: f.startDate, expiry: f.expiry, paymentStatus: f.paymentStatus,
          emergencyContact: { name: f.eName, phone: f.ePhone },
          notes: f.notes || "", attendance: [], payments: [],
        };
        db.members.unshift(newM);
        if (newM.assignedTrainer) {
          const tr = db.trainers.find((t) => t.id === newM.assignedTrainer);
          if (tr) tr.assignedMembers.push(newM.id);
        }
        persist();
        window.__appPushNotification(`New member registered: ${newM.firstName} ${newM.lastName}`, "green");
        toast(`Member registered — welcome ${newM.firstName}!`, "success");
      }
      persist();
      ctl.close();
      render();
    });
    function rand_bool() { return Math.random() < 0.45; }
  }

  /* ---------- Delete ---------- */
  async function confirmDelete(id) {
    const m = S.member(id);
    if (!m) return;
    const ok = await window.UI.confirmDialog({
      title: "Delete Member",
      message: `This will permanently remove ${m.firstName} ${m.lastName} and their records from the directory. This action cannot be undone.`,
      confirmText: "Delete member",
      danger: true,
    });
    if (!ok) return;
    const idx = db.members.findIndex((x) => x.id === id);
    db.members.splice(idx, 1);
    db.trainers.forEach((t) => (t.assignedMembers = t.assignedMembers.filter((x) => x !== id)));
    db.attendance = db.attendance.filter((a) => a.memberId !== id);
    db.payments = db.payments.filter((p) => p.memberId !== id);
    db.classes.forEach((c) => (c.bookings = c.bookings.filter((b) => b !== id)));
    persist();
    toast("Member deleted", "success");
    render();
  }

  render();
};
