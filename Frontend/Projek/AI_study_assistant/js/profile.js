/* =====================================================================
 * js/profile.js – chế độ PROFILE & SETTINGS (#/profile[/<tab>])
 *   Profile       : tên hiển thị, ngành, năm học • ĐỘ TỰ TIN từng môn (mô hình người học đơn giản)
 *   Study plan    : THỜI GIAN RẢNH theo tuần • giới hạn/ngày • độ dài buổi • độ dài kế hoạch • ôn ngắt quãng
 *                   • nhắc deadline trước N ngày • chế độ trả lời mặc định (Answer/Tutor)
 *   Appearance    : chủ đề (System/Light/Dark) • phông chữ • cỡ chữ • giảm chuyển động  (theo thiết bị – js/appearance.js)
 *   Data & privacy: dữ liệu nào được lưu • tải toàn bộ dữ liệu (JSON) • xóa dữ liệu trên thiết bị này
 *   Rewards       : điểm • hạn mức hộp ngày/tuần • mở hộp • kho đồ cho avatar (gamification giai đoạn 1, xem js/rewards.js)
 *
 * Vì sao trang này quan trọng với đề tài: "available time" và "learner modeling" là ĐẦU VÀO của bộ xếp lịch.
 * Mỗi tùy chọn đều ghi rõ nó ảnh hưởng gì ("Used for …") và hiện kết quả ngay bên cạnh (vd tổng giờ rảnh/tuần).
 * Một kiểu lưu cho cả trang: mỗi điều khiển TỰ LƯU khi đổi và hiện dấu "Saved" – không có nút Save.
 * [BACKEND] GET/PUT /api/me/preferences, GET /api/me/export (xem shared/api.js). Appearance không gửi lên server.
 * ===================================================================== */

const PROFILE_TABS = { profile: "Profile", study: "Study plan", appearance: "Appearance", data: "Data & privacy", rewards: "Avatar & rewards" };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
// Khớp với hợp đồng /api/me/preferences: mỗi khung dài 3 giờ, bắt đầu lúc 08:00 / 14:00 / 19:00
const BLOCKS = [["morning", "Morning", "08–11"], ["afternoon", "Afternoon", "14–17"], ["evening", "Evening", "19–22"]];
const BLOCK_HOURS = 3;
const CONFIDENCE_LABELS = ["", "Lost", "Shaky", "Okay", "Good", "Confident"];
let profileTab = "profile";

async function loadPrefs() {
  state.prefs = await API.getPrefs();
  return state.prefs;
}

async function loadProfile(tab) {
  profileTab = tab in PROFILE_TABS ? tab : "profile";
  setTitle("Profile & settings");
  $("#pageActions").innerHTML = `<span class="save-stamp" id="saveStamp" aria-live="polite"></span>`;
  if (!state.prefs) await loadPrefs();
  if (!state.events.length) state.events = await API.listEvents();   // để xem trước "Up next" ở tab Study plan
  if (profileTab === "appearance") Object.keys(FONT_FILES).forEach(f => applyFontFile(f));   // để xem trước được mọi phông
  if (profileTab === "rewards") { state.rewards = await API.rewards(); lastOpened = null; }
  renderProfile();
}
loaders.profile = loadProfile;

/* tải một tệp phông (chỉ để xem trước trên tab Appearance) */
function applyFontFile(f) {
  if (document.querySelector(`link[data-font-file="${f}"]`)) return;
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = FONT_FILES[f]; l.dataset.fontFile = f;
  document.head.appendChild(l);
}

$("#profileTabs").addEventListener("click", (e) => {
  const t = e.target.closest("[data-profile-tab]"); if (!t) return;
  e.preventDefault();
  history.replaceState(null, "", `#/profile/${t.dataset.profileTab}`);
  loadProfile(t.dataset.profileTab);
});

/* ---------- vẽ trang ----------
   Vẽ lại cả tab sau mỗi thay đổi (đơn giản, dễ đọc), rồi đặt lại focus vào đúng điều khiển (data-k) để dùng bàn phím không bị mất chỗ. */
