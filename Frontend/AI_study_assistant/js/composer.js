/* =====================================================================
 * js/composer.js – Ô CHAT DÙNG CHUNG (landing Dashboard + trang AI Assistant)
 *   textarea • nút kẹp giấy đính kèm tệp/ảnh (bấm, kéo-thả, hoặc dán ảnh) • chọn model • nút gửi
 *
 * [FRONTEND] Dùng: createComposer(hostElement, { placeholder, rows, coursePicker, onSubmit })
 *   onSubmit({ text, attachments, notebookId }) được gọi khi người dùng gửi; attachments = [{ file, url? }]
 *   (url = link xem trước cục bộ cho ảnh). notebookId chỉ có khi coursePicker = true ("auto" hoặc id notebook).
 *   Composer tự xóa nội dung sau khi gửi.
 *   - Enter = gửi, Shift+Enter = xuống dòng.
 *   - Nút "Answer | Tutor": Answer = trả lời thẳng; Tutor = AI hỏi gợi mở từng bước (học sâu hơn).
 *     Mặc định Answer vì ép Socratic mọi lúc dễ gây khó chịu; lựa chọn được nhớ (state.mode, localStorage).
 *   - Giới hạn tệp chỉnh ở ATTACH bên dưới. Giao diện chỉnh ở style.css, mục "composer".
 *   - Model + chế độ được đồng bộ giữa mọi composer.
 * [BACKEND] Composer KHÔNG tự upload. notebook.js -> sendMessage() gọi API.uploadAttachment() cho từng tệp
 *   rồi gửi attachment_ids + model + mode trong API.chat(). Danh sách model lấy từ GET /api/models.
 * ===================================================================== */

const ATTACH = {
  MAX_FILES: 5,
  MAX_MB: 10,
  ACCEPT: "image/*,.pdf,.doc,.docx,.ppt,.pptx,.txt,.md",
  OK_EXT: /\.(pdf|docx?|pptx?|txt|md|png|jpe?g|gif|webp|heic)$/i,
};
const MODEL_KEY = "sc.model", MODE_KEY = "sc.mode";
const composers = [];

