/* =====================================================================
   TW Fitness Management — Settings
   ===================================================================== */
window.Views = window.Views || {};
window.Views.settings = function ({ view, toast, persist, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtDate } = window.UI;
  const db = App.db;

  function render() {
    const s = db.settings;
    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Settings", "Business profile, notification preferences and demo data management")}

        <div class="grid-2">
          <div class="card">
            <div class="card-head"><div><h3>Business Profile</h3><div class="sub">How your gym is identified in the system</div></div></div>
            <div class="card-body">
              <form id="profileForm">
                <div class="form-grid">
                  ${window.UI.field("Gym Name", `<input name="gymName" value="${esc(db.meta.gymName)}" />`)}
                  ${window.UI.field("Currency", `<select name="currency">
                    ${["PKR:Pakistani Rupee (₨)", "USD:US Dollar ($)", "GBP:British Pound (£)"].map((o) =>
                      `<option value="${o.split(":")[0]}" ${db.meta.currency === o.split(":")[0] ? "selected" : ""}>${o.split(":")[1]}</option>`).join("")}
                  </select>`)}
                  ${window.UI.field("Established", `<input name="established" value="${esc(db.meta.createdAt)}" disabled />`, { hint: "Demo data seed date" })}
                  ${window.UI.field("Data Version", `<input value="v${db.meta.seedVersion} · demo seed" disabled />`)}
                </div>
                <div class="row mt-16">
                  <button class="btn btn-primary" id="saveProfile">${icon("check")}Save profile</button>
                </div>
              </form>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><h3>Notification Preferences</h3><div class="sub">Choose what generates alerts</div></div></div>
            <div class="card-body" style="padding-top:8px">
              ${[
                ["emailAlerts", "Email alerts", "Receive activity summaries by email", "green"],
                ["expiryAlerts", "Membership expiry alerts", "Warn before memberships expire", "amber"],
                ["paymentAlerts", "Payment alerts", "Notify on payments & overdue amounts", "blue"],
                ["attendanceAlerts", "Attendance alerts", "Daily attendance summary notifications", "purple"],
                ["lowStockAlerts", "Equipment alerts", "Warn when equipment needs maintenance", "red"],
              ].map(([key, title, desc, color]) => `
                <div class="between" style="padding:13px 0;border-bottom:1px solid var(--border)">
                  <div style="display:flex;gap:12px;align-items:center">
                    <span class="kpi-icon ${color}" style="width:36px;height:36px;flex-shrink:0">${icon("bell")}</span>
                    <div>
                      <div class="strong" style="font-size:13.5px">${esc(title)}</div>
                      <div class="tiny muted">${esc(desc)}</div>
                    </div>
                  </div>
                  <label class="switch">
                    <input type="checkbox" data-toggle="${key}" ${s[key] ? "checked" : ""} />
                    <span class="track"></span>
                  </label>
                </div>`).join("")}
              <div class="row mt-16"><button class="btn btn-secondary" id="savePrefs">${icon("check")}Save preferences</button></div>
            </div>
          </div>
        </div>

        <div class="grid-2 mt-16">
          <div class="card">
            <div class="card-head"><div><h3>Demo Data Management</h3><div class="sub">All data is stored in your browser (localStorage)</div></div></div>
            <div class="card-body">
              <div class="stat-strip" style="border:1px solid var(--border);border-radius:12px;overflow:hidden">
                <div class="ss-item"><div class="ss-label">Members</div><div class="ss-value">${db.members.length}</div></div>
                <div class="ss-item"><div class="ss-label">Trainers</div><div class="ss-value">${db.trainers.length}</div></div>
                <div class="ss-item"><div class="ss-label">Classes</div><div class="ss-value">${db.classes.length}</div></div>
                <div class="ss-item"><div class="ss-label">Records</div><div class="ss-value">${db.attendance.length + db.payments.length + db.expenses.length}</div></div>
              </div>
              <p class="tiny muted mt-16">Export a full JSON backup of the demo database, or reset everything back to the original seeded demonstration data. Any changes you make across the app are captured in the local store.</p>
              <div class="row gap-sm mt-16">
                <button class="btn btn-secondary" id="exportJson">${icon("download")}Export backup (JSON)</button>
                <button class="btn btn-danger-soft" id="resetData">${icon("refresh")}Reset demo data</button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><h3>System Information</h3></div></div>
            <div class="card-body">
              <div class="detail-list">
                <div class="dl-item"><span class="dl-label">Application</span><span class="dl-value">TW Fitness Management</span></div>
                <div class="dl-item"><span class="dl-label">Edition</span><span class="dl-value">Premium Dashboard</span></div>
                <div class="dl-item"><span class="dl-label">Data storage</span><span class="dl-value">Browser localStorage</span></div>
                <div class="dl-item"><span class="dl-label">Data status</span><span class="dl-value"><span class="badge green">Demo active</span></span></div>
                <div class="dl-item"><span class="dl-label">Seed created</span><span class="dl-value">${fmtDate(db.meta.createdAt)}</span></div>
                <div class="dl-item"><span class="dl-label">Charts</span><span class="dl-value">Custom SVG engine</span></div>
              </div>
              <div class="demo-pill mt-16">${icon("info")}<span>This is a demonstration portfolio application. All names, figures and transactions are fictional.</span></div>
            </div>
          </div>
        </div>
      </div>`;

    $$("[data-toggle]", view).forEach((input) => input.addEventListener("change", () => {
      s[input.dataset.toggle] = input.checked;
    }));
    $("#savePrefs").addEventListener("click", () => { persist(); toast("Notification preferences saved", "success"); });
    $("#saveProfile").addEventListener("click", () => {
      const form = $("#profileForm");
      if (!window.UI.validateForm(form)) { toast("Please fix the highlighted fields", "error"); return; }
      const f = Object.fromEntries(new FormData(form).entries());
      db.meta.gymName = f.gymName;
      db.meta.currency = f.currency;
      persist();
      toast("Profile updated", "success");
    });
    $("#exportJson").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(db, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "tw-fitness-backup.json";
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      toast("Backup exported", "success");
    });
    $("#resetData").addEventListener("click", async () => {
      const ok = await window.UI.confirmDialog({
        title: "Reset Demo Data",
        message: "This will wipe all current changes (members, bookings, payments, attendance) and restore the original demonstration dataset. This cannot be undone.",
        confirmText: "Reset everything", danger: true,
      });
      if (!ok) return;
      const fresh = Data.reset();
      App.db = fresh;
      persist();
      toast("Demo data reset to original seed", "success");
      render();
    });
  }

  render();
};
