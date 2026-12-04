/* =====================================================================
   TW Fitness Management — Custom SVG chart library
   Line / Area, Bar (grouped), Donut — interactive with tooltips.
   No external dependencies.
   ===================================================================== */
window.Charts = (function () {
  const NS = "http://www.w3.org/2000/svg";
  const PALETTE = ["#22A447", "#137A35", "#4FB877", "#8FD3A9", "#2F7DD1", "#7A5CC8", "#D9871F", "#E04A4A", "#3AA9C9", "#6B8E23"];

  function el(tag, attrs = {}, parent) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function fmtNum(n) {
    n = Math.round(n);
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
    if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(n);
  }

  function niceMax(v) {
    if (v <= 0) return 10;
    const exp = Math.floor(Math.log10(v));
    const base = Math.pow(10, exp);
    const f = v / base;
    const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return nf * base;
  }

  let tooltipEl = null;
  function ensureTooltip() {
    if (!tooltipEl) {
      tooltipEl = document.createElement("div");
      tooltipEl.style.cssText = "position:fixed;pointer-events:none;background:#17251B;color:#fff;border-radius:8px;padding:7px 11px;font-size:12px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.25);z-index:300;opacity:0;transition:opacity .12s;white-space:nowrap;line-height:1.5";
      document.body.appendChild(tooltipEl);
    }
    return tooltipEl;
  }
  function showTip(html, x, y) {
    const t = ensureTooltip();
    t.innerHTML = html;
    t.style.opacity = "1";
    const pad = 14;
    let left = x + pad, top = y + pad;
    const r = t.getBoundingClientRect();
    if (left + r.width > window.innerWidth - 8) left = x - r.width - pad;
    if (top + r.height > window.innerHeight - 8) top = y - r.height - pad;
    t.style.left = left + "px";
    t.style.top = top + "px";
  }
  function hideTip() { if (tooltipEl) tooltipEl.style.opacity = "0"; }

  /* ---------- Chart state registry (for resize re-render) ---------- */
  const registry = [];
  function register(fn) { registry.push(fn); }
  window.addEventListener("resize", () => {
    clearTimeout(window.__chartResize);
    window.__chartResize = setTimeout(() => registry.forEach((f) => f()), 180);
  });

  /* ============ LINE / AREA ============ */
  function line(container, series, opts = {}) {
    register(() => line(container, series, opts));
    clear(container);
    const W = Math.max(container.clientWidth || 320, 240);
    const H = opts.height || 240;
    const padL = 44, padR = 14, padT = 16, padB = 28;
    const iw = W - padL - padR, ih = H - padT - padB;

    const labels = series.labels || [];
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, preserveAspectRatio: "xMidYMid meet" }, container);

    let maxV = 0;
    series.datasets.forEach((d) => d.data.forEach((v) => { if (v > maxV) maxV = v; }));
    if (opts.max) maxV = Math.max(maxV, opts.max);
    maxV = niceMax(maxV || 1);

    // grid + y labels
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const y = padT + (ih / ticks) * i;
      el("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: "#E7EEE8", "stroke-width": 1 }, svg);
      const txt = el("text", { x: padL - 10, y: y + 4, "text-anchor": "end", "font-size": 10.5, fill: "#9AA8A1" }, svg);
      txt.textContent = fmtNum(maxV - (maxV / ticks) * i);
    }

    const n = labels.length;
    const x = (i) => (n <= 1 ? padL + iw / 2 : padL + (iw / (n - 1)) * i);
    const y = (v) => padT + ih - (v / maxV) * ih;

    // x labels (thinned)
    const step = Math.ceil(n / Math.max(2, Math.floor(iw / 60)));
    labels.forEach((lb, i) => {
      if (i % step !== 0 && i !== n - 1) return;
      const txt = el("text", { x: x(i), y: H - 8, "text-anchor": "middle", "font-size": 10.5, fill: "#9AA8A1" }, svg);
      txt.textContent = lb;
    });

    // clip
    const clipId = "clip" + Math.random().toString(36).slice(2, 8);
    const defs = el("defs", {}, svg);
    el("clipPath", { id: clipId }, defs).innerHTML = `<rect x="${padL}" y="${padT - 6}" width="${iw}" height="${ih + 6}"/>`;
    el("g", { "clip-path": `url(#${clipId})` }, svg);

    const visible = {};
    series.datasets.forEach((ds, di) => {
      visible[di] = ds.hidden ? false : true;
      const color = ds.color || PALETTE[di % PALETTE.length];
      const points = ds.data.map((v, i) => `${x(i)},${y(v)}`).join(" ");

      if (opts.area !== false) {
        const gradId = `g${di}_${Math.random().toString(36).slice(2, 7)}`;
        const grad = el("linearGradient", { id: gradId, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
        el("stop", { offset: "0%", "stop-color": color, "stop-opacity": 0.22 }, grad);
        el("stop", { offset: "100%", "stop-color": color, "stop-opacity": 0 }, grad);
        const poly = `${x(0)},${y(Math.max(ds.data[0] || 0, 0))} ${points} ${x(n - 1)},${y(Math.max(ds.data[n - 1] || 0, 0))}`;
        el("polygon", { points: poly, fill: `url(#${gradId})` }, svg);
      }
      el("polyline", { points, fill: "none", stroke: color, "stroke-width": 2.6, "stroke-linejoin": "round", "stroke-linecap": "round", pathLength: 1 }, svg);

      ds.data.forEach((v, i) => {
        const c = el("circle", { cx: x(i), cy: y(v), r: 3.4, fill: "#fff", stroke: color, "stroke-width": 2.4 }, svg);
        c.style.cursor = "pointer";
        c.addEventListener("mouseenter", (e) => {
          showTip(`<b>${ds.name}</b><br>${labels[i]}: <b>${typeof v === "number" && v % 1 ? v.toLocaleString() : v}</b>`, e.clientX, e.clientY);
          c.setAttribute("r", 5);
        });
        c.addEventListener("mouseleave", (e) => { hideTip(); c.setAttribute("r", 3.4); });
      });
    });

    // legend
    if (opts.legend !== false) {
      renderLegend(container, series.datasets, visible);
    }
    return svg;
  }

  /* ============ BAR (single / grouped) ============ */
  function bar(container, series, opts = {}) {
    register(() => bar(container, series, opts));
    clear(container);
    const W = Math.max(container.clientWidth || 320, 240);
    const H = opts.height || 240;
    const padL = 44, padR = 14, padT = 16, padB = 28;
    const iw = W - padL - padR, ih = H - padT - padB;

    const labels = series.labels || [];
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, container);

    let maxV = 0;
    series.datasets.forEach((d) => d.data.forEach((v) => { if (v > maxV) maxV = v; }));
    if (opts.max) maxV = Math.max(maxV, opts.max);
    maxV = niceMax(maxV || 1);

    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const y = padT + (ih / ticks) * i;
      el("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: "#E7EEE8", "stroke-width": 1 }, svg);
      const txt = el("text", { x: padL - 10, y: y + 4, "text-anchor": "end", "font-size": 10.5, fill: "#9AA8A1" }, svg);
      txt.textContent = fmtNum(maxV - (maxV / ticks) * i);
    }

    const n = labels.length;
    const dsCount = series.datasets.length;
    const groupW = iw / n;
    const barGap = Math.min(8, groupW * 0.2);
    const barW = Math.max(4, (groupW - barGap * (dsCount + 1)) / dsCount);

    labels.forEach((lb, i) => {
      const gx = padL + groupW * i + groupW / 2;
      const step = Math.ceil(n / Math.max(2, Math.floor(iw / 60)));
      if (i % step === 0 || i === n - 1) {
        const txt = el("text", { x: gx, y: H - 8, "text-anchor": "middle", "font-size": 10.5, fill: "#9AA8A1" }, svg);
        txt.textContent = lb;
      }
      series.datasets.forEach((ds, di) => {
        const v = ds.data[i] || 0;
        const bx = gx - (dsCount * barW + (dsCount - 1) * barGap) / 2 + di * (barW + barGap);
        const bh = (v / maxV) * ih;
        const color = ds.color || PALETTE[di % PALETTE.length];
        const r = Math.min(5, barW / 2.5);
        const rect = el("rect", { x: bx, y: padT + ih - bh, width: barW, height: Math.max(bh, v > 0 ? 2 : 0), rx: r, fill: color }, svg);
        rect.style.cursor = "pointer";
        rect.addEventListener("mouseenter", (e) => {
          showTip(`<b>${ds.name}</b><br>${lb}: <b>${v.toLocaleString()}</b>`, e.clientX, e.clientY);
          rect.setAttribute("opacity", "0.75");
        });
        rect.addEventListener("mouseleave", () => { hideTip(); rect.setAttribute("opacity", "1"); });
      });
    });

    if (opts.legend !== false) renderLegend(container, series.datasets, null);
    return svg;
  }

  /* ============ DONUT ============ */
  function donut(container, series, opts = {}) {
    register(() => donut(container, series, opts));
    clear(container);
    const W = Math.max(container.clientWidth || 300, 240);
    const H = opts.height || 240;
    const cx = W / 2, cy = H / 2;
    const R = Math.min(W, H) / 2 - 8;
    const r = R * 0.62;

    const labels = series.labels || [];
    const data = series.data || [];
    const total = data.reduce((a, b) => a + b, 0) || 1;

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, container);
    const gap = 0.022;
    let ang = -Math.PI / 2;

    data.forEach((v, i) => {
      const frac = v / total;
      const a1 = ang + gap / 2, a2 = ang + frac * Math.PI * 2 - gap / 2;
      const large = a2 - a1 > Math.PI ? 1 : 0;
      const p1 = [cx + R * Math.cos(a1), cy + R * Math.sin(a1)];
      const p2 = [cx + R * Math.cos(a2), cy + R * Math.sin(a2)];
      const p3 = [cx + r * Math.cos(a2), cy + r * Math.sin(a2)];
      const p4 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
      const d = `M${p1[0]} ${p1[1]} A${R} ${R} 0 ${large} 1 ${p2[0]} ${p2[1]} L${p3[0]} ${p3[1]} A${r} ${r} 0 ${large} 0 ${p4[0]} ${p4[1]} Z`;
      const color = PALETTE[i % PALETTE.length];
      const path = el("path", { d, fill: color, stroke: "#fff", "stroke-width": 2 }, svg);
      path.style.cursor = "pointer";
      path.addEventListener("mouseenter", (e) => {
        showTip(`<b>${labels[i]}</b><br>${fmtNum(v)} (${(frac * 100).toFixed(1)}%)`, e.clientX, e.clientY);
        path.setAttribute("opacity", "0.8");
      });
      path.addEventListener("mouseleave", () => { hideTip(); path.setAttribute("opacity", "1"); });
      ang += frac * Math.PI * 2;
    });

    const t1 = el("text", { x: cx, y: cy - 4, "text-anchor": "middle", "font-size": 24, "font-weight": 750, fill: "#17251B" }, svg);
    t1.textContent = fmtNum(total);
    const t2 = el("text", { x: cx, y: cy + 16, "text-anchor": "middle", "font-size": 11, fill: "#9AA8A1", "font-weight": 600 }, svg);
    t2.textContent = (opts.centerLabel || "Total");

    if (opts.legend !== false) renderLegend(container, null, null, { labels, data, horizontal: true });
    return svg;
  }

  /* ============ SPARKLINE ============ */
  function spark(container, data, color = "#22A447") {
    if (!container || !data || data.length < 2) return;
    clear(container);
    const W = Math.max(container.clientWidth || 120, 90);
    const H = 38;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, container);
    let maxV = Math.max(...data), minV = Math.min(...data);
    if (maxV === minV) maxV += 1;
    const x = (i) => (W - 4) * (i / (data.length - 1)) + 2;
    const y = (v) => H - 4 - ((v - minV) / (maxV - minV)) * (H - 8);

    const gradId = "sp" + Math.random().toString(36).slice(2, 7);
    const defs = el("defs", {}, svg);
    const grad = el("linearGradient", { id: gradId, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el("stop", { offset: "0%", "stop-color": color, "stop-opacity": 0.28 }, grad);
    el("stop", { offset: "100%", "stop-color": color, "stop-opacity": 0 }, grad);

    const pts = data.map((v, i) => `${x(i)},${y(v)}`).join(" ");
    el("polygon", { points: `2,${H} ${pts} ${W - 2},${H}`, fill: `url(#${gradId})` }, svg);
    el("polyline", { points: pts, fill: "none", stroke: color, "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", pathLength: 1 }, svg);
    const last = el("circle", { cx: x(data.length - 1), cy: y(data[data.length - 1]), r: 3, fill: color, stroke: "#fff", "stroke-width": 1.5 }, svg);
    return svg;
  }

  /* ============ LEGEND ============ */
  function renderLegend(container, datasets, visible, donutData) {
    let lg = container.querySelector(":scope > .chart-legend");
    if (!lg) {
      lg = document.createElement("div");
      lg.className = "chart-legend";
      container.appendChild(lg);
    }
    clear(lg);
    if (donutData) {
      donutData.labels.forEach((lb, i) => {
        const row = document.createElement("div");
        row.className = "lg";
        const pct = ((donutData.data[i] / donutData.data.reduce((a, b) => a + b, 0)) * 100).toFixed(0);
        row.innerHTML = `<span class="sw" style="background:${PALETTE[i % PALETTE.length]}"></span>${lb} <b style="margin-left:4px;color:var(--text)">${pct}%</b>`;
        lg.appendChild(row);
      });
    } else {
      datasets.forEach((ds, di) => {
        const row = document.createElement("div");
        row.className = "lg" + (visible && !visible[di] ? " dimmed" : "");
        row.innerHTML = `<span class="sw" style="background:${ds.color || PALETTE[di % PALETTE.length]}"></span>${ds.name}`;
        if (visible) {
          row.addEventListener("click", () => {
            visible[di] = !visible[di];
            row.classList.toggle("dimmed", !visible[di]);
            for (const p of (datasets[di]._polys || [])) p.setAttribute("opacity", visible[di] ? 1 : 0.15);
          });
        }
        lg.appendChild(row);
      });
    }
  }

  return { line, bar, donut, spark, PALETTE };
})();
