/* =====================================================================
   TW Fitness Management — Attendance
   ===================================================================== */
window.Views = window.Views || {};
window.Views.attendance = function ({ view, toast, persist, openModal }) {
  const S = window.Shared;
  const { icon, esc, fmtDate } = window.UI;
  const db = App.db;
  const todayKey = new Date().toISOString().slice(0, 10);

  let state = { q: "", page: 1, perPage: 10 };

  function todayList() {
    return db.attendance
      .filter((a) => a.date === todayKey)
      .sort((a, b) => (a.checkIn < b.checkIn ? -1 : 1));
  }

  function render() {
    const todays = todayList();
    const checkedIn = todays.length;
    const stillInside = todays.filter((a) => !a.checkOut).length;
    const avgDuration = todays.length
      ? Math.round(todays.reduce((a, x) => a + (parseInt(x.duration) || 45), 0) / todays.length)
      : 0;

    const days = S.lastDays(14);
    const daysSeries = {
      labels: days.map((d) => d.label),
      datasets: [{ name: "Visits", data: days.map((d) => db.attendance.filter((a) => a.date === d.key).length), color: "#22A447" }],
    };
    const weekLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const weekSeries = {
      labels: weekLabels,
      datasets: [{ name: "This week", data: weekLabels.map((_, i) => {
        const d = new Date();
        const diff = (d.getDay() + 6) % 7; /* Mon=0 */
        const dd = new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff + i);
        const key = `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, "0")}-${String(dd.getDate()).padStart(2, "0")}`;
        return db.attendance.filter((a) => a.date === key).length;
      }), color: "#2F7DD1" }],
    };
    /* peak hours */
    const hours = Array.from({ length: 17 }, (_, i) => i + 6);
    const peakSeries = {
      labels: hours.map((h) => `${h}:00`),
      datasets: [{ name: "Check-ins", data: hours.map((h) => {
        const hh = String(h).padStart(2, "0");
        return db.attendance.filter((a) => a.checkIn.startsWith(hh)).length;
      }), color: "#7A5CC8" }],
    };

    view.innerHTML = `
      <div class="page">
        ${S.pageHead("Attendance", "Member check-in & check-out station with live activity",
          `<div class="row gap-sm">
            <span class="badge green live">${icon("calendarCheck")} Live</span>
            <button class="btn btn-secondary" id="refreshAtt">${icon("refresh")}Refresh</button>
          </div>`)}

        <div class="grid-2">
          <div class="card">
            <div class="card-head"><div><h3>Check-in Station</h3><div class="sub">Search a member to check in or out</div></div></div>
            <div class="card-body">
              <div class="checkin-panel">
                <div class="checkin-hero">
                  <div class="ch-label">Today · ${new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}</div>
                  <div class="ch-time">${String(new Date().getHours()).padStart(2, "0")}:${String(new Date().getMinutes()).padStart(2, "0")}</div>
                  <div class="ch-sub">${checkedIn} members visited today · ${stillInside} currently in the gym</div>
                </div>
                <div class="tb-search" style="position:relative">
                  <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-muted)">${icon("search").replace("<svg", '<svg width="17" height="17"')}</span>
                  <input id="ciSearch" type="text" placeholder="Type a member name to check in…" autocomplete="off" />
                </div>
                <div id="ciResults"></div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><h3>Today's Attendance</h3><div class="sub">${checkedIn} visits recorded today</div></div></div>
            <div class="table-wrap" style="max-height:430px;overflow-y:auto">
              ${todays.length ? `<table class="data">
                <thead><tr><th>Member</th><th>Check-in</th><th>Check-out</th><th>Duration</th></tr></thead>
                <tbody>${todays.slice(0, 30).map((a) => {
                  const m = S.member(a.memberId);
                  return `<tr>
                    <td><div class="member-cell">${S.memberAvatar(m || { avatarColor: "#888", firstName: "?", lastName: "?" }, "sm")}<div class="cell-strong">${esc(m ? m.firstName + " " + m.lastName : "Unknown")}</div></div></td>
                    <td class="cell-sub">${esc(a.checkIn)}</td>
                    <td class="cell-sub">${esc(a.checkOut || "In gym")}</td>
                    <td class="cell-sub">${esc(a.duration || "—")}</td>
                  </tr>`;
                }).join("")}</tbody>
              </table>` : S.emptyState("No attendance recorded today yet", "calendarCheck")}
            </div>
          </div>
        </div>

        <div class="grid-3 mt-16" style="grid-template-columns:1fr 1fr 1fr">
          <div class="card">
            <div class="card-head"><div><h3>Daily Attendance</h3><div class="sub">Last 14 days</div></div></div>
            <div class="card-body"><div class="chart-box" id="attDaily" style="height:230px"></div></div>
          </div>
          <div class="card">
            <div class="card-head"><div><h3>This Week</h3><div class="sub">Day-by-day breakdown</div></div></div>
            <div class="card-body"><div class="chart-box" id="attWeek" style="height:230px"></div></div>
          </div>
          <div class="card">
            <div class="card-head"><div><h3>Peak Attendance Hours</h3><div class="sub">Check-ins by hour</div></div></div>
            <div class="card-body"><div class="chart-box" id="attPeak" style="height:230px"></div></div>
          </div>
        </div>

        <div class="card mt-16">
          <div class="card-head">
            <div><h3>Attendance Records</h3><div class="sub">Full visit history</div></div>
          </div>
          <div class="card-body" style="padding-bottom:0">
            <div class="toolbar" style="margin-bottom:0">
              <div class="tb-search" style="position:relative">
                <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-muted)">${icon("search").replace("<svg", '<svg width="17" height="17"')}</span>
                <input id="attSearch" type="text" placeholder="Search by member name…" value="${esc(state.q)}" />
              </div>
              <span class="tiny muted">Avg duration today: ${avgDuration} min</span>
            </div>
          </div>
          <div class="table-wrap" style="border-top:1px solid var(--border)">
            ${attList().length ? `<table class="data">
              <thead><tr><th>Member</th><th>Date</th><th>Check-in</th><th>Check-out</th><th>Duration</th></tr></thead>
              <tbody>${attList().map((a) => {
                const m = S.member(a.memberId);
                return `<tr>
                  <td><div class="member-cell">${S.memberAvatar(m || { avatarColor: "#888", firstName: "?", lastName: "?" }, "sm")}<div class="cell-strong">${esc(m ? m.firstName + " " + m.lastName : "Unknown")}</div></div></td>
                  <td class="cell-sub">${fmtDate(a.date)}</td>
                  <td class="cell-sub">${esc(a.checkIn)}</td>
                  <td class="cell-sub">${esc(a.checkOut || "—")}</td>
                  <td class="cell-sub">${esc(a.duration || "—")}</td>
                </tr>`;
              }).join("")}</tbody>
            </table>` : S.emptyState("No attendance records match your search", "calendarCheck")}
          </div>
        </div>
      </div>`;

    window.Charts.line($("#attDaily"), daysSeries, { height: 230 });
    window.Charts.bar($("#attWeek"), weekSeries, { height: 230 });
    window.Charts.bar($("#attPeak"), peakSeries, { height: 230 });

    /* check-in search */
    const ci = $("#ciSearch");
    const resultsBox = $("#ciResults");
    function renderCi() {
      const q = ci.value.trim().toLowerCase();
      if (!q) { resultsBox.innerHTML = ""; return; }
      const matches = db.members.filter((m) => `${m.firstName} ${m.lastName}`.toLowerCase().includes(q)).slice(0, 6);
      if (!matches.length) { resultsBox.innerHTML = `<div class="tiny muted" style="padding:8px 2px">No members found.</div>`; return; }
      resultsBox.innerHTML = matches.map((m) => {
        const todayRec = db.attendance.find((a) => a.date === todayKey && a.memberId === m.id);
        const stateLabel = !todayRec ? '<span class="badge blue no-dot">Ready to check in</span>'
          : !todayRec.checkOut ? '<span class="badge green no-dot">In gym since ' + esc(todayRec.checkIn) + '</span>'
          : '<span class="badge gray no-dot">Visited today</span>';
        return `<div class="between" style="border:1px solid var(--border);border-radius:12px;padding:12px;margin-top:8px">
          <div class="member-cell">${S.memberAvatar(m, "md")}<div>
            <div class="cell-strong">${esc(m.firstName + " " + m.lastName)}</div>
            <div class="cell-sub">${esc(m.phone)}</div>
          </div></div>
          <div class="row gap-sm">${stateLabel}
            ${!todayRec ? `<button class="btn btn-sm btn-primary" data-checkin="${m.id}">${icon("userCheck").replace("<svg", '<svg width="14" height="14"')}Check In</button>` :
              (!todayRec.checkOut ? `<button class="btn btn-sm btn-secondary" data-checkout="${m.id}">${icon("logout").replace("<svg", '<svg width="14" height="14"')}Check Out</button>` : "")}
          </div>
        </div>`;
      }).join("");
      $$("[data-checkin]", resultsBox).forEach((b) => b.addEventListener("click", () => doCheckIn(b.dataset.checkin)));
      $$("[data-checkout]", resultsBox).forEach((b) => b.addEventListener("click", () => doCheckOut(b.dataset.checkout)));
    }
    ci.addEventListener("input", renderCi);

    function doCheckIn(id) {
      const m = S.member(id);
      const now = new Date();
      const rec = {
        id: S.newId("a", "attendance"), memberId: id, date: todayKey,
        checkIn: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
        checkOut: "", duration: "",
      };
      db.attendance.unshift(rec);
      m.attendance.unshift({ date: todayKey, checkIn: rec.checkIn, checkOut: "", duration: "" });
      persist();
      toast(`${m.firstName} ${m.lastName} checked in at ${rec.checkIn}`, "success");
      render();
      setTimeout(() => { const el = $("#ciSearch"); if (el) el.focus(); }, 60);
    }

    function doCheckOut(id) {
      const m = S.member(id);
      const rec = db.attendance.find((a) => a.date === todayKey && a.memberId === id && !a.checkOut);
      if (!rec) return;
      const now = new Date();
      const inT = new Date(todayKey + "T" + rec.checkIn + ":00");
      const mins = Math.max(1, Math.round((now - inT) / 60000));
      rec.checkOut = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      rec.duration = `${mins} min`;
      const mRec = m.attendance.find((x) => x.date === todayKey && !x.checkOut);
      if (mRec) { mRec.checkOut = rec.checkOut; mRec.duration = rec.duration; }
      persist();
      toast(`${m.firstName} ${m.lastName} checked out · ${mins} min stay`, "success");
      render();
      setTimeout(() => { const el = $("#ciSearch"); if (el) el.focus(); }, 60);
    }

    /* records search */
    $("#attSearch").addEventListener("input", (e) => { state.q = e.target.value.trim(); render(); { const el = $("#attSearch"); if (el) el.focus(); } });
    $("#refreshAtt").addEventListener("click", () => { toast("Attendance data refreshed", "success"); render(); });
  }

  function attList() {
    let list = db.attendance;
    if (state.q) {
      const q = state.q.toLowerCase();
      list = list.filter((a) => {
        const m = S.member(a.memberId);
        return m && `${m.firstName} ${m.lastName}`.toLowerCase().includes(q);
      });
    }
    return list.slice(0, 40);
  }

  render();
};
