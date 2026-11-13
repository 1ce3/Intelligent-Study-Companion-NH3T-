/* =====================================================================
 * shared/srs.js – LẶP LẠI NGẮT QUÃNG (spaced repetition) cho flashcard: thuật toán SM-2
 * ---------------------------------------------------------------------
 * Thuật toán TẤT ĐỊNH (R2): cùng thẻ + cùng nút bấm + cùng ngày -> luôn cùng kết quả. Không đọc đồng hồ, không DOM,
 * không ngẫu nhiên -> chạy được cả trong trình duyệt lẫn Node, kiểm thử bằng `node --test tests/` (tests/srs.test.js).
 *
 * Trạng thái của MỘT thẻ:  { reps, ease, interval, due, lapses }
 *   reps     – số lần nhớ đúng LIÊN TIẾP (bấm Again thì về 0)
 *   ease     – hệ số dễ (EF), bắt đầu 2.5, không bao giờ dưới 1.3; thẻ khó -> EF nhỏ -> khoảng cách tăng chậm
 *   interval – số ngày đến lần ôn tiếp theo
 *   due      – ngày phải ôn lại, "YYYY-MM-DD" (theo giờ địa phương của người dùng, giống mọi ngày khác trong hợp đồng API)
 *   lapses   – tổng số lần quên (bấm Again) – dữ liệu cho mô hình người học sau này
 *
 * SM-2 (Woźniak, 1987), dạng phổ biến (như mô tả trên Wikipedia), với 3 nút:
 *   Nút -> điểm chất lượng q (0..5):  Again = 2 (sai), Good = 4 (đúng), Easy = 5 (đúng, rất dễ)
 *   1. Khoảng cách mới:
 *        q < 3 (Again)  : reps = 0, interval = 1                               -> ngày mai ôn lại
 *        Good           : reps = 0 -> 1 ngày;  reps = 1 -> 6 ngày;  sau đó -> round(interval × EF)
 *        Easy           : như Good × 1.3 ("thưởng dễ" kiểu Anki), lần đầu tối thiểu 4 ngày
 *                         (SM-2 gốc cho Easy và Good cùng 1 ngày ở lần đầu -> người dùng thấy 2 nút như nhau)
 *   2. Cập nhật EF SAU khi tính khoảng cách (dùng EF cũ để tính):
 *        EF' = EF + 0.1 − (5 − q) × (0.08 + (5 − q) × 0.02),   EF' ≥ 1.3,  làm tròn 2 chữ số
 *        -> Good giữ nguyên EF, Easy +0.10, Again −0.32
 *   3. due = ngày ôn + interval
 * [BACKEND] Server PHẢI dùng đúng các hàm này (hoặc bản dịch 1:1) khi xử lý POST /api/flashcards/:id/review,
 *   để khoảng cách hiển thị trên nút (preview) khớp với kết quả thật.
 * ===================================================================== */
(function (root, factory) {
  const SRS = factory();
  if (typeof module === "object" && module.exports) module.exports = SRS;   // Node (kiểm thử)
  else root.SRS = SRS;                                                      // trình duyệt
})(typeof self !== "undefined" ? self : this, function () {
  const GRADES = ["again", "good", "easy"];
  const QUALITY = { again: 2, good: 4, easy: 5 };
  const START_EASE = 2.5, MIN_EASE = 1.3, EASY_BONUS = 1.3, FIRST_EASY_DAYS = 4;

  // cộng ngày trên chuỗi "YYYY-MM-DD" bằng giờ UTC -> không lệch vì múi giờ hay giờ mùa hè
  function addDays(date, n) {
    const [y, m, d] = date.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
  }
  const round2 = (x) => Math.round(x * 100) / 100;

  /* Thẻ mới: đến hạn ngay hôm tạo */
  function newCard(fields, today) {
    return { ...fields, reps: 0, ease: START_EASE, interval: 0, due: today, lapses: 0 };
  }

  /* Ôn một thẻ -> trả về THẺ MỚI (không sửa thẻ cũ) */
  function review(card, grade, today) {
    if (!(grade in QUALITY)) throw new Error(`Unknown grade "${grade}" – use again, good or easy`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today || "")) throw new Error("today must be a YYYY-MM-DD date");
    const q = QUALITY[grade];
    let { reps = 0, ease = START_EASE, interval = 0, lapses = 0 } = card;
    if (q < 3) { reps = 0; interval = 1; lapses += 1; }
    else {
      const good = reps === 0 ? 1 : reps === 1 ? 6 : Math.round(interval * ease);
      interval = grade === "easy" ? Math.max(reps === 0 ? FIRST_EASY_DAYS : good + 1, Math.round(good * EASY_BONUS)) : good;
      reps += 1;
    }
    ease = Math.max(MIN_EASE, round2(ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    return { ...card, reps, ease, interval, lapses, due: addDays(today, interval), last_review: today };
  }

  /* Khoảng cách sẽ nhận được với từng nút – hiện trên nút trước khi bấm (minh bạch) */
  function preview(card, today) {
    return Object.fromEntries(GRADES.map(g => [g, review(card, g, today).interval]));
  }

  const isDue = (card, today) => card.due <= today;
  // thẻ đến hạn, thẻ quá hạn lâu nhất trước (hòa thì theo id) -> thứ tự ôn ổn định
  const dueQueue = (cards, today) => cards.filter(c => isDue(c, today)).sort((a, b) => a.due.localeCompare(b.due) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));

  return { GRADES, QUALITY, START_EASE, MIN_EASE, newCard, review, preview, isDue, dueQueue, addDays };
});
