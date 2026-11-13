/* =====================================================================
 * js/community.js – chế độ COMMUNITY (#/community) – gamification giai đoạn 3
 *   Duyệt notebook người khác chia sẻ: tìm, lọc theo môn / loại, xếp "Top rated" hoặc "Newest".
 *   Thẻ notebook -> hộp thoại chi tiết: tệp, ghi chú, đánh giá 1–5 sao, lưu vào thư viện, báo cáo.
 *   "Share a notebook" -> hộp thoại đăng: chọn notebook của mình, chọn TỆP + GHI CHÚ muốn chia sẻ, gắn môn / loại / tags.
 *   Notebook đã lưu hiện ở nhóm "Community notebooks" trong sidebar và mở như notebook thường (#/nb/c<id>):
 *   hỏi đáp, quiz, flashcards trên tệp của người đăng; KHÔNG có lịch / kế hoạch (xem notebook.js).
 * [FRONTEND] Không bao giờ gửi lịch, kế hoạch hay chat khi đăng – hộp thoại đăng chỉ có danh sách tệp và ghi chú.
 * [BACKEND]  /api/community/* (xem shared/api.js). Xếp hạng, kiểm tra quyền và nội dung đều ở server.
 * ===================================================================== */

const COMMUNITY_CATS = ["Lecture notes", "Exam prep", "Summary", "Problem sets"];   // khớp COMMUNITY_CATEGORIES phía backend
const community = { q: "", course: "", category: "", sort: "top", list: [], courses: [] };
const cDialog = $("#communityDialog"), pubDialog = $("#publishDialog");

async function loadCommunity() {
  setTitle("Community");
  community.courses = await API.communityCourses();
  // sau await: router xóa #pageActions khi chuyển trang (js/core.js) – đặt nút sau đó để không bị xóa mất
  $("#pageActions").innerHTML = `<button class="send" data-publish>${ico("plus")}Share a notebook</button>`;
  renderCommunityBar();
  await refreshCommunity();
}
loaders.community = loadCommunity;

