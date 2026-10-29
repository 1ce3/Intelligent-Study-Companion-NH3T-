/* =====================================================================
 * js/avatar.js – AVATAR mèo (gamification giai đoạn 2)
 *   Vẽ bằng SVG theo bản phác thảo nhân vật (projekdocs/avatar/cat_character_references_preview.png):
 *   mèo trắng, tai tam giác lót màu cam đào, má hồng; mặt mặc định = "cute small mouth".
 *   Thứ tự lớp: thân → áo (top) → tai → đầu → mặt (face) → đồ đội đầu (head).
 *   avatarSVG(equipped)                 -> cả người (Profile › Rewards)
 *   avatarSVG(equipped, { head: true }) -> chỉ phần đầu (hàng người dùng ở sidebar, thẻ Community)
 * [FRONTEND] Thêm vật phẩm mới: thêm id vào REWARD_CATALOG (shared/api.js – phía backend) VÀ một hàm vẽ cùng id ở FACES / HEADS / TOPS.
 *            id không có hình vẽ -> bỏ qua (không lỗi), để backend thêm đồ trước khi frontend kịp vẽ cũng không vỡ trang.
 * [BACKEND]  Chỉ lưu id đang mặc: GET/PUT /api/me/avatar {face, head, top}.
 * Màu ở đây là màu của HÌNH MINH HỌA (cố định ở cả chế độ sáng/tối), không phải màu giao diện.
 * ===================================================================== */

const CAT = { fur: "#f6f1e8", line: "#cfc5b5", ear: "#f2c592", blush: "#f4b4b4", ink: "#262522" };

// mắt, lông mày, má dùng chung cho các biểu cảm
const brows = `<path d="M37 53h11M72 53h11" stroke="${CAT.ink}" stroke-width="2.4" stroke-linecap="round"/>`;
const blush = `<ellipse cx="35" cy="71" rx="6.5" ry="4" fill="${CAT.blush}"/><ellipse cx="85" cy="71" rx="6.5" ry="4" fill="${CAT.blush}"/>`;
const dotEye = (x) => `<circle cx="${x}" cy="62" r="3.4" fill="${CAT.ink}"/>`;
const shutEye = (x) => `<path d="M${x - 5} 63q5-6 10 0" fill="none" stroke="${CAT.ink}" stroke-width="2.4" stroke-linecap="round"/>`;
const star = (x) => `<path d="M${x} 56.5l1.8 3.7 4 .5-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.5z" fill="#e0a92e" stroke="${CAT.ink}" stroke-width=".8"/>`;
const smallMouth = `<path d="M53 73q3.5 4 7 0q3.5 4 7 0" fill="none" stroke="${CAT.ink}" stroke-width="2.2" stroke-linecap="round"/>`;
const openMouth = `<path d="M51 71q4.5 3.5 9 0q4.5 3.5 9 0" fill="none" stroke="${CAT.ink}" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M53 73.5q7 12 14 0z" fill="#fff" stroke="${CAT.ink}" stroke-width="2.2" stroke-linejoin="round"/>`;

const FACES = {
  default:       () => brows + dotEye(43) + dotEye(77) + blush + smallMouth,     // "cute small mouth"
  "face-happy":  () => brows + dotEye(43) + dotEye(77) + blush + openMouth,      // "happy open smile"
  "face-laugh":  () => brows + shutEye(43) + shutEye(77) + blush + openMouth,    // "laughing closed eyes"
  "face-wink":   () => brows + dotEye(43) + shutEye(77) + blush + smallMouth,
  "face-starry": () => brows + star(43) + star(77) + blush + openMouth,
};

