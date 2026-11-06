/**
 * FILE: src/test_module_8.ts
 * MỤC ĐÍCH: Kiểm thử toàn bộ Module 8 (Tra cứu học thuật, Gợi ý YouTube,
 * Tối ưu lịch học trống, và phát gói tin SSE Study Feed + Reminder Toast).
 */

import { randomUUID } from "node:crypto";
import { bootstrapSystem } from "../system_bootstrap/index.js";
import { ExternalHubFacade } from "../external_hub/index.js";

async function testModule8() {
    console.log("=== BẮT ĐẦU KIỂM THỬ MODULE 8 (EXTERNAL HUB) ===\n");

    // 1. Khởi động hệ thống từ Module 2 (Tự động nạp Mock Adapters)
    const { registry } = await bootstrapSystem();
    const externalHub = new ExternalHubFacade(registry);
    const studentId = randomUUID();

    // 2. Test tổng hợp: Tìm tài liệu OpenAlex/Wiki + Video YouTube + Xếp lịch học trống
    const feedResult = await externalHub.generateStudyFeedAndSchedule({
        userId: studentId,
        courseTag: "MATH12",
        topic: "Integration by Parts",
        targetDateIso: "2026-11-10T00:00:00.000Z",
    });

    console.log("1. Tóm tắt khái niệm (MediaWiki):");
    console.log("  ", feedResult.academicData.concept_summary);

    console.log("\n2. Bài báo khoa học gợi ý (OpenAlex / Semantic Scholar):");
    console.log("  ", feedResult.academicData.papers);

    console.log("\n3. Kênh YouTube & Video bài giảng gợi ý:");
    console.log("   - Kênh uy tín:", feedResult.videoData.recommended_channels.join(", "));
    console.log("   - Video:", feedResult.videoData.videos[0]);

    console.log("\n4. Khung giờ học tối ưu (Đã tự động né giờ học bận buổi sáng 08:00-11:30):");
    for (const block of feedResult.scheduleData.recommended_blocks) {
        console.log(
        `   - [${block.activity_type}] ${block.recommended_start_iso.slice(11, 16)} -> ${block.recommended_end_iso.slice(11, 16)} (${block.reason})`
        );
    }

    console.log("\n5. Gói tin SSE UI Widget ('study_feed_card') gửi xuống Frontend:");
    console.log("  ", feedResult.sse_widget_packet.trim());

    // 3. Test tạo lời nhắc Deadline & phát gói tin SSE "trigger_reminder_toast"
    const toastResult = externalHub.reminderDispatcher.scheduleReminderAndBuildSseToast({
        userId: studentId,
        courseTag: "MATH12",
        reminderType: "lesson_preview_nudge",
        title: "Xem trước bài Nguyên hàm từng phần",
        message: "Bạn có ca trống lúc 14:00 chiều nay để xem trước bài học 15 phút!",
        dueAtIso: "2026-11-10T14:00:00.000Z",
        urgency: "high",
    });

    console.log("\n6. Gói tin SSE Client Command ('trigger_reminder_toast'):");
    console.log("  ", toastResult.sse_packet.trim());

    console.log("\n=== HOÀN TẤT KIỂM THỬ MODULE 8 THÀNH CÔNG! ===");
}

testModule8();