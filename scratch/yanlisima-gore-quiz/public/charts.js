/* Stawa grafikleri — dış kütüphane yok, internetsiz çalışır.
 * Kurallar: ince işaretler (2px çizgi, en fazla 24px çubuk, 4px yuvarlak uç), ince ve düz ızgara,
 * seçici etiket, üzerine gelince ipucu, ekran okuyucu için gizli tablo, renk değil metin taşıyan etiketler. */
(function () {
  "use strict";

  const C = {
    ink: "#3E6EA6",      // ana seri (wordmark mavisi)
    soft: "#A9CBEB",     // aynı serinin geçmiş değerleri
    ref: "#8C99A9",      // karşılaştırma serisi / referans çizgisi
    grid: "#E3E8EF",
    axis: "#5A6A7E",
    text: "#1F3350",
    surface: "#FBFAF6"
  };
  const NS = "http://www.w3.org/2000/svg";

  function esc(t) {
    return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function fmt(n, d) {
    return Number(n).toLocaleString("tr-TR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  }
  function niceMax(v) {
    if (v <= 0) return 10;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }

  // ---------- Ortak ipucu ----------
  let tip = null;
  function showTip(html, x, y) {
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "chart-tip";
      tip.setAttribute("role", "tooltip");
      document.body.appendChild(tip);
    }
    tip.innerHTML = html;
    tip.style.display = "block";
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let left = x - w / 2, top = y - h - 10;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    if (top < 8) top = y + 14;
    tip.style.left = left + window.scrollX + "px";
    tip.style.top = top + window.scrollY + "px";
  }
  function hideTip() { if (tip) tip.style.display = "none"; }
  window.addEventListener("scroll", hideTip, { passive: true });

  function el(name, attrs, parent) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function tableHtml(caption, headers, rows) {
    return `<div class="sr-only"><table><caption>${esc(caption)}</caption><thead><tr>${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  // Kapsayıcı genişliği değişince yeniden çiz
  function responsive(container, draw) {
    draw();
    if ("ResizeObserver" in window) {
      let last = container.clientWidth;
      const ro = new ResizeObserver(() => {
        if (Math.abs(container.clientWidth - last) > 4) { last = container.clientWidth; draw(); }
      });
      ro.observe(container);
    }
  }

  // ---------- Sütun grafiği ----------
  // opts: { items:[{label, value, tip?, highlight?}], unit, goal?:{value,label}, height, title, valueDigits }
  function bar(container, opts) {
    const items = opts.items || [];
    const unit = opts.unit || "";
    const H = opts.height || 170;
    const digits = opts.valueDigits || 0;

    function draw() {
      const W = Math.max(240, container.clientWidth || 320);
      const pad = { l: 30, r: 10, t: 18, b: 24 };
      const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
      const maxV = niceMax(Math.max(1, ...items.map((d) => d.value), opts.goal ? opts.goal.value : 0));
      const y = (v) => pad.t + ih - (v / maxV) * ih;
      const band = iw / Math.max(1, items.length);
      const bw = Math.min(24, band * 0.56);

      container.innerHTML = "";
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": opts.title || "Grafik", class: "chart-svg" }, container);

      // Izgara: 0, yarı, tepe (ince ve düz)
      [0, maxV / 2, maxV].forEach((v) => {
        el("line", { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), stroke: C.grid, "stroke-width": 1 }, svg);
        const tx = el("text", { x: pad.l - 6, y: y(v) + 4, "text-anchor": "end", class: "chart-axis" }, svg);
        tx.textContent = fmt(v, 0);
      });

      items.forEach((d, i) => {
        const cx = pad.l + band * i + band / 2;
        const x0 = cx - bw / 2;
        const top = y(d.value);
        const h = pad.t + ih - top;
        const r = Math.min(4, h, bw / 2);
        if (d.value > 0) {
          // Yalnızca üst uç yuvarlak, taban düz
          el("path", {
            d: `M${x0},${pad.t + ih} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + bw - r} Q${x0 + bw},${top} ${x0 + bw},${top + r} V${pad.t + ih} Z`,
            fill: d.highlight ? C.ink : C.soft
          }, svg);
        }
        const lb = el("text", { x: cx, y: H - 6, "text-anchor": "middle", class: "chart-axis" + (d.highlight ? " is-strong" : "") }, svg);
        lb.textContent = d.label;
        if (d.highlight && d.value > 0) {
          const vt = el("text", { x: cx, y: top - 6, "text-anchor": "middle", class: "chart-value" }, svg);
          vt.textContent = fmt(d.value, digits);
        }
        // Geniş dokunma alanı + ipucu
        const hit = el("rect", { x: pad.l + band * i, y: pad.t, width: band, height: ih, fill: "transparent", tabindex: 0, "aria-label": `${d.label}: ${fmt(d.value, digits)} ${unit}` }, svg);
        const show = () => {
          const b = hit.getBoundingClientRect();
          showTip(d.tip || `<strong>${esc(d.label)}</strong><br>${fmt(d.value, digits)} ${esc(unit)}`, b.left + b.width / 2, b.top + (top - pad.t) * (b.height / ih));
        };
        hit.addEventListener("pointerenter", show);
        hit.addEventListener("focus", show);
        hit.addEventListener("pointerleave", hideTip);
        hit.addEventListener("blur", hideTip);
      });

      if (opts.goal) {
        const gy = y(opts.goal.value);
        el("line", { x1: pad.l, x2: W - pad.r, y1: gy, y2: gy, stroke: C.text, "stroke-width": 1.5, "stroke-opacity": 0.55 }, svg);
        const gt = el("text", { x: W - pad.r, y: gy - 5, "text-anchor": "end", class: "chart-ref" }, svg);
        gt.textContent = opts.goal.label;
      }

      container.insertAdjacentHTML("beforeend", tableHtml(opts.title || "Grafik verisi", ["", unit || "Değer"], items.map((d) => [d.label, fmt(d.value, digits)])));
    }
    responsive(container, draw);
  }

  // ---------- Çizgi grafiği ----------
  // opts: { labels:[...], series:[{name, values:[...], style:'main'|'ref'}], refs:[{value,label}], unit, title, digits, height }
  function line(container, opts) {
    const labels = opts.labels || [];
    const series = opts.series || [];
    const refs = opts.refs || [];
    const H = opts.height || 220;
    const digits = opts.digits == null ? 1 : opts.digits;

    function draw() {
      const W = Math.max(260, container.clientWidth || 320);
      const pad = { l: 34, r: 74, t: 16, b: 26 };
      const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
      const all = series.flatMap((s) => s.values.filter((v) => v != null)).concat(refs.map((r) => r.value));
      let lo = Math.min(...all), hi = Math.max(...all);
      const span = Math.max(10, hi - lo);
      // Yuvarlak eksen: adım 1-2-2,5-5-10 dizisinden, 4 aralık
      const raw = (span * 1.3) / 4;
      const p10 = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 2.5, 5, 10].map((m) => m * p10).find((s) => s >= raw);
      lo = Math.max(0, Math.floor((lo - span * 0.1) / step) * step);
      hi = Math.ceil((hi + span * 0.1) / step) * step;
      const x = (i) => pad.l + (labels.length === 1 ? iw / 2 : (iw * i) / (labels.length - 1));
      const y = (v) => pad.t + ih - ((v - lo) / (hi - lo)) * ih;

      container.innerHTML = "";
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": opts.title || "Grafik", class: "chart-svg" }, container);

      for (let v = lo; v <= hi + 1e-9; v += step) {
        el("line", { x1: pad.l, x2: pad.l + iw, y1: y(v), y2: y(v), stroke: C.grid, "stroke-width": 1 }, svg);
        const t = el("text", { x: pad.l - 6, y: y(v) + 4, "text-anchor": "end", class: "chart-axis" }, svg);
        t.textContent = fmt(v, 0);
      }
      labels.forEach((lb, i) => {
        const t = el("text", { x: x(i), y: H - 7, "text-anchor": "middle", class: "chart-axis" }, svg);
        t.textContent = lb;
      });

      // Referans çizgileri (örneğin hedef okulun geçmiş yıl netleri): ince, düz, sağda etiketli
      // Etiketler çakışırsa üst üste yığılmaz: en yeni (dizideki son) önce yerleşir, ona 14px'ten yakın olan etiketlenmez
      // (değeri ipucunda ve tabloda kalır)
      const placed = [];
      refs.slice().reverse().forEach((r) => {
        el("line", { x1: pad.l, x2: pad.l + iw, y1: y(r.value), y2: y(r.value), stroke: C.ref, "stroke-width": 1.25 }, svg);
        if (placed.some((py) => Math.abs(py - y(r.value)) < 14)) return;
        placed.push(y(r.value));
        const t = el("text", { x: pad.l + iw + 6, y: y(r.value) + 4, class: "chart-ref" }, svg);
        t.textContent = r.label;
      });

      series.forEach((s) => {
        const color = s.style === "ref" ? C.ref : C.ink;
        const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
        if (pts.length > 1) {
          el("polyline", { points: pts.map((p) => p.join(",")).join(" "), fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round", "stroke-dasharray": s.style === "ref" ? "5 4" : "none" }, svg);
        }
        pts.forEach((p) => el("circle", { cx: p[0], cy: p[1], r: 4, fill: color, stroke: C.surface, "stroke-width": 2 }, svg));
        // Uç değer etiketi yalnızca ana seride
        if (s.style !== "ref" && pts.length) {
          const lp = pts[pts.length - 1];
          const lastV = s.values.filter((v) => v != null).slice(-1)[0];
          const t = el("text", { x: lp[0], y: lp[1] - 10, "text-anchor": "middle", class: "chart-value" }, svg);
          t.textContent = fmt(lastV, digits);
        }
      });

      // Dikey imleç + ipucu
      const cross = el("line", { x1: 0, x2: 0, y1: pad.t, y2: pad.t + ih, stroke: C.axis, "stroke-width": 1, opacity: 0 }, svg);
      labels.forEach((lb, i) => {
        const half = labels.length === 1 ? iw / 2 : iw / (labels.length - 1) / 2;
        const hit = el("rect", { x: x(i) - half, y: pad.t, width: half * 2, height: ih, fill: "transparent", tabindex: 0,
          "aria-label": lb + ": " + series.map((s) => `${s.name} ${s.values[i] == null ? "yok" : fmt(s.values[i], digits)}`).join(", ") }, svg);
        const show = () => {
          cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("opacity", 0.5);
          const b = hit.getBoundingClientRect();
          const rows = series.map((s) => `<span class="tip-key ${s.style === "ref" ? "ref" : ""}"></span>${esc(s.name)}: <strong>${s.values[i] == null ? "-" : fmt(s.values[i], digits)}</strong> ${esc(opts.unit || "")}`).join("<br>")
            + (refs.length ? "<br>" + refs.map((r) => `<span class="schedule-time" style="color:#C9D3DE">${esc(r.label)}</span>`).join("<br>") : "");
          showTip(`<strong>${esc(lb)}</strong><br>${rows}`, b.left + b.width / 2, b.top + 10);
        };
        const hide = () => { cross.setAttribute("opacity", 0); hideTip(); };
        hit.addEventListener("pointerenter", show);
        hit.addEventListener("focus", show);
        hit.addEventListener("pointerleave", hide);
        hit.addEventListener("blur", hide);
      });

      if (series.length > 1) {
        container.insertAdjacentHTML("beforeend", `<div class="chart-legend">${series.map((s) => `<span><span class="legend-key ${s.style === "ref" ? "ref" : ""}"></span>${esc(s.name)}</span>`).join("")}</div>`);
      }
      const headers = [""].concat(series.map((s) => s.name));
      container.insertAdjacentHTML("beforeend", tableHtml(opts.title || "Grafik verisi", headers, labels.map((lb, i) => [lb].concat(series.map((s) => (s.values[i] == null ? "-" : fmt(s.values[i], digits)))))));
      if (refs.length) container.insertAdjacentHTML("beforeend", tableHtml("Karşılaştırma değerleri", ["", "Değer"], refs.map((r) => [r.label, ""])));
    }
    responsive(container, draw);
  }

  // ---------- Halka (günlük hedef) ----------
  function ring(container, opts) {
    const size = opts.size || 132;
    const r = (size - 16) / 2, c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(1, (opts.value || 0) / Math.max(1, opts.max || 1)));
    container.innerHTML = `
      <div class="ring" style="width:${size}px;height:${size}px">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(opts.ariaLabel || "")}">
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EDF4FB" stroke-width="12"/>
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${C.ink}" stroke-width="12" stroke-linecap="round"
            stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct)).toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
        </svg>
        <div class="ring-label"><strong>${esc(opts.center)}</strong><span>${esc(opts.sub || "")}</span></div>
      </div>`;
  }

  window.StawaCharts = { bar, line, ring, fmt };
})();