const HEADS = {
  "head-beanie": () => `<path d="M24 50Q24 20 60 20T96 50z" fill="#c8664f"/><rect x="21" y="45" width="78" height="9" rx="4.5" fill="#a9503c"/>
    <circle cx="60" cy="18" r="5" fill="#e9d6c4"/>`,
  "head-headphones": () => `<path d="M21 66Q19 14 60 14T99 66" fill="none" stroke="#3b3f4a" stroke-width="5" stroke-linecap="round"/>
    <rect x="12" y="56" width="13" height="22" rx="6" fill="#5d7fcf"/><rect x="95" y="56" width="13" height="22" rx="6" fill="#5d7fcf"/>`,
  "head-gradcap": () => `<path d="M38 30h44v9q-22 7-44 0z" fill="#2b2b33"/><path d="M60 12l34 12-34 12-34-12z" fill="#33333d"/>
    <path d="M60 24l22 3v15" fill="none" stroke="#e0a92e" stroke-width="2"/><circle cx="82" cy="43" r="2.6" fill="#e0a92e"/>`,
  "head-crown": () => `<path d="M40 38l-3-22 12 10 11-15 11 15 12-10-3 22z" fill="#e8b73a" stroke="#b78a1c" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="60" cy="30" r="2.6" fill="#d9534f"/><circle cx="48" cy="32" r="2" fill="#4f8fd9"/><circle cx="72" cy="32" r="2" fill="#4f8fd9"/>`,
};

// áo phủ thân (x 40–80, y 102–134) và hai tay áo
const sleeves = (c) => `<path d="M43 108L29 126M77 108L91 126" stroke="${c}" stroke-width="11" stroke-linecap="round"/>`;
const TOPS = {
  "top-hoodie": () => sleeves("#7e95ad") + `<rect x="39" y="101" width="42" height="35" rx="11" fill="#7e95ad"/>
    <path d="M49 124h22" stroke="#6a8199" stroke-width="2" stroke-linecap="round"/><path d="M55 104v8M65 104v8" stroke="#e9eef3" stroke-width="1.6" stroke-linecap="round"/>`,
  "top-striped": () => sleeves("#fbfbfb") + `<rect x="39" y="101" width="42" height="33" rx="10" fill="#fbfbfb" stroke="#ddd" stroke-width="1"/>
    <path d="M40 110h40M40 118h40M40 126h40" stroke="#d65a5a" stroke-width="3"/>`,
  "top-varsity": () => sleeves("#efe4cf") + `<rect x="39" y="101" width="42" height="34" rx="10" fill="#2f5d50"/>
    <path d="M60 102v32" stroke="#efe4cf" stroke-width="1.6" stroke-dasharray="2 4"/><text x="50" y="121" font-size="11" font-weight="700" fill="#efe4cf" font-family="Georgia, serif">S</text>`,
  "top-robe": () => sleeves("#5b4a8c") + `<path d="M41 102h38l9 56H32z" fill="#5b4a8c"/>
    <path d="M48 120l1.5 3 3 .4-2.2 2 .5 3-2.8-1.5-2.8 1.5.5-3-2.2-2 3-.4zM70 136l1.2 2.4 2.6.3-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.3z" fill="#e8c95a"/>`,
};

function avatarSVG(eq = {}, { head = false, label = "Avatar" } = {}) {
  const draw = (table, id) => (id && table[id] ? table[id]() : "");
  const body = head ? "" : `
    <path d="M43 108L29 126M77 108L91 126" stroke="${CAT.line}" stroke-width="9" stroke-linecap="round"/>
    <path d="M43 108L29 126M77 108L91 126" stroke="${CAT.fur}" stroke-width="6.5" stroke-linecap="round"/>
    <rect x="47" y="128" width="11" height="30" rx="5.5" fill="${CAT.fur}" stroke="${CAT.line}"/>
    <rect x="62" y="128" width="11" height="30" rx="5.5" fill="${CAT.fur}" stroke="${CAT.line}"/>
    <rect x="41" y="100" width="38" height="34" rx="12" fill="${CAT.fur}" stroke="${CAT.line}"/>
    ${draw(TOPS, eq.top)}`;
  return `<svg class="cat-avatar" viewBox="${head ? "10 6 100 96" : "0 0 120 162"}" role="img" aria-label="${esc(label)}">${body}
    <path d="M26 52L33 12 56 32zM94 52L87 12 64 32z" fill="${CAT.fur}" stroke="${CAT.line}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M32 40L35 20 48 32zM88 40L85 20 72 32z" fill="${CAT.ear}"/>
    <path d="M22 58Q22 28 60 28T98 58V74Q98 98 60 98T22 74z" fill="${CAT.fur}" stroke="${CAT.line}" stroke-width="1.5"/>
    ${(FACES[eq.face] || FACES.default)()}
    ${draw(HEADS, eq.head)}</svg>`;
}
