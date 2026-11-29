/* =====================================================================
 * js/map.js – TAB MAP của notebook: bản đồ kiến thức kiểu Obsidian (#/nb/<id>/map)
 *   Nút tròn  = Knowledge node: điều TRỢ LÝ cho là đáng nhớ (công cụ remember_concepts + bài roadmap),
 *               màu theo mức thành thạo (mastery từ quiz / ôn tập; < 0.6 cần luyện, ≥ 0.85 đã vững).
 *   Nút vuông = Note: điều NGƯỜI HỌC chọn giữ (Save to notes); nối tới khái niệm mà ghi chú nhắc tên.
 *   (Memory – trợ lý biết gì về CÁCH bạn học – nằm ở Overview, không vẽ ở đây.)
 *   Kéo nền = di chuyển · lăn chuột / chụm = phóng to · kéo nút = sắp lại · bấm nút = xem chi tiết.
 *   "All notebooks": gộp mọi notebook, viền màu theo notebook, khái niệm trùng tên nối bằng nét đứt.
 * Vật lý: d3-force (vendor/d3, tải khi mở tab). Lỗi tải -> xếp vòng tròn tĩnh, vẫn dùng được.
 * [BACKEND] GET /api/courses/:name/graph, GET /api/notes?course=, GET /api/chats.
 * ===================================================================== */
const MAP_SCRIPT = document.currentScript?.src || location.href;
let forceReady = null;
const loadForce = () => (forceReady ||= window.d3?.forceSimulation ? Promise.resolve(window.d3) : new Promise((ok, no) => {
  const s = document.createElement("script");
  s.src = new URL("../vendor/d3/d3-force.bundle.min.js", MAP_SCRIPT).href;
  s.onload = () => ok(window.d3); s.onerror = () => { forceReady = null; no(new Error("d3-force failed to load")); };
  document.head.append(s);
}));

const mapState = { scope: "nb", sim: null, selected: null, q: "" };
// mastery 0 = chưa có quiz / ôn tập nào (bài roadmap bắt đầu ở 0) -> xám, không phải "cần luyện"
const MASTERY = (m) => m == null || Number(m) <= 0 ? { cls: "m-none", label: "Not checked yet" } : m >= 0.85 ? { cls: "m-good", label: "Solid" } : m >= 0.6 ? { cls: "m-mid", label: "Getting there" } : { cls: "m-weak", label: "Needs practice" };
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Gom dữ liệu thành {nodes, links} cho mô phỏng */
function buildMapGraph(courses, graphs, notesLists) {
  const nodes = [], links = [], byId = new Map();
  courses.forEach((course, i) => {
    for (const n of graphs[i].nodes || []) {
      if ((n.node_type || "topic") !== "topic" || byId.has(n.id)) continue;   // chỉ khái niệm; ghi chú lấy từ /api/notes
      const node = { id: n.id, kind: "concept", title: n.title, course, mastery: n.mastery_score ?? n.metadata?.mastery_score ?? null,
        summary: n.metadata?.summary || n.description || "", chats: n.metadata?.chat_ids || [], origin: n.metadata?.origin || (n.week_number ? "roadmap" : "assistant") };
      nodes.push(node); byId.set(n.id, node);
    }
    for (const e of graphs[i].edges || []) {
      const a = e.fromNode ?? e.from, b = e.toNode ?? e.to;
      if (byId.has(a) && byId.has(b) && a !== b) links.push({ source: a, target: b, kind: e.relation === "prerequisite" ? "pre" : "rel" });
    }
  });
  const concepts = nodes.slice();
  courses.forEach((course, i) => {
    for (const n of notesLists[i] || []) {
      const id = `note:${n.id}`, text = `${n.title || ""} ${n.text || ""}`.toLowerCase();
      nodes.push({ id, kind: "note", title: n.title || String(n.text || "").slice(0, 40) || "Note", course, text: n.text || "", noteId: n.id });
      concepts.filter((c) => c.course === course && c.title.length >= 3 && text.includes(c.title.toLowerCase())).slice(0, 4)
        .forEach((c) => links.push({ source: id, target: c.id, kind: "note" }));
    }
  });
  if (courses.length > 1) {   // cùng khái niệm ở nhiều notebook
    const byTitle = new Map();
    for (const c of concepts) (byTitle.get(c.title.toLowerCase()) || byTitle.set(c.title.toLowerCase(), []).get(c.title.toLowerCase())).push(c);
    for (const group of byTitle.values()) for (let k = 1; k < group.length; k++) links.push({ source: group[0].id, target: group[k].id, kind: "same" });
  }
  const degree = new Map();
  links.forEach((l) => { degree.set(l.source, (degree.get(l.source) || 0) + 1); degree.set(l.target, (degree.get(l.target) || 0) + 1); });
  nodes.forEach((n) => { n.r = n.kind === "note" ? 7 : Math.min(18, 8 + 2 * (degree.get(n.id) || 0)); });
  return { nodes, links };
}

