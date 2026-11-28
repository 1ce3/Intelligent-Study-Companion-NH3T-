/* =====================================================================
 * js/visuals.js – HÌNH TRONG CÂU TRẢ LỜI (widget "visual" từ công cụ create_visual)
 *   visualHTML(w) -> chuỗi HTML. Biểu đồ tự vẽ bằng SVG theo màu của app (biến CSS --viz-*):
 *   bar (cột nhóm) · line · pie · timeline · flow (sơ đồ khối xếp tầng) · svg (hình tự do).
 *   svg: server đã lọc; ở đây còn đặt trong iframe sandbox="" (không chạy script, không cùng origin)
 *        + CSP default-src 'none' -> không tải được gì từ ngoài.
 *   Mọi chữ từ trợ lý đều qua esc(). Mỗi hình có role="img" + aria-label; biểu đồ có bảng số liệu ẩn cho trình đọc màn hình.
 * ===================================================================== */
const VIZ = 6;   // số màu --viz-1..6 trong style.css
const vcol = (i) => `var(--viz-${(i % VIZ) + 1})`;
const fmtNum = (v) => Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e4 ? `${+(v / 1e3).toFixed(1)}k` : `${+v.toFixed(2)}`;
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function niceMax(v) {   // trục y tròn số: 1, 2, 2.5, 5 × 10^k
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v)), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
const legend = (series) => series.length > 1 ? `<div class="viz-legend">${series.map((s, i) => `<span><i style="background:${vcol(i)}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
const dataTable = (w) => `<table class="sr"><caption>${esc(w.title)}</caption><tr><th></th>${w.series.map((s) => `<th>${esc(s.name)}</th>`).join("")}</tr>
  ${w.labels.map((l, k) => `<tr><th>${esc(l)}</th>${w.series.map((s) => `<td>${s.values[k]}</td>`).join("")}</tr>`).join("")}</table>`;

function barOrLine(w) {
  const W = 560, H = 260, L = 46, B = 40, T = 12, R = 10, n = w.labels.length;
  const all = w.series.flatMap((s) => s.values), max = niceMax(Math.max(0, ...all)), min = Math.min(0, ...all);
  const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min || 1));
  const slot = (W - L - R) / n, ticks = [0, .25, .5, .75, 1].map((f) => min + (max - min) * f);
  let marks = "";
  if (w.kind === "bar") {
    const bw = Math.min(42, (slot * .75) / w.series.length);
    w.series.forEach((s, i) => s.values.forEach((v, k) => {
      const x = L + slot * k + (slot - bw * w.series.length) / 2 + bw * i, y0 = y(Math.max(0, v)), h = Math.abs(y(v) - y(0));
      marks += `<rect class="viz-bar" x="${x.toFixed(1)}" y="${y0.toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="3" fill="${vcol(i)}" style="--d:${k * 40}ms"><title>${esc(w.labels[k])} · ${esc(s.name)}: ${v}</title></rect>`;
    }));
  } else {
    w.series.forEach((s, i) => {
      const pts = s.values.map((v, k) => `${(L + slot * k + slot / 2).toFixed(1)},${y(v).toFixed(1)}`);
      marks += `<polyline class="viz-line" points="${pts.join(" ")}" fill="none" stroke="${vcol(i)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pathLength="1"/>`
        + s.values.map((v, k) => `<circle cx="${(L + slot * k + slot / 2).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5" fill="${vcol(i)}"><title>${esc(w.labels[k])} · ${esc(s.name)}: ${v}</title></circle>`).join("");
    });
  }
  const grid = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="viz-grid"/><text x="${L - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" class="viz-tick">${fmtNum(t)}</text>`).join("");
  const xl = w.labels.map((l, k) => `<text x="${(L + slot * k + slot / 2).toFixed(1)}" y="${H - B + 18}" text-anchor="middle" class="viz-tick">${esc(clip(l, Math.max(4, Math.floor(slot / 7))))}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(w.title)}">${grid}${marks}${xl}</svg>${legend(w.series)}${dataTable(w)}`;
}

