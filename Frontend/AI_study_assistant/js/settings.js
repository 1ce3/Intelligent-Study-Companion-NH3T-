/* =====================================================================
 * js/settings.js – SETTINGS (#/settings[/<tab>])
 *   Account           : tên, ngành, năm học • màu avatar (chữ cái đầu) • email, đăng xuất
 *   Assistant rules   : chỉ dẫn chung + chỉ dẫn riêng từng notebook • chia sẻ thành "rule pack" / chia sẻ bố cục Home
 *   Study preferences : độ tự tin từng môn • thời gian rảnh • độ dài buổi, giới hạn/ngày • ôn ngắt quãng • nhắc deadline • kiểu trả lời
 *   Data              : dữ liệu được lưu • tải JSON • xóa cài đặt trên thiết bị
 *   Admin             : CHỈ khi /api/auth/me trả is_admin – model cho từng vai trò, khóa nhà cung cấp (chỉ ghi), quota mặc định
 * Mỗi điều khiển TỰ LƯU khi đổi và hiện "Saved" – không có nút Save.
 * [BACKEND] GET/PUT /api/me/preferences, PUT /api/me/avatar, GET/PUT /api/courses/:id/instructions, GET /api/me/export, /api/admin/*.
 * ===================================================================== */
const SETTINGS_TABS = { account: "Account", rules: "Assistant rules", study: "Study preferences", data: "Data", admin: "Admin" };
const ADMIN_ROLES = [["default", "Fast answers (default)"], ["router", "Router (picks a role)"], ["reasoning", "Math & reasoning"], ["code", "Code"],
  ["vision", "Images & PDFs"], ["planning", "Planning"], ["quiz", "Quizzes & flashcards"], ["research", "Research"]];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
// Khớp với hợp đồng /api/me/preferences: mỗi khung dài 3 giờ, bắt đầu lúc 08:00 / 14:00 / 19:00
const BLOCKS = [["morning", "Morning", "08–11"], ["afternoon", "Afternoon", "14–17"], ["evening", "Evening", "19–22"]];
const BLOCK_HOURS = 3;
const CONFIDENCE_LABELS = ["", "Lost", "Shaky", "Okay", "Good", "Confident"];
let settingsTab = "account", rulesNb = null;

async function loadPrefs() { state.prefs = await API.getPrefs(); return state.prefs; }

async function loadSettings(tab) {
  settingsTab = tab in SETTINGS_TABS ? tab : ({ profile: "account", personalize: "study" }[tab] || "account");
  setTitle("Settings");
  if (isGuest()) return showLock("settings");
  $("#pageActions").innerHTML = `<span class="save-stamp" id="saveStamp" aria-live="polite"></span>`;
  if (state.account.is_admin === undefined) state.account = (await API.me().catch(() => ({ user: state.account }))).user;
  if (settingsTab === "admin" && !state.account.is_admin) settingsTab = "account";
  if (settingsTab === "admin") state.admin = await API.adminSettings();
  if (!state.prefs) await loadPrefs();
  if (settingsTab === "rules") { rulesNb ||= state.courses[0]?.id || null; if (rulesNb) state.nbInstructions = (await API.getInstructions(rulesNb)).text || ""; }
  if (settingsTab === "study" && !state.events.length) state.events = await API.listEvents();
  renderSettings();
}
loaders.settings = loadSettings;

function renderSettings() {
  const focusKey = document.activeElement?.dataset?.k;
  $("#settingsTabs").innerHTML = Object.entries(SETTINGS_TABS).filter(([k]) => k !== "admin" || state.account?.is_admin)
    .map(([k, label]) => `<a class="pill ${k === settingsTab ? "on" : ""}" role="tab" aria-selected="${k === settingsTab}" href="#/settings/${k}">${label}</a>`).join("");
  const body = $("#settingsBody");
  body.innerHTML = `<div class="card">${{ account: accountTab, rules: rulesTab, study: studyTab, data: dataTab, admin: adminTab }[settingsTab]()}</div>`;
  if (focusKey) $(`[data-k="${focusKey}"]`, body)?.focus();
}

// một hàng cài đặt: nhãn + mô tả (+ "Used for") bên trái, điều khiển bên phải
const setRow = (title, desc, panel, usedFor = "") => `
  <section class="set-row">
    <div class="set-label"><h2>${title}</h2><p class="muted">${desc}</p>${usedFor ? `<p class="used-for">${ico("link")}${usedFor}</p>` : ""}</div>
    <div class="set-panel">${panel}</div>
  </section>`;
