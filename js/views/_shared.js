/* =====================================================================
   TW Fitness Management — Shared view helpers
   ===================================================================== */
window.Shared = (function () {
  /* window.UI is defined by app.js which loads after this file — access lazily */
  function icon() { return window.UI.icon.apply(window.UI, arguments); }
  function esc() { return window.UI.esc.apply(window.UI, arguments); }
  function fmtMoney() { return window.UI.fmtMoney.apply(window.UI, arguments); }
  function fmtDate() { return window.UI.fmtDate.apply(window.UI, arguments); }
  function initials() { return window.UI.initials.apply(window.UI, arguments); }

  function plan(id) { return window.App.db.plans.find((p) => p.id === id); }
  function member(id) { return window.App.db.members.find((m) => m.id === id); }
  function trainer(id) { return window.App.db.trainers.find((t) => t.id === id); }
  function className(id) { return window.App.db.classes.find((c) => c.id === id); }
  function memberName(id) { const m = member(id); return m ? `${m.firstName} ${m.lastName}` : "—"; }

  function memberAvatar(m, size = "md") {
    return `<span class="avatar avatar-${size}" style="background:${m.avatarColor || "#22A447"}">${esc(initials(m.firstName, m.lastName))}</span>`;
  }

  function statusBadge(status) {
    const map = {
      active: ["green", "Active"],
      expiring: ["amber", "Expiring soon"],
      expired: ["red", "Expired"],
      inactive: ["gray", "Inactive"],
      scheduled: ["blue", "Scheduled"],
      completed: ["green", "Completed"],
      cancelled: ["red", "Cancelled"],
    };
    const [cls, label] = map[status] || ["gray", status];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function payStatusBadge(status) {
    const map = {
      paid: ["green", "Paid"],
      pending: ["amber", "Pending"],
      overdue: ["red", "Overdue"],
      refunded: ["blue", "Refunded"],
    };
    const [cls, label] = map[status] || ["gray", status];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function condBadge(cond) {
    const map = { new: ["blue", "New"], good: ["green", "Good"], fair: ["amber", "Fair"], poor: ["red", "Poor"] };
    const [cls, label] = map[cond] || ["gray", cond];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function eqStatusBadge(status) {
    const map = {
      active: ["green", "Operational"],
      maintenance: ["amber", "Maintenance"],
      retired: ["gray", "Retired"],
    };
    const [cls, label] = map[status] || ["gray", status];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function trend(value, goodWhenUp = true) {
    const up = value >= 0;
    const good = goodWhenUp ? up : !up;
    return `<span class="kpi-trend ${good ? "up" : "down"}">${icon(up ? "trendingUp" : "trendingDown")}${Math.abs(value)}%</span>`;
  }

  function pageHead(title, subtitle, actions = "") {
    return `<div class="page-head">
      <div class="ph-text">
        <h2>${esc(title)}</h2>
        <p>${esc(subtitle)}</p>
      </div>
      <div class="ph-actions">${actions}</div>
    </div>`;
  }

  function emptyState(text, iconName = "search") {
    return `<div class="center-empty">${icon(iconName)}<div>${esc(text)}</div></div>`;
  }

  function daysBetween(a, b) {
    return Math.round((new Date(b) - new Date(a)) / 86400000);
  }

  /* months helper: returns last N month keys [{key:'2026-01', label:'Jan'}] */
  function lastMonths(n) {
    const out = [];
    const d = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const dd = new Date(d.getFullYear(), d.getMonth() - i, 1);
      out.push({ key: `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, "0")}`, label: dd.toLocaleDateString("en-US", { month: "short" }) });
    }
    return out;
  }

  /* daily helper for last n days */
  function lastDays(n) {
    const out = [];
    const d = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const dd = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i);
      out.push({ key: `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, "0")}-${String(dd.getDate()).padStart(2, "0")}`, label: `${dd.getMonth() + 1}/${dd.getDate()}` });
    }
    return out;
  }

  function newId(prefix, counterKey) {
    const db = window.App.db;
    db.counters[counterKey] = (db.counters[counterKey] || 1) + 1;
    return `${prefix}${Date.now().toString(36)}${db.counters[counterKey]}`;
  }

  return {
    plan, member, trainer, className, memberName, memberAvatar,
    statusBadge, payStatusBadge, condBadge, eqStatusBadge,
    trend, pageHead, emptyState, daysBetween,
    lastMonths, lastDays, newId,
    icon, esc, fmtMoney, fmtDate,
  };
})();