function renderCommunityBar() {
  const chip = (key, val, label) => `<button type="button" class="chip ${community[key] === val ? "on" : ""}" data-cfilter="${key}" data-val="${esc(val)}">${label}</button>`;
  $("#communityBar").innerHTML = `
    <label class="c-search">${ico("search")}<input type="search" id="cSearch" placeholder="Search titles, courses, tags…" value="${esc(community.q)}" aria-label="Search community notebooks"></label>
    <select id="cCourse" aria-label="Course"><option value="">All courses</option>${community.courses.map(c => `<option ${c === community.course ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
    <div class="c-chips" role="group" aria-label="Category">${chip("category", "", "All")}${COMMUNITY_CATS.map(c => chip("category", c, c)).join("")}</div>
    <div class="seg" role="radiogroup" aria-label="Sort">${[["top", "Top rated"], ["new", "Newest"]].map(([v, l]) =>
      `<button type="button" role="radio" aria-checked="${community.sort === v}" class="${community.sort === v ? "on" : ""}" data-cfilter="sort" data-val="${v}">${l}</button>`).join("")}</div>`;
}

const refreshCommunity = safe(async () => {
  const { q, course, category, sort } = community;
  community.list = await API.communityList({ q, course, category, sort });
  $("#communityList").innerHTML = community.list.map(cardHTML).join("")
    || `<div class="empty-note">No notebooks match. Try another course or category – or share one of yours.</div>`;
  stagger($("#communityList"), ".c-card", 40);
});

const starsText = (r) => r.count ? `★ ${r.avg.toFixed(1)} <span class="muted">(${r.count})</span>` : `<span class="muted">No ratings yet</span>`;
function cardHTML(c) {
  return `<article class="c-card" data-cnb="${c.id}" tabindex="0" aria-label="${esc(c.title)} – open details">
    <div class="c-head"><span class="cat-head">${avatarSVG(c.author_avatar, { head: true, label: c.author + "'s avatar" })}</span>
      <div class="c-title"><b>${esc(c.title)}</b><small class="muted">by ${esc(c.author)}${c.mine ? " (you)" : ""} · ${fmtDate(c.published, { day: "numeric", month: "short" })}</small></div></div>
    ${c.description ? `<p>${esc(c.description)}</p>` : ""}
    <div class="c-tags">${courseTag(c.course)}<span class="route">${esc(c.category)}</span>${c.tags.map(t => `<span class="c-tag">#${esc(t)}</span>`).join("")}</div>
    <div class="c-foot"><span class="stars">${starsText(c.rating)}</span><span class="muted small">${c.source_count} file${c.source_count === 1 ? "" : "s"} · ${c.note_count} note${c.note_count === 1 ? "" : "s"}</span>
      ${c.saved ? `<a class="pill-btn" href="#/nb/c${c.id}">Open</a>` : c.mine ? "" : `<button type="button" class="pill-btn" data-csave="${c.id}">${ico("bookmark")}Save</button>`}</div>
  </article>`;
}

/* ---------- lọc / tìm ---------- */
$("#communityBar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-cfilter]"); if (!b) return;
  community[b.dataset.cfilter] = b.dataset.val; renderCommunityBar(); refreshCommunity();
});
$("#communityBar").addEventListener("change", (e) => { if (e.target.id === "cCourse") { community.course = e.target.value; refreshCommunity(); } });
let searchTimer;
$("#communityBar").addEventListener("input", (e) => {
  if (e.target.id !== "cSearch") return;
  clearTimeout(searchTimer); searchTimer = setTimeout(() => { community.q = e.target.value.trim(); refreshCommunity(); }, 250);
});

/* ---------- lưu / mở chi tiết từ thẻ ---------- */
$("#communityList").addEventListener("click", safe(async (e) => {
  const s = e.target.closest("[data-csave]");
  if (s) { e.stopPropagation(); return saveToLibrary(+s.dataset.csave); }
  if (e.target.closest("a")) return;
  const card = e.target.closest("[data-cnb]"); if (card) openCommunityDetail(+card.dataset.cnb);
}));
$("#communityList").addEventListener("keydown", (e) => {
  const card = e.target.closest?.("[data-cnb]");
  if (card && e.target === card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openCommunityDetail(+card.dataset.cnb); }
});
async function saveToLibrary(id) {
  await API.saveCommunity(id);
  await loadLibrary();
  toast("Saved to Community notebooks in the sidebar");
  if (current.view === "community") refreshCommunity();
}

/* ---------- hộp thoại chi tiết ----------
   [BACKEND] GET /api/community/notebooks/:id, PUT …/rating, POST/DELETE …/save, DELETE (người đăng), POST …/report */
let cDetail = null;
const openCommunityDetail = safe(async (id) => {
  cDetail = await API.communityGet(id);
  renderCommunityDetail();
  if (!cDialog.open) cDialog.showModal();
});
function renderCommunityDetail() {
  const c = cDetail;
  const starBtns = [1, 2, 3, 4, 5].map(n => `<button type="button" class="star ${n <= (c.my_rating || 0) ? "on" : ""}" data-rate="${n}" aria-label="${n} star${n > 1 ? "s" : ""}" aria-pressed="${n === c.my_rating}" ${c.mine ? "disabled" : ""}>★</button>`).join("");
  $("#communityBody").innerHTML = `
    <div class="c-head"><span class="cat-head big">${avatarSVG(c.author_avatar, { head: true, label: c.author + "'s avatar" })}</span>
      <div class="c-title"><h3>${esc(c.title)}</h3><small class="muted">by ${esc(c.author)}${c.mine ? " (you)" : ""} · shared ${fmtDate(c.published, { day: "numeric", month: "short", year: "numeric" })}</small></div></div>
    <div class="c-tags">${courseTag(c.course)}<span class="route">${esc(c.category)}</span>${c.tags.map(t => `<span class="c-tag">#${esc(t)}</span>`).join("")}</div>
    ${c.description ? `<p>${esc(c.description)}</p>` : ""}
    <div class="c-rating"><span class="stars">${starsText(c.rating)}</span>
      <span class="star-row" role="group" aria-label="Your rating">${starBtns}</span>
      <small class="muted">${c.mine ? "You can't rate your own notebook" : c.my_rating ? "Your rating – tap to change" : "Tap to rate"}</small></div>
    <h4>Files</h4>
    <ul class="c-files">${c.sources.map(s => `<li>${ico("file")}<span>${esc(s.name)}</span><small class="muted">${s.pages ? s.pages + " pages" : esc(s.type)}</small></li>`).join("") || `<li class="muted">No files</li>`}</ul>
    ${c.notes.length ? `<h4>Notes</h4>${c.notes.slice(0, 3).map(n => `<div class="note shared"><p>${esc(n.text)}</p></div>`).join("")}${c.notes.length > 3 ? `<p class="muted small">+ ${c.notes.length - 3} more after you save it</p>` : ""}` : ""}
    <p class="muted small">${ico("check")}Only files and notes are shared. Calendars, study plans and chats never are.</p>
    <details class="c-report"${c.mine ? " hidden" : ""}><summary>Report this notebook</summary>
      <div class="c-report-row"><select id="cReportReason" aria-label="Reason">
        <option>Shares files without permission</option><option>Wrong course or category</option><option>Inappropriate content</option><option>Spam</option></select>
        <button type="button" class="pill-btn" data-report>Send report</button></div></details>
    <div class="two">
      ${c.mine ? `<button type="button" class="pill-btn danger-btn" data-unpublish>Remove from Community</button>`
        : c.saved ? `<button type="button" class="pill-btn" data-unsave>Remove from library</button>` : `<button type="button" class="pill-btn" data-cdialog-close>Close</button>`}
      ${c.saved ? `<a class="send" href="#/nb/c${c.id}" data-cdialog-close>Open notebook</a>`
        : c.mine ? `<button type="button" class="send" data-cdialog-close>Close</button>` : `<button type="button" class="send" data-save>${ico("bookmark")}Save to my library</button>`}
    </div>`;
}
$("#communityBody").addEventListener("click", safe(async (e) => {
  const b = e.target.closest("button, a"); if (!b) return;
  const c = cDetail, d = b.dataset;
  if ("cdialogClose" in d) return cDialog.close();
  if (d.rate) {
    const r = await API.rateNotebook(c.id, +d.rate);
    Object.assign(c, r); renderCommunityDetail(); pop($(".c-rating .stars"));
    return current.view === "community" && refreshCommunity();
  }
  if ("save" in d) { await saveToLibrary(c.id); c.saved = true; return renderCommunityDetail(); }
  if ("unsave" in d) {
    await API.unsaveCommunity(c.id); await loadLibrary(); c.saved = false; renderCommunityDetail();
    return current.view === "community" && refreshCommunity();
  }
  if ("report" in d) {
    await API.reportNotebook(c.id, $("#cReportReason").value);
    $(".c-report").open = false; return toast("Thanks – the report was sent for review");
  }
  if ("unpublish" in d) {
    if (!confirm(`Remove “${c.title}” from Community? People who saved it will lose it too.`)) return;
    await API.unpublishNotebook(c.id); cDialog.close(); toast("Your notebook was removed from Community");
    await loadLibrary(); return current.view === "community" && loadCommunity();
  }
}));
cDialog.addEventListener("close", () => { if (current.view === "notebook" && state.nb?.community && !state.library.some(x => "c" + x.id === state.nb.id)) navigate("#/community"); });

/* ---------- notebook cộng đồng mở trong chế độ Notebook: nạp tệp + ghi chú bản sao ----------
   Tệp bản sao được thêm vào state.sources với course = "community:<id>" -> bộ chọn nguồn chỉ hiện chúng trong notebook đó. */
async function loadCommunityCopy(nb) {
  const d = await API.communityGet(nb.community);
  nb.detail = d;
  state.sources = state.sources.filter(s => s.course !== nb.course).concat(d.sources.map(s => ({ ...s, course: nb.course })));
}

/* ---------- hộp thoại đăng ("Share a notebook") ----------
   [BACKEND] POST /api/community/notebooks. Chỉ gửi id tệp + id ghi chú người dùng TICK; không có trường nào cho lịch / kế hoạch. */
$("#pageActions").addEventListener("click", (e) => { if (current.view === "community" && e.target.closest("[data-publish]")) openPublish(); });
const openPublish = safe(async () => {
  const mine = state.courses;
  if (!mine.length) return toast("Create a notebook with some files first");
  await loadSources();
  $("#pubNotebook").innerHTML = mine.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
  $("#pubCourseList").innerHTML = community.courses.map(c => `<option value="${esc(c)}">`).join("");
  $("#pubCategory").innerHTML = COMMUNITY_CATS.map(c => `<option>${esc(c)}</option>`).join("");
  $("#publishForm").reset(); $("#pubError").hidden = true;
  await fillPublishContent(mine[0].name);
  pubDialog.showModal();
});
async function fillPublishContent(course) {
  $("#pubTitle").value = `${course} notes`; $("#pubCourse").value = course;
  const files = state.sources.filter(s => s.course === course), notes = await API.listNotes(course);
  const row = (kind, id, label) => `<label class="pub-item"><input type="checkbox" data-pub="${kind}" value="${id}" checked><span>${label}</span></label>`;
  $("#pubFiles").innerHTML = files.map(s => row("source", s.id, `${ico("file")}${esc(s.name)}`)).join("") || `<p class="muted small">No files in this notebook.</p>`;
  $("#pubNotes").innerHTML = notes.map(n => row("note", n.id, esc(n.text.length > 90 ? n.text.slice(0, 90) + "…" : n.text))).join("") || `<p class="muted small">No notes in this notebook.</p>`;
}
$("#pubNotebook").onchange = safe((e) => fillPublishContent(e.target.value));
$("#pubCancel").onclick = () => pubDialog.close();
// preventDefault NGAY để hộp thoại không tự đóng khi server báo lỗi
$("#publishForm").onsubmit = (e) => { e.preventDefault(); publish(); };
const publish = async () => {
  const ids = (kind) => $$(`[data-pub="${kind}"]:checked`, pubDialog).map(x => +x.value);
  const err = $("#pubError"); err.hidden = true;
  try {
    const c = await API.publishNotebook({
      title: $("#pubTitle").value.trim(), course: $("#pubCourse").value.trim(), category: $("#pubCategory").value,
      tags: $("#pubTags").value.split(",").map(t => t.trim()).filter(Boolean), description: $("#pubDesc").value.trim(),
      source_ids: ids("source"), note_ids: ids("note"), rights_confirmed: $("#pubRights").checked,
    });
    pubDialog.close(); toast(`“${c.title}” is now shared with the community`);
    community.sort = "new"; await loadCommunity();
  } catch (e) { err.textContent = e.message; err.hidden = false; }   // lỗi kiểm tra từ server hiện ngay trong hộp thoại
};