function renderProfile() {
  const focusKey = document.activeElement?.dataset?.k;
  $$("[data-profile-tab]").forEach(t => { const on = t.dataset.profileTab === profileTab; t.classList.toggle("active", on); t.setAttribute("aria-selected", on); });
  const body = $("#profileBody");
  body.innerHTML = { profile: profileTabHTML, study: studyTabHTML, appearance: appearanceTabHTML, data: dataTabHTML, rewards: rewardsTabHTML }[profileTab]();
  if (focusKey) $(`[data-k="${focusKey}"]`, body)?.focus();
}

// một hàng cài đặt: cột nhãn (tiêu đề + mô tả + "Used for") bên trái, panel điều khiển bên phải
const setRow = (title, desc, panel, usedFor = "") => `
  <section class="set-row">
    <div class="set-label"><h2>${title}</h2><p class="muted">${desc}</p>${usedFor ? `<p class="used-for">${ico("link")}${usedFor}</p>` : ""}</div>
    <div class="set-panel">${panel}</div>
  </section>`;
const seg = (key, options, value) => `<div class="seg seg-wide" role="radiogroup">${options.map(([v, label]) =>
  `<button type="button" role="radio" data-k="${key}:${v}" data-set="${key}" data-val="${esc(v)}" class="${String(value) === String(v) ? "on" : ""}" aria-checked="${String(value) === String(v)}">${label}</button>`).join("")}</div>`;
const toggle = (key, on, label) => `<button type="button" class="switch" role="switch" data-k="${key}" data-set="${key}" data-val="${!on}" aria-checked="${on}" aria-label="${esc(label)}"><i></i></button>`;

/* ---------- tab Profile ---------- */
function profileTabHTML() {
  const p = state.prefs.profile, name = p.display_name || "there";
  const years = ["1st year", "2nd year", "3rd year", "4th year", "Graduate"];
  const courses = state.courses.map(c => {
    const v = state.prefs.confidence[c.name] ?? 3;
    return `<div class="conf-row">
        <span class="conf-name"><span class="course-dot" style="--h:${courseHue(c.name)}" aria-hidden="true">${esc(c.name[0])}</span>${esc(c.name)}</span>
        <div class="conf-scale" role="radiogroup" aria-label="Confidence in ${esc(c.name)}">${[1, 2, 3, 4, 5].map(n =>
          `<button type="button" role="radio" data-k="conf:${esc(c.name)}:${n}" data-conf="${esc(c.name)}" data-val="${n}" class="${n <= v ? "fill" : ""} ${n === v ? "on" : ""}" aria-checked="${n === v}" title="${n} – ${CONFIDENCE_LABELS[n]}"><span class="sr">${n}</span></button>`).join("")}</div>
        <span class="conf-word num">${CONFIDENCE_LABELS[v]}</span>
      </div>`;
  }).join("") || `<p class="empty-note">No courses yet. Add one with the ＋ next to Notebooks in the sidebar.</p>`;
  return setRow("About you", "How the assistant addresses you and what you study.",
      `<label class="field"><span>Display name</span><input data-k="display_name" data-text="profile.display_name" value="${esc(p.display_name)}" maxlength="40" autocomplete="nickname"></label>
       <div class="two-col">
         <label class="field"><span>Program</span><input data-k="program" data-text="profile.program" value="${esc(p.program)}" maxlength="60" placeholder="e.g. Computer Science"></label>
         <label class="field"><span>Year</span><select data-k="year" data-text="profile.year">${years.map(y => `<option ${y === p.year ? "selected" : ""}>${y}</option>`).join("")}</select></label>
       </div>
       <div class="preview-line">${ico("home")}<span>Home will greet you with “<b>${esc(greeting())}, ${esc(name)}.</b>”</span></div>`)
    + setRow("How confident are you in each course?",
      "Be honest – this is only used to share out your study time. Lower confidence means more and earlier sessions for that course.",
      `<div class="conf-list">${courses}</div>
       <p class="muted small conf-legend">1 Lost · 2 Shaky · 3 Okay · 4 Good · 5 Confident</p>`,
      "Learner model → the planner ranks courses rated 1–2 first and gives their deadlines an extra session.");
}

