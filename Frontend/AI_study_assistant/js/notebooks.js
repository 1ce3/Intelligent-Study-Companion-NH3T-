/* =====================================================================
 * js/notebooks.js – NOTEBOOKS (#/notebooks): lưới notebook + tìm + sắp xếp + ô ＋ tạo mới
 *   Mỗi ô: gáy màu, tên, số tệp, thanh tiến độ = bài roadmap đã xong / tổng (roadmap_progress có sẵn trong GET /api/courses).
 *   Ô ＋ mở form ngay trong ô (không hộp thoại): tên + mục tiêu (tùy chọn). Roadmap KHÔNG tự dựng: dựng sau từ tệp (Overview › Roadmap).
 * [BACKEND] GET /api/courses (kèm roadmap_progress {done,total}), POST /api/courses {name, goal?}, GET /api/sources.
 * ===================================================================== */
let creating = false;
// % bài roadmap đã xong; null = notebook chưa có roadmap
const progressOf = (n) => { const p = state.courses.find(c => String(c.id) === n.id)?.roadmap_progress; return p?.total ? Math.round(p.done / p.total * 100) : null; };

async function loadNotebooks() {
  setTitle("Notebooks");
  if (isGuest()) return showLock("notebooks");
  await Promise.all([loadCourses(), loadSources()]);
  renderNbGrid();
}
loaders.notebooks = loadNotebooks;

function renderNbGrid() {
  const q = $("#nbSearch").value.trim().toLowerCase(), sort = $("#nbSort").value;
  const order = recentIds();
  let list = state.notebooks.filter(n => n.course && (!q || n.name.toLowerCase().includes(q) || (n.goal || "").toLowerCase().includes(q)));
  list.sort(sort === "name" ? (a, b) => a.name.localeCompare(b.name)
    : sort === "progress" ? (a, b) => (progressOf(b) ?? -1) - (progressOf(a) ?? -1)
    : (a, b) => (order.indexOf(a.id) + 1 || 1e9) - (order.indexOf(b.id) + 1 || 1e9));
  const srcCount = (n) => state.sources.filter(s => s.course === n.course).length;
  $("#nbGrid").innerHTML = list.map(n => {
    const p = progressOf(n);
    return `<a class="tile" href="#/nb/${esc(n.id)}" style="--h:${courseHue(n.course)}">
      <span class="hand">${esc(n.name)}</span>
      ${n.goal ? `<small class="muted">${esc(n.goal)}</small>` : ""}
      <span class="meta"><span>${plural(srcCount(n), "file")}${p !== null ? ` · ${p}% of roadmap` : " · no roadmap yet"}</span>
        <span class="bar" aria-hidden="true"><i style="--p:${p ?? 0}%"></i></span></span></a>`;
  }).join("") + (creating ? newTileForm() : `<button type="button" class="tile new" id="newTile">${ico("plus")}New notebook</button>`)
    + (q && !list.length ? `<p class="muted">No notebook matches “${esc(q)}”.</p>` : "");
  $(".tile.new input")?.focus();
}
const newTileForm = () => `<div class="tile new"><form id="newNbForm">
    <label class="sr" for="newNbName">Notebook name</label><input id="newNbName" required maxlength="60" placeholder="e.g. Linear Algebra" autocomplete="off">
    <label class="sr" for="newNbGoal">Goal (optional)</label><input id="newNbGoal" maxlength="200" placeholder="Goal (optional)">
    <div class="actions" style="margin:0"><button type="button" class="btn ghost small" id="cancelNew">Cancel</button><button class="btn primary small">Create</button></div>
  </form></div>`;

$("#nbSearch").addEventListener("input", renderNbGrid);
$("#nbSort").addEventListener("change", renderNbGrid);
$("#nbGrid").addEventListener("click", (e) => {
  if (e.target.closest("#newTile")) { creating = true; renderNbGrid(); }
  if (e.target.closest("#cancelNew")) { creating = false; renderNbGrid(); }
});
$("#nbGrid").addEventListener("keydown", (e) => { if (e.key === "Escape" && creating) { creating = false; renderNbGrid(); $("#newTile").focus(); } });
$("#nbGrid").addEventListener("submit", safe(async (e) => {
  e.preventDefault();
  const name = $("#newNbName").value.trim(), goal = $("#newNbGoal").value.trim();
  if (!name) return;
  const btn = $("button:not([type])", e.target); btn.disabled = true; btn.textContent = goal ? "Building roadmap…" : "Creating…";
  try {
    const c = await API.addCourse(goal ? { name, goal } : { name });
    creating = false;
    await loadCourses();
    toast(`Notebook “${c.name}” created`);
    navigate(`#/nb/${c.id}`);
  } catch (err) { btn.disabled = false; btn.textContent = "Create"; throw err; }
}));
