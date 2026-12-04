/* =====================================================================
   TW Fitness Management — Trainers
   ===================================================================== */
window.Views = window.Views || {};
window.Views.trainers = function ({ view, toast, persist, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney, fmtDate } = window.UI;
  const db = App.db;

  function render() {
    const trainers = db.trainers;
    const totalMembers = trainers.reduce((a, t) => a + t.assignedMembers.length, 0);

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Trainers", `${trainers.filter((t) => t.status === "active").length} coaches on staff · ${totalMembers} members assigned`,
          `<button class="btn btn-primary" id="addTrainer">${icon("plus")}Add Trainer</button>`)}

        <div class="stat-strip card mb-16" style="margin-bottom:16px">
          <div class="ss-item"><div class="ss-label">Total Trainers</div><div class="ss-value">${trainers.length}</div></div>
          <div class="ss-item"><div class="ss-label">Active</div><div class="ss-value" style="color:var(--green)">${trainers.filter((t) => t.status === "active").length}</div></div>
          <div class="ss-item"><div class="ss-label">Avg Rating</div><div class="ss-value">${(trainers.reduce((a, t) => a + t.rating, 0) / trainers.length).toFixed(1)}</div></div>
          <div class="ss-item"><div class="ss-label">Members Assigned</div><div class="ss-value">${totalMembers}</div></div>
        </div>

        <div class="grid-3">
          ${trainers.map((t) => {
            const classes = db.classes.filter((c) => c.trainerId === t.id);
            const prevMonthKey = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).toISOString().slice(0, 7);
            const rev = db.payments.filter((p) => p.status === "paid" && t.assignedMembers.some((id) => id === p.memberId)).reduce((a, p) => a + p.amount, 0);
            return `<div class="card">
              <div class="card-body">
                <div class="between">
                  <div class="member-cell">
                    <span class="avatar avatar-md" style="background:${["#22A447", "#2F7DD1", "#7A5CC8", "#D9871F", "#E04A4A", "#3AA9C9", "#6B8E23"][db.trainers.indexOf(t) % 7]}">${esc(t.name.split(" ").map((w) => w[0]).slice(0, 2).join(""))}</span>
                    <div>
                      <div class="cell-strong">${esc(t.name)}</div>
                      <div class="cell-sub">${esc(t.specialization)}</div>
                    </div>
                  </div>
                  ${S.statusBadge(t.status === "active" ? "active" : "inactive")}
                </div>
                <div class="row mt-16" style="gap:16px">
                  <div><div class="tiny muted">Experience</div><div class="strong">${t.experience} yrs</div></div>
                  <div><div class="tiny muted">Rating</div><div class="strong">${t.rating} ★</div></div>
                  <div><div class="tiny muted">Performance</div><div class="strong" style="color:var(--green)">${t.performance}%</div></div>
                </div>
                <div class="row mt-16" style="gap:16px">
                  <div><div class="tiny muted">Members</div><div class="strong">${t.assignedMembers.length}</div></div>
                  <div><div class="tiny muted">Classes</div><div class="strong">${classes.length}</div></div>
                  <div><div class="tiny muted">Revenue</div><div class="strong">${fmtMoney(rev)}</div></div>
                </div>
                <div class="tiny muted mt-16" style="display:flex;align-items:center;gap:6px">${icon("clock")} ${esc(t.availability)}</div>
                <div class="row gap-sm mt-16" style="border-top:1px solid var(--border);padding-top:14px">
                  <button class="btn btn-sm btn-secondary" data-view="${t.id}">${icon("eye")}Profile</button>
                  <button class="row-act" data-edit="${t.id}" title="Edit">${icon("pencil")}</button>
                  <button class="row-act danger" data-del="${t.id}" title="Remove">${icon("trash")}</button>
                </div>
              </div>
            </div>`;
          }).join("")}
        </div>
      </div>`;

    $$("[data-view]", view).forEach((b) => b.addEventListener("click", () => openProfile(b.dataset.view)));
    $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => openForm(b.dataset.edit)));
    $$("[data-del]", view).forEach((b) => b.addEventListener("click", async () => {
      const t = S.trainer(b.dataset.del);
      const ok = await window.UI.confirmDialog({
        title: "Remove Trainer",
        message: `Remove ${t.name} from the trainer directory? Assigned members will become unassigned.`,
        confirmText: "Remove trainer", danger: true,
      });
      if (!ok) return;
      db.trainers = db.trainers.filter((x) => x.id !== t.id);
      db.members.forEach((m) => { if (m.assignedTrainer === t.id) m.assignedTrainer = null; });
      persist();
      toast("Trainer removed", "success");
      render();
    }));
    $("#addTrainer").addEventListener("click", () => openForm());
  }

  function openProfile(id) {
    const t = S.trainer(id);
    if (!t) return;
    const classes = db.classes.filter((c) => c.trainerId === t.id);
    const assigned = t.assignedMembers.map((id) => S.member(id)).filter(Boolean);
    const rev = db.payments.filter((p) => p.status === "paid" && assigned.some((m) => m.id === p.memberId)).reduce((a, p) => a + p.amount, 0);

    const body = `
      <div class="profile-hero">
        <span class="avatar avatar-lg" style="background:var(--primary)">${esc(t.name.split(" ").map((w) => w[0]).join(""))}</span>
        <div class="ph-info" style="flex:1">
          <h3>${esc(t.name)}</h3>
          <p>${esc(t.specialization)} · ${t.experience} years experience</p>
          <div class="row gap-sm mt-8">${S.statusBadge(t.status === "active" ? "active" : "inactive")}
            <span class="badge green no-dot">${icon("star")}${t.rating} rating</span></div>
        </div>
      </div>
      <div class="detail-list">
        <div class="dl-item"><span class="dl-label">Email</span><span class="dl-value">${esc(t.email)}</span></div>
        <div class="dl-item"><span class="dl-label">Phone</span><span class="dl-value">${esc(t.phone)}</span></div>
        <div class="dl-item"><span class="dl-label">Performance</span><span class="dl-value">${t.performance}%</span></div>
        <div class="dl-item"><span class="dl-label">Availability</span><span class="dl-value">${esc(t.availability)}</span></div>
      </div>

      <h4 style="margin:20px 0 12px;font-size:13.5px;font-weight:750">Schedule (${classes.length} classes)</h4>
      ${classes.length ? `<div class="table-wrap" style="border:1px solid var(--border);border-radius:10px">
        <table class="data">
          <thead><tr><th>Class</th><th>Day</th><th>Time</th><th>Bookings</th></tr></thead>
          <tbody>${classes.map((c) => `
            <tr><td class="cell-strong">${esc(c.name)}</td><td class="cell-sub">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][c.day - 1]}</td><td class="cell-sub">${esc(c.start)}–${esc(c.end)}</td><td>${c.bookings.length}/${c.capacity}</td></tr>`).join("")}
          </tbody>
        </table></div>` : `<div class="tiny muted">No classes assigned.</div>`}

      <h4 style="margin:20px 0 12px;font-size:13.5px;font-weight:750">Assigned Members (${assigned.length})</h4>
      ${assigned.length ? `<div style="display:flex;flex-direction:column;gap:8px;max-height:190px;overflow-y:auto">
        ${assigned.slice(0, 12).map((m) => `
          <div class="member-cell" style="padding:8px 10px;border:1px solid var(--border);border-radius:10px">
            ${S.memberAvatar(m, "sm")}<div><div class="cell-strong" style="font-size:13px">${esc(m.firstName + " " + m.lastName)}</div><div class="cell-sub">${esc(S.plan(m.planId)?.name || "Plan")}</div></div>
          </div>`).join("")}</div>` : `<div class="tiny muted">No members assigned.</div>`}

      <div class="stat-strip mt-16" style="border:1px solid var(--border);border-radius:12px;overflow:hidden">
        <div class="ss-item"><div class="ss-label">Revenue driven</div><div class="ss-value">${fmtMoney(rev)}</div></div>
        <div class="ss-item"><div class="ss-label">Members</div><div class="ss-value">${assigned.length}</div></div>
        <div class="ss-item"><div class="ss-label">Classes</div><div class="ss-value">${classes.length}</div></div>
      </div>`;

    const ctl = openModal({ title: "Trainer Profile", body, footer: `<button class="btn btn-secondary" data-close>Close</button>` });
    ctl.modal.querySelector("[data-edit]")?.addEventListener("click", () => { ctl.close(); openForm(id); });
  }

  function openForm(id) {
    const t = id ? S.trainer(id) : null;
    const body = `
      <form id="trainerForm">
        <div class="form-grid">
          ${window.UI.field("Full Name", `<input name="name" value="${esc(t?.name || "")}" required />`, { required: true })}
          ${window.UI.field("Specialization", `<input name="specialization" value="${esc(t?.specialization || "")}" required />`, { required: true })}
          ${window.UI.field("Email", `<input type="email" name="email" value="${esc(t?.email || "")}" required />`, { required: true })}
          ${window.UI.field("Phone", `<input name="phone" value="${esc(t?.phone || "")}" required />`, { required: true })}
          ${window.UI.field("Experience (years)", `<input type="number" name="experience" min="0" max="50" value="${t?.experience ?? 5}" required />`, { required: true })}
          ${window.UI.field("Rating", `<input type="number" name="rating" min="0" max="5" step="0.1" value="${t?.rating ?? 4.5}" required />`, { required: true })}
          ${window.UI.field("Availability", `<input name="availability" value="${esc(t?.availability || "Mon–Sat · 06:00–14:00")}" />`)}
          ${window.UI.field("Status", `<select name="status">
            <option value="active" ${t?.status !== "inactive" ? "selected" : ""}>Active</option>
            <option value="inactive" ${t?.status === "inactive" ? "selected" : ""}>Inactive</option>
          </select>`)}
        </div>
      </form>`;

    const ctl = openModal({
      title: t ? "Edit Trainer" : "Add Trainer",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="saveTrainer">${icon("check")}${t ? "Save Changes" : "Add Trainer"}</button>`,
    });

    ctl.modal.querySelector("#saveTrainer").addEventListener("click", () => {
      const form = ctl.modal.querySelector("#trainerForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());
      if (t) {
        Object.assign(t, {
          name: f.name, specialization: f.specialization, email: f.email, phone: f.phone,
          experience: Number(f.experience), rating: Number(f.rating),
          availability: f.availability, status: f.status,
        });
        toast("Trainer updated", "success");
      } else {
        db.trainers.push({
          id: S.newId("t", "trainer"), name: f.name, specialization: f.specialization,
          email: f.email, phone: f.phone, experience: Number(f.experience),
          rating: Number(f.rating), performance: Math.round(70 + Math.random() * 28),
          availability: f.availability, status: f.status, assignedMembers: [],
        });
        toast("Trainer added to staff", "success");
      }
      persist();
      ctl.close();
      render();
    });
  }

  render();
};
