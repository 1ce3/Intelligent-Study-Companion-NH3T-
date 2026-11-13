/* =====================================================================
 * js/avatar.js – AVATAR mèo (gamification)
 *   Phong cách "vinyl mềm": không viền, đầu + tai là MỘT hình chuông liền, đổ bóng bằng gradient, viền sáng ở mép,
 *   bóng tiếp đất dưới chân. Mặt là nét mực sắc để còn đọc được ở cỡ 36px.
 *   Xem toàn bộ biểu cảm/vật phẩm: docs/frontend/avatar-reference.html (vẽ trực tiếp từ tệp này).
 *   Thứ tự lớp: bóng đất → tay, chân → thân → áo (top) → đầu → mặt (face) → đồ đội đầu (head).
 *   avatarSVG(equipped)                 -> cả người (Profile › Rewards)
 *   avatarSVG(equipped, { head: true }) -> chỉ phần đầu (sidebar, thẻ Community)
 * [FRONTEND] Thêm vật phẩm: thêm id vào REWARD_CATALOG (shared/api.js – phía backend) VÀ một hàm vẽ cùng id ở FACES / HEADS / TOPS.
 *            id chưa có hình vẽ -> bỏ qua (không lỗi).
 * [BACKEND]  Chỉ lưu id đang mặc: GET/PUT /api/me/avatar {face, head, top}.
 * Màu ở đây là màu HÌNH MINH HỌA (giống nhau ở chế độ sáng/tối), không phải màu giao diện.
 * Mỗi lần vẽ có hậu tố id riêng (u) cho gradient: nhiều avatar trên một trang, kể cả trong view đang ẩn, vẫn đúng màu.
 * ===================================================================== */

const CAT = { furHi: "#fffefb", fur: "#f6f0e6", furLo: "#e3d7c6", earHi: "#f8d2a6", earLo: "#eaa974", blush: "#f5aeb4", ink: "#262338" };
let catSeq = 0;

// --- hình khối (toạ độ trong viewBox 0 0 120 164) ---
// đầu + tai: một đường liền, rộng dần xuống dưới như cái chuông
const HEAD = "M60 99C40 99 24 96 21 84C18 72 20 56 26 44L28.5 18.5Q29.5 11 35 15L50 30Q60 27 70 30L85 15Q90.5 11 91.5 18.5L94 44C100 56 102 72 99 84C96 96 80 99 60 99Z";
const EARS = "M31 38L32.3 22.5Q33 19.5 35.5 21.5L45.5 30.5Q37 31.5 31 38ZM89 38L87.7 22.5Q87 19.5 84.5 21.5L74.5 30.5Q83 31.5 89 38Z";
// thân: hơi thuôn về phía hông
const TORSO = "M49 103C46.5 115 45.5 127 47.5 134.5Q48.5 139 54 139H66Q71.5 139 72.5 134.5C74.5 127 73.5 115 71 103Q60 99.5 49 103Z";
const ARMS = "M50 108Q42 116 35.5 127M70 108Q78 116 84.5 127";
const LEGS = "M54.5 136V156M65.5 136V156";

// --- mặt (mực sắc) ---
const brows = `<path d="M37 53h11M72 53h11" stroke="${CAT.ink}" stroke-width="2.6" stroke-linecap="round"/>`;
const blush = `<ellipse cx="34" cy="72" rx="7" ry="4.2" fill="${CAT.blush}" opacity=".85"/><ellipse cx="86" cy="72" rx="7" ry="4.2" fill="${CAT.blush}" opacity=".85"/>`;
const dotEye = (x) => `<ellipse cx="${x}" cy="62" rx="3.3" ry="3.9" fill="${CAT.ink}"/><circle cx="${x + 1.1}" cy="60.6" r="1" fill="#fff"/>`;
const shutEye = (x) => `<path d="M${x - 5} 63.5q5-6.5 10 0" fill="none" stroke="${CAT.ink}" stroke-width="2.6" stroke-linecap="round"/>`;
const star = (x) => `<path d="M${x} 55.5l2 4.1 4.5.6-3.3 3.1.8 4.4-4-2.1-4 2.1.8-4.4-3.3-3.1 4.5-.6z" fill="#f2c14e" stroke="${CAT.ink}" stroke-width="1" stroke-linejoin="round"/>`;
const smallMouth = `<path d="M53 74q3.5 4 7 0q3.5 4 7 0" fill="none" stroke="${CAT.ink}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`;
const openMouth = `<path d="M51.5 72q4.25 3.5 8.5 0q4.25 3.5 8.5 0" fill="none" stroke="${CAT.ink}" stroke-width="2.3" stroke-linecap="round"/>
  <path d="M53.5 74.5q6.5 12.5 13 0q-6.5 2.5-13 0z" fill="${CAT.ink}"/><path d="M56.5 81q3.5 2.6 7 0q-3.5-2.6-7 0z" fill="#e8818f"/>`;

