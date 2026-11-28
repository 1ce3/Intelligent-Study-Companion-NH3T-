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
// Giờ rảnh = khoảng giờ "HH:MM-HH:MM", tối đa 4 / ngày (khớp planner/study_prefs.js; server đổi khối cũ sang khoảng giờ)
const MAX_RANGES = 4;
const rangeMin = (r) => { const [a, b] = String(r).split("-"); const m = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5); return { start: m(a), end: m(b) }; };
const dayFreeMin = (day) => day.reduce((n, r) => { const { start, end } = rangeMin(r); return n + Math.max(0, end - start); }, 0);
const fmtDur = (m) => `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ""}`;
const CONFIDENCE_LABELS = ["", "Lost", "Shaky", "Okay", "Good", "Confident"];
let settingsTab = "account", rulesNb = null;

async function loadPrefs() { state.prefs = await API.getPrefs(); applyTheme(state.prefs.profile?.theme); return state.prefs; }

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

/* ---------- Account ---------- */
function accountTab() {
  const p = state.prefs.profile, years = ["1st year", "2nd year", "3rd year", "4th year", "Graduate"];
  const name = p.display_name || state.account.display_name || "S", face = state.avatar?.face || "sky";
  return setRow("About you", "How the assistant addresses you and what you study.",
      `<label class="field"><span>Display name</span><input data-k="display_name" data-text="profile.display_name" value="${esc(p.display_name)}" maxlength="40" autocomplete="nickname"></label>
       <div class="two"><label class="field"><span>Program</span><input data-k="program" data-text="profile.program" value="${esc(p.program)}" maxlength="60" placeholder="e.g. Computer Science"></label>
         <label class="field"><span>Year</span><select data-k="year" data-text="profile.year">${years.map(y => `<option ${y === p.year ? "selected" : ""}>${y}</option>`).join("")}</select></label></div>`)
    + setRow("Appearance", "System follows your device's light or dark setting.",
      `<div class="seg" role="radiogroup" aria-label="Theme">${[["system", "System"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) =>
        `<button type="button" role="radio" data-k="theme:${v}" data-theme-pick="${v}" class="${(p.theme || "system") === v ? "on" : ""}" aria-checked="${(p.theme || "system") === v}">${l}</button>`).join("")}</div>`)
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
  const freeMin = s.availability.reduce((n, d) => n + dayFreeMin(d), 0);
  const usable = s.availability.reduce((n, d) => n + Math.min(dayFreeMin(d), s.max_minutes_per_day), 0);
  // mỗi ngày: các khoảng giờ (2 ô chọn giờ, bước 15 phút) + xóa + thêm
  const grid = `<div class="avail-list" role="group" aria-label="Weekly free time">${DAYS.map((d, i) => `<div class="avail-row">
      <b class="avail-day">${d}</b>
      <div class="avail-ranges">${s.availability[i].map((r, k) => { const [a, b] = r.split("-");
        return `<span class="avail-range"><input type="time" step="900" value="${a}" data-range="${i}:${k}:0" aria-label="${DAY_NAMES[i]} from">–<input type="time" step="900" value="${b}" data-range="${i}:${k}:1" aria-label="${DAY_NAMES[i]} until">
          <button type="button" class="icon-btn" data-range-del="${i}:${k}" aria-label="Remove ${DAY_NAMES[i]} ${r}" title="Remove">${ico("x")}</button></span>`; }).join("")
        || `<span class="muted small">Not free</span>`}
        ${s.availability[i].length < MAX_RANGES ? `<button type="button" class="btn small ghost" data-range-add="${i}">${ico("plus")}Add time</button>` : ""}
        ${i === 0 && s.availability[0].length ? `<button type="button" class="btn small ghost" data-range-copy>Copy to Tue–Fri</button>` : ""}</div></div>`).join("")}</div>
    <p class="muted small" style="margin-top:8px"><b class="num">${fmtDur(freeMin)}</b> free per week · the planner uses at most <b class="num">${fmtDur(usable)}</b> because of your daily limit, and leaves about 20% of it open.</p>`;
  return confidenceRow()
    + setRow("When are you free to study?", "Add the hours you can usually study. Sessions only go inside these times, and the Plan calendar shows them.", grid, "Planner → fills these times, nearest deadline first.")
    + setRow("Session length and daily limit", "Shorter sessions are easier to start; the daily limit stops a day from overloading.",
      `<div class="field"><span>Session length</span>${seg("session_minutes", [[45, "45 min"], [90, "90 min (45 + break + 45)"]], s.session_minutes)}</div>
       <label class="field"><span>Most study time per day</span><select data-k="max_minutes_per_day" data-num="study.max_minutes_per_day">${Array.from({ length: 7 }, (_, k) => 90 + k * 45).map(m =>
         `<option value="${m}" ${m === s.max_minutes_per_day ? "selected" : ""}>${fmtDur(m)} (${m / 45} × 45 min)</option>`).join("")}</select></label>`)
    + setRow("Spaced review", "Plans cover the next 7 days.",
      `<div class="switch-row">${toggle("spaced_review", s.spaced_review, "Spaced review")}
         <div><b>Add review sessions</b><p class="muted small">One 45-minute Review block on the days a lesson should come back (1 and 3 days after you study it), plus any flashcards due. Spacing practice out is one of the best-proven study techniques.</p></div></div>`,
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
  if (d.themePick) { applyTheme(d.themePick); return updatePrefs(p => (p.profile.theme = d.themePick)); }
  if (d.rangeDel) { const [i, k] = d.rangeDel.split(":").map(Number); return updatePrefs(p => p.study.availability[i].splice(k, 1)); }
  if (d.rangeAdd) {   // thêm khoảng 1 giờ sau khoảng cuối (mặc định 19:00–21:00)
    const i = +d.rangeAdd, day = state.prefs.study.availability[i], last = day.length ? rangeMin(day.at(-1)).end : 18 * 60;
    const start = Math.min(last + 60, 22 * 60), hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return updatePrefs(p => p.study.availability[i].push(`${hm(start)}-${hm(Math.min(start + 120, 24 * 60 - 15))}`));
  }
  if ("rangeCopy" in d) return updatePrefs(p => { for (let i = 1; i <= 4; i++) p.study.availability[i] = [...p.study.availability[0]]; });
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
  if (d.range) {   // sửa giờ bắt đầu / kết thúc của một khoảng
    const [i, k, side] = d.range.split(":").map(Number), [a, b] = state.prefs.study.availability[i][k].split("-");
    const next = side === 0 ? [t.value, b] : [a, t.value];
    if (!t.value || next[0] >= next[1]) { toast("The end time must be after the start time"); return renderSettings(); }
    return updatePrefs(p => (p.study.availability[i][k] = next.join("-")));
  }
  if ("rulesNb" in d) { rulesNb = t.value; state.nbInstructions = (await API.getInstructions(rulesNb)).text || ""; return renderSettings(); }
  if ("nbIns" in d) { stamp("Saving…"); await API.saveInstructions(rulesNb, t.value.trim()); state.nbInstructions = t.value.trim(); stamp("Saved"); }
}));
