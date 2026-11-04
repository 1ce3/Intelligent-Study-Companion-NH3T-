/* =====================================================================
 * js/rewards.js – NHIỆM VỤ ÔN TẬP HẰNG NGÀY (quest) + bộ "nối ý" dùng chung
 *   Mỗi ngày AI tạo 1 quest từ tiến độ học; người dùng làm (tùy chọn) trong hộp thoại; đạt >= 80% -> +1 hộp.
 *   Lời nhắc ở Home › Up next (js/home.js). Mở hộp + kho đồ: Profile › Profile (js/profile.js).
 *   Chỉ có câu trắc nghiệm + nối ý (chấm tất định) – không có câu tự luận AI chấm, để phần thưởng luôn công bằng.
 * [FRONTEND] Không tự chấm, không tự cộng hộp – chỉ hiện kết quả server trả về. Lỗi hiện NGUYÊN VĂN trường "error".
 * [BACKEND]  GET /api/rewards/quest · POST /api/rewards/quest/start · POST /api/rewards/quest/submit (xem shared/api.js).
 * ===================================================================== */

const rewardDialog = $("#rewardDialog");
const rewardBody = $("#rewardBody");

/* ---------- bộ NỐI Ý (dùng cho quest và Active recall ở Studio) ----------
   Bấm một thuật ngữ rồi bấm nghĩa của nó -> cặp được tô cùng màu. Bấm lại thuật ngữ đã nối để gỡ.
   Toàn bộ là <button> nên dùng được bằng bàn phím (Tab + Enter).
   mountConnections(box, terms, meanings, onChange) -> { pairs() , grade(correctPairs) }
     pairs()[i] = chỉ số meaning đang nối với terms[i] (undefined = chưa nối)
     grade(correct) tô đúng/sai và hiện nghĩa đúng dưới cặp sai. */
const PAIR_HUES = [262, 172, 32, 330, 205, 95];
function mountConnections(box, terms, meanings, onChange = () => {}) {
  const pairs = [];
  let picked = null;
  box.innerHTML = `<div class="connect">
      <div class="connect-col" role="group" aria-label="Terms">${terms.map((t, i) => `<button type="button" class="connect-item" data-term="${i}">${esc(t)}</button>`).join("")}</div>
      <div class="connect-col" role="group" aria-label="Meanings">${meanings.map((m, j) => `<button type="button" class="connect-item" data-meaning="${j}">${esc(m)}</button>`).join("")}</div>
    </div>`;
  const draw = () => {
    $$("[data-term]", box).forEach(b => {
      const i = +b.dataset.term, j = pairs[i];
      b.classList.toggle("picked", picked === i);
      b.style.setProperty("--h", j === undefined ? "" : PAIR_HUES[i % PAIR_HUES.length]);
      b.classList.toggle("paired", j !== undefined);
      b.setAttribute("aria-pressed", picked === i);
      b.setAttribute("aria-label", j === undefined ? terms[i] : `${terms[i]}, matched with ${meanings[j]}`);
    });
    $$("[data-meaning]", box).forEach(b => {
      const i = pairs.indexOf(+b.dataset.meaning);
      b.style.setProperty("--h", i < 0 ? "" : PAIR_HUES[i % PAIR_HUES.length]);
      b.classList.toggle("paired", i >= 0);
    });
    onChange(pairs.filter(x => x !== undefined).length === terms.length);
  };
  box.onclick = (e) => {
    const t = e.target.closest("[data-term]"), m = e.target.closest("[data-meaning]");
    if (box.dataset.graded) return;
    if (t) { const i = +t.dataset.term; if (pairs[i] !== undefined) { delete pairs[i]; picked = i; } else picked = picked === i ? null : i; }
    if (m && picked !== null) {
      const j = +m.dataset.meaning, owner = pairs.indexOf(j);
      if (owner >= 0) delete pairs[owner];   // nghĩa đã nối với thuật ngữ khác -> chuyển sang thuật ngữ đang chọn
      pairs[picked] = j; pop(m); picked = null;
    }
    draw();
  };
  draw();
  return {
    pairs: () => terms.map((_, i) => pairs[i]),
    grade(correct) {
      box.dataset.graded = "1";
      $$("[data-term]", box).forEach(b => {
        const i = +b.dataset.term, ok = pairs[i] === correct[i];
        b.classList.add(ok ? "right" : "wrong"); b.disabled = true;
        if (!ok) b.insertAdjacentHTML("beforeend", `<small>${esc(meanings[correct[i]])}</small>`);
      });
      $$("[data-meaning]", box).forEach(b => (b.disabled = true));
    },
  };
}