function createComposer(host, { placeholder = "Ask anything…", rows = 1, coursePicker = false, onSubmit }) {
  host.innerHTML = `
    <form class="composer" novalidate>
      <div class="att-list" hidden></div>
      <textarea rows="${rows}" placeholder="${esc(placeholder)}" aria-label="Message"></textarea>
      <div class="composer-row">
        <button type="button" class="icon-btn" data-attach title="Attach files or images (max ${ATTACH.MAX_FILES}, ${ATTACH.MAX_MB}MB each)" aria-label="Attach files">${ico("clip")}</button>
        ${coursePicker ? `<label class="model-pick" title="Which notebook to ask in">${ico("book")}<select data-notebook aria-label="Ask in notebook"></select></label>` : ""}
        <label class="model-pick" title="Choose the AI model">
          ${ico("cpu")}<select data-model aria-label="Model"></select>
        </label>
        <div class="seg" role="radiogroup" aria-label="Answer style">
          <button type="button" role="radio" data-mode="answer" title="Get a direct answer">Answer</button>
          <button type="button" role="radio" data-mode="tutor" title="Be guided step by step with questions">Tutor</button>
        </div>
        <button class="send" type="submit" aria-label="Send">Send ${ico("arrow-up")}</button>
      </div>
      <input type="file" multiple hidden accept="${ATTACH.ACCEPT}">
      <div class="drop-hint">Drop files to attach</div>
    </form>`;

  const form = $("form", host), ta = $("textarea", form), fileInput = $("input[type=file]", form), list = $(".att-list", form);
  const c = { host, form, ta, items: [] };

  /* --- đính kèm --- */
  c.add = (files) => {
    for (const file of files) {
      if (c.items.length >= ATTACH.MAX_FILES) { toast(`You can attach up to ${ATTACH.MAX_FILES} files`); break; }
      if (!file.type.startsWith("image/") && !ATTACH.OK_EXT.test(file.name)) { toast(`${file.name}: this file type isn't supported`); continue; }
      if (file.size > ATTACH.MAX_MB * 1024 * 1024) { toast(`${file.name} is larger than ${ATTACH.MAX_MB}MB`); continue; }
      c.items.push({ file, url: file.type.startsWith("image/") ? URL.createObjectURL(file) : null });
    }
    renderAttachments();
  };
  function renderAttachments() {
    list.hidden = !c.items.length;
    list.innerHTML = c.items.map((it, i) => `
      <span class="att ${it.url ? "img" : ""}" title="${esc(it.file.name)}">
        ${it.url ? `<img src="${it.url}" alt="">` : `<span class="att-ico">${ico("file")}</span>`}
        <span class="att-name">${esc(it.file.name)}</span>
        <button type="button" data-remove="${i}" aria-label="Remove ${esc(it.file.name)}">${ico("x")}</button></span>`).join("");
  }
  list.addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove]"); if (!b) return;
    const [it] = c.items.splice(+b.dataset.remove, 1);
    if (it.url) URL.revokeObjectURL(it.url);
    renderAttachments();
  });
  $("[data-attach]", form).onclick = () => fileInput.click();
  fileInput.onchange = () => { c.add([...fileInput.files]); fileInput.value = ""; };
  // kéo-thả tệp vào ô chat
  form.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); form.classList.add("dragover"); } });
  form.addEventListener("dragleave", (e) => { if (!form.contains(e.relatedTarget)) form.classList.remove("dragover"); });
  form.addEventListener("drop", (e) => { e.preventDefault(); form.classList.remove("dragover"); c.add([...e.dataTransfer.files]); });
  // dán ảnh (Ctrl+V ảnh chụp màn hình)
  ta.addEventListener("paste", (e) => {
    const imgs = [...e.clipboardData.files].filter(f => f.type.startsWith("image/"));
    if (imgs.length) { e.preventDefault(); c.add(imgs); }
  });

  /* --- model, chế độ trả lời, notebook --- */
  $("[data-model]", form).onchange = (e) => setModel(e.target.value);
  $(".seg", form).onclick = (e) => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); };
  c.renderNotebooks = () => {
    const sel = $("[data-notebook]", form); if (!sel) return;
    const keep = sel.value || "auto";
    sel.innerHTML = `<option value="auto">Any notebook</option>` + state.notebooks.map(n => `<option value="${esc(n.id)}">${esc(n.name)}</option>`).join("");
    sel.value = keep;
  };

  /* --- gửi --- */
  ta.addEventListener("input", () => autoGrow(ta));
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text && !c.items.length) return;
    if (text.length > 4000) return toast("Message is too long (max 4000 characters)");
    const attachments = c.items;
    c.items = []; ta.value = ""; autoGrow(ta); renderAttachments();   // không revoke url: bong bóng chat còn dùng để xem trước ảnh
    onSubmit({ text: text || "(see attachments)", attachments, notebookId: $("[data-notebook]", form)?.value });
  };

  c.setText = (t) => { ta.value = t; autoGrow(ta); ta.focus(); };
  c.focus = () => ta.focus();
  composers.push(c);
  renderModelPickers();
  return c;
}

function autoGrow(ta) { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 220) + "px"; }

/* Danh sách model: tải một lần, đồng bộ mọi composer */
async function loadModels() {
  state.models = await API.models();
  const saved = lsGet(MODEL_KEY);
  const valid = (id) => state.models.some(m => m.id === id);
  state.model = valid(saved) ? saved : (state.models.find(m => m.default) || state.models[0])?.id || "auto";
  state.mode = lsGet(MODE_KEY) === "tutor" ? "tutor" : "answer";
  renderModelPickers();
}
function setModel(id) { state.model = id; lsSet(MODEL_KEY, id); renderModelPickers(); }
function setMode(mode) { state.mode = mode; lsSet(MODE_KEY, mode); renderModelPickers(); }
function renderModelPickers() {
  const m = state.models.find(x => x.id === state.model);
  composers.forEach(c => {
    const sel = $("[data-model]", c.form);
    sel.innerHTML = state.models.map(x => `<option value="${esc(x.id)}" ${x.id === state.model ? "selected" : ""}>${esc(x.label)}</option>`).join("")
      || `<option value="auto">Auto</option>`;
    sel.title = m?.description || "";
    $$("[data-mode]", c.form).forEach(b => { const on = b.dataset.mode === state.mode; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
    c.renderNotebooks();
  });
}