const renderMap = safe(async () => {
  const pane = $("#mapPane"), nb = state.nb;
  mapState.sim?.stop(); mapState.selected = null;
  pane.innerHTML = `<div class="map-head">
      <div class="seg" role="radiogroup" aria-label="Show">${[["nb", "This notebook"], ["all", "All notebooks"]].map(([k, l]) =>
        `<button type="button" role="radio" data-map-scope="${k}" class="${mapState.scope === k ? "on" : ""}" aria-checked="${mapState.scope === k}">${l}</button>`).join("")}</div>
      <label class="search map-search"><svg class="ico" aria-hidden="true"><use href="#i-search"/></svg><span class="sr">Find a node</span><input type="search" id="mapSearch" placeholder="Find a concept or note…" value="${esc(mapState.q)}"></label>
      <div class="map-legend" aria-label="Legend">
        <span title="What the assistant thinks matters – added as you study"><i class="lg-dot m-none"></i>Knowledge node</span>
        <span title="What you chose to keep with Save to notes"><i class="lg-sq"></i>Your note</span>
        <span><i class="lg-dot m-weak"></i>Needs practice</span><span><i class="lg-dot m-mid"></i>Getting there</span><span><i class="lg-dot m-good"></i>Solid</span></div></div>
    <div class="map-stage"><svg class="map-svg" role="group" aria-label="Knowledge map"><g class="map-world"><g class="map-links"></g><g class="map-nodes"></g></g></svg>
      <aside class="map-detail card" hidden aria-live="polite"></aside><div class="map-msg"><span class="spinner"></span></div>
      <div class="map-zoom"><button type="button" class="icon-btn" data-map-zoom="1.25" aria-label="Zoom in">${ico("plus")}</button><button type="button" class="icon-btn" data-map-zoom="0.8" aria-label="Zoom out">−</button><button type="button" class="icon-btn" data-map-zoom="fit" aria-label="Fit to screen" title="Fit">${ico("panel")}</button></div></div>
    <details class="map-list"><summary>All nodes as a list</summary><div id="mapList"></div></details>`;

  const courses = mapState.scope === "all" ? state.courses.map((c) => c.name) : [nb.course];
  const [graphs, notesLists, chats] = await Promise.all([
    Promise.all(courses.map((c) => API.graph(c).catch(() => ({ nodes: [], edges: [] })))),
    Promise.all(courses.map((c) => API.listNotes(c).catch(() => []))),
    API.listChats().catch(() => []),
  ]);
  if (state.nb !== nb || viewNb.dataset.tab !== "map") return;
  const { nodes, links } = buildMapGraph(courses, graphs, notesLists);
  nodes.forEach((n) => (n.label = n.kind === "note" ? n.title : lessonTitle(n.title, n.course)));
  const msg = $(".map-msg", pane);
  if (!nodes.length) {
    msg.innerHTML = `<div class="empty-state ruled card"><span class="hand">Your map is empty</span>
      As you study in chat, the assistant adds the key ideas here and links them. Notes you save join them, and colours change as quizzes show what you know.
      <div class="actions"><a class="btn primary" href="#/nb/${esc(nb.id)}/chat">${ico("chat")}Start studying</a></div></div>`;
    return;
  }
  msg.remove();
  $("#mapList").innerHTML = `<ul class="plain-list">${nodes.map((n) => `<li><button type="button" class="text-link" data-map-pick="${esc(n.id)}">${n.kind === "note" ? "Note: " : ""}${esc(n.title)}</button>
    ${n.kind === "concept" ? `<small class="muted"> · ${MASTERY(n.mastery).label}${courses.length > 1 ? ` · ${esc(n.course)}` : ""}</small>` : ""}</li>`).join("")}</ul>`;

  const svg = $(".map-svg", pane), world = $(".map-world", pane), stage = $(".map-stage", pane);
  const W = stage.clientWidth || 800, H = stage.clientHeight || 520;
  const linkEls = links.map((l) => { const el = document.createElementNS("http://www.w3.org/2000/svg", "line"); el.setAttribute("class", `map-link k-${l.kind}`); $(".map-links", world).append(el); return el; });
  const nodeEls = nodes.map((n, k) => {
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", `map-node ${n.kind === "note" ? "is-note" : MASTERY(n.mastery).cls}`);
    g.setAttribute("tabindex", "0"); g.setAttribute("role", "button");
    g.setAttribute("aria-label", n.kind === "note" ? `Note: ${n.title}` : `${n.title}, ${MASTERY(n.mastery).label}`);
    g.dataset.id = n.id; g.style.setProperty("--d", `${Math.min(k, 40) * 18}ms`);
    if (courses.length > 1) g.style.setProperty("--ring", `hsl(${courseHue(n.course)} 55% 45%)`);
    g.innerHTML = (n.kind === "note" ? `<rect x="-7" y="-7" width="14" height="14" rx="3"/>` : `<circle r="${n.r}"/>`)
      + `<text y="${n.r + 13}" text-anchor="middle">${esc(n.label.length > 26 ? n.label.slice(0, 25) + "…" : n.label)}</text>`;
    $(".map-nodes", world).append(g);
    return g;
  });
  const elById = new Map(nodes.map((n, k) => [n.id, nodeEls[k]]));

  // xem: dịch + phóng (transform trên nhóm world)
  const view = { x: 0, y: 0, k: 1 };
  const applyView = () => world.setAttribute("transform", `translate(${view.x},${view.y}) scale(${view.k})`);
  const zoomAt = (f, cx = W / 2, cy = H / 2) => { const k = Math.min(3, Math.max(0.3, view.k * f)); view.x = cx - (cx - view.x) * (k / view.k); view.y = cy - (cy - view.y) * (k / view.k); view.k = k; applyView(); };
  const fit = () => {
    const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y), pad = 90;   // chừa chỗ cho nút phóng to / thu nhỏ
    const w = Math.max(...xs) - Math.min(...xs) + pad * 2, h = Math.max(...ys) - Math.min(...ys) + pad * 2;
    view.k = Math.min(1.6, Math.max(0.3, Math.min(W / w, H / h)));
    view.x = W / 2 - view.k * (Math.min(...xs) + Math.max(...xs)) / 2; view.y = H / 2 - view.k * (Math.min(...ys) + Math.max(...ys)) / 2; applyView();
  };
  const draw = () => {
    links.forEach((l, k) => { const a = l.source, b = l.target, el = linkEls[k];
      el.setAttribute("x1", a.x.toFixed(1)); el.setAttribute("y1", a.y.toFixed(1)); el.setAttribute("x2", b.x.toFixed(1)); el.setAttribute("y2", b.y.toFixed(1)); });
    nodes.forEach((n, k) => nodeEls[k].setAttribute("transform", `translate(${n.x.toFixed(1)},${n.y.toFixed(1)})`));
  };

  // Vị trí khởi đầu: duyệt theo liên kết (BFS) rồi rải vào lưới chạy rắn -> ý liền nhau bắt đầu gần nhau,
  // mạng không bị rối khi mô phỏng chạy.
  const byKey = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map(nodes.map((n) => [n.id, []]));
  links.forEach((l) => { adj.get(l.source)?.push(l.target); adj.get(l.target)?.push(l.source); });
  const order = [], seen = new Set();
  // điểm bắt đầu mỗi nhóm: bài có số tuần nhỏ nhất (chuỗi roadmap đi đúng thứ tự Week 1 → 12), không có thì nút nhiều liên kết nhất
  const week = (n) => Number(n.title.match(/^\s*(?:week|tuần)\s*(\d+)/i)?.[1]) || Infinity;
  const starts = [...nodes].sort((a, b) => week(a) - week(b) || (adj.get(b.id).length - adj.get(a.id).length) || (a.kind === "note") - (b.kind === "note"));
  for (const start of starts) {
    if (seen.has(start.id)) continue;
    const q = [start.id]; seen.add(start.id);
    while (q.length) { const id = q.shift(); order.push(byKey.get(id)); for (const nb of adj.get(id)) if (!seen.has(nb)) { seen.add(nb); q.push(nb); } }
  }
  const labelW = (n) => Math.min(26, n.label.length) * 6.6 + 16;
  const CW = Math.max(150, ...nodes.map(labelW)) + 24, CH = 112;
  const cols = Math.max(2, Math.min(6, Math.ceil(Math.sqrt(nodes.length * 1.8))));
  order.forEach((n, i) => {
    const row = Math.floor(i / cols), c = i % cols, col = row % 2 ? cols - 1 - c : c;
    n.tx = n.x = col * CW; n.ty = n.y = row * CH;
  });
  let d3lib = null;
  try { d3lib = await loadForce(); } catch (err) { console.warn("[map]", err.message); }
  // vẫn "trôi" như Obsidian: mô phỏng chạy liên tục, kéo nút thì cả mạng co giãn theo.
  // Khoảng cách: bắt đầu từ lưới ở trên (ý liền nhau đứng gần nhau), đẩy nhau theo bề rộng nhãn, liên kết dài đủ để đọc nhãn.
  if (d3lib) {
    const sim = mapState.sim = d3lib.forceSimulation(nodes)
      .force("link", d3lib.forceLink(links).id((n) => n.id)
        .distance((l) => (labelW(l.source) + labelW(l.target)) / 2 + (l.kind === "note" ? 10 : l.kind === "same" ? 80 : 40))
        .strength((l) => (l.kind === "same" ? 0.1 : 0.5)))
      .force("charge", d3lib.forceManyBody().strength(-420).distanceMax(600))
      .force("collide", d3lib.forceCollide((n) => labelW(n) / 2 + 10).strength(0.9))
      .force("x", d3lib.forceX((n) => n.tx).strength(0.04)).force("y", d3lib.forceY((n) => n.ty).strength(0.06));
    if (reduceMotion()) { sim.stop(); sim.tick(300); draw(); fit(); }
    else { let fitted = false; sim.on("tick", () => { draw(); if (!fitted && sim.alpha() < 0.25) { fitted = true; fit(); } }); }
  } else { links.forEach((l) => { l.source = byKey.get(l.source); l.target = byKey.get(l.target); }); draw(); fit(); }

  // chọn nút: làm mờ phần còn lại, mở khung chi tiết
  const select = (id) => {
    const n = nodes.find((x) => x.id === id);
    mapState.selected = id;
    const near = new Set([id]);
    links.forEach((l) => { if (l.source.id === id) near.add(l.target.id); if (l.target.id === id) near.add(l.source.id); });
    stage.classList.toggle("focusing", !!n);
    nodeEls.forEach((el) => el.classList.toggle("near", near.has(el.dataset.id)));
    linkEls.forEach((el, k) => el.classList.toggle("near", links[k].source.id === id || links[k].target.id === id));
    const box = $(".map-detail", pane);
    if (!n) { box.hidden = true; return; }
    const neighbours = [...near].filter((x) => x !== id).map((x) => nodes.find((y) => y.id === x));
    const chatList = (n.chats || []).map((cid) => chats.find((c) => c.id === cid)).filter(Boolean);
    const m = MASTERY(n.mastery);
    box.innerHTML = `<div class="sec-head"><span class="grow"><small class="muted">${n.kind === "note" ? "Your note" : n.origin === "roadmap" ? "Roadmap lesson" : "Knowledge node"}${courses.length > 1 ? ` · ${esc(n.course)}` : ""}</small><br><b>${esc(n.title)}</b></span>
        <button type="button" class="icon-btn" data-map-close aria-label="Close">${ico("x")}</button></div>
      ${n.kind === "concept" ? `<div class="map-mastery ${m.cls}"><span>${m.label}</span>${n.mastery != null ? `<span class="bar"><i style="--p:${Math.round(n.mastery * 100)}%"></i></span>` : ""}</div>
        ${n.summary ? `<p>${esc(n.summary)}</p>` : `<p class="muted small">No summary yet.</p>`}
        ${chatList.length ? `<p class="small muted">Came up in</p><ul class="plain-list">${chatList.slice(0, 5).map((c) => `<li><button type="button" class="text-link" data-map-chat="${esc(c.id)}">${ico("chat")}${esc(c.title)}</button></li>`).join("")}</ul>` : ""}`
        : `<div class="md small">${richText(String(n.text || "").slice(0, 600))}</div>`}
      ${neighbours.length ? `<p class="small muted">Linked</p><div class="chip-row">${neighbours.slice(0, 10).map((x) => `<button type="button" class="chip" data-map-pick="${esc(x.id)}">${esc(x.title)}</button>`).join("")}</div>` : ""}
      ${n.kind === "concept" ? `<div class="actions"><button type="button" class="btn small primary" data-map-quiz="${esc(n.title)}">${ico("recall")}Quiz me on this</button></div>` : `<div class="actions"><a class="btn small" href="#/nb/${esc(state.nb.id)}/notes">Open notes</a></div>`}`;
    box.hidden = false;
    typesetMath(box);
  };

  // tương tác chuột / chạm: kéo nền = dịch, kéo nút = di chuyển nút, nhấp = chọn
  let drag = null;
  svg.onpointerdown = (e) => {
    const g = e.target.closest(".map-node"), node = g && nodes.find((n) => n.id === g.dataset.id);
    drag = { node, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
    try { svg.setPointerCapture(e.pointerId); } catch {}   // id lạ (sự kiện tổng hợp) -> bỏ qua
    if (node && mapState.sim) { node.fx = node.x; node.fy = node.y; mapState.sim.alphaTarget(0.25).restart(); }
  };
  svg.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    if (drag.node) { drag.node.fx = drag.node.x = (e.clientX - svg.getBoundingClientRect().left - view.x) / view.k; drag.node.fy = drag.node.y = (e.clientY - svg.getBoundingClientRect().top - view.y) / view.k; if (!mapState.sim) draw(); }
    else { view.x = drag.vx + dx; view.y = drag.vy + dy; applyView(); }
  };
  svg.onpointerup = () => {
    if (!drag) return;
    if (drag.node) { drag.node.fx = drag.node.fy = null; mapState.sim?.alphaTarget(0); if (!drag.moved) select(drag.node.id); }
    else if (!drag.moved) select(null);
    drag = null;
  };
  svg.onwheel = (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.12 : 0.89, e.clientX - r.left, e.clientY - r.top); };
  svg.onkeydown = (e) => { const g = e.target.closest(".map-node"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(g.dataset.id); } };
  pane.onclick = safe(async (e) => {
    const z = e.target.closest("[data-map-zoom]"); if (z) return z.dataset.mapZoom === "fit" ? fit() : zoomAt(Number(z.dataset.mapZoom));
    const p = e.target.closest("[data-map-pick]"); if (p) { select(p.dataset.mapPick); const el = elById.get(p.dataset.mapPick); el?.focus(); return; }
    if (e.target.closest("[data-map-close]")) return select(null);
    const c = e.target.closest("[data-map-chat]"); if (c) return openChat(c.dataset.mapChat);
    const q = e.target.closest("[data-map-quiz]");
    if (q) { await navigate(`#/nb/${state.nb.id}/chat`); startNewChat(); setMode("tutor"); chatComposer.setText(`Quiz me on ${q.dataset.mapQuiz} with a few short questions.`); chatComposer.focus(); }
  });
  $("#mapSearch").oninput = (e) => {
    mapState.q = e.target.value.trim().toLowerCase();
    nodeEls.forEach((el, k) => el.classList.toggle("match", !!mapState.q && nodes[k].title.toLowerCase().includes(mapState.q)));
    stage.classList.toggle("searching", !!mapState.q);
  };
  if (mapState.q) $("#mapSearch").dispatchEvent(new Event("input"));
});
$("#mapPane").addEventListener("click", (e) => {
  const s = e.target.closest("[data-map-scope]"); if (!s || s.dataset.mapScope === mapState.scope) return;
  mapState.scope = s.dataset.mapScope; renderMap();
});
