/**
 * ============================================================================
 * FILE: src/external_hub/4_reminder_dispatcher.ts
 * SUB-MODULE: 8.4 reminder_dispatcher
 * MỤC ĐÍCH: Quản lý các lời nhắc deadline, nhắc xem trước bài học (preview nudges)
 * và đóng gói Bản tin học tập (Study Feed) thành các gói tin SSE chuẩn của Module 1.3.
 * ============================================================================
 */

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { SSEWireSerializer, utcNowIso } from "../core_contracts/index.js";
import { AcademicSearchResponse } from "./academic_search.js";
import { ChannelRecommendationResult } from "./channel_recommender.js";
import { OptimalStudyBlock } from "./schedule_optimizer.js";

/**
 * 1. SCHEMA THÔNG BÁO NHẮC NHỞ HỌC TẬP (StudyReminderItem)
 */
export const StudyReminderItemSchema = z.object({
    reminder_id: z.string().uuid().default(() => randomUUID()),
    user_id: z.string().uuid(),
    course_tag: z.string(),
    reminder_type: z.enum(["deadline_alert", "lesson_preview_nudge", "daily_goal"]),
    title: z.string(),
    message: z.string(),
    due_at: z.string().datetime(),
    urgency: z.enum(["low", "medium", "high"]).default("medium"),
    created_at: z.string().datetime().default(utcNowIso),
});
export type StudyReminderItem = z.infer<typeof StudyReminderItemSchema>;

/**
 * 2. LỚP ĐIỀU PHỐI NHẮC NHỞ & ĐÓNG GÓI SSE (ReminderDispatcherService)
 */
export class ReminderDispatcherService {
    // Bộ nhớ lưu trữ danh sách lời nhắc theo từng userId
    private userReminders = new Map<string, StudyReminderItem[]>();

    /**
     * Lên lịch một lời nhắc mới và xuất ra gói tin SSE "trigger_reminder_toast"
     * để Frontend bật thông báo ngay trên màn hình học sinh.
     */
    public scheduleReminderAndBuildSseToast(params: {
        userId: string;
        courseTag: string;
        reminderType: "deadline_alert" | "lesson_preview_nudge" | "daily_goal";
        title: string;
        message: string;
        dueAtIso: string;
        urgency?: "low" | "medium" | "high";
    }): { reminder: StudyReminderItem; sse_packet: string } {
        const reminder = StudyReminderItemSchema.parse({
        user_id: params.userId,
        course_tag: params.courseTag.toUpperCase(),
        reminder_type: params.reminderType,
        title: params.title,
        message: params.message,
        due_at: params.dueAtIso,
        urgency: params.urgency ?? "medium",
        });

        const list = this.userReminders.get(params.userId) ?? [];
        list.push(reminder);
        this.userReminders.set(params.userId, list);

        // Đóng gói thành lệnh SSE "trigger_reminder_toast" chuẩn của Sub-Module 1.3
        const sse_packet = SSEWireSerializer.clientCommand("trigger_reminder_toast", {
        reminder_id: reminder.reminder_id,
        title: reminder.title,
        message: reminder.message,
        course_tag: reminder.course_tag,
        urgency: reminder.urgency,
        due_at: reminder.due_at,
        });

        return { reminder, sse_packet };
    }

    /**
     * Lấy danh sách các lời nhắc đã lên lịch của một học sinh
     */
    public listUserReminders(userId: string): StudyReminderItem[] {
        return this.userReminders.get(userId) ?? [];
    }

    /**
     * Đóng gói toàn bộ dữ liệu của Module 8 (Bài báo khoa học, Wikipedia, YouTube,
     * và Lịch học tối ưu) thành gói tin SSE UI Widget "study_feed_card" chuẩn Module 1.3.
     */
    public buildStudyFeedWidgetSsePacket(params: {
        academicData: AcademicSearchResponse;
        videoData: ChannelRecommendationResult;
        studyBlocks: OptimalStudyBlock[];
    }): string {
        return SSEWireSerializer.uiWidget("study_feed_card", {
        course_tag: params.videoData.course_tag,
        topic: params.academicData.topic,
        concept_summary: params.academicData.concept_summary,
        academic_papers: params.academicData.papers,
        recommended_channels: params.videoData.recommended_channels,
        video_tutorials: params.videoData.videos,
        optimal_study_blocks: params.studyBlocks,
        });
    }
}