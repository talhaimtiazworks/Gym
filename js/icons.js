/* =====================================================================
   TW Fitness Management — Icon library (consistent stroke SVG icons)
   ===================================================================== */
window.Icons = (function () {
  const P = (p) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

  const icons = {
    dumbbell: () => P(
      `<path d="M6.5 6.5 17.5 17.5"/><path d="M3 7l3-3"/><path d="M21 17l-3 3"/><path d="M2 12l4-4"/><path d="M22 12l-4-4"/><path d="M3.5 9.5 9.5 3.5"/><path d="M20.5 14.5 14.5 20.5"/>`
    ),
    grid: () => P(`<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>`),
    users: () => P(`<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`),
    card: () => P(`<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20"/><path d="M6 15h4"/>`),
    calendar: () => P(`<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/>`),
    calendarCheck: () => P(`<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/>`),
    userCheck: () => P(`<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>`),
    users2: () => P(`<path d="M14 19v-2a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v2"/><circle cx="8" cy="7" r="3"/><path d="M22 21v-2a3 3 0 0 0-2-2.8"/><path d="M16 3.2a3 3 0 0 1 0 5.6"/>`),
    clock: () => P(`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>`),
    wallet: () => P(`<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5"/><circle cx="16.5" cy="13" r="1.2" fill="currentColor" stroke="none"/>`),
    receipt: () => P(`<path d="M5 3v18l2.5-1.5L10 21l2.5-1.5L15 21l2.5-1.5L20 21V3l-2.5 1.5L15 3l-2.5 1.5L10 3z"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>`),
    box: () => P(`<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>`),
    chart: () => P(`<path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="6" rx="1"/><rect x="12" y="7" width="3" height="10" rx="1"/><rect x="17" y="13" width="3" height="4" rx="1"/>`),
    settings: () => P(`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`),
    search: () => P(`<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>`),
    bell: () => P(`<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>`),
    plus: () => P(`<path d="M12 5v14M5 12h14"/>`),
    pencil: () => P(`<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>`),
    trash: () => P(`<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>`),
    eye: () => P(`<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>`),
    x: () => P(`<path d="M18 6 6 18M6 6l12 12"/>`),
    check: () => P(`<path d="m20 6-11 11-5-5"/>`),
    checkCircle: () => P(`<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>`),
    alert: () => P(`<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>`),
    info: () => P(`<circle cx="12" cy="12" r="9"/><path d="M12 16v-5M12 8h.01"/>`),
    trendingUp: () => P(`<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>`),
    trendingDown: () => P(`<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>`),
    arrowUp: () => P(`<path d="M12 19V5M5 12l7-7 7 7"/>`),
    arrowDown: () => P(`<path d="M12 5v14M19 12l-7 7-7-7"/>`),
    arrowRight: () => P(`<path d="M5 12h14M12 5l7 7-7 7"/>`),
    menu: () => P(`<path d="M3 12h18M3 6h18M3 18h18"/>`),
    download: () => P(`<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>`),
    filter: () => P(`<path d="M22 3H2l8 9.46V19l4 2v-8.54Z"/>`),
    phone: () => P(`<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>`),
    mail: () => P(`<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="m22 7-10 6L2 7"/>`),
    clock2: () => P(`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`),
    refresh: () => P(`<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>`),
    sparkles: () => P(`<path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>`),
    target: () => P(`<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>`),
    flame: () => P(`<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2.5-1-3.5-1.1-2.4-.2-4.5 2-5.5 1.8 1 3.5 2.7 3.5 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.2"/>`),
    medal: () => P(`<circle cx="12" cy="15" r="6"/><path d="M8.5 10.5 7 3l5 2.5L17 3l-1.5 7.5"/><path d="m12 13 .8 1.6 1.8.3-1.3 1.3.3 1.8L12 18l-1.8.9.3-1.8-1.3-1.3 1.8-.3z"/>`),
    star: () => P(`<path d="m12 2 3 6.5 7 .9-5 4.8 1.3 7-6.3-3.4-6.3 3.4 1.3-7-5-4.8 7-.9z"/>`),
    calendarX: () => P(`<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m15 15 5 5M20 15l-5 5"/>`),
    hand: () => P(`<path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.6l-3.4-4.2a1.6 1.6 0 0 1 2.7-2.1l2.9 2.2"/>`),
    building: () => P(`<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01"/>`),
    logout: () => P(`<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>`),
    chevronRight: () => P(`<path d="m9 18 6-6-6-6"/>`),
    chevronDown: () => P(`<path d="m6 9 6 6 6-6"/>`),
    filter2: () => P(`<path d="M22 3H2l8 9.46V19l4 2v-8.54Z"/>`),
    layers: () => P(`<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/>`),
    activity: () => P(`<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>`),
    tag: () => P(`<path d="M20.59 13.41 13.42 20.6a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z"/><circle cx="7" cy="7" r="1.5" fill="currentColor" stroke="none"/>`),
    home: () => P(`<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>`),
    wrench: () => P(`<path d="M14.7 6.3a4 4 0 0 0 5 5l-9.4 9.4a2 2 0 0 0-.6 1l-1.9 4.5 4.5-1.9a2 2 0 0 0 1-.6z"/>`),
    users3: () => P(`<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>`),
  };

  return function icon(name, cls = "") {
    const fn = icons[name] || icons.info;
    return fn().replace("<svg", `<svg class="${cls}"`);
  };
})();