const FACES = {
  default:       () => brows + dotEye(43) + dotEye(77) + blush + smallMouth,     // "cute small mouth"
  "face-happy":  () => brows + dotEye(43) + dotEye(77) + blush + openMouth,      // "happy open smile"
  "face-laugh":  () => brows + shutEye(43) + shutEye(77) + blush + openMouth,    // "laughing closed eyes"
  "face-wink":   () => brows + dotEye(43) + shutEye(77) + blush + smallMouth,
  "face-starry": () => brows + star(43) + star(77) + blush + openMouth,
};

// --- đồ đội đầu: mỗi món có mặt sáng + mặt tối để cùng phong cách vinyl ---
const HEADS = {
  "head-beanie": () => `<path d="M22.5 50C22 30 39 18.5 60 18.5S98 30 97.5 50z" fill="#c8664f"/>
    <path d="M30 34C37 25 47 21.5 58 21" fill="none" stroke="#e08a72" stroke-width="3" stroke-linecap="round" opacity=".8"/>
    <rect x="20" y="44" width="80" height="11" rx="5.5" fill="#a9503c"/><path d="M27 49.5h66" stroke="#bf6450" stroke-width="1.6" stroke-dasharray="1.5 3.5" stroke-linecap="round"/>
    <circle cx="60" cy="16" r="6.5" fill="#efe1d2"/><circle cx="58" cy="14" r="2.2" fill="#fff" opacity=".8"/>`,
  "head-headphones": () => `<path d="M22 64C18 30 36 11 60 11S102 30 98 64" fill="none" stroke="#3b3f52" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M31 30C38 19 48 15 58 14.5" fill="none" stroke="#6b7088" stroke-width="2" stroke-linecap="round"/>
    <rect x="11" y="55" width="15" height="25" rx="7.5" fill="#5d7fcf"/><rect x="94" y="55" width="15" height="25" rx="7.5" fill="#5d7fcf"/>
    <path d="M14.5 60v14M97.5 60v14" stroke="#8fa8e6" stroke-width="2.2" stroke-linecap="round"/>`,
  "head-gradcap": () => `<path d="M40 27h40v11q-20 7.5-40 0z" fill="#2b2a3a"/>
    <path d="M60 10l35 12.5L60 35 25 22.5z" fill="#3a3950"/><path d="M60 10l35 12.5L60 25 25 22.5z" fill="#4a4963" opacity=".7"/>
    <path d="M60 22.5l23 3.5v15" fill="none" stroke="#f2c14e" stroke-width="2" stroke-linecap="round"/><circle cx="83" cy="43" r="3" fill="#f2c14e"/>`,
  "head-crown": () => `<path d="M40.5 38l-3.5-22 12 10 11-15 11 15 12-10-3.5 22z" fill="#e8b73a" stroke="#c4911f" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M44 33l-1.6-10.5 6.5 5.5" fill="none" stroke="#f8dc8a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="60" cy="30" r="2.8" fill="#d9534f"/><circle cx="48" cy="32" r="2.1" fill="#4f8fd9"/><circle cx="72" cy="32" r="2.1" fill="#4f8fd9"/>`,
};

