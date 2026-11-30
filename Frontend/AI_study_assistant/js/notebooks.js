/* =====================================================================
 * js/notebooks.js – NOTEBOOKS (#/notebooks): lưới notebook + tìm + sắp xếp + ô ＋ tạo mới
 *   Mỗi ô: gáy màu, tên, số tệp, thanh tiến độ = bài roadmap đã xong / tổng (roadmap_progress có sẵn trong GET /api/courses).
 *   Ô ＋ mở form ngay trong ô (không hộp thoại): tên + mục tiêu (tùy chọn). Roadmap KHÔNG tự dựng: dựng sau từ tệp (Overview › Roadmap).
 * [BACKEND] GET /api/courses (kèm roadmap_progress {done,total}), POST /api/courses {name, goal?}, GET /api/sources.
 * ===================================================================== */
let creating = false;
let renamingId = null;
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
    const isRenaming = renamingId && String(renamingId) === String(n.id);
    if (isRenaming) {
      return `<div class="tile editing" style="--h:${courseHue(n.course)}">
        <form class="tile-rename-form" data-rename-form="${esc(n.id)}">
          <label class="sr" for="renameNbInput">Notebook name</label>
          <input id="renameNbInput" name="name" required maxlength="60" value="${esc(n.name)}" autocomplete="off">
          <div class="actions" style="margin:0">
            <button type="button" class="btn ghost small" data-cancel-rename>Cancel</button>
            <button class="btn primary small">Save</button>
          </div>
        </form>
        <span class="meta"><span>${plural(srcCount(n), "file")}${p !== null ? ` · ${p}% of roadmap` : " · no roadmap yet"}</span>
          <span class="bar" aria-hidden="true"><i style="--p:${p ?? 0}%"></i></span></span></div>`;
    }
    return `<div class="tile" data-open-nb="${esc(n.id)}" role="link" tabindex="0" style="--h:${courseHue(n.course)}">
      <div class="tile-head">
        <span class="hand">${esc(n.name)}</span>
        <div class="tile-actions">
          <button type="button" class="icon-btn" data-rename-nb="${esc(n.id)}" aria-label="Rename ${esc(n.name)}" title="Rename">${ico("edit")}</button>
          <button type="button" class="icon-btn" data-delete-nb="${esc(n.id)}" aria-label="Delete ${esc(n.name)}" title="Delete">${ico("trash")}</button>
        </div>
      </div>
      ${n.goal ? `<small class="muted">${esc(n.goal)}</small>` : ""}
      <span class="meta"><span>${plural(srcCount(n), "file")}${p !== null ? ` · ${p}% of roadmap` : " · no roadmap yet"}</span>
        <span class="bar" aria-hidden="true"><i style="--p:${p ?? 0}%"></i></span></span></div>`;
  }).join("") + (creating ? newTileForm() : `<button type="button" class="tile new" id="newTile">${ico("plus")}New notebook</button>`)
    + (q && !list.length ? `<p class="muted">No notebook matches “${esc(q)}”.</p>` : "");
  if (renamingId) {
    const inp = $("#renameNbInput");
    if (inp) { inp.focus(); inp.select(); }
  } else {
    $(".tile.new input")?.focus();
  }
}
const newTileForm = () => `<div class="tile new"><form id="newNbForm">
    <label class="sr" for="newNbName">Notebook name</label><input id="newNbName" required maxlength="60" placeholder="e.g. Linear Algebra" autocomplete="off">
    <label class="sr" for="newNbGoal">Goal (optional)</label><input id="newNbGoal" maxlength="200" placeholder="Goal (optional)">
    <div class="actions" style="margin:0"><button type="button" class="btn ghost small" id="cancelNew">Cancel</button><button class="btn primary small">Create</button></div>
  </form></div>`;

$("#nbSearch").addEventListener("input", renderNbGrid);
$("#nbSort").addEventListener("change", renderNbGrid);
$("#nbGrid").addEventListener("click", safe(async (e) => {
  if (e.target.closest("#newTile")) { creating = true; renamingId = null; renderNbGrid(); return; }
  if (e.target.closest("#cancelNew")) { creating = false; renderNbGrid(); return; }
  if (e.target.closest("[data-cancel-rename]")) { renamingId = null; renderNbGrid(); return; }
  const ren = e.target.closest("[data-rename-nb]");
  if (ren) {
    e.stopPropagation();
    creating = false;
    renamingId = ren.dataset.renameNb;
    renderNbGrid();
    return;
  }
  const del = e.target.closest("[data-delete-nb]");
  if (del) {
    e.stopPropagation();
    const id = del.dataset.deleteNb;
    const nb = state.notebooks.find(n => String(n.id) === String(id));
    if (!nb) return;
    const ok = await ask(
      `Delete “${nb.name}”?`,
      "Its roadmap, notes, and bookmarks will be removed. Uploaded files and chats will move to General so nothing is lost."
    );
    if (!ok) return;
    await API.deleteCourse(id);
    if (renamingId === id) renamingId = null;
    await Promise.all([loadCourses(), loadSources()]);
    renderNbGrid();
    toast(`Deleted notebook “${nb.name}”`);
    return;
  }
  const card = e.target.closest("[data-open-nb]");
  if (card && !e.target.closest("button, form, input")) {
    navigate(`#/nb/${card.dataset.openNb}`);
  }
}));
$("#nbGrid").addEventListener("keydown", (e) => {
  if (e.key === "Escape" && creating) { creating = false; renderNbGrid(); $("#newTile")?.focus(); return; }
  if (e.key === "Escape" && renamingId) { renamingId = null; renderNbGrid(); return; }
  if (e.key === "Enter" && e.target.matches("[data-open-nb]")) {
    e.preventDefault();
    navigate(`#/nb/${e.target.dataset.openNb}`);
  }
});
$("#nbGrid").addEventListener("submit", safe(async (e) => {
  e.preventDefault();
  const renForm = e.target.closest("[data-rename-form]");
  if (renForm) {
    const id = renForm.dataset.renameForm;
    const name = renForm.name.value.trim();
    if (!name) return;
    const btn = $("button:not([type])", renForm);
    btn.disabled = true; btn.textContent = "Saving…";
    try {
      const updated = await API.updateCourse(id, { name });
      renamingId = null;
      await Promise.all([loadCourses(), loadSources()]);
      renderNbGrid();
      toast(`Renamed to “${updated.name}”`);
    } catch (err) {
      btn.disabled = false; btn.textContent = "Save";
      throw err;
    }
    return;
  }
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