/* ---------- tab Study plan ---------- */
function studyTabHTML() {
  const s = state.prefs.study;
  const freeBlocks = s.availability.reduce((n, d) => n + d.length, 0);
  const freeHours = freeBlocks * BLOCK_HOURS;
  // giờ kế hoạch có thể dùng mỗi tuần = tổng theo ngày của min(giờ rảnh ngày đó, giới hạn/ngày)
  const usable = s.availability.reduce((n, d) => n + Math.min(d.length * BLOCK_HOURS * 60, s.max_minutes_per_day), 0) / 60;
  const grid = `<div class="avail" role="group" aria-label="Weekly free time">
      <span></span>${DAYS.map(d => `<span class="avail-day">${d}</span>`).join("")}
      ${BLOCKS.map(([b, label, hrs]) => `<span class="avail-blk">${label}<small class="muted">${hrs}</small></span>` + DAYS.map((d, i) => {
        const on = s.availability[i].includes(b);
        return `<button type="button" class="slot ${on ? "on" : ""}" data-k="slot:${i}:${b}" data-slot="${i}:${b}" aria-pressed="${on}" aria-label="${DAY_NAMES[i]} ${label.toLowerCase()}"></button>`;
      }).join("")).join("")}
    </div>
    <p class="preview-line">${ico("clock")}<span><b class="num">${freeHours} h</b> free per week · the planner will use at most <b class="num">${fmtHours(usable)}</b> because of your daily limit.</span></p>`;
  const soonList = (state.events || []).filter(e => e.kind === "deadline" && e.status !== "done" && e.date >= today() && daysFromToday(e.date) <= s.reminder_days);
  return setRow("When are you free to study?", "Tap the times you can usually study. Sessions are only ever placed inside these slots.",
      grid, "Scheduling → the planner fills these slots, earliest deadline first.")
    + setRow("Session length and daily limit", "Shorter sessions are easier to start; the daily limit stops the plan from overloading a day.",
      `<div class="field"><span>Session length</span>${seg("session_minutes", [[25, "25 min"], [45, "45 min"], [60, "60 min"], [90, "90 min"]], s.session_minutes)}</div>
       <label class="field"><span>Most study time per day</span><select data-k="max_minutes_per_day" data-num="study.max_minutes_per_day">${[60, 90, 120, 180, 240, 360].map(m =>
         `<option value="${m}" ${m === s.max_minutes_per_day ? "selected" : ""}>${fmtHours(m / 60)}</option>`).join("")}</select></label>
       <p class="muted small">25 minutes matches the Pomodoro technique: one focused block, then a short break.</p>`)
    + setRow("Planning", "How far ahead the assistant plans, and whether it adds review sessions.",
      `<div class="field"><span>Plan length</span>${seg("horizon_days", [[7, "1 week"], [14, "2 weeks"]], s.horizon_days)}</div>
       <div class="switch-row">${toggle("spaced_review", s.spaced_review, "Spaced review")}
         <div><b>Spaced review</b><p class="muted small">After you study a source, add short “Recall” sessions 1 and 3 days later. Spreading practice out and testing yourself are the two techniques with the strongest evidence.</p></div></div>`,
      "Scheduling → horizon of the draft plan; adds Recall sessions to it.")
    + setRow("Reminders", "When a deadline starts showing in Up next on Home.",
      `<label class="field"><span>Warn me about deadlines</span><select data-k="reminder_days" data-num="study.reminder_days">${[1, 2, 3, 5, 7].map(n =>
         `<option value="${n}" ${n === s.reminder_days ? "selected" : ""}>${n} day${n > 1 ? "s" : ""} ahead</option>`).join("")}</select></label>
       <p class="preview-line">${ico("alert")}<span>${soonList.length ? `Up next shows now: ${soonList.map(e => `<b>${esc(e.title)}</b>`).join(", ")}` : "Nothing due inside this window right now."}</span></p>`,
      "Ranking → Up next lists overdue items, then deadlines inside this window, soonest first.")
    + setRow("Assistant", "How the chat answers by default. You can still switch in any chat.",
      `<div class="field"><span>Answer style</span>${seg("default_mode", [["answer", "Answer"], ["tutor", "Tutor"]], s.default_mode)}</div>
       <p class="muted small">${s.default_mode === "tutor" ? "Tutor asks guiding questions step by step instead of giving the answer straight away." : "Answer gives a direct answer with citations from your sources."}</p>`);
}
const fmtHours = (h) => (Number.isInteger(h) ? h : h.toFixed(1)) + " h";