// --- áo: phủ thân (TORSO, cắt bằng clipPath của thân) + tay áo phủ nửa trên cánh tay ---
const sleeves = (c) => `<path d="M50 108Q45 113 41 118.5M70 108Q75 113 79 118.5" stroke="${c}" stroke-width="9" stroke-linecap="round"/>`;
const TOPS = {
  "top-hoodie": () => sleeves("#7e95ad") + `<path d="${TORSO}" fill="#7e95ad"/>
    <path d="M51 103.5q9 6 18 0" fill="none" stroke="#6a8199" stroke-width="3" stroke-linecap="round"/>
    <path d="M55.5 106v8M64.5 106v8" stroke="#e9eef3" stroke-width="1.6" stroke-linecap="round"/><rect x="51.5" y="122" width="17" height="8" rx="4" fill="#6a8199"/>`,
  "top-striped": (u) => sleeves("#fbfbfb") + `<path d="${TORSO}" fill="#fbfbfb"/>
    <path d="M40 111h40M40 119h40M40 127h40M40 135h40" stroke="#d65a5a" stroke-width="3.2" clip-path="url(#${u}c)"/>`,
  "top-varsity": () => sleeves("#efe4cf") + `<path d="${TORSO}" fill="#2f5d50"/>
    <path d="M60 103v36" stroke="#efe4cf" stroke-width="1.6" stroke-dasharray="2 4"/><path d="M49 103.5q11 5 22 0" fill="none" stroke="#efe4cf" stroke-width="2.5"/>
    <text x="48.5" y="123" font-size="10.5" font-weight="700" fill="#efe4cf" font-family="Georgia, serif">S</text>`,
  "top-robe": () => sleeves("#5b4a8c") + `<path d="M49 103Q60 99.5 71 103L81 159H39z" fill="#5b4a8c"/>
    <path d="M48 121l1.5 3 3 .4-2.2 2 .5 3-2.8-1.5-2.8 1.5.5-3-2.2-2 3-.4zM70 139l1.2 2.4 2.6.3-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.3z" fill="#e8c95a"/>`,
};

function avatarSVG(eq = {}, { head = false, label = "Avatar" } = {}) {
  const u = "cat" + (++catSeq);
  const draw = (table, id) => (id && table[id] ? table[id]() : "");
  // gradient: lông (sáng ở trên-trái, tối dần ra mép) • tai trong (đào) • áo (bóng khối phủ lên màu áo)
  const defs = `<defs>
    <radialGradient id="${u}f" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="${CAT.furHi}"/><stop offset=".55" stop-color="${CAT.fur}"/><stop offset="1" stop-color="${CAT.furLo}"/></radialGradient>
    <linearGradient id="${u}e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${CAT.earLo}"/><stop offset="1" stop-color="${CAT.earHi}"/></linearGradient>
    <linearGradient id="${u}l" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${CAT.furLo}"/><stop offset=".45" stop-color="${CAT.furHi}"/><stop offset="1" stop-color="${CAT.furLo}"/></linearGradient>
    <linearGradient id="${u}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".16"/><stop offset=".4" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>
    <clipPath id="${u}c"><path d="${TORSO}"/></clipPath>
  </defs>`;
  const fur = `url(#${u}f)`, limb = `url(#${u}l)`;
  const body = head ? "" : `
    <ellipse cx="60" cy="158" rx="20" ry="3.2" fill="#17163a" opacity=".14"/>
    <path d="${ARMS}" stroke="${CAT.furLo}" stroke-width="8" stroke-linecap="round" fill="none"/>
    <path d="${ARMS}" stroke="${limb}" stroke-width="6.4" stroke-linecap="round" fill="none" transform="translate(-.3 -.4)"/>
    <path d="${LEGS}" stroke="${CAT.furLo}" stroke-width="9.5" stroke-linecap="round"/>
    <path d="${LEGS}" stroke="${limb}" stroke-width="8" stroke-linecap="round" transform="translate(-.3 -.3)"/>
    <path d="${TORSO}" fill="${fur}"/>
    ${eq.top && TOPS[eq.top] ? `<g>${TOPS[eq.top](u)}</g><path d="${eq.top === "top-robe" ? "M49 103Q60 99.5 71 103L81 159H39z" : TORSO}" fill="url(#${u}s)"/>` : ""}
    <ellipse cx="60" cy="101" rx="17" ry="3.5" fill="#17163a" opacity=".1"/>`;
  return `<svg class="cat-avatar" viewBox="${head ? "8 4 104 100" : "0 0 120 164"}" role="img" aria-label="${esc(label)}">${defs}${body}
    <path d="${HEAD}" fill="${fur}"/>
    <path d="${HEAD}" fill="none" stroke="${CAT.furLo}" stroke-width=".8" opacity=".7"/>
    <path d="${EARS}" fill="url(#${u}e)"/>
    <path d="M26.5 52C28 42 35 35.5 46 33.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>
    ${(FACES[eq.face] || FACES.default)()}
    ${draw(HEADS, eq.head)}</svg>`;
}
