/* =====================================================================
 * js/community.js – COMMUNITY (#/community[/resources|together])
 *   Resources      : những gì người khác chia sẻ, mỗi loại một kệ – Notes · Rules (bộ chỉ dẫn cho trợ lý) · Dashboards (bố cục Home).
 *                    "Use" = chép về của mình: Notes -> POST /api/notes; Rules -> gộp vào /api/me/preferences; Dashboards -> PUT /api/me/layout.
 *   Study together : nhóm học của tôi (tạo / vào bằng mã mời, chia sẻ trong nhóm) + bảng xếp hạng chuỗi ngày của nhóm.
 *   shareDialog(type) dùng chung: Notes (js/notebook.js), Rules + Dashboards (js/settings.js).
 * [BACKEND] GET/POST/DELETE /api/community/shares, GET/POST /api/groups, POST /api/groups/:code/join, GET /api/community/leaderboard.
 *   Server tự bỏ events / calendar / password_hash khỏi payload. Lịch và chat riêng không bao giờ được chia sẻ ở đây.
 * ===================================================================== */
const SHARE_TYPES = {
  notes:             { label: "Notes",      shelf: "Notes",      icon: "bookmark", empty: "No shared notes yet." },
  agent_rules:       { label: "Rules",      shelf: "Rules",      icon: "sparkle",  empty: "No rule packs yet. Share yours from Settings › Assistant rules." },
  dashboard_layouts: { label: "Dashboards", shelf: "Dashboards", icon: "notebooks", empty: "No Home layouts yet. Share yours from Settings." },
};
const cState = { tab: "resources", type: "", q: "" };

async function loadCommunity(tab) {
  cState.tab = tab === "together" ? "together" : "resources";
  setTitle("Community");
  markPills("[data-c-tab]", "cTab", cState.tab);
  $("#pageActions").innerHTML = cState.tab === "resources" && !isGuest() ? `<button type="button" class="btn primary" data-share-new>${ico("plus")}Share</button>` : "";
  return cState.tab === "resources" ? renderResources() : renderTogether();
}
loaders.community = loadCommunity;
$("#pageActions").addEventListener("click", (e) => { if (current.view === "community" && e.target.closest("[data-share-new]")) shareDialog("notes"); });

/* ---------- Resources ---------- */
const renderResources = safe(async () => {
  const body = $("#communityBody");
  body.innerHTML = `<div class="toolbar">
      <div class="pills" role="group" aria-label="Type" style="margin:0">${[["", "All"], ...Object.entries(SHARE_TYPES).map(([k, v]) => [k, v.label])].map(([k, l]) =>
        `<button type="button" class="pill ${cState.type === k ? "on" : ""}" data-c-type="${k}" aria-pressed="${cState.type === k}">${l}</button>`).join("")}</div>
      <label class="search"><svg class="ico" aria-hidden="true"><use href="#i-search"/></svg><span class="sr">Search</span>
        <input type="search" id="cSearch" value="${esc(cState.q)}" placeholder="Search titles, tags, courses…"></label></div>
    <div id="shelves"><span class="spinner"></span></div>`;
  await renderShelves();
});
async function renderShelves() {
  const list = await API.shares({ share_type: cState.type || undefined, q: cState.q || undefined });
  const mine = (s) => state.account && s.author_id === state.account.id;
  const card = (s) => `<article class="card share-card">
      <span class="chip">${ico(SHARE_TYPES[s.share_type]?.icon || "file")}${esc(SHARE_TYPES[s.share_type]?.label || s.share_type)}</span>
      <span class="hand">${esc(s.title)}</span>
      ${s.description ? `<p>${esc(s.description)}</p>` : ""}
      <div class="foot">${s.course_tag ? courseTag(s.course_tag) : ""}${(s.tags || []).slice(0, 3).map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div>
      <div class="foot"><small class="muted grow">by ${esc(s.author || "someone")}</small>
        ${mine(s) ? `<button type="button" class="icon-btn" data-unshare="${esc(s.id)}" aria-label="Remove ${esc(s.title)}" title="Remove">${ico("trash")}</button>` : ""}
        ${isGuest() ? "" : `<button type="button" class="btn small primary" data-use="${esc(s.id)}">Use</button>`}</div></article>`;
  const box = $("#shelves"); if (!box) return;
  cState.list = list;
  if (cState.type) { box.innerHTML = list.length ? `<div class="shelf-grid">${list.map(card).join("")}</div>` : `<p class="muted">${SHARE_TYPES[cState.type].empty}</p>`; return; }
  box.innerHTML = Object.entries(SHARE_TYPES).map(([k, v]) => { const items = list.filter(s => s.share_type === k);
    return `<section class="shelf"><div class="sec-head"><h2 class="hand">${v.shelf}</h2>${items.length > 4 ? `<button type="button" class="btn small ghost" data-c-type="${k}">See all ${ico("arrow-right")}</button>` : ""}</div>
      ${items.length ? `<div class="shelf-row">${items.map(card).join("")}</div>` : `<p class="muted">${v.empty}</p>`}</section>`; }).join("");
}
let cSearchT = 0;
$("#communityBody").addEventListener("input", (e) => {
  if (e.target.id !== "cSearch") return;
  cState.q = e.target.value.trim(); clearTimeout(cSearchT); cSearchT = setTimeout(safe(renderShelves), 250);
});
$("#communityBody").addEventListener("click", safe(async (e) => {
  const t = e.target.closest("[data-c-type]");
  if (t) { cState.type = t.dataset.cType; return renderResources(); }
  const un = e.target.closest("[data-unshare]");
  if (un) { if (!(await ask("Remove this share?", "Others won't see it anymore. Copies people already made stay with them.", "Remove"))) return; await API.deleteShare(un.dataset.unshare); toast("Removed"); return renderShelves(); }
  const use = e.target.closest("[data-use]");
  if (use) return useShare(cState.list.find(s => String(s.id) === use.dataset.use));
}));

