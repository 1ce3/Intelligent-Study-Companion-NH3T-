/**
 * ============================================================================
 * FILE: src/auth_and_guardrails/2_input_sanitizer.ts
 * SUB-MODULE: 3.2 input_sanitizer
 * MỤC ĐÍCH: Kiểm tra độ dài câu hỏi, lọc bỏ ký tự điều khiển độc hại, và ngăn
 * chặn tấn công vượt rào (Boundary Injection) vào các thẻ bảo vệ RAG.
 * ============================================================================
 */

import { BackendBaseError } from "../core_contracts/index.js";

/**
 * 1. LỖI DỮ LIỆU ĐẦU VÀO (InputValidationError - HTTP 400)
 * Ném ra khi câu hỏi rỗng, quá dài, hoặc chứa mã tấn công Prompt Injection.
 */
export class InputValidationError extends BackendBaseError {
    constructor(message: string, details: Record<string, unknown> | null = null) {
        super("INVALID_INPUT", message, false, details);
    }
}

/**
 * Kết quả trả về sau khi làm sạch văn bản
 */
export interface SanitizedPromptResult {
  clean_prompt: string;             // Văn bản sạch, an toàn để đưa cho AI
  clean_course_tag: string;         // Mã môn học đã được chuẩn hóa (VD: "MATH12")
  was_modified: boolean;            // true nếu bộ lọc đã phải cắt tỉa ký tự lạ
}

/**
 * 2. LỚP LỌC ĐẦU VÀO (InputSanitizer)
 */
export class InputSanitizer {
    // Giới hạn độ dài mặc định khớp với ChatPromptRequestDTO ở Module 1.4
    constructor(private readonly maxPromptLength = 8000) {}

    /**
     * Làm sạch và kiểm tra toàn diện câu hỏi (prompt) và mã môn học (course_tag)
     */
    public sanitizeChatInput(rawPrompt: string, rawCourseTag: string): SanitizedPromptResult {
        // Bước A: Loại bỏ các ký tự điều khiển ASCII ẩn (từ 0x00 đến 0x1F, trừ \n, \r, \t)
        // Những ký tự này thường được dùng để làm hỏng luồng xử lý chuỗi hoặc JSON
        const withoutControlChars = rawPrompt.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");

        // Bước B: Chuẩn hóa khoảng trắng ở hai đầu
        const trimmedPrompt = withoutControlChars.trim();

        if (trimmedPrompt.length === 0) {
        throw new InputValidationError("Prompt cannot be empty after stripping control characters.");
        }

        if (trimmedPrompt.length > this.maxPromptLength) {
        throw new InputValidationError(
            `Prompt exceeds maximum allowed length of ${this.maxPromptLength} characters.`,
            { current_length: trimmedPrompt.length, max_length: this.maxPromptLength }
        );
        }

        // Bước C: Kiểm tra ranh giới tiêm nhiễm (Injection Boundary Check)
        // Ngăn người dùng gõ giả mạo thẻ đóng/mở <untrusted_document_content> của Rule 4
        const forbiddenBoundaryPattern = /<\/?\s*untrusted_document_content\s*>/gi;
        if (forbiddenBoundaryPattern.test(trimmedPrompt)) {
        throw new InputValidationError(
            "Prompt contains restricted system boundary tags (<untrusted_document_content>)."
        );
        }

        // Bước D: Làm sạch mã môn học (course_tag chỉ cho phép chữ, số, gạch ngang/dưới)
        const cleanCourseTag = rawCourseTag.trim().replace(/[^a-zA-Z0-9_-]/g, "").toUpperCase();
        if (cleanCourseTag.length === 0 || cleanCourseTag.length > 50) {
        throw new InputValidationError("Invalid course_tag format.");
        }

        return {
        clean_prompt: trimmedPrompt,
        clean_course_tag: cleanCourseTag,
        was_modified: trimmedPrompt !== rawPrompt || cleanCourseTag !== rawCourseTag,
        };
    }
}