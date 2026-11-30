/**
 * Giờ học & giờ rảnh – một nguồn luật dùng chung cho api_routes.js (lưu / đọc), routes/api_routes.js và planner.
 *
 *   availability[0..6] (Thứ Hai..Chủ nhật) = danh sách khoảng giờ "HH:MM-HH:MM" (tối đa 4/ngày).
 *     Dữ liệu cũ dạng khối "morning" | "afternoon" | "evening" được đổi sang khoảng giờ khi đọc (08–11, 14–17, 19–22).
 *   session_minutes: 45 | 90 (phiên 90 = hai nửa 45 phút, nghỉ 10 phút giữa). Dữ liệu cũ 25 / 60 -> 45.
 *   max_minutes_per_day: 90..360, bước 45. Dữ liệu cũ làm tròn tới bội số 45 gần nhất.
 */
export const BLOCK_RANGES = Object.freeze({ morning: '08:00-11:00', afternoon: '14:00-17:00', evening: '19:00-22:00' });
export const SESSION_CHOICES = Object.freeze([45, 90]);
export const DAILY_MIN = 90, DAILY_MAX = 360, DAILY_STEP = 45;
export const MAX_RANGES_PER_DAY = 4;
const RANGE_RE = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-4]):([0-5]\d)$/;

const toMin = (h, m) => Number(h) * 60 + Number(m);
const fmt = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** "19:00-22:00" | "evening" → {start, end} (phút) | null */
export function parseRange(entry) {
  const s = BLOCK_RANGES[entry] || String(entry || '');
  const m = s.match(RANGE_RE);
  if (!m) return null;
  const start = toMin(m[1], m[2]), end = toMin(m[3], m[4]);
  return end > start && end <= 1440 ? { start, end } : null;
}

/** Một ngày → khoảng giờ đã sắp xếp + gộp chồng lấn: [{start, end}] */
export function dayWindows(entries = []) {
  const ws = (Array.isArray(entries) ? entries : []).map(parseRange).filter(Boolean).sort((a, b) => a.start - b.start);
  const out = [];
  for (const w of ws) {
    const last = out.at(-1);
    if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
    else out.push({ ...w });
  }
  return out;
}

export const formatDay = (entries) => dayWindows(entries).map((w) => `${fmt(w.start)}-${fmt(w.end)}`);

export function isValidAvailability(av) {
  return Array.isArray(av) && av.length === 7 && av.every((d) => Array.isArray(d) && d.length <= MAX_RANGES_PER_DAY && d.every((e) => parseRange(e)));
}

/** Đưa dữ liệu học (cũ hoặc mới) về dạng chuẩn. Không ném lỗi – giá trị lạ để validate báo. */
export function normalizeStudy(study = {}) {
  const out = { ...study };
  if (Array.isArray(study.availability) && study.availability.length === 7 && study.availability.every(Array.isArray)) {
    out.availability = study.availability.map((d) => (d.every((e) => parseRange(e)) ? formatDay(d) : d));
  }
  const sm = Number(study.session_minutes);
  if ([25, 60].includes(sm)) out.session_minutes = 45;
  const dm = Number(study.max_minutes_per_day);
  if (Number.isFinite(dm) && dm >= 30 && dm <= 480 && dm % DAILY_STEP !== 0) {
    out.max_minutes_per_day = Math.min(DAILY_MAX, Math.max(DAILY_MIN, Math.round(dm / DAILY_STEP) * DAILY_STEP));
  }
  return out;
}

/** Lỗi đầu tiên (chuỗi cho người dùng) | null */
export function studyError(s) {
  if (s.availability !== undefined && !isValidAvailability(s.availability)) return 'Free time must be up to 4 time ranges per day, like 19:00-22:00';
  if (s.session_minutes !== undefined && !SESSION_CHOICES.includes(Number(s.session_minutes))) return 'Session length must be 45 or 90 minutes';
  if (s.max_minutes_per_day !== undefined) {
    const m = Number(s.max_minutes_per_day);
    if (!Number.isInteger(m) || m < DAILY_MIN || m > DAILY_MAX || m % DAILY_STEP) return 'Daily limit must be 90–360 minutes, in 45-minute steps';
  }
  return null;
}
