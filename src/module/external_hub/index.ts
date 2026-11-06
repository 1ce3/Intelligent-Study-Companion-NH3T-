/**
 * ============================================================================
 * FILE: src/external_hub/index.ts
 * MỤC ĐÍCH: Barrel file xuất toàn bộ Module 8 (external_hub) và cung cấp lớp
 * điều phối tổng `ExternalHubFacade` kết nối liền mạch với DependencyRegistry.
 * ============================================================================
 */

export * from "./academic_search.js";
export * from "./channel_recommender.js";
export * from "./schedule_optimizer.js";
export * from "./reminder_dispatcher.js";

import { DependencyRegistry } from "../system_bootstrap/index.js";
import { AcademicSearchService } from "./academic_search.js";
import { ChannelRecommenderService } from "./channel_recommender.js";
import {
    ICalendarPort,
    InMemoryCalendarAdapter,
    ScheduleOptimizerService,
} from "./schedule_optimizer.js";
import { ReminderDispatcherService } from "./reminder_dispatcher.js";

/**
 * LỚP ĐIỀU PHỐI TỔNG MODULE 8 (ExternalHubFacade)
 */
export class ExternalHubFacade {
    public readonly academicSearch: AcademicSearchService;
    public readonly channelRecommender: ChannelRecommenderService;
    public readonly scheduleOptimizer: ScheduleOptimizerService;
    public readonly reminderDispatcher: ReminderDispatcherService;

    constructor(registry: DependencyRegistry, calendarPort?: ICalendarPort) {
        // Lấy thời gian timeout chuẩn từ cấu hình Rule 4 (5000ms)
        const timeoutMs = registry.config.TOOL_TIMEOUT_MS;

        this.academicSearch = new AcademicSearchService(
        registry.externalResource,
        timeoutMs
        );
        this.channelRecommender = new ChannelRecommenderService(
        registry.externalResource,
        timeoutMs
        );
        this.scheduleOptimizer = new ScheduleOptimizerService(
        calendarPort ?? new InMemoryCalendarAdapter()
        );
        this.reminderDispatcher = new ReminderDispatcherService();
    }

    /**
     * Phương thức trọn gói (One-Stop Method):
     * Chạy song song tìm kiếm Học thuật + YouTube + Tối ưu lịch học cho một chủ đề,
     * sau đó xuất ra gói tin SSE Widget "study_feed_card" hoàn chỉnh cho Frontend.
     */
    public async generateStudyFeedAndSchedule(params: {
        userId: string;     // Đã xác thực từ JWT (Rule 4 Credential Isolation)
        courseTag: string;
        topic: string;
        targetDateIso?: string;
    }) {
        // Chạy đồng thời cả 3 tác vụ để tốc độ phản hồi nhanh nhất
        const [academicData, videoData, scheduleData] = await Promise.all([
        this.academicSearch.searchConceptAndPapers(params.topic),
        this.channelRecommender.recommendVideosForTopic(params.courseTag, params.topic),
        this.scheduleOptimizer.computeOptimalStudyBlocks({
            userId: params.userId,
            courseTag: params.courseTag,
            targetDateIso: params.targetDateIso,
        }),
        ]);

        // Đóng gói thành gói tin SSE UI Widget "study_feed_card"
        const sse_widget_packet = this.reminderDispatcher.buildStudyFeedWidgetSsePacket({
        academicData,
        videoData,
        studyBlocks: scheduleData.recommended_blocks,
        });

        return {
        academicData,
        videoData,
        scheduleData,
        sse_widget_packet,
        };
    }
}