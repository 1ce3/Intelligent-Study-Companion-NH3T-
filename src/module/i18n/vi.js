/**
 * Vietnamese Language Pack
 * Path: src/module/i18n/vi.js
 */

export const VI_PACK = Object.freeze({
  code: 'vi',
  label: 'Tiếng Việt',

  stopWords: new Set([
    'ai', 'anh', 'ba', 'bài', 'bạn', 'bằng', 'bên', 'bị', 'bởi', 'bước', 'các', 'cách', 'cái',
    'cần', 'càng', 'câu', 'chỉ', 'chiếc', 'chính', 'cho', 'chưa', 'chúng', 'chương', 'có', 'còn',
    'cũng', 'của', 'cùng', 'cuối', 'dễ', 'dùng', 'dưới', 'đã', 'đang', 'đây', 'để', 'đến', 'đều',
    'đi', 'điểm', 'điều', 'đó', 'đối', 'đủ', 'được', 'em', 'gần', 'gì', 'giúp', 'giữa', 'hay',
    'hãy', 'hết', 'hiểu', 'học', 'hôm', 'hơn', 'ít', 'khi', 'khiến', 'khác', 'không', 'kiểu',
    'là', 'lại', 'làm', 'lần', 'lên', 'lớn', 'luôn', 'mà', 'mình', 'mọi', 'mỗi', 'một', 'mới',
    'mục', 'nào', 'này', 'nay', 'nên', 'nếu', 'ngay', 'ngày', 'người', 'nhau', 'nhiều', 'nhỏ',
    'như', 'nhưng', 'những', 'nói', 'nơi', 'nữa', 'ở', 'phải', 'phần', 'qua', 'quá', 'ra', 'rằng',
    'rất', 'rồi', 'sau', 'sẽ', 'so', 'số', 'sử', 'ta', 'tại', 'tài', 'tất', 'thấy', 'thể', 'thêm',
    'theo', 'thì', 'thời', 'thứ', 'thường', 'tiếp', 'tôi', 'tới', 'trang', 'trên', 'trong', 'trước',
    'từ', 'tuần', 'tuy', 'từng', 'và', 'vài', 'vẫn', 'vào', 'vậy', 'về', 'vì', 'ví', 'việc',
    'với', 'vừa', 'xem', 'xong', 'xuống', 'ý', 'yếu',
  ]),

  leadingVerbs: [
    'áp dụng', 'tìm hiểu', 'phân tích', 'giới thiệu', 'ôn tập', 'thực hành',
    'khám phá', 'xây dựng', 'sử dụng', 'tổng quan về', 'giới thiệu về', 'cách dùng',
  ],

  definitionPatterns: [
    /(?:^|[^\p{L}\p{N}])(?:gọi là|được gọi là|được định nghĩa là|hay còn gọi là)\s+["“«]?([\p{L}\p{N}][\p{L}\p{N}\s-]{2,45}?)(?=[.,;:!?)"”»]|$)/gu,
    /(?:^|[^\p{L}\p{N}])([\p{Lu}][\p{L}\p{N}-]+(?:\s+[\p{L}\p{N}-]+){0,4})\s+(?:là một|là khái niệm|là phương pháp|là thuật toán|là kỹ thuật|là quá trình|được định nghĩa là|dùng để)/gu,
  ],

  // Unicode-safe lookarounds (never ASCII \b after accented characters like à / ể!)
  definitionSignalRe: /(?:^|[^\p{L}\p{N}])(?:là|dùng để|giúp|biểu diễn|tính toán|chuyển đổi|định nghĩa|gọi là|cho phép|mô tả)(?=$|[^\p{L}\p{N}])/iu,

  routerRules: [
    ['quiz', /(?:^|[^\p{L}\p{N}])(trắc nghiệm|trac nghiem|thẻ ghi nhớ|the ghi nho|câu hỏi ôn tập|kiểm tra kiến thức|tạo bài kiểm tra|đố vui|luyện tập nhanh)(?=$|[^\p{L}\p{N}])/iu],
    ['planning', /(?:^|[^\p{L}\p{N}])(kế hoạch học|ke hoach hoc|lịch học|lich hoc|lập lịch|lộ trình|lo trinh|thời khóa biểu|hạn nộp|ôn thi trong|lập kế hoạch)(?=$|[^\p{L}\p{N}])/iu],
    ['code', /(?:^|[^\p{L}\p{N}])(lập trình|lap trinh|viết code|viet code|sửa lỗi code|gỡ lỗi|thuật toán|thuat toan|mã nguồn|biên dịch|hàm|vòng lặp|cấu trúc dữ liệu)(?=$|[^\p{L}\p{N}])/iu],
    ['reasoning', /(?:^|[^\p{L}\p{N}])(chứng minh|chung minh|đạo hàm|dao ham|tích phân|tich phan|giải phương trình|giải bài toán|giai bai toan|bài toán|định lý|bổ đề|ma trận|xác suất|giới hạn|quy nạp|bất đẳng thức|tính giá trị|tính tầm xa|tính gia tốc|tính vận tốc|ném xiên)(?=$|[^\p{L}\p{N}])/iu],
    ['research', /(?:^|[^\p{L}\p{N}])(nghiên cứu|tìm tài liệu|tìm bài báo|tổng quan tài liệu|nguồn tham khảo mới)(?=$|[^\p{L}\p{N}])/iu],
  ],

  plannerBusyDays: {
    verbs: '(?:bận|nghỉ|vắng|không học|bỏ qua|tránh)',
    days: [
      ['thứ 2', 'thứ hai', 't2'], ['thứ 3', 'thứ ba', 't3'], ['thứ 4', 'thứ tư', 't4'],
      ['thứ 5', 'thứ năm', 't5'], ['thứ 6', 'thứ sáu', 't6'], ['thứ 7', 'thứ bảy', 't7'],
      ['chủ nhật', 'cn'],
    ],
  },

  reviewStems: {
    mcq: (title) => `Phát biểu nào mô tả đúng nhất về "${title}"?`,
    trueFalse: (title, theory) => `Đúng hay Sai: ${title} — ${theory}`,
    trueFalseWrong: (altTitle, title, theory) => `Sai — phát biểu đó mô tả "${altTitle}". Thực chất "${title}" là: ${theory}`,
    shortFormula: (title) => `Viết công thức hoặc giá trị cho "${title}".`,
    shortConcept: (title) => `Giải thích ngắn gọn "${title}" bằng lời của bạn.`,
    shortExpected: (formula) => `Đáp án tham khảo: ${formula}`,
    connect: () => 'Ghép mỗi khái niệm với định nghĩa đúng tương ứng.',
  },
});