function pie(w) {
  const vals = w.series[0].values, sum = vals.reduce((a, b) => a + b, 0) || 1, R = 90, C = 110;
  let a0 = -Math.PI / 2;
  const slices = vals.map((v, k) => {
    const a1 = a0 + (v / sum) * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0;
    const p = (a) => `${(C + R * Math.cos(a)).toFixed(1)},${(C + R * Math.sin(a)).toFixed(1)}`;
    const d = vals.length === 1 ? `M${C},${C - R}a${R},${R} 0 1,1 0,${2 * R}a${R},${R} 0 1,1 0,${-2 * R}` : `M${C},${C}L${p(a0)}A${R},${R} 0 ${big},1 ${p(a1)}Z`;
    a0 = a1;
    return `<path class="viz-slice" d="${d}" fill="${vcol(k)}" style="--d:${k * 50}ms"><title>${esc(w.labels[k])}: ${v} (${Math.round((v / sum) * 100)}%)</title></path>`;
  }).join("");
  const keys = w.labels.map((l, k) => `<span><i style="background:${vcol(k)}"></i>${esc(l)} <b>${Math.round((vals[k] / sum) * 100)}%</b></span>`).join("");
  return `<div class="viz-pie"><svg viewBox="0 0 220 220" role="img" aria-label="${esc(w.title)}">${slices}</svg><div class="viz-legend col">${keys}</div></div>${dataTable(w)}`;
}

const timeline = (w) => `<ol class="viz-timeline">${w.items.map((it, k) => `<li style="--d:${k * 60}ms"><b>${esc(it.label)}</b>${it.detail ? `<span>${esc(it.detail)}</span>` : ""}</li>`).join("")}</ol>`;

function flow(w) {
  // tầng = đường dài nhất từ gốc (không chu trình: cạnh quay lui bị bỏ khi tính tầng)
  const depth = new Map(w.nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < w.nodes.length; pass++) {
    let moved = false;
    for (const e of w.edges) if (depth.get(e.to) < depth.get(e.from) + 1 && depth.get(e.from) + 1 < w.nodes.length) { depth.set(e.to, depth.get(e.from) + 1); moved = true; }
    if (!moved) break;
  }
  const layers = [];
  w.nodes.forEach((n) => (layers[depth.get(n.id)] ||= []).push(n));
  const NW = 140, NH = 40, GX = 46, GY = 26, cols = layers.length, rows = Math.max(...layers.map((l) => l.length));
  const Wd = cols * NW + (cols - 1) * GX + 20, Hd = rows * NH + (rows - 1) * GY + 20, pos = new Map();
  layers.forEach((layer, c) => layer.forEach((n, r) => {
    const off = ((rows - layer.length) * (NH + GY)) / 2;
    pos.set(n.id, { x: 10 + c * (NW + GX), y: 10 + off + r * (NH + GY) });
  }));
  const edges = w.edges.map((e) => {
    const a = pos.get(e.from), b = pos.get(e.to), x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, mx = (x1 + x2) / 2;
    const back = x2 <= x1;   // cạnh quay lui: vòng phía dưới
    const d = back ? `M${a.x + NW / 2},${a.y + NH} C${a.x + NW / 2},${Hd} ${b.x + NW / 2},${Hd} ${b.x + NW / 2},${b.y + NH}` : `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2 - 6},${y2}`;
    return `<path d="${d}" class="viz-edge" marker-end="url(#viz-arrow)"/>${e.label ? `<text x="${mx}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" class="viz-tick">${esc(e.label)}</text>` : ""}`;
  }).join("");
  const nodes = w.nodes.map((n, k) => { const p = pos.get(n.id);
    return `<g class="viz-node" style="--d:${k * 50}ms"><rect x="${p.x}" y="${p.y}" width="${NW}" height="${NH}" rx="10"/><text x="${p.x + NW / 2}" y="${p.y + NH / 2 + 4}" text-anchor="middle">${esc(clip(n.label, 20))}</text><title>${esc(n.label)}</title></g>`; }).join("");
  return `<div class="viz-scroll"><svg viewBox="0 0 ${Wd} ${Hd + 24}" style="min-width:${Math.min(Wd, 420)}px" role="img" aria-label="${esc(w.title)}">
    <defs><marker id="viz-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" class="viz-arrowhead"/></marker></defs>${edges}${nodes}</svg></div>`;
}

const svgFrame = (w) => {
  // nhiều lớp an toàn: sandbox rỗng (không script, origin riêng) + CSP chặn mọi tải ngoài
  const doc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <style>html,body{margin:0;height:100%;display:grid;place-items:center;background:transparent}svg{width:100%;height:100%}</style>${w.svg}`;
  return `<iframe class="viz-frame" sandbox="" referrerpolicy="no-referrer" title="${esc(w.title)}" srcdoc="${esc(doc)}"></iframe>`;
};

function visualHTML(w) {
  const body = { bar: barOrLine, line: barOrLine, pie, timeline, flow, svg: svgFrame }[w.kind];
  if (!body) return "";
  return `<figure class="viz viz--${w.kind}"><figcaption><b>${esc(w.title)}</b>${w.caption ? `<span>${esc(w.caption)}</span>` : ""}</figcaption>${body(w)}</figure>`;
}
