/* =====================================================================
   TW Fitness Management — Core app: state, UI helpers, shell, router
   ===================================================================== */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const icon = window.Icons;

  /* ================= State ================= */
  const App = {
    db: Data.load(),
    els: {},
    confirmState: null,
    searchIndex: null,
    searchSel: -1,
    searchResults: [],
  };
  window.App = App;
  App.navigate = null; /* assigned after navigate is defined */

  const fmtMoney = (n) =>
    "₨" + Number(n || 0).toLocaleString("en-US");
  const fmtDate = (s) => {
    if (!s) return "—";
    const d = new Date(s);
    if (isNaN(d)) return s;
    return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  };
  const initials = (first, last) =>
    (`${first || ""} ${last || ""}`).trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  window.UI = {
    $, $$, icon, esc, fmtMoney, fmtDate, initials,
    money: fmtMoney, date: fmtDate, initials,
    openModal, closeModal, confirmDialog, field, validateForm, toast, countUp,
  };
  window.$ = $;
  window.$$ = $$;

  /* ================= Persistence ================= */
  function persist() {
    Data.save(App.db);
  }

  /* ================= Toast ================= */
  function toast(text, type = "success") {
    let stack = $(".toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "toast-stack";
      document.body.appendChild(stack);
    }
    const icons = { success: "checkCircle", error: "alert", info: "info", warn: "alert" };
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.innerHTML = `<span class="t-icon">${icon(icons[type] || "info")}</span><span class="t-text">${esc(text)}</span>`;
    stack.appendChild(el);
    setTimeout(() => {
      el.classList.add("out");
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  /* ================= Modal ================= */
  function openModal({ title, subtitle = "", body, footer, size = "" }) {
    closeModal();
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    const modal = document.createElement("div");
    modal.className = "modal" + (size ? " " + size : "");
    modal.innerHTML = `
      <div class="modal-head">
        <div>
          <h3>${esc(title)}</h3>
          ${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ""}
        </div>
        <button class="modal-x" data-close>${icon("x")}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ""}`;
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    App.modal = { overlay, modal, close };
    modal.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });
    document.addEventListener("keydown", onEsc);
    const firstInput = modal.querySelector("input,select,textarea");
    if (firstInput) setTimeout(() => firstInput.focus(), 60);
    function close() {
      overlay.remove();
      App.modal = null;
      document.removeEventListener("keydown", onEsc);
    }
    return { modal, overlay, close };
  }
  function onEsc(e) { if (e.key === "Escape" && App.modal) App.modal.close(); }
  function closeModal() { if (App.modal) App.modal.close(); }

  /* ================= Confirm dialog ================= */
  function confirmDialog({ title, message, confirmText = "Confirm", danger = false, warn = false }) {
    return new Promise((resolve) => {
      const ic = warn ? "alert" : "alert";
      const body = `
        <div class="confirm-text">
          <div class="confirm-icon ${danger ? "danger" : "warn"}">${icon(ic)}</div>
          <p>${esc(message)}</p>
        </div>`;
      const footer = `
        <button class="btn btn-secondary" data-no>Cancel</button>
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-yes>${esc(confirmText)}</button>`;
      const ctl = openModal({ title, body, footer });
      ctl.modal.querySelector("[data-no]").addEventListener("click", () => { ctl.close(); resolve(false); });
      ctl.modal.querySelector("[data-yes]").addEventListener("click", () => { ctl.close(); resolve(true); });
    });
  }

  /* ================= Form helpers ================= */
  function validateForm(form) {
    let ok = true;
    $$(".field", form).forEach((field) => {
      const input = $("input,select,textarea", field);
      if (!input) return;
      const required = field.classList.contains("required");
      let bad = false;
      if (required) {
        const v = (input.value || "").trim();
        bad = !v;
        if (input.type === "email" && v) {
          bad = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        }
        if (input.type === "number" && v) {
          bad = isNaN(Number(v)) || Number(v) < 0;
        }
      }
      field.classList.toggle("has-error", bad);
      if (input) input.classList.toggle("invalid", bad);
      if (bad) ok = false;
    });
    return ok;
  }

  function field(labelText, inner, opts = {}) {
    return `<div class="field ${opts.required ? "required" : ""} ${opts.full ? "full" : ""}">
      <label>${esc(labelText)} ${opts.required ? '<span class="req">*</span>' : ""}</label>
      ${inner}
      ${opts.hint ? `<span class="hint">${esc(opts.hint)}</span>` : ""}
      <span class="err-msg"></span>
    </div>`;
  }

  /* ================= Count-up animation ================= */
  function countUp(root) {
    const raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    $$(".kpi-value, .ss-value", root).forEach((el) => {
      const text = (el.textContent || "").trim();
      const m = text.match(/^([^\d-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
      if (!m) return;
      const prefix = m[1];
      const suffix = m[3];
      const target = parseFloat(m[2].replace(/,/g, ""));
      if (isNaN(target)) return;
      const decimals = (m[2].split(".")[1] || "").length;
      const dur = 900;
      const start = performance.now();
      const fmt = (n) => n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
      function tick(now) {
        const p = Math.min((now - start) / dur, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = prefix + fmt(target * eased) + suffix;
        if (p < 1) raf(tick);
        else el.textContent = prefix + fmt(target) + suffix;
      }
      raf(tick);
    });
  }

  /* ================= Navigation config ================= */
  const NAV = [
    { group: "Main", items: [
      { id: "overview", label: "Overview", icon: "grid", route: "overview" },
      { id: "members", label: "Members", icon: "users", route: "members" },
      { id: "plans", label: "Membership Plans", icon: "card", route: "plans" },
      { id: "attendance", label: "Attendance", icon: "calendarCheck", route: "attendance" },
    ]},
    { group: "Operations", items: [
      { id: "trainers", label: "Trainers", icon: "userCheck", route: "trainers" },
      { id: "classes", label: "Classes & Bookings", icon: "calendar", route: "classes" },
      { id: "equipment", label: "Equipment", icon: "box", route: "equipment" },
    ]},
    { group: "Finance", items: [
      { id: "payments", label: "Payments", icon: "wallet", route: "payments" },
      { id: "expenses", label: "Expenses", icon: "receipt", route: "expenses" },
      { id: "reports", label: "Reports", icon: "chart", route: "reports" },
    ]},
    { group: "System", items: [
      { id: "settings", label: "Settings", icon: "settings", route: "settings" },
    ]},
  ];

  const ROUTE_TITLES = {
    overview: { title: "Overview", crumb: "Dashboard" },
    members: { title: "Members", crumb: "Directory" },
    plans: { title: "Membership Plans", crumb: "Plans & subscriptions" },
    attendance: { title: "Attendance", crumb: "Check-in management" },
    trainers: { title: "Trainers", crumb: "Coach directory" },
    classes: { title: "Classes & Bookings", crumb: "Schedule" },
    payments: { title: "Payments", crumb: "Revenue" },
    expenses: { title: "Expenses", crumb: "Costs & profit" },
    equipment: { title: "Equipment", crumb: "Asset management" },
    reports: { title: "Reports", crumb: "Analytics" },
    settings: { title: "Settings", crumb: "Preferences" },
  };

  /* ================= Shell ================= */
  function buildShell() {
    document.body.innerHTML = `
      <div class="bg-mesh" aria-hidden="true">
        <span class="orb orb1"></span>
        <span class="orb orb2"></span>
        <span class="orb orb3"></span>
        <span class="orb orb4"></span>
      </div>
      <div class="app">
        <aside class="sidebar" id="sidebar">
          <div class="sidebar-brand">
            <div class="brand-mark">${icon("dumbbell")}</div>
            <div class="brand-text">
              <div class="b1">TW Fitness</div>
              <div class="b2">Management Suite</div>
            </div>
          </div>
          <nav class="sidebar-nav" id="navRoot"></nav>
          <div class="sidebar-footer">
            <div class="demo-pill">${icon("info")}<span>Demonstration data — stored locally in your browser</span></div>
          </div>
        </aside>
        <div class="sb-overlay" id="sbOverlay"></div>
        <div class="main">
          <header class="topbar">
            <button class="hamburger" id="hamburger">${icon("menu")}</button>
            <div class="topbar-titles">
              <h1 id="pageTitle">Overview</h1>
              <div class="crumb"><span id="crumb">Dashboard</span></div>
            </div>
            <div class="topbar-spacer"></div>
            <div class="topbar-search" id="topSearch">
              <span class="s-icon">${icon("search")}</span>
              <input id="searchInput" type="text" placeholder="Search members, classes, trainers…" autocomplete="off" />
              <button class="s-clear" id="searchClear">${icon("x")}</button>
              <div class="s-results" id="searchResults"></div>
            </div>
            <div style="position:relative">
              <button class="icon-btn" id="notifBtn" title="Notifications">${icon("bell")}<span class="dot" id="notifDot" style="display:none"></span></button>
              <div class="notif-panel" id="notifPanel"></div>
            </div>
            <div class="topbar-user">
              <span class="avatar avatar-sm" style="background:var(--primary);width:32px;height:32px">TI</span>
              <div>
                <div class="tu-name">Admin</div>
                <div class="tu-role">Manager</div>
              </div>
            </div>
          </header>
          <main class="content" id="view"></main>
        </div>
      </div>`;

    /* nav */
    const navRoot = $("#navRoot");
    navRoot.innerHTML = NAV.map((g) => `
      <div class="nav-group-label">${g.group}</div>
      ${g.items.map((it) => `<button class="nav-item" data-route="${it.route}" title="${it.label}">
        ${icon(it.icon)}<span>${it.label}</span></button>`).join("")}
    `).join("");
    $$(".nav-item", navRoot).forEach((btn) => {
      btn.addEventListener("click", () => {
        navigate(btn.dataset.route);
        closeSidebar();
      });
    });

    /* hamburger */
    $("#hamburger").addEventListener("click", () => {
      $("#sidebar").classList.toggle("open");
      $("#sbOverlay").classList.toggle("show");
    });
    $("#sbOverlay").addEventListener("click", closeSidebar);

    /* search */
    const si = $("#searchInput");
    const panel = $("#topSearch");
    const results = $("#searchResults");
    si.addEventListener("input", () => {
      const q = si.value.trim().toLowerCase();
      panel.classList.toggle("has-value", q.length > 0);
      if (!q) { panel.classList.remove("open"); return; }
      runSearch(q);
      panel.classList.add("open");
    });
    si.addEventListener("focus", () => { if (si.value.trim()) { runSearch(si.value.trim().toLowerCase()); panel.classList.add("open"); } });
    document.addEventListener("click", (e) => {
      if (!panel.contains(e.target)) panel.classList.remove("open");
    });
    $("#searchClear").addEventListener("click", () => {
      si.value = ""; panel.classList.remove("has-value", "open"); results.innerHTML = "";
    });
    si.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); App.searchSel = Math.min(App.searchSel + 1, App.searchResults.length - 1); renderSearchResults(); }
      if (e.key === "ArrowUp") { e.preventDefault(); App.searchSel = Math.max(App.searchSel - 1, 0); renderSearchResults(); }
      if (e.key === "Enter") {
        const r = App.searchResults[App.searchSel];
        if (r) { pickSearch(r); }
      }
    });
    panel.addEventListener("click", (e) => {
      const item = e.target.closest(".s-result");
      if (item) pickSearch(App.searchResults[Number(item.dataset.idx)]);
    });

    /* notifications */
    $("#notifBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      const panel = $("#notifPanel");
      const wasOpen = panel.classList.contains("open");
      renderNotifications();
      panel.classList.toggle("open", !wasOpen);
      $("#notifBtn").classList.toggle("dot-hidden", false);
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#notifBtn") && !e.target.closest("#notifPanel")) {
        $("#notifPanel").classList.remove("open");
      }
    });
  }

  function closeSidebar() {
    $("#sidebar").classList.remove("open");
    $("#sbOverlay").classList.remove("show");
  }

  /* ================= Global search ================= */
  function runSearch(q) {
    const idx = [];
    App.db.members.forEach((m) => {
      if (`${m.firstName} ${m.lastName}`.toLowerCase().includes(q) || m.email.toLowerCase().includes(q) || m.phone.includes(q))
        idx.push({ type: "member", id: m.id, name: `${m.firstName} ${m.lastName}`, sub: `Member · ${m.planName || "Plan"}` });
    });
    App.db.trainers.forEach((t) => {
      if (t.name.toLowerCase().includes(q) || t.specialization.toLowerCase().includes(q))
        idx.push({ type: "trainer", id: t.id, name: t.name, sub: `Trainer · ${t.specialization}` });
    });
    App.db.classes.forEach((c) => {
      if (c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q))
        idx.push({ type: "class", id: c.id, name: c.name, sub: `Class · ${c.category}` });
    });
    App.searchResults = idx.slice(0, 12);
    App.searchSel = App.searchResults.length ? 0 : -1;
    renderSearchResults();
  }

  function renderSearchResults() {
    const results = $("#searchResults");
    if (!App.searchResults.length) {
      results.innerHTML = `<div class="s-empty">No results for “${esc($("#searchInput").value)}”</div>`;
      return;
    }
    results.innerHTML = App.searchResults.map((r, i) => `
      <div class="s-result ${i === App.searchSel ? "sel" : ""}" data-idx="${i}">
        <div>
          <div class="sr-name">${esc(r.name)}</div>
          <div class="sr-sub">${esc(r.sub)}</div>
        </div>
        <span class="sr-type">${r.type}</span>
      </div>`).join("");
  }

  function pickSearch(r) {
    $("#searchInput").value = "";
    $("#topSearch").classList.remove("open", "has-value");
    navigate(r.type === "member" ? "members" : r.type === "trainer" ? "trainers" : "classes");
    setTimeout(() => {
      const row = document.querySelector(`[data-open-id="${r.id}"]`);
      if (row) {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        row.classList.add("flash");
        row.style.transition = "background .6s";
        setTimeout(() => row.style.background = "", 700);
      }
    }, 80);
  }

  /* ================= Notifications ================= */
  function renderNotifications() {
    const panel = $("#notifPanel");
    const unread = App.db.notifications.filter((n) => !n.read).length;
    $("#notifDot").style.display = unread ? "block" : "none";
    const iconMap = { green: "checkCircle", red: "alert", amber: "alert", blue: "info" };
    if (!App.db.notifications.length) {
      panel.innerHTML = `<div class="notif-empty">You're all caught up — no notifications.</div>`;
      return;
    }
    panel.innerHTML = `
      <div class="notif-head">
        <h3>Notifications</h3>
        <button id="markAll">Mark all read</button>
      </div>
      <div class="notif-list">
        ${App.db.notifications.map((n) => `
          <div class="notif-item ${n.read ? "" : "unread"}" data-id="${n.id}">
            <div class="notif-icon ${n.type}">${icon(iconMap[n.type] || "info")}</div>
            <div class="notif-body">
              <p>${esc(n.text)}</p>
              <time>${esc(n.time.replace("T", " · "))}</time>
            </div>
          </div>`).join("")}
      </div>`;
    panel.querySelectorAll(".notif-item").forEach((el) => {
      el.addEventListener("click", () => {
        const n = App.db.notifications.find((x) => x.id === el.dataset.id);
        if (n) n.read = true;
        persist();
        renderNotifications();
      });
    });
    const markAll = panel.querySelector("#markAll");
    if (markAll) markAll.addEventListener("click", () => {
      App.db.notifications.forEach((n) => (n.read = true));
      persist();
      renderNotifications();
    });
  }

  function pushNotification(text, type = "green") {
    App.db.notifications.unshift({
      id: `n${Date.now()}`, text, type,
      time: new Date().toISOString().slice(0, 16),
      read: false,
    });
    persist();
    renderNotifications();
  }
  window.__appPushNotification = pushNotification;

  /* ================= Router ================= */
  function navigate(route) {
    if (!ROUTE_TITLES[route]) route = "overview";
    history.replaceState(null, "", `#${route}`);
    renderRoute(route);
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.route === route));
    const info = ROUTE_TITLES[route];
    $("#pageTitle").textContent = info.title;
    $("#crumb").textContent = info.crumb;
    window.scrollTo({ top: 0, behavior: "smooth" });
    closeSidebar();
  }
  App.navigate = navigate;

  function renderRoute(route) {
    const view = $("#view");
    view.innerHTML = "";
    App.view = route;
    const ctx = {
      view, toast, persist, navigate,
      openModal, confirmDialog,
      field, validateForm,
    };
    window.Views && window.Views[route] ? window.Views[route](ctx) : (() => {
      view.innerHTML = `<div class="card"><div class="card-pad center-empty">Section “${route}” is not available.</div></div>`;
    })();
    /* animate KPI / stat values after the view renders */
    try { countUp(view); } catch (e) { /* animation is decorative */ }
  }

  /* ================= Boot ================= */
  function boot() {
    buildShell();
    const route = location.hash.replace("#", "") || "overview";
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.route === route));
    const info = ROUTE_TITLES[route] || ROUTE_TITLES.overview;
    $("#pageTitle").textContent = info.title;
    $("#crumb").textContent = info.crumb;
    renderRoute(route);
    renderNotifications();
    window.addEventListener("hashchange", () => {
      const r = location.hash.replace("#", "") || "overview";
      navigate(r);
    });
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