const seg = (key, options, value) => `<div class="seg" role="radiogroup">${options.map(([v, label]) =>
  `<button type="button" role="radio" data-k="${key}:${v}" data-set="${key}" data-val="${esc(v)}" class="${String(value) === String(v) ? "on" : ""}" aria-checked="${String(value) === String(v)}">${label}</button>`).join("")}</div>`;
const toggle = (key, on, label) => `<button type="button" class="switch" role="switch" data-k="${key}" data-set="${key}" data-val="${!on}" aria-checked="${on}" aria-label="${esc(label)}"><i></i></button>`;
const fmtHours = (h) => (Number.isInteger(h) ? h : h.toFixed(1)) + " h";

/* ---------- Account ---------- */
function accountTab() {
  const p = state.prefs.profile, years = ["1st year", "2nd year", "3rd year", "4th year", "Graduate"];
  const name = p.display_name || state.account.display_name || "S", face = state.avatar?.face || "sky";
  return setRow("About you", "How the assistant addresses you and what you study.",
      `<label class="field"><span>Display name</span><input data-k="display_name" data-text="profile.display_name" value="${esc(p.display_name)}" maxlength="40" autocomplete="nickname"></label>
       <div class="two"><label class="field"><span>Program</span><input data-k="program" data-text="profile.program" value="${esc(p.program)}" maxlength="60" placeholder="e.g. Computer Science"></label>
         <label class="field"><span>Year</span><select data-k="year" data-text="profile.year">${years.map(y => `<option ${y === p.year ? "selected" : ""}>${y}</option>`).join("")}</select></label></div>`)
    + setRow("Avatar color", "Your initial shows in this color next to your name.",
      `<div class="swatches" role="radiogroup" aria-label="Avatar color">${Object.keys(AVATAR_COLORS).map(id =>
        `<button type="button" class="swatch ${id === face ? "on" : ""}" role="radio" aria-checked="${id === face}" aria-label="${id}" data-k="face:${id}" data-face="${id}" style="${avatarStyle(id)}">${esc(name[0].toUpperCase())}</button>`).join("")}</div>`)
    + setRow("Account", "The email you log in with.",
      `<div class="box-row"><span>${esc(state.account?.email || "")}</span><button type="button" class="btn" data-logout>Log out</button></div>`);
}

