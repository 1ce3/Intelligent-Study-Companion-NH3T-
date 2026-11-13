/**
 * ============================================================================
 * FILE: src/external_hub/3_schedule_optimizer.ts
 * SUB-MODULE: 8.3 schedule_optimizer
 * MỤC ĐÍCH: Đọc các khung giờ bận (Busy Slots) từ Calendar Port và tự động tính
 * toán các khung giờ trống tối ưu trong ngày để xếp lịch ôn tập & xem trước bài.
 * ============================================================================
 */

import { z } from "zod";

/**
 * 1. SCHEMA KHUNG GIỜ BẬN (BusySlot - Tương thích Google Calendar FreeBusy API)
 */
export const BusySlotSchema = z.object({
  title: z.string().default("Lịch bận cá nhân"),
  start_iso: z.string().datetime(), // Thời gian bắt đầu bận (ISO8601)
  end_iso: z.string().datetime(),   // Thời gian kết thúc bận (ISO8601)
});
export type BusySlot = z.infer<typeof BusySlotSchema>;

/**
 * 2. SCHEMA KHUNG GIỜ HỌC TỐI ƯU ĐƯỢC ĐỀ XUẤT (OptimalStudyBlock)
 */
export const OptimalStudyBlockSchema = z.object({
    block_id: z.string(),
    course_tag: z.string(),
    activity_type: z.enum(["deep_focus_study", "lesson_preview", "spaced_review"]),
    recommended_start_iso: z.string().datetime(),
    recommended_end_iso: z.string().datetime(),
    duration_minutes: z.number().int().positive(),
    reason: z.string(), // Giải thích vì sao AI chọn khung giờ này cho học sinh
});
export type OptimalStudyBlock = z.infer<typeof OptimalStudyBlockSchema>;

/**
 * 3. HỢP ĐỒNG LỊCH CÁ NHÂN (ICalendarPort - Rule 1 Zero Hard Dependencies)
 * Giúp tách biệt hoàn toàn logic xếp lịch khỏi Google Calendar SDK.
 */
export interface ICalendarPort {
    getBusySlots(userId: string, dayStartIso: string, dayEndIso: string): Promise<BusySlot[]>;
}

/**
 * Bộ giả lập Lịch cá nhân trong RAM (Rule 3: Mock-First Collaboration)
 * Giả định học sinh bận học trên trường từ 08:00 đến 11:30 sáng UTC.
 */
export class InMemoryCalendarAdapter implements ICalendarPort {
    private userBusyMap = new Map<string, BusySlot[]>();

    public setMockBusySlots(userId: string, slots: BusySlot[]): void {
        this.userBusyMap.set(userId, slots);
    }

    public async getBusySlots(
        userId: string,
        dayStartIso: string,
        _dayEndIso: string
    ): Promise<BusySlot[]> {
        if (this.userBusyMap.has(userId)) {
        return this.userBusyMap.get(userId)!;
        }

        // Mặc định tạo 1 ca bận buổi sáng dựa trên ngày được truyền vào
        const baseDate = dayStartIso.slice(0, 10); // Lấy phần "YYYY-MM-DD"
        return [
        {
            title: "Giờ học chính khóa trên giảng đường",
            start_iso: `${baseDate}T08:00:00.000Z`,
            end_iso: `${baseDate}T11:30:00.000Z`,
        },
        ];
    }
}

/**
 * 4. BỘ TỐI ƯU HÓA LỊCH HỌC (ScheduleOptimizerService)
 * Thuật toán: Quét các khung giờ vàng trong ngày (09:00, 14:00, 16:00, 19:30),
 * loại bỏ những khung giờ bị trùng với BusySlot, và xếp các ca học 50 phút.
 */
export class ScheduleOptimizerService {
    constructor(
        private readonly calendarPort: ICalendarPort = new InMemoryCalendarAdapter()
    ) {}

    public async computeOptimalStudyBlocks(params: {
        userId: string;           // Lấy từ JWT RequestPrincipal (Rule 4 Credential Isolation)
        courseTag: string;
        targetDateIso?: string;   // Ngày muốn xếp lịch (Mặc định: hôm nay)
        blockMinutes?: number;    // Thời lượng mỗi ca học (Mặc định: 50 phút = 2 Pomodoro)
    }): Promise<{ busy_slots: BusySlot[]; recommended_blocks: OptimalStudyBlock[] }> {
        const datePrefix = (params.targetDateIso ?? new Date().toISOString()).slice(0, 10);
        const durationMin = params.blockMinutes ?? 50;

        const dayStart = `${datePrefix}T00:00:00.000Z`;
        const dayEnd = `${datePrefix}T23:59:59.000Z`;

        // Bước A: Đọc danh sách giờ bận của học sinh từ Calendar Port
        const busySlots = await this.calendarPort.getBusySlots(params.userId, dayStart, dayEnd);

        // Bước B: Các khung giờ ứng viên tốt nhất cho não bộ trong ngày
        const candidateHours = [
        {
            hour: "09:00:00.000Z",
            type: "deep_focus_study" as const,
            reason: "Khung giờ vàng buổi sáng cho các chủ đề khó cần tập trung sâu.",
        },
        {
            hour: "14:00:00.000Z",
            type: "lesson_preview" as const,
            reason: "Khung giờ chiều trống lịch, lý tưởng để đọc trước bài mới (Lesson Preview).",
        },
        {
            hour: "16:00:00.000Z",
            type: "deep_focus_study" as const,
            reason: "Ca chiều muộn yên tĩnh để giải bài tập thực hành.",
        },
        {
            hour: "19:30:00.000Z",
            type: "spaced_review" as const,
            reason: "Buổi tối ôn tập Flashcards (Spaced Repetition) giúp ghi nhớ trước khi ngủ.",
        },
        ];

        const recommendedBlocks: OptimalStudyBlock[] = [];

        for (const candidate of candidateHours) {
        const startMs = Date.parse(`${datePrefix}T${candidate.hour}`);
        const endMs = startMs + durationMin * 60 * 1000;

        // Kiểm tra xem khung giờ ứng viên này có bị đè lên bất kỳ BusySlot nào không
        const hasConflict = busySlots.some((busy) => {
            const busyStart = Date.parse(busy.start_iso);
            const busyEnd = Date.parse(busy.end_iso);
            return startMs < busyEnd && endMs > busyStart;
        });

        if (!hasConflict) {
            recommendedBlocks.push(
            OptimalStudyBlockSchema.parse({
                block_id: `block_${datePrefix}_${candidate.hour.slice(0, 2)}h`,
                course_tag: params.courseTag.toUpperCase(),
                activity_type: candidate.type,
                recommended_start_iso: new Date(startMs).toISOString(),
                recommended_end_iso: new Date(endMs).toISOString(),
                duration_minutes: durationMin,
                reason: candidate.reason,
            })
            );
        }
        }

        return {
        busy_slots: busySlots,
        recommended_blocks: recommendedBlocks,
        };
    }
}