/* ---------- tab Appearance (theo thiết bị) ---------- */
function appearanceTabHTML() {
  const a = loadAppearance();
  const themeCard = (v, label, desc) => `<button type="button" class="choice ${a.theme === v ? "on" : ""}" data-k="theme:${v}" data-look="theme" data-val="${v}" aria-pressed="${a.theme === v}">
      ${v === "system"   // System = nửa trái sáng, nửa phải tối
        ? `<span class="theme-split" aria-hidden="true"><span class="theme-mini theme-light"><i></i><i></i><i></i></span><span class="theme-mini theme-dark"><i></i><i></i><i></i></span></span>`
        : `<span class="theme-mini theme-${v}" aria-hidden="true"><i></i><i></i><i></i></span>`}<b>${label}</b><small class="muted">${desc}</small></button>`;
  const fontCard = (v, label, family, desc) => `<button type="button" class="choice ${a.font === v ? "on" : ""}" data-k="font:${v}" data-look="font" data-val="${v}" aria-pressed="${a.font === v}">
      <span class="font-sample" style="font-family:${family}" aria-hidden="true">Aa 1Il</span><b>${label}</b><small class="muted">${desc}</small></button>`;
  return `<p class="device-note">${ico("cpu")}Appearance is saved on this device only, so your phone and laptop can look different.</p>`
    + setRow("Theme", "Light, dark, or follow your device.",
      `<div class="choices">${themeCard("system", "System", "Matches your device")}${themeCard("light", "Light", "Paper and ink")}${themeCard("dark", "Dark", "Easier at night")}</div>`)
    + setRow("Font", "Pick the one that is easiest for you to read for a long time.",
      // tên phông dùng nháy đơn vì nằm trong thuộc tính style="…"
      `<div class="choices">${fontCard("default", "Default", "'Instrument Sans', sans-serif", "Clean and compact")}
        ${fontCard("readable", "Readable", "'Atkinson Hyperlegible', sans-serif", "Clear letter shapes for low vision")}
        ${fontCard("serif", "Serif", "'Source Serif 4', Georgia, serif", "Book-like, for long reading")}</div>`)
    + setRow("Text size", "Changes the size of all text in the app.",
      `${seg("text_size", [["small", "Small"], ["default", "Default"], ["large", "Large"], ["larger", "Larger"]], a.text_size).replace(/data-set=/g, "data-look-seg=")}
       <div class="type-preview"><b>Math Assignment 2 is due in 3 days</b><p>Decomposition means splitting a complex problem into smaller parts that can be solved independently.</p></div>`)
    + setRow("Motion", "Animations are already short. Turn this on to remove them completely.",
      `<div class="switch-row">${toggle("reduce_motion", !!a.reduce_motion, "Reduce motion").replace(/data-set=/g, "data-look-switch=")}
        <div><b>Reduce motion</b><p class="muted small">Your device's “reduce motion” setting is always respected, even with this off.</p></div></div>`)
    + `<div class="set-foot"><button type="button" class="pill-btn" data-look-reset>Reset appearance</button></div>`;
}

/* ---------- tab Data & privacy ---------- */
function dataTabHTML() {
  return setRow("What is stored", "So you know exactly what the assistant keeps about you.",
      `<ul class="data-list">
        <li><b>Profile and study preferences</b><span class="muted">your name, free time, limits and confidence ratings</span></li>
        <li><b>Courses and source files</b><span class="muted">used to answer questions and plan your week</span></li>
        <li><b>Chats, notes and calendar</b><span class="muted">including plans you approved</span></li>
        <li><b>Feedback</b><span class="muted">your thumbs up/down, used to measure which answers help</span></li>
        <li><b>Rewards</b><span class="muted">points, boxes, items you own and your reward quiz scores</span></li>
        <li><b>On this device only</b><span class="muted">appearance, home layout, panel and sidebar state</span></li>
      </ul>`)
    + setRow("Download your data", "A copy of everything above in one JSON file.",
      `<button type="button" class="pill-btn" data-export>${ico("arrow-up")}Download my data (.json)</button>`)
    + setRow("Clear this device", "Removes appearance, home layout and other settings saved in this browser. Your account data is not touched.",
      `<button type="button" class="pill-btn danger-btn" data-clear-device>${ico("trash")}Clear settings on this device</button>`);
}

