/**
 * ============================================================================
 * FILE: src/external_hub/1_academic_search.ts
 * SUB-MODULE: 8.1 academic_search
 * MỤC ĐÍCH: Tìm kiếm bài báo học thuật (OpenAlex, Semantic Scholar) và tóm tắt
 * khái niệm dễ hiểu (MediaWiki) thông qua cổng IExternalResourcePort.
 * ============================================================================
 */

import { z } from "zod";
import { IExternalResourcePort } from "../core_contracts/index.js";

/**
 * 1. SCHEMA CHUẨN HÓA BÀI BÁO KHOA HỌC (AcademicPaperItem)
 * Đảm bảo dữ liệu trả về từ bất kỳ nguồn nào (Mock hay OpenAlex thật) đều đồng nhất.
 */
export const AcademicPaperItemSchema = z.object({
    title: z.string(),
    source: z.string().default("OpenAlex / Semantic Scholar"),
    year: z.number().int().nullable().default(null),
    url: z.string().nullable().default(null),
    citation_count: z.number().int().nonnegative().default(0),
});
export type AcademicPaperItem = z.infer<typeof AcademicPaperItemSchema>;

/**
 * Cấu trúc kết quả tổng hợp từ quá trình tra cứu học thuật
 */
export interface AcademicSearchResponse {
    topic: string;
    concept_summary: string | null;     // Định nghĩa dễ hiểu từ MediaWiki / Wikipedia
    papers: AcademicPaperItem[];        // Danh sách bài báo chuyên sâu từ OpenAlex
    timed_out_or_degraded: boolean;     // Cờ báo hiệu nếu API bên ngoài bị chậm phải dùng fallback
    }

    /**
     * Hàm phụ trợ Rule 4: Bọc bất kỳ Promise nào với thời gian chờ tối đa (mặc định 5000ms).
     * Nếu API bên ngoài bị treo, trả về giá trị dự phòng (fallbackValue) thay vì làm crash server.
     */
    async function withGracefulTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    fallbackValue: T
    ): Promise<{ result: T; degraded: boolean }> {
    let timer: NodeJS.Timeout | undefined;

    const timeoutPromise = new Promise<{ result: T; degraded: boolean }>((resolve) => {
        timer = setTimeout(() => resolve({ result: fallbackValue, degraded: true }), timeoutMs);
    });

    try {
        const data = await Promise.race([
        promise.then((res) => ({ result: res, degraded: false })),
        timeoutPromise,
        ]);
        return data;
    } catch {
        // Nếu có lỗi mạng bất ngờ -> Trả về giá trị an toàn (Rule 4: Graceful Failure)
        return { result: fallbackValue, degraded: true };
    } finally {
        if (timer) clearTimeout(timer);
    }
    }

    /**
     * 2. LỚP DỊCH VỤ TRA CỨU HỌC THUẬT (AcademicSearchService)
     */
    export class AcademicSearchService {
    constructor(
        private readonly externalPort: IExternalResourcePort,
        private readonly timeoutMs = 5000 // Tuân thủ Rule 4: 5-second timeout
    ) {}

    /**
     * Tìm kiếm đồng thời định nghĩa khái niệm (MediaWiki) và bài báo khoa học (OpenAlex)
     */
    public async searchConceptAndPapers(
        topic: string,
        maxPapers = 3
    ): Promise<AcademicSearchResponse> {
        const cleanTopic = topic.trim();

        // Gọi song song cả 2 nguồn qua IExternalResourcePort kèm bảo vệ 5s timeout
        const [summaryOutcome, papersOutcome] = await Promise.all([
        withGracefulTimeout(
            this.externalPort.fetchConceptSummary(cleanTopic),
            this.timeoutMs,
            null
        ),
        withGracefulTimeout(
            this.externalPort.searchAcademicPapers(cleanTopic, maxPapers),
            this.timeoutMs,
            []
        ),
        ]);

        // Chuẩn hóa danh sách bài báo qua Zod Schema
        const validatedPapers: AcademicPaperItem[] = papersOutcome.result.map((raw) =>
        AcademicPaperItemSchema.parse({
            title: typeof raw.title === "string" ? raw.title : `Research on ${cleanTopic}`,
            source: typeof raw.source === "string" ? raw.source : "OpenAlex API",
            year: typeof raw.year === "number" ? raw.year : 2026,
            url: typeof raw.url === "string" ? raw.url : "https://openalex.org",
            citation_count: typeof raw.citation_count === "number" ? raw.citation_count : 0,
        })
        );

        return {
        topic: cleanTopic,
        concept_summary: summaryOutcome.result,
        papers: validatedPapers,
        timed_out_or_degraded: summaryOutcome.degraded || papersOutcome.degraded,
        };
    }
}