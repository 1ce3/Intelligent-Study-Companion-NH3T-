/* =====================================================================
 * js/rewards.js – PHẦN THƯỞNG (gamification giai đoạn 1): hộp thoại "Earn boxes"
 *   Tick xong một buổi học / deadline (Plan hoặc Home › Today) -> mời làm quiz ôn tập ngắn về môn đó
 *   -> quiz hiện bằng showQuiz() (js/notebook.js) -> server chấm -> được cộng điểm (đủ điểm thì thành hộp),
 *   hoặc thấy lý do không được.
 *   Lỡ đóng hộp thoại: nút "Claim reward" trên lịch ở Plan. Mở hộp + kho đồ: Profile › Rewards (js/profile.js).
 * [FRONTEND] Trang KHÔNG tự tính điểm, số hộp hay đúng/sai – chỉ hiện những gì server trả về.
 *            rewardEligible() chỉ quyết định CÓ HIỆN lời mời hay không; server vẫn kiểm tra lại mọi điều kiện.
 * [BACKEND]  GET /api/rewards · POST /api/rewards/quiz · POST /api/rewards/quiz/:id/submit (xem shared/api.js).
 *            Lỗi (hết hạn mức, đang chờ làm lại, hết lượt…) hiện NGUYÊN VĂN trường "error" trong hộp thoại.
 * ===================================================================== */

const rewardDialog = $("#rewardDialog");
const rewardBody = $("#rewardBody");
// chỉ buổi học / deadline có môn và đã xong mới có lời mời (activity do người dùng tự tạo -> không bao giờ)
const rewardEligible = (ev) => !!ev && (ev.kind === "study" || ev.kind === "deadline") && !!ev.course && ev.status === "done";
// thanh "Next box: 9 / 15 points" – dùng cả ở hộp thoại và Profile › Rewards
const boxMeterHTML = (p) => `<div class="meter-row box-meter">
    <span>Next box</span>
    <span class="meter" role="meter" aria-label="Points toward next box" aria-valuemin="0" aria-valuemax="${p.needed}" aria-valuenow="${p.points}"><i style="width:${Math.min(100, p.points / p.needed * 100)}%"></i></span>
    <span class="num">${p.points} / ${p.needed}</span></div>`;

/* Mời nhận thưởng. Không đủ điều kiện hoặc đã nhận rồi -> không hiện gì. */
const offerReward = safe(async (ev) => {
  if (!rewardEligible(ev)) return;
  state.rewards = await API.rewards();
  if (state.rewards.claimed_event_ids.includes(ev.id)) return;
  rewardBody.innerHTML = `
    <h3>${ico("gift")}Earn points for “${esc(ev.title)}”</h3>
    <p class="muted">Nice work. Answer a few quick questions on <b>${esc(ev.course)}</b> to show what you studied. Pass and the points go toward your next box of avatar items.</p>
    ${boxMeterHTML(state.rewards.box_progress)}
    <p class="muted small">An attempt counts as soon as you start. You can get ${state.rewards.allowance.day_cap} box a day.</p>
    <div class="two"><button type="button" class="pill-btn" data-reward-close>Not now</button><button type="button" class="send" data-reward-start="${ev.id}">Start the check</button></div>`;
  rewardDialog.showModal();
});

rewardBody.addEventListener("click", safe(async (e) => {
  const b = e.target.closest("button, a"); if (!b) return;
  if ("rewardClose" in b.dataset) return rewardDialog.close();   // thẻ <a> vẫn đi tiếp tới href của nó
  if (b.dataset.rewardStart) {
    b.disabled = true;
    let quiz;
    try { quiz = await API.startRewardQuiz(+b.dataset.rewardStart); }
    catch (err) { b.disabled = false; return showRewardNote(err.message); }   // hết hạn mức / đang chờ / hết lượt
    startRewardQuiz(quiz);
  }
}));

function showRewardNote(msg) {
  $(".reward-note", rewardBody)?.remove();
  rewardBody.insertAdjacentHTML("beforeend", `<div class="warning reward-note">${ico("alert")}<span>${esc(msg)}</span></div>`);
}

/* Hiện quiz trong hộp thoại. points / points_why / số hộp đều do server tính – chỉ hiển thị. */
function startRewardQuiz(q) {
  rewardBody.innerHTML = `
    <h3>${ico("quiz")}Quick check: ${esc(q.course)}</h3>
    <p class="muted small">Worth <b class="num">${q.points} points</b> toward your next box (now ${q.box_progress.points} / ${q.box_progress.needed}) if you score at least ${q.pass_percent}%.
      ${q.attempts_left ? `If you miss, you get ${q.attempts_left} more try.` : "This is your last attempt for this task."}</p>
    <p class="reward-why small">${esc(q.points_why)}</p>
    <div class="studio-result" id="rewardQuiz"></div>
    <div id="rewardResult"></div>`;
  showQuiz(q.questions, $("#rewardQuiz"), async (choices) => {
    let res;
    try { res = await API.submitRewardQuiz(q.quiz_id, choices); }
    catch (err) { showRewardNote(err.message); return null; }
    showRewardResult(res);
    return res.correct;
  });
}

function showRewardResult(r) {
  state.rewards = null;   // đã đổi ở server -> lần sau tải lại
  const won = r.boxes_granted > 0;
  $("#rewardResult").innerHTML = `
    <div class="${r.passed ? "success" : "warning"}">${ico(r.passed ? "gift" : "alert")}<span>
      You scored <b class="num">${r.score} / ${r.total}</b> (${r.percent}%).
      ${won ? `You earned ${r.points_granted} points and <b>filled a box!</b>` : r.passed ? `You earned <b>${r.points_granted} points</b>.` : ""}
      ${r.reason ? esc(r.reason) : ""}</span></div>
    ${r.passed ? boxMeterHTML(r.box_progress) : ""}
    <div class="two"><button type="button" class="pill-btn" data-reward-close>Close</button>
      ${won ? `<a class="send" href="#/profile/rewards" data-reward-close>Open your boxes</a>` : ""}</div>`;
  pop($("#rewardResult > div"));
}

// Đóng hộp thoại -> vẽ lại lịch ở Plan để nút "Claim reward" đúng trạng thái
rewardDialog.addEventListener("close", safe(async () => {
  if (current.view !== "plan") return;
  state.rewards = await API.rewards(); renderCalendar();
}));