/* ---------- tab Rewards (+ avatar) ----------
   [FRONTEND] Chỉ hiển thị dữ liệu GET /api/rewards + GET /api/me/avatar.
   Mở hộp = POST /api/rewards/boxes/open (server rút vật phẩm). Mặc đồ = PUT /api/me/avatar (server kiểm tra sở hữu). */
const ITEM_CATEGORIES = [["face", "Face"], ["head", "Head"], ["top", "Top"]];
let lastOpened = null;   // vật phẩm vừa mở, hiện ngay dưới nút "Open a box"
const rarityChip = (r) => `<em class="rarity r-${esc(r)}">${esc(r)}</em>`;
function rewardsTabHTML() {
  const r = state.rewards, a = r.allowance, eq = state.avatar || {};
  // mỗi loại: "Default"/"None" + các món đã có; bấm để mặc
  const picker = ([cat, label]) => {
    const own = r.inventory.filter(i => i.category === cat);
    const opt = (id, name, rarity = "") => {
      const on = (eq[cat] ?? null) === id;
      return `<button type="button" class="wear ${on ? "on" : ""}" data-wear="${cat}" data-val="${esc(id ?? "")}" aria-pressed="${on}">${name}${rarity ? rarityChip(rarity) : ""}</button>`;
    };
    return `<div class="inv-group"><h3>${label} <span class="count">${own.length}</span></h3>
      <div class="inv-items">${opt(null, cat === "face" ? "Default" : "None")}${own.map(i => opt(i.id, esc(i.name), i.rarity)).join("")}</div></div>`;
  };
  const full = r.catalog_left === 0, usedToday = a.day_cap - a.day_left;
  return setRow("Your avatar", "Dress your cat with items from your boxes. It shows next to your name and on notebooks you share with the community.",
      `<div class="avatar-stage"><div class="avatar-big">${avatarSVG(eq, { label: "Your avatar" })}</div>
         <div class="avatar-pick">${ITEM_CATEGORIES.map(picker).join("")}</div></div>
       <p class="muted small">${r.catalog_left ? `${r.catalog_left} more item${r.catalog_left === 1 ? "" : "s"} to find in boxes.` : "You have every item."}</p>`)
    + setRow("How rewards work", "Finish a study session or a deadline, then pass a short quiz on that course. Each pass adds points; harder tasks add more. Fill the bar to get a box – about one box every three tasks.",
      `<p class="reward-total"><b class="num">${r.points_total}</b> points earned</p>
       ${boxMeterHTML(r.box_progress)}
       <div class="meter-row">
         <span>Today</span>
         <span class="meter" role="meter" aria-label="Boxes received today" aria-valuemin="0" aria-valuemax="${a.day_cap}" aria-valuenow="${usedToday}"><i style="width:${usedToday / a.day_cap * 100}%"></i></span>
         <span class="num">${usedToday} / ${a.day_cap}</span>
         <small class="muted">resets ${fmtDate(a.day_resets, { weekday: "short", day: "numeric", month: "short" })}</small></div>
       <p class="muted small">You can get ${a.day_cap} box a day, so rewards can't be farmed with tiny tasks. A full bar waits for tomorrow.</p>`,
      "Practice testing → each quiz is a quick recall check on what you just studied.")
    + setRow("Boxes", "Each box holds one face, hat or top for your avatar. You never get the same item twice.",
      `<div class="box-row"><span><b class="num">${r.boxes_unopened}</b> unopened</span>
         <button type="button" class="send" data-open-box ${!r.boxes_unopened || full ? "disabled" : ""}>${ico("gift")}Open a box</button></div>
       ${lastOpened ? `<div class="success box-reveal">${ico("gift")}<span>You got <b>${esc(lastOpened.name)}</b> ${rarityChip(lastOpened.rarity)} – try it on above.</span></div>` : ""}
       ${full ? `<p class="muted small">You own every item. New items will come in later updates.</p>`
         : !r.boxes_unopened ? `<p class="muted small">No unopened boxes. Finish study sessions in Plan and pass their quizzes to fill the bar.</p>` : ""}`);
}