/* ---------- quest ---------- */
// Mở hộp thoại giới thiệu quest hôm nay (gọi từ Home › Up next và Profile)
const openQuest = safe(async () => {
  const q = state.quest = await API.quest();
  if (!q) return toast("No review quest today – add a course with sources first");
  if (q.status === "passed") return toast("You already passed today's quest – a new one comes tomorrow");
  if (q.status === "failed") return toast("No tries left today – a new quest comes tomorrow");
  rewardBody.innerHTML = `
    <h3>${ico("gift")}Today's review quest</h3>
    <p>${esc(q.why)}.</p>
    <p class="muted">${q.quiz_questions} multiple-choice questions and ${q.connection_pairs} terms to match, on <b>${esc(q.courses.join(" and "))}</b>. About 3 minutes.
      Score ${q.pass_percent}% to earn a box of avatar items.</p>
    <p class="muted small">Ends at midnight. A try counts as soon as you start · ${q.attempts_left} ${q.attempts_left === 1 ? "try" : "tries"} left today.</p>
    <div class="two"><button type="button" class="pill-btn" data-reward-close>Not now</button><button type="button" class="send" data-quest-start>Start</button></div>`;
  rewardDialog.showModal();
});

rewardBody.addEventListener("click", safe(async (e) => {
  const b = e.target.closest("button, a"); if (!b) return;
  if ("rewardClose" in b.dataset) return rewardDialog.close();   // thẻ <a> vẫn đi tiếp tới href của nó
  if ("questStart" in b.dataset) {
    b.disabled = true;
    let attempt;
    try { attempt = await API.startQuest(); }
    catch (err) { b.disabled = false; return showRewardNote(err.message); }
    showQuestAttempt(attempt);
  }
}));

function showRewardNote(msg) {
  $(".reward-note", rewardBody)?.remove();
  rewardBody.insertAdjacentHTML("beforeend", `<div class="warning reward-note">${ico("alert")}<span>${esc(msg)}</span></div>`);
}

/* Một lượt làm: trắc nghiệm (chọn được lại tới khi nộp) + nối ý; nộp khi đã trả lời hết. */
function showQuestAttempt(a) {
  const choices = [];
  rewardBody.innerHTML = `
    <h3>${ico("recall")}Today's review quest</h3>
    <div class="studio-result">${a.questions.map((q, i) => `<div class="quiz-q" role="group" aria-label="Question ${i + 1}"><b>${i + 1}. ${esc(q.q)}</b>
      ${q.options.map((o, j) => `<button type="button" class="option" data-q="${i}" data-o="${j}" aria-pressed="false">${esc(o)}</button>`).join("")}</div>`).join("")}
      <div class="quiz-q"><b>${a.questions.length + 1}. Match each term to its meaning</b><div id="questConnect"></div></div>
    </div>
    <div class="two" id="questActions"><button type="button" class="send" id="questSubmit" disabled>Submit answers</button></div>
    <div id="rewardResult"></div>`;
  let pairsDone = false;
  const ready = () => ($("#questSubmit").disabled = !(pairsDone && a.questions.every((_, i) => choices[i] !== undefined)));
  const conn = mountConnections($("#questConnect"), a.connections.terms, a.connections.meanings, (done) => { pairsDone = done; ready(); });
  const quiz = $(".studio-result", rewardBody);
  quiz.addEventListener("click", (e) => {
    const o = e.target.closest(".option"); if (!o || o.disabled) return;
    choices[o.dataset.q] = +o.dataset.o;
    $$(`[data-q="${o.dataset.q}"]`, quiz).forEach(x => { const on = x === o; x.classList.toggle("picked", on); x.setAttribute("aria-pressed", on); });
    ready();
  });
  const submit = $("#questSubmit");
  submit.onclick = safe(async () => {
    submit.disabled = true;
    let r;
    try { r = await API.submitQuest(a.attempt_id, choices, conn.pairs()); }
    catch (err) { submit.disabled = false; return showRewardNote(err.message); }
    $$(".option", quiz).forEach(o => { const i = +o.dataset.q, j = +o.dataset.o; o.disabled = true; o.classList.remove("picked");
      if (j === r.correct[i]) o.classList.add("right"); else if (j === choices[i]) o.classList.add("wrong"); });
    conn.grade(r.correct_pairs);
    showQuestResult(r);
  });
}

function showQuestResult(r) {
  state.rewards = null; state.quest = null;   // đã đổi ở server -> lần sau tải lại
  const won = r.boxes_granted > 0;
  $("#questActions").remove();
  $("#rewardResult").innerHTML = `
    <div class="${r.passed ? "success" : "warning"}">${ico(r.passed ? "gift" : "alert")}<span>
      You scored <b class="num">${r.percent}%</b>. ${won ? "<b>You earned a box!</b>" : ""} ${r.reason ? esc(r.reason) : ""}</span></div>
    <div class="two"><button type="button" class="pill-btn" data-reward-close>Close</button>
      ${won ? `<a class="send" href="#/profile/profile" data-reward-close>Open your box</a>`
        : r.attempts_left ? `<button type="button" class="send" data-quest-start>Try again</button>` : ""}</div>`;
  pop($("#rewardResult > div"));
}

// Đóng hộp thoại -> làm mới nơi đang hiện trạng thái quest
rewardDialog.addEventListener("close", () => {
  if (current.view === "home") loadHome();
  if (current.view === "profile") loadProfile("profile");
});
