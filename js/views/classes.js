/* =====================================================================
   TW Fitness Management — Classes & Bookings
   ===================================================================== */
window.Views = window.Views || {};
window.Views.classes = function ({ view, toast, persist, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtMoney } = window.UI;
  const db = App.db;

  let state = { cat: "all", view: "schedule" };

  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const CATS = [
    { id: "Yoga", color: "green" }, { id: "Strength Training", color: "blue" },
    { id: "Cardio", color: "purple" }, { id: "HIIT", color: "amber" },
    { id: "Zumba", color: "red" }, { id: "Personal Training", color: "green" },
  ];

  function catColor(cat) {
    return (CATS.find((c) => c.id === cat) || { color: "gray" }).color;
  }

  function render() {
    let list = db.classes.filter((c) => c.status === "scheduled");
    if (state.cat !== "all") list = list.filter((c) => c.category === state.cat);
    list = [...list].sort((a, b) => (a.day - b.day || (a.start < b.start ? -1 : 1)));

    const totalBookings = db.classes.reduce((a, c) => a + c.bookings.length, 0);
    const fullClasses = db.classes.filter((c) => c.bookings.length >= c.capacity).length;
    const attendanceRate = db.members.length
      ? Math.round((totalBookings / (db.members.length * 3)) * 100) : 0;

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Classes & Bookings", "Group fitness schedule, trainer assignment and member bookings",
          `<div class="row gap-sm">
            <button class="btn btn-secondary" id="bookNav">${icon("hand")}Book a class</button>
            <button class="btn btn-primary" id="addClass">${icon("plus")}New Class</button>
          </div>`)}

        <div class="stat-strip card" style="margin-bottom:16px">
          <div class="ss-item"><div class="ss-label">Active Classes</div><div class="ss-value">${db.classes.filter((c) => c.status === "scheduled").length}</div></div>
          <div class="ss-item"><div class="ss-label">Total Bookings</div><div class="ss-value">${totalBookings}</div></div>
          <div class="ss-item"><div class="ss-label">Full Classes</div><div class="ss-value" style="color:var(--amber)">${fullClasses}</div></div>
          <div class="ss-item"><div class="ss-label">Avg Fill Rate</div><div class="ss-value">${attendanceRate}%</div></div>
        </div>

        <div class="toolbar">
          <div class="tabs" id="catTabs">
            <button class="tab ${state.cat === "all" ? "active" : ""}" data-cat="all">All Categories</button>
            ${CATS.map((c) => `<button class="tab ${state.cat === c.id ? "active" : ""}" data-cat="${c.id}">${c.id}</button>`).join("")}
          </div>
        </div>

        <div class="grid-2">
          ${list.length ? list.map((c) => {
            const tr = S.trainer(c.trainerId);
            const pct = Math.round((c.bookings.length / c.capacity) * 100);
            const full = c.bookings.length >= c.capacity;
            const today = (new Date().getDay() + 6) % 7 + 1;
            const isToday = c.day === today;
            return `<div class="card">
              <div class="card-body">
                <div class="between">
                  <div>
                    <div class="row gap-sm"><span class="badge ${catColor(c.category)} no-dot">${esc(c.category)}</span>
                    ${isToday ? '<span class="badge blue">Today</span>' : ""}</div>
                    <div class="strong mt-8" style="font-size:16px">${esc(c.name)}</div>
                    <div class="cell-sub">${icon("clock")} ${esc(c.start)}–${esc(c.end)} · ${DAY_NAMES[c.day - 1]} · ${esc(tr ? tr.name : "Unassigned")}</div>
                  </div>
                  <div class="row-actions">
                    <button class="row-act" data-edit="${c.id}" title="Edit">${icon("pencil")}</button>
                    <button class="row-act danger" data-del="${c.id}" title="Delete">${icon("trash")}</button>
                  </div>
                </div>
                <div class="mt-16">
                  <div class="between tiny">
                    <span class="muted"><b style="color:var(--text)">${c.bookings.length}</b> of ${c.capacity} booked</span>
                    <span class="muted">${pct}% full</span>
                  </div>
                  <div class="progress ${full ? "red" : pct > 80 ? "amber" : ""} mt-8"><i style="width:${Math.min(pct, 100)}%"></i></div>
                </div>
                <div class="row gap-sm mt-16">
                  ${c.status === "cancelled" ? '<span class="badge red">Cancelled</span>' :
                    full ? '<span class="badge red no-dot">Full — join waitlist</span>' :
                    `<button class="btn btn-sm btn-primary" data-book="${c.id}">${icon("plus")}Book member</button>
                     <button class="btn btn-sm btn-secondary" data-roster="${c.id}">${icon("users")}Roster</button>`}
                </div>
              </div>
            </div>`;
          }).join("") : S.emptyState("No classes match this category", "calendar")}
        </div>
      </div>`;

    $$("[data-cat]", view).forEach((b) => b.addEventListener("click", () => { state.cat = b.dataset.cat; render(); }));
    $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => openForm(b.dataset.edit)));
    $$("[data-del]", view).forEach((b) => b.addEventListener("click", async () => {
      const c = S.className(b.dataset.del);
      const ok = await window.UI.confirmDialog({
        title: "Delete Class", message: `Delete “${c.name}” from the schedule? Existing bookings will be removed.`,
        confirmText: "Delete class", danger: true,
      });
      if (!ok) return;
      db.classes = db.classes.filter((x) => x.id !== c.id);
      persist();
      toast("Class deleted", "success");
      render();
    }));
    $$("[data-book]", view).forEach((b) => b.addEventListener("click", () => openBooking(b.dataset.book)));
    $$("[data-roster]", view).forEach((b) => b.addEventListener("click", () => openRoster(b.dataset.roster)));
    $("#addClass").addEventListener("click", () => openForm());
    $("#bookNav").addEventListener("click", () => openBooking());
  }

  /* ---------- Booking modal ---------- */
  function openBooking(classId) {
    const c = classId ? S.className(classId) : null;
    if (c && c.bookings.length >= c.capacity) { toast("This class is already full", "warn"); return; }
    const remaining = c ? c.capacity - c.bookings.length : 10;

    const body = `
      <div class="field" style="margin-bottom:14px">
        <label>Select Class <span class="req">*</span></label>
        <select id="bookClass" ${c ? "disabled" : ""}>
          ${c ? `<option value="${c.id}" selected>${esc(c.name)} — ${esc(c.category)} · ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][c.day - 1]} ${esc(c.start)}</option>` :
            db.classes.filter((x) => x.status === "scheduled" && x.bookings.length < x.capacity).map((x) =>
              `<option value="${x.id}">${esc(x.name)} — ${esc(x.category)} · ${["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][x.day - 1]} ${esc(x.start)}</option>`).join("")}
        </select>
        <span class="err-msg"></span>
      </div>
      <div class="field">
        <label>Book Member <span class="req">*</span></label>
        <div class="tb-search" style="position:relative">
          <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-muted)">${icon("search").replace("<svg", '<svg width="17" height="17"')}</span>
          <input id="bookMemberQ" type="text" placeholder="Search members not yet booked…" autocomplete="off" />
        </div>
        <div id="bookMemberList" style="max-height:220px;overflow-y:auto;margin-top:8px"></div>
        <span class="err-msg"></span>
      </div>`;

    const ctl = openModal({
      title: c ? `Book — ${c.name}` : "Book a Member",
      subtitle: c ? `${remaining} seat(s) remaining` : "Choose a class and member",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="confirmBook">${icon("check")}Confirm Booking</button>`,
    });

    let chosenMember = null;
    const sel = ctl.modal.querySelector("#bookClass");
    const qInp = ctl.modal.querySelector("#bookMemberQ");
    const listBox = ctl.modal.querySelector("#bookMemberList");

    function matchingMembers() {
      const cls = db.classes.find((x) => x.id === sel.value);
      return db.members.filter((m) => !cls.bookings.includes(m.id))
        .filter((m) => !qInp.value.trim() || `${m.firstName} ${m.lastName}`.toLowerCase().includes(qInp.value.trim().toLowerCase()))
        .slice(0, 8);
    }
    function renderList() {
      const ms = matchingMembers();
      if (!ms.length) { listBox.innerHTML = `<div class="tiny muted" style="padding:10px">No available members.</div>`; return; }
      listBox.innerHTML = ms.map((m) => `
        <div class="s-result ${chosenMember === m.id ? "sel" : ""}" data-m="${m.id}" style="border:1px solid var(--border);border-radius:10px;margin-bottom:6px">
          <div class="member-cell">${S.memberAvatar(m, "sm")}<div>
            <div class="sr-name">${esc(m.firstName + " " + m.lastName)}</div>
            <div class="sr-sub">${esc(S.plan(m.planId)?.name || "Plan")}</div>
          </div></div>
        </div>`).join("");
      listBox.querySelectorAll("[data-m]").forEach((el) => el.addEventListener("click", () => {
        chosenMember = el.dataset.m;
        renderList();
      }));
    }
    qInp.addEventListener("input", renderList);
    renderList();

    ctl.modal.querySelector("#confirmBook").addEventListener("click", () => {
      if (!sel.value) { toast("Please select a class", "error"); return; }
      if (!chosenMember) { toast("Please select a member to book", "error"); return; }
      const cls = db.classes.find((x) => x.id === sel.value);
      if (cls.bookings.length >= cls.capacity) { toast("Class is now full", "warn"); return; }
      cls.bookings.push(chosenMember);
      persist();
      const m = S.member(chosenMember);
      toast(`Booked ${m.firstName} ${m.lastName} into ${cls.name}`, "success");
      ctl.close();
      render();
    });
  }

  /* ---------- Roster modal ---------- */
  function openRoster(id) {
    const c = S.className(id);
    if (!c) return;
    const booked = c.bookings.map((id) => S.member(id)).filter(Boolean);
    const tr = S.trainer(c.trainerId);
    const body = `
      <div class="detail-list" style="margin-bottom:18px">
        <div class="dl-item"><span class="dl-label">Class</span><span class="dl-value">${esc(c.name)}</span></div>
        <div class="dl-item"><span class="dl-label">Category</span><span class="dl-value">${esc(c.category)}</span></div>
        <div class="dl-item"><span class="dl-label">Trainer</span><span class="dl-value">${esc(tr ? tr.name : "Unassigned")}</span></div>
        <div class="dl-item"><span class="dl-label">Time</span><span class="dl-value">${esc(c.start)}–${esc(c.end)}</span></div>
        <div class="dl-item"><span class="dl-label">Capacity</span><span class="dl-value">${c.bookings.length} / ${c.capacity}</span></div>
      </div>
      <h4 style="font-size:13.5px;font-weight:750;margin-bottom:12px">Booked Members</h4>
      ${booked.length ? `<div style="max-height:240px;overflow-y:auto">
        ${booked.map((m) => `<div class="member-cell" style="padding:9px 10px;border:1px solid var(--border);border-radius:10px;margin-bottom:6px">
          ${S.memberAvatar(m, "sm")}<div><div class="cell-strong" style="font-size:13px">${esc(m.firstName + " " + m.lastName)}</div><div class="cell-sub">${esc(S.plan(m.planId)?.name || "Plan")}</div></div>
          <button class="row-act danger" data-unbook="${m.id}" style="margin-left:auto">${icon("x")}</button>
        </div>`).join("")}</div>` : `<div class="tiny muted">No bookings yet.</div>`}`;

    const ctl = openModal({ title: "Class Roster", body, footer: `<button class="btn btn-secondary" data-close>Close</button>` });
    ctl.modal.querySelectorAll("[data-unbook]").forEach((b) => b.addEventListener("click", () => {
      const mid = b.dataset.unbook;
      c.bookings = c.bookings.filter((x) => x !== mid);
      persist();
      toast("Booking cancelled", "success");
      ctl.close();
      openRoster(id);
      render();
    }));
  }

  /* ---------- Add / edit class ---------- */
  function openForm(id) {
    const c = id ? S.className(id) : null;
    const today = (new Date().getDay() + 6) % 7 + 1;
    const body = `
      <form id="classForm">
        <div class="form-grid">
          ${window.UI.field("Class Name", `<input name="name" value="${esc(c?.name || "")}" required />`, { required: true })}
          ${window.UI.field("Category", `<select name="category">
            ${CATS.map((x) => `<option value="${x.id}" ${c?.category === x.id ? "selected" : ""}>${x.id}</option>`).join("")}
          </select>`, { required: true })}
          ${window.UI.field("Trainer", `<select name="trainerId">
            <option value="">Unassigned</option>
            ${db.trainers.filter((t) => t.status === "active").map((t) => `<option value="${t.id}" ${c?.trainerId === t.id ? "selected" : ""}>${esc(t.name)} — ${esc(t.specialization)}</option>`).join("")}
          </select>`, { required: true })}
          ${window.UI.field("Day", `<select name="day">
            ${DAY_NAMES.map((d, i) => `<option value="${i + 1}" ${c?.day === i + 1 ? "selected" : (!c && i + 1 === today ? "selected" : "")}>${d}</option>`).join("")}
          </select>`, { required: true })}
          ${window.UI.field("Start Time", `<input type="time" name="start" value="${esc(c?.start || "07:00")}" required />`, { required: true })}
          ${window.UI.field("End Time", `<input type="time" name="end" value="${esc(c?.end || "08:00")}" required />`, { required: true })}
          ${window.UI.field("Capacity", `<input type="number" name="capacity" min="1" max="100" value="${c?.capacity ?? 20}" required />`, { required: true, hint: "Maximum number of bookings" })}
          ${window.UI.field("Status", `<select name="status">
            <option value="scheduled" ${c?.status !== "cancelled" ? "selected" : ""}>Scheduled</option>
            <option value="cancelled" ${c?.status === "cancelled" ? "selected" : ""}>Cancelled</option>
          </select>`)}
        </div>
      </form>`;

    const ctl = openModal({
      title: c ? "Edit Class" : "Schedule New Class",
      body,
      footer: `<button class="btn btn-secondary" data-close>Cancel</button>
               <button class="btn btn-primary" id="saveClass">${icon("check")}${c ? "Save Changes" : "Create Class"}</button>`,
    });

    ctl.modal.querySelector("#saveClass").addEventListener("click", () => {
      const form = ctl.modal.querySelector("#classForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const startVal = form.querySelector("[name=start]").value;
      const endVal = form.querySelector("[name=end]").value;
      if (endVal <= startVal) { toast("End time must be after start time", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());
      const payload = {
        name: f.name, category: f.category, trainerId: f.trainerId,
        day: Number(f.day), start: f.start, end: f.end,
        capacity: Number(f.capacity), status: f.status,
      };
      if (c) {
        Object.assign(c, payload);
        toast("Class updated", "success");
      } else {
        db.classes.push({ id: S.newId("c", "class"), ...payload, bookings: [] });
        toast("Class scheduled", "success");
      }
      persist();
      ctl.close();
      render();
    });
  }

  render();
};