/* "Use": chép bản chia sẻ về tài khoản của mình (luôn hỏi trước khi ghi đè) */
async function useShare(s) {
  if (!s) return;
  const p = s.payload || {};
  if (s.share_type === "agent_rules") {
    const st = p.study || {}, extra = [st.session_minutes && `session length ${st.session_minutes} min`, st.default_mode && `default style “${st.default_mode === "tutor" ? "Tutor" : "Answer"}”`].filter(Boolean);
    if (!(await ask(`Use “${s.title}”?`, `These instructions replace your current assistant instructions${extra.length ? `, and set your ${extra.join(" and ")}` : ""}. You can change this in Settings afterwards.`, "Use rules"))) return;
    const prefs = state.prefs || await API.getPrefs();
    const next = { ...prefs, instructions: String(p.instructions || "").slice(0, 2000) };
    if (p.study) next.study = { ...prefs.study, ...p.study };
    await API.savePrefs(next); state.prefs = next;
    return toast("Rules applied – see Settings › Assistant rules");
  }
  if (s.share_type === "dashboard_layouts") {
    const main = (p.main || []).filter(id => id in WIDGETS);
    if (!main.length) return toast("This layout has no widgets we know");
    if (!(await ask(`Use “${s.title}”?`, `Your Home will show: ${main.map(id => WIDGETS[id].title).join(", ")}.`, "Use layout"))) return;
    await API.saveLayout({ main, side: [], hidden: Object.keys(WIDGETS).filter(id => !main.includes(id)) });
    homeLayout = main; toast("Layout applied"); return navigate("#/home");
  }
  // notes: chọn notebook đích rồi chép từng ghi chú
  const notes = (p.notes || []).filter(n => n.text);
  if (!notes.length) return toast("This share has no notes");
  if (!state.courses.length) return toast("Create a notebook first");
  const box = openSheet(`Copy “${s.title}”`, `<p class="muted">${plural(notes.length, "note")} will be copied into:</p>
    <label class="field"><span>Notebook</span><select id="useNb">${state.courses.map(c => `<option ${c.name === s.course_tag ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
    <div class="actions"><button type="button" class="btn ghost" data-close-sheet>Cancel</button><button type="button" class="btn primary" id="useGo">Copy notes</button></div>`);
  $("#useGo", box).onclick = safe(async () => {
    const course = $("#useNb", box).value;
    for (const n of notes) await API.addNote({ course, title: String(n.title || "").slice(0, 120), text: n.text, tags: [...(n.tags || []), "community"] });
    $("#sheet").close(); toast(`Copied ${plural(notes.length, "note")} to ${course}`);
  });
}

/* ---------- Hộp thoại chia sẻ (dùng chung) ---------- */
async function shareDialog(type = "notes", groupId = null) {
  if (isGuest()) return showLock("sharing");
  const [groups, allNotes] = await Promise.all([API.groups().catch(() => []), state.nb?.course ? [] : API.listNotes().catch(() => [])]);
  const withNotes = new Set(allNotes.map(n => n.course_tag || n.course));
  const nb = state.nb?.course ? state.nb : state.notebooks.find(n => n.course && withNotes.has(n.course)) || state.notebooks.find(n => n.course);
  const body = openSheet("Share", `<form id="shareForm">
    <div class="pills" role="radiogroup" aria-label="What to share">${Object.entries(SHARE_TYPES).map(([k, v]) =>
      `<button type="button" class="pill ${k === type ? "on" : ""}" data-s-type="${k}" role="radio" aria-checked="${k === type}">${v.label}</button>`).join("")}</div>
    <div id="sharePick"></div>
    <label class="field"><span>Title</span><input id="sTitle" required minlength="3" maxlength="80"></label>
    <label class="field"><span>Description <small class="muted">(optional)</small></span><textarea id="sDesc" rows="2" maxlength="500"></textarea></label>
    <div class="two"><label class="field"><span>Tags <small class="muted">(comma separated)</small></span><input id="sTags" maxlength="130" placeholder="e.g. midterm, graphs"></label>
      <label class="field"><span>Share with</span><select id="sGroup"><option value="">Everyone</option>${groups.map(g => `<option value="${esc(g.group_id)}" ${g.group_id === groupId ? "selected" : ""}>Group: ${esc(g.name)}</option>`).join("")}</select></label></div>
    <p class="muted small" style="margin-top:10px">Your calendar, plans and chats are never shared.</p>
    <div class="actions"><button type="button" class="btn ghost" data-close-sheet>Cancel</button><button class="btn primary">Share</button></div></form>`);
  let sType = type;
  const pick = safe(async () => {
    $$("[data-s-type]", body).forEach(b => { const on = b.dataset.sType === sType; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
    const box = $("#sharePick", body);
    if (sType === "notes") {
      box.innerHTML = `<label class="field"><span>From notebook</span><select id="sNb">${state.courses.map(c => `<option ${c.name === nb?.course ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label><div id="sNotes" class="check-list" style="margin-top:8px"></div>`;
      const fill = safe(async () => {
        const notes = await API.listNotes($("#sNb", body).value);
        $("#sNotes", body).innerHTML = notes.map(n => `<label class="check"><input type="checkbox" data-s-note="${esc(n.id)}" checked><span class="grow ellipsis">${esc(n.title || (n.text || "").slice(0, 60))}</span></label>`).join("")
          || `<p class="muted small">No notes in this notebook yet.</p>`;
        body._notes = notes;
        if (!body._titleTyped) $("#sTitle", body).value = `${$("#sNb", body).value} notes`;
      });
      $("#sNb", body).onchange = fill; await fill();
    } else if (sType === "agent_rules") {
      const prefs = state.prefs || await API.getPrefs();
      box.innerHTML = prefs.instructions ? `<div class="notice">${ico("sparkle")}<span>Shares your assistant instructions:<br><i>“${esc(prefs.instructions.slice(0, 220))}${prefs.instructions.length > 220 ? "…" : ""}”</i></span></div>
        <label class="check" style="margin-top:6px"><input type="checkbox" id="sStudy">Also share my session length and answer style</label>`
        : `<div class="notice warn">${ico("alert")}<span>You have no assistant instructions yet. Write some in <a href="#/settings/rules">Settings › Assistant rules</a>.</span></div>`;
    } else {
      box.innerHTML = `<div class="notice">${ico("notebooks")}<span>Shares your Home layout: ${homeLayout.map(id => WIDGETS[id]?.title).filter(Boolean).join(", ") || "empty"}.</span></div>`;
    }
  });
  body.onclick = (e) => { const b = e.target.closest("[data-s-type]"); if (b) { sType = b.dataset.sType; $("#sTitle", body).value = ""; body._titleTyped = false; pick(); } };
  $("#sTitle", body).oninput = (e) => (body._titleTyped = !!e.target.value);
  await pick();
  $("#shareForm", body).onsubmit = safe(async (e) => {
    e.preventDefault();
    let payload = {}, course_tag = null;
    if (sType === "notes") {
      const ids = new Set($$("[data-s-note]:checked", body).map(x => x.dataset.sNote));
      const notes = (body._notes || []).filter(n => ids.has(String(n.id))).map(n => ({ title: n.title, text: n.text, tags: n.tags || [] }));
      if (!notes.length) return toast("Pick at least one note");
      payload = { notes }; course_tag = $("#sNb", body).value;
    } else if (sType === "agent_rules") {
      const prefs = state.prefs || await API.getPrefs();
      if (!prefs.instructions) return toast("Write some instructions first");
      payload = { instructions: prefs.instructions };
      if ($("#sStudy", body)?.checked) payload.study = { session_minutes: prefs.study.session_minutes, default_mode: prefs.study.default_mode };
    } else payload = { main: homeLayout };
    const tags = $("#sTags", body).value.split(",").map(t => t.trim()).filter(Boolean).slice(0, 5);
    await API.share({ title: $("#sTitle", body).value.trim(), share_type: sType, group_id: $("#sGroup", body).value || undefined, course_tag,
                      description: $("#sDesc", body).value.trim(), tags, payload });
    $("#sheet").close(); toast("Shared!");
    if (current.view === "community") loadCommunity(cState.tab);
  });
}

/* ---------- Study together ---------- */
const renderTogether = safe(async () => {
  const body = $("#communityBody");
  if (isGuest()) { body.innerHTML = `<div class="empty-state card"><span class="hand">Study with friends</span><a class="btn primary" href="#/welcome">Sign up to join a group</a></div>`; return; }
  body.innerHTML = `<span class="spinner"></span>`;
  const [groups, board] = await Promise.all([API.groups(), API.leaderboard(10).catch(() => [])]);
  const groupShares = await Promise.all(groups.map(g => API.shares({ group_id: g.group_id }).catch(() => [])));
  cState.list = groupShares.flat();   // để nút "Use" trên thẻ nhóm tìm được bài chia sẻ
  body.innerHTML = `<div class="together"><div>
      <div class="card" style="margin-bottom:14px"><div class="two">
        <form class="inline-form" id="joinForm"><label class="sr" for="joinCode">Invite code</label><input id="joinCode" maxlength="40" placeholder="Invite code" required><button class="btn">Join</button></form>
        <form class="inline-form" id="newGroupForm"><label class="sr" for="groupName">New group name</label><input id="groupName" maxlength="60" placeholder="New group name" required>
          <label class="check" title="Public groups appear on the leaderboard"><input type="checkbox" id="groupPublic" checked>Public</label><button class="btn primary">${ico("plus")}Create</button></form></div></div>
      ${groups.map((g, i) => `<section class="card group-card">
        <div class="sec-head"><span class="hand grow">${esc(g.name)}</span><span class="chip green">${ico("flame")}${plural(g.current_group_streak || 0, "day")}</span></div>
        <p class="muted small">${plural(g.member_count || 1, "member")} · best ${plural(g.longest_group_streak || 0, "day")}${g.is_public ? " · public" : " · private"}</p>
        ${g.invite_code ? `<div class="row-line"><span>Invite code: <b class="num">${esc(g.invite_code)}</b></span><button type="button" class="icon-btn" data-copy="${esc(g.invite_code)}" aria-label="Copy invite code" title="Copy">${ico("copy")}</button></div>` : ""}
        <div class="row-line" style="flex-wrap:wrap">${groupShares[i].length ? groupShares[i].map(s => `<button type="button" class="chip" data-use="${esc(s.id)}" title="Use “${esc(s.title)}”">${ico(SHARE_TYPES[s.share_type]?.icon || "file")}${esc(s.title)}</button>`).join("") : `<small class="muted">Nothing shared in this group yet.</small>`}</div>
        <div class="actions"><button type="button" class="btn small" data-share-group="${esc(g.group_id)}">${ico("people")}Share to group</button></div></section>`).join("")
        || `<div class="empty-state card ruled"><span class="hand">No groups yet</span>Create one and send the invite code to friends, or join with a code.</div>`}
      <p class="muted small">A group's streak grows only on days when every member finishes their plan.</p></div>
    <aside class="card"><div class="card-head"><h2 class="hand">Top groups</h2></div>
      ${board.length ? board.map((g, i) => `<div class="lb-row"><span class="lb-rank">${i + 1}</span><span class="grow ellipsis">${esc(g.name)}</span><b class="num">${g.current_group_streak || 0}</b></div>`).join("")
        : `<p class="muted">No public groups with a streak yet. Be the first!</p>`}</aside></div>`;
});
$("#communityBody").addEventListener("submit", safe(async (e) => {
  if (!["joinForm", "newGroupForm"].includes(e.target.id)) return;
  e.preventDefault();
  if (e.target.id === "joinForm") { const g = await API.joinGroup($("#joinCode").value.trim()); toast(`Joined ${g.name}`); }
  else { const g = await API.createGroup($("#groupName").value.trim(), $("#groupPublic").checked); toast(`Created ${g.name} – invite code ${g.invite_code}`); }
  renderTogether();
}));
$("#communityBody").addEventListener("click", safe(async (e) => {
  const c = e.target.closest("[data-copy]");
  if (c) { await navigator.clipboard.writeText(c.dataset.copy); return toast("Invite code copied"); }
  const s = e.target.closest("[data-share-group]");
  if (s) return shareDialog("notes", s.dataset.shareGroup);
}));
