/* =====================================================================
 * js/composer.js – Ô CHAT: textarea • chọn model • Answer | Tutor • nút gửi
 * [FRONTEND] createComposer(hostElement, { placeholder, onSubmit }) ; onSubmit({ text }) khi người dùng gửi.
 *   Enter = gửi, Shift+Enter = xuống dòng. Model + chế độ đồng bộ giữa mọi composer và được nhớ (localStorage).
 *   Tệp không đính kèm vào tin nhắn: thêm vào cột Resources của notebook (dùng làm nguồn cho mọi câu trả lời).
 * [BACKEND] Danh sách model: GET /api/models. Chế độ gửi trong body chat (mode).
 * ===================================================================== */
const MODEL_KEY = "sc.model", MODE_KEY = "sc.mode";
const composers = [];

function createComposer(host, { placeholder = "Ask anything…", onSubmit }) {
  host.innerHTML = `
    <form class="composer" novalidate>
      <textarea rows="1" placeholder="${esc(placeholder)}" aria-label="Message"></textarea>
      <div class="composer-row">
        <label class="model-pick" title="AI model">${ico("cpu")}<select data-model aria-label="Model"></select></label>
        <div class="seg" role="radiogroup" aria-label="Answer style">
          <button type="button" role="radio" data-mode="answer" title="Get a direct answer">Answer</button>
          <button type="button" role="radio" data-mode="tutor" title="Be guided step by step with questions">Tutor</button>
        </div>
        <button class="btn primary small send" type="submit">Send ${ico("arrow-up")}</button>
      </div>
    </form>`;
  const form = $("form", host), ta = $("textarea", form);
  const c = { host, form, ta };
  $("[data-model]", form).onchange = (e) => setModel(e.target.value);
  $(".seg", form).onclick = (e) => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); };
  ta.addEventListener("input", () => autoGrow(ta));
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) return;
    if (text.length > 4000) return toast("Message is too long (max 4000 characters)");
    ta.value = ""; autoGrow(ta);
    onSubmit({ text });
  };
  c.setText = (t) => { ta.value = t; autoGrow(ta); ta.focus(); };
  c.focus = () => ta.focus();
  composers.push(c);
  renderModelPickers();
  return c;
}

function autoGrow(ta) { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 220) + "px"; }

async function loadModels() {
  state.models = await API.models();
  const saved = lsGet(MODEL_KEY);
  state.model = state.models.some(m => m.id === saved) ? saved : (state.models.find(m => m.default) || state.models[0])?.id || "auto";
  state.mode = lsGet(MODE_KEY) === "tutor" ? "tutor" : "answer";
  renderModelPickers();
}
function setModel(id) { state.model = id; lsSet(MODEL_KEY, id); renderModelPickers(); }
function setMode(mode) { state.mode = mode; lsSet(MODE_KEY, mode); renderModelPickers(); }
function renderModelPickers() {
  composers.forEach(c => {
    const sel = $("[data-model]", c.form);
    sel.innerHTML = state.models.map(x => `<option value="${esc(x.id)}" ${x.id === state.model ? "selected" : ""}>${esc(x.label)}</option>`).join("")
      || `<option value="auto">Auto</option>`;
    $$("[data-mode]", c.form).forEach(b => { const on = b.dataset.mode === state.mode; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
  });
}