/* ---------- Assistant rules ---------- */
function rulesTab() {
  return setRow("Instructions for the assistant", "How you like to learn. The assistant follows this in every chat. A notebook's own instructions win if the two disagree.",
      `<label class="field"><span class="sr">Instructions</span><textarea data-k="instructions" data-text="instructions" rows="6" maxlength="2000"
         placeholder="e.g. Explain with a small example first. Use Vietnamese for hard terms. Keep answers under 200 words.">${esc(state.prefs.instructions || "")}</textarea></label>
       <p class="muted small">Up to 2000 characters. Saved when you click outside the box.</p>
       <div class="actions"><button type="button" class="btn" data-share-rules>${ico("people")}Share as a rule pack</button></div>`,
      "Every chat → added to what the assistant reads before answering.")
    + setRow("Notebook instructions", "Extra rules for one notebook only, e.g. the lecture's notation.",
      state.courses.length ? `<label class="field"><span>Notebook</span><select data-rules-nb>${state.courses.map(c => `<option value="${esc(c.id)}" ${String(c.id) === String(rulesNb) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
       <label class="field"><span class="sr">Instructions for this notebook</span><textarea data-k="nb-ins" data-nb-ins rows="4" maxlength="2000" placeholder="e.g. Quiz me on proofs, not definitions.">${esc(state.nbInstructions || "")}</textarea></label>`
        : `<p class="muted">No notebooks yet.</p>`)
    + setRow("Home layout", "Let others use the widgets you picked for your Home.",
      `<button type="button" class="btn" data-share-layout>${ico("notebooks")}Share my Home layout</button>`);
}

/* ---------- Study preferences ---------- */
function confidenceRow() {
  const rows = state.courses.map(c => {
    const v = state.prefs.confidence[c.name] ?? 3;
    return `<div class="conf-row"><span class="row-line"><i class="spine" style="--h:${courseHue(c.name)}" aria-hidden="true"></i>${esc(c.name)}</span>
        <div class="conf-scale" role="radiogroup" aria-label="Confidence in ${esc(c.name)}">${[1, 2, 3, 4, 5].map(n =>
          `<button type="button" role="radio" data-k="conf:${esc(c.name)}:${n}" data-conf="${esc(c.name)}" data-val="${n}" class="${n <= v ? "fill" : ""} ${n === v ? "on" : ""}" aria-checked="${n === v}" title="${n} – ${CONFIDENCE_LABELS[n]}"><span class="sr">${n}</span></button>`).join("")}</div>
        <span class="conf-word">${CONFIDENCE_LABELS[v]}</span></div>`;
  }).join("") || `<p class="muted">No notebooks yet.</p>`;
  return setRow("How confident are you in each notebook?", "Lower confidence means more and earlier sessions for that course.",
    rows + `<p class="muted small" style="margin-top:8px">1 Lost · 2 Shaky · 3 Okay · 4 Good · 5 Confident</p>`,
    "Planner → courses rated 1–2 come first and get an extra session before deadlines.");
}
function studyTab() {
  const s = state.prefs.study;
  const freeHours = s.availability.reduce((n, d) => n + d.length, 0) * BLOCK_HOURS;
  const usable = s.availability.reduce((n, d) => n + Math.min(d.length * BLOCK_HOURS * 60, s.max_minutes_per_day), 0) / 60;
  const grid = `<div class="avail" role="group" aria-label="Weekly free time">
      <span></span>${DAYS.map(d => `<span class="avail-day">${d}</span>`).join("")}
      ${BLOCKS.map(([b, label, hrs]) => `<span class="avail-blk">${label}<small class="muted">${hrs}</small></span>` + DAYS.map((d, i) => {
        const on = s.availability[i].includes(b);
        return `<button type="button" class="slot ${on ? "on" : ""}" data-k="slot:${i}:${b}" data-slot="${i}:${b}" aria-pressed="${on}" aria-label="${DAY_NAMES[i]} ${label.toLowerCase()}"></button>`;
      }).join("")).join("")}</div>
    <p class="muted small" style="margin-top:8px"><b class="num">${freeHours} h</b> free per week · the planner uses at most <b class="num">${fmtHours(usable)}</b> because of your daily limit.</p>`;
  return confidenceRow()
    + setRow("When are you free to study?", "Tap the times you can usually study. Sessions only go inside these slots.", grid, "Planner → fills these slots, earliest deadline first.")
    + setRow("Session length and daily limit", "Shorter sessions are easier to start; the daily limit stops a day from overloading.",
      `<div class="field"><span>Session length</span>${seg("session_minutes", [[25, "25 min"], [45, "45 min"], [60, "60 min"], [90, "90 min"]], s.session_minutes)}</div>
       <label class="field"><span>Most study time per day</span><select data-k="max_minutes_per_day" data-num="study.max_minutes_per_day">${[60, 90, 120, 180, 240, 360].map(m =>
         `<option value="${m}" ${m === s.max_minutes_per_day ? "selected" : ""}>${fmtHours(m / 60)}</option>`).join("")}</select></label>`)
    + setRow("Spaced review", "Plans cover the next 7 days.",
      `<div class="switch-row">${toggle("spaced_review", s.spaced_review, "Spaced review")}
         <div><b>Add review sessions</b><p class="muted small">After you study something, add short review sessions 1 and 3 days later. Spacing practice out is one of the best-proven study techniques.</p></div></div>`,
      "Planner → adds review sessions to the 7-day draft.")
    + setRow("Reminders", "How early deadlines show up on Home.",
      `<label class="field"><span>Warn me about deadlines</span><select data-k="reminder_days" data-num="study.reminder_days">${[1, 2, 3, 5, 7].map(n =>
         `<option value="${n}" ${n === s.reminder_days ? "selected" : ""}>${plural(n, "day")} ahead</option>`).join("")}</select></label>`)
    + setRow("Answer style", "How chats answer by default. You can still switch in any chat.",
      `${seg("default_mode", [["answer", "Answer"], ["tutor", "Tutor"]], s.default_mode)}
       <p class="muted small" style="margin-top:8px">${s.default_mode === "tutor" ? "Tutor guides you with questions step by step." : "Answer replies directly, with citations from your files."}</p>`);
}

/* ---------- Data ---------- */
function dataTab() {
  return setRow("What is stored", "So you know exactly what the assistant keeps about you.",
      `<ul class="data-list">
        <li><b>Profile and study preferences</b><span class="muted">your name, free time, limits and confidence ratings</span></li>
        <li><b>Notebooks and files</b><span class="muted">used to answer questions and plan your week</span></li>
        <li><b>Chats, notes, roadmap and calendar</b><span class="muted">including plans you approved</span></li>
        <li><b>Feedback</b><span class="muted">your thumbs up/down, used to measure which answers help</span></li>
        <li><b>On this device only</b><span class="muted">sidebar state, recent notebooks, included notebooks in Plan</span></li></ul>`)
    + setRow("Download your data", "A copy of everything above in one JSON file.",
      `<button type="button" class="btn" data-export>${ico("arrow-up")}Download my data (.json)</button>`)
    + setRow("Clear this device", "Removes settings saved in this browser. Your account data is not touched.",
      `<button type="button" class="btn" data-clear-device>${ico("trash")}Clear settings on this device</button>`);
}

/* ---------- Admin (chỉ admin) ----------
   [BACKEND] GET/PUT /api/admin/settings, PUT /api/admin/secrets/:name. Khóa KHÔNG BAO GIỜ được gửi về trình duyệt:
   server chỉ trả "••••" + 4 ký tự cuối. Ô nhập khóa là password, xóa ngay sau khi lưu. Đổi model có hiệu lực ở lượt chat kế tiếp. */
function adminTab() {
  const a = state.admin || { settings: {}, secrets: [] };
  const providers = a.settings.llm_providers || {}, routes = a.settings.llm_routes || {};
  const names = Object.keys(providers);
  const opt = (v, cur, label = v) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(label)}</option>`;
  const SOURCE = { db: "database settings", env: ".env fallback (no routes saved yet)", none: "nothing – chat is off" };
  const routeRows = ADMIN_ROLES.map(([role, label]) => {
    const r = routes[role] || {};
    return `<tr data-route="${role}"><th scope="row">${esc(label)}</th>
      <td><select data-route-provider aria-label="${esc(label)} provider">${opt("", r.provider || "", "— not set —")}${names.map(n => opt(n, r.provider)).join("")}</select></td>
      <td><input data-route-model value="${esc(r.model || "")}" maxlength="120" aria-label="${esc(label)} model id" placeholder="model id"></td>
      <td><select data-route-fallback aria-label="${esc(label)} fallback">${opt("", r.fallback || "", "none")}${ADMIN_ROLES.filter(([x]) => x !== role).map(([x]) => opt(x, r.fallback)).join("")}</select></td></tr>`;
  }).join("");
  const secretRows = names.map(n => {
    const name = providers[n].secret_name, s = a.secrets.find(x => x.name === name);
    return `<li class="box-row"><span><b>${esc(n)}</b> <small class="muted">${esc(providers[n].base_url)}</small><br><small class="muted">${esc(name)} · ${s ? esc(s.masked) : "not set"}</small></span>
      <span class="inline-form"><input type="password" data-secret-input="${esc(name)}" autocomplete="off" maxlength="500" placeholder="New key" aria-label="New key for ${esc(n)}">
        <button type="button" class="btn small" data-save-secret="${esc(name)}">Replace</button></span></li>`;
  }).join("");
  return setRow("Model routing", `The server is using <b>${esc(SOURCE[a.source] || a.source)}</b>. Changes apply to the next chat (within 60 seconds), no restart.`,
      `<div class="table-scroll"><table class="admin-table"><thead><tr><th>Role</th><th>Provider</th><th>Model</th><th>Fallback</th></tr></thead><tbody>${routeRows}</tbody></table></div>
       <button type="button" class="btn primary" data-save-routes>Save routing</button>`)
    + setRow("Provider keys", "Stored in Supabase Vault. Keys are write-only: you only ever see the last 4 characters.",
      names.length ? `<ul class="data-list">${secretRows}</ul>` : `<p class="muted">No providers yet – run db/migrate_env_to_vault.js.</p>`)
    + setRow("Default AI quota", "Token limit for accounts created from now on. Existing users keep theirs.",
      `<label class="field"><span>Tokens per user</span><input type="number" data-quota-default min="1000" max="10000000" step="1000" value="${esc(a.settings.quota_defaults?.token_limit ?? 200000)}"></label>
       <div class="actions"><button type="button" class="btn" data-save-quota>Save quota</button></div>`);
}

/* ---------- lưu ----------
   Sửa một bản sao -> PUT /api/me/preferences -> chỉ khi server nhận thì mới cập nhật state (R7: server kiểm tra lại). */
const updatePrefs = safe(async (mutate) => {
  const next = JSON.parse(JSON.stringify(state.prefs)); mutate(next);
  stamp("Saving…");
  try { await API.savePrefs(next); } catch (e) { stamp(""); renderSettings(); throw e; }
  state.prefs = next; stamp("Saved"); renderUserRow();
  if (next.study.default_mode !== state.mode) setMode(next.study.default_mode);
  renderSettings();
});
function stamp(text) { const s = $("#saveStamp"); if (!s) return; s.textContent = text; clearTimeout(stamp._t); if (text === "Saved") stamp._t = setTimeout(() => (s.textContent = ""), 2000); }
const setPath = (obj, path, v) => { const k = path.split("."); k.slice(0, -1).reduce((o, x) => o[x], obj)[k.at(-1)] = v; };

const settingsBody = $("#settingsBody");
settingsBody.addEventListener("click", safe(async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.slot) {
    const [i, blk] = d.slot.split(":");
    return updatePrefs(p => { const day = p.study.availability[+i]; p.study.availability[+i] = day.includes(blk) ? day.filter(x => x !== blk) : BLOCKS.map(x => x[0]).filter(x => x === blk || day.includes(x)); });
  }
  if (d.conf) return updatePrefs(p => (p.confidence[d.conf] = +d.val));
  if (d.set) { const v = d.val === "true" ? true : d.val === "false" ? false : isNaN(+d.val) ? d.val : +d.val; return updatePrefs(p => (p.study[d.set] = v)); }
  if (d.face) { state.avatar = await API.saveAvatar({ face: d.face, head: null, top: null }); renderUserRow(); renderSettings(); return stamp("Saved"); }
  if ("logout" in d) return logout();
  if ("shareRules" in d) return shareDialog("agent_rules");
  if ("shareLayout" in d) { if (!homeLayout.length) await API.getLayout().then(l => l?.main && (homeLayout = l.main)).catch(() => {}); return shareDialog("dashboard_layouts"); }
  if ("export" in d) {
    const data = await API.exportData();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: `study-companion-data-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return toast("Your data was downloaded");
  }
  if ("clearDevice" in d) {
    if (!(await ask("Clear this device?", "Removes sidebar, recent notebooks and other settings saved in this browser.", "Clear"))) return;
    Object.keys(localStorage).filter(k => k.startsWith("sc.")).forEach(k => localStorage.removeItem(k));
    return toast("Settings on this device were cleared");
  }
  // Admin
  if ("saveRoutes" in d) {
    const llm_routes = {};
    $$("[data-route]", settingsBody).forEach(row => {
      const provider = $("[data-route-provider]", row).value, model = $("[data-route-model]", row).value.trim();
      if (provider && model) llm_routes[row.dataset.route] = { provider, model, fallback: $("[data-route-fallback]", row).value || null };
    });
    await API.saveAdminSettings({ llm_routes });
  } else if (d.saveSecret) {
    const input = $(`[data-secret-input="${CSS.escape(d.saveSecret)}"]`, settingsBody);
    const value = input.value.trim(); input.value = "";
    if (!value) return toast("Paste the new key first");
    await API.setAdminSecret(d.saveSecret, value);
  } else if ("saveQuota" in d) {
    await API.saveAdminSettings({ quota_defaults: { token_limit: Math.round(+$("[data-quota-default]", settingsBody).value) } });
  } else return;
  state.admin = await API.adminSettings(); renderSettings(); stamp("Saved");
}));
// ô chữ / ô chọn: lưu khi rời ô hoặc đổi lựa chọn
settingsBody.addEventListener("change", safe(async (e) => {
  const t = e.target, d = t.dataset;
  if (d.text) return updatePrefs(p => setPath(p, d.text, t.value.trim()));
  if (d.num) return updatePrefs(p => setPath(p, d.num, +t.value));
  if ("rulesNb" in d) { rulesNb = t.value; state.nbInstructions = (await API.getInstructions(rulesNb)).text || ""; return renderSettings(); }
  if ("nbIns" in d) { stamp("Saving…"); await API.saveInstructions(rulesNb, t.value.trim()); state.nbInstructions = t.value.trim(); stamp("Saved"); }
}));
