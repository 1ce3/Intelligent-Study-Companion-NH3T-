/**
 * ============================================================================
 * FILE: src/external_hub/2_channel_recommender.ts
 * SUB-MODULE: 8.2 channel_recommender
 * MỤC ĐÍCH: Gợi ý các video bài giảng (YouTube Data API v3) và các kênh học tập
 * chuyên sâu phù hợp với môn học (course_tag) và chủ đề đang ôn tập.
 * ============================================================================
 */

import { z } from "zod";
import { IExternalResourcePort } from "../core_contracts/index.js";

/**
 * 1. SCHEMA VIDEO BÀI GIẢNG (VideoTutorialItem)
 */
export const VideoTutorialItemSchema = z.object({
  title: z.string(),
  channel: z.string(),
  url: z.string(),
  duration_estimate: z.string().default("10-15 mins"),
});
export type VideoTutorialItem = z.infer<typeof VideoTutorialItemSchema>;

/**
 * Kết quả trả về của bộ gợi ý video & kênh học tập
 */
export interface ChannelRecommendationResult {
    course_tag: string;
    topic: string;
    recommended_channels: string[];
    videos: VideoTutorialItem[];
}

/**
 * Danh mục kênh YouTube học thuật uy tín theo mã môn học (Dùng để làm giàu dữ liệu gợi ý)
 */
const CURATED_SUBJECT_CHANNELS: Record<string, string[]> = {
    MATH12: ["3Blue1Brown", "Khan Academy", "The Organic Chemistry Tutor"],
    CS101: ["MIT OpenCourseWare", "Fireship", "Computerphile"],
    DEFAULT: ["CrashCourse", "Khan Academy", "TED-Ed"],
};

/**
 * 2. LỚP GỢI Ý KÊNH HỌC TẬP & VIDEO (ChannelRecommenderService)
 */
export class ChannelRecommenderService {
    constructor(
        private readonly externalPort: IExternalResourcePort,
        private readonly timeoutMs = 5000 // Rule 4: Tối đa 5 giây cho mỗi lệnh gọi công cụ/API
    ) {}

    /**
     * Tìm kiếm video hướng dẫn theo môn học và chủ đề
     */
    public async recommendVideosForTopic(
        courseTag: string,
        topic: string,
        limit = 3
    ): Promise<ChannelRecommendationResult> {
        const normalizedTag = courseTag.trim().toUpperCase();
        const searchQuery = `${normalizedTag} ${topic.trim()} tutorial`;

        // Lấy danh sách kênh uy tín tương ứng với mã môn học
        const recommended_channels =
        CURATED_SUBJECT_CHANNELS[normalizedTag] ?? CURATED_SUBJECT_CHANNELS.DEFAULT;

        // Gọi IExternalResourcePort kèm cơ chế bảo vệ Timeout 5 giây
        let rawVideos: Record<string, unknown>[] = [];
        try {
        const timeoutPromise = new Promise<Record<string, unknown>[]>((resolve) =>
            setTimeout(() => resolve([]), this.timeoutMs)
        );
        rawVideos = await Promise.race([
            this.externalPort.searchLearningVideos(searchQuery, limit),
            timeoutPromise,
        ]);
        } catch {
        rawVideos = [];
        }

        // Chuẩn hóa dữ liệu video trả về
        const videos: VideoTutorialItem[] = rawVideos.slice(0, limit).map((item, idx) =>
        VideoTutorialItemSchema.parse({
            title:
            typeof item.title === "string"
                ? item.title
                : `${topic} - Bài giảng chi tiết (#${idx + 1})`,
            channel:
            typeof item.channel === "string"
                ? item.channel
                : recommended_channels[idx % recommended_channels.length],
            url:
            typeof item.url === "string"
                ? item.url
                : `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`,
        })
        );

        return {
        course_tag: normalizedTag,
        topic: topic.trim(),
        recommended_channels,
        videos,
        };
    }
}