/* ---------- lưu ----------
   Tùy chọn học: sửa một bản sao -> PUT /api/me/preferences -> chỉ khi server nhận thì mới cập nhật state (R7: server kiểm tra lại).
   Lỗi -> toast + vẽ lại theo dữ liệu cũ. */
const updatePrefs = safe(async (mutate) => {
  const next = JSON.parse(JSON.stringify(state.prefs)); mutate(next);
  stamp("Saving…");
  try { await API.savePrefs(next); }
  catch (e) { stamp(""); renderProfile(); throw e; }
  state.prefs = next; stamp("Saved"); renderUserRow();
  if (next.study.default_mode !== state.mode) setMode(next.study.default_mode);
  renderProfile();
});
function stamp(text) { const s = $("#saveStamp"); if (!s) return; s.textContent = text; clearTimeout(stamp._t); if (text === "Saved") stamp._t = setTimeout(() => (s.textContent = ""), 2000); }
const setPath = (obj, path, v) => { const k = path.split("."); k.slice(0, -1).reduce((o, x) => o[x], obj)[k.at(-1)] = v; };

const profileBody = $("#profileBody");
profileBody.addEventListener("click", safe(async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.slot) {                                          // ô thời gian rảnh
    const [i, blk] = d.slot.split(":");
    return updatePrefs(p => { const day = p.study.availability[+i]; p.study.availability[+i] = day.includes(blk) ? day.filter(x => x !== blk) : BLOCKS.map(x => x[0]).filter(x => x === blk || day.includes(x)); });
  }
  if (d.conf) return updatePrefs(p => (p.confidence[d.conf] = +d.val));
  if (d.wear) {                                         // mặc / cởi đồ: server kiểm tra sở hữu rồi mới đổi
    state.avatar = await API.saveAvatar({ ...(state.avatar || {}), [d.wear]: d.val || null });
    renderUserRow(); return renderProfile();
  }
  if ("openBox" in d) {                                  // mở hộp: server rút vật phẩm, giao diện chỉ hiện kết quả
    b.disabled = true;
    try { lastOpened = (await API.openBox()).item; } finally { state.rewards = await API.rewards(); renderProfile(); }
    return pop($(".box-reveal"));
  }
  if (d.set) {                                           // seg / switch của tùy chọn học
    const v = d.val === "true" ? true : d.val === "false" ? false : isNaN(+d.val) ? d.val : +d.val;
    return updatePrefs(p => (p.study[d.set] = v));
  }
  // Appearance: lưu theo thiết bị, áp dụng ngay
  const look = (patch) => { saveAppearance({ ...loadAppearance(), ...patch }); stamp("Saved"); renderProfile(); };
  if (d.look) return look({ [d.look]: d.val });
  if (d.lookSeg) return look({ text_size: d.val });
  if (d.lookSwitch) return look({ reduce_motion: d.val === "true" });
  if ("lookReset" in d) return look({ ...APPEARANCE_DEFAULT });
  if ("export" in d) {
    const data = await API.exportData();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `study-companion-data-${today()}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    return toast("Your data was downloaded");
  }
  if ("clearDevice" in d) {
    if (!confirm("Clear appearance, home layout and other settings saved in this browser?")) return;
    Object.keys(localStorage).filter(k => k.startsWith("sc.") && k !== "sc.preferences").forEach(k => localStorage.removeItem(k));
    applyAppearance(); toast("Settings on this device were cleared"); renderProfile();
  }
}));
// ô chữ / ô chọn: lưu khi rời ô hoặc đổi lựa chọn
profileBody.addEventListener("change", (e) => {
  const t = e.target, d = t.dataset;
  if (d.text) return updatePrefs(p => setPath(p, d.text, t.value.trim()));
  if (d.num) return updatePrefs(p => setPath(p, d.num, +t.value));
});
