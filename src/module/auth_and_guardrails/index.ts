/**
 * ============================================================================
 * FILE: src/auth_and_guardrails/index.ts
 * MỤC ĐÍCH: Barrel file xuất toàn bộ Module 3 và cung cấp lớp điều phối tổng
 * `AuthAndGuardrailsPipeline` kết nối cả 4 trạm kiểm soát bảo mật.
 * ============================================================================
 */

export * from "./jwt_context.js";
export * from "./input_sanitizer.js";
export * from "./rate_limiter.js";
export * from "./token_quota_gate.js";

import {
    BackendBaseError,
    QuotaExceededError,
    StandardErrorEnvelope,
    UserQuotaProfile,
} from "../core_contracts/index.js";
import { DependencyRegistry } from "../system_bootstrap/index.js";
import { JwtContextManager, RequestPrincipal, UnauthorizedError } from "./jwt_context.js";
import { InputSanitizer, InputValidationError, SanitizedPromptResult } from "./input_sanitizer.js";
import { RateLimiter, RateLimitExceededError, RateLimitStatus } from "./rate_limiter.js";
import { TokenQuotaGate } from "./token_quota_gate.js";

/**
 * Kết quả trả về khi một request vượt qua thành công cả 4 trạm bảo vệ của Module 3
 */
export interface VerifiedRequestContext {
  principal: Readonly<RequestPrincipal>; // Danh tính đã xác thực (user_id, email)
  sanitized: SanitizedPromptResult;      // Câu hỏi & mã môn học đã được làm sạch
  rate_limit: RateLimitStatus;           // Thông tin số lượt request còn lại
  quota_profile: UserQuotaProfile;       // Thông tin số token còn lại trước khi chạy AI
}

/**
 * Cấu trúc phản hồi khi dùng Pipeline như một HTTP Middleware
 */
export type GuardrailGateResult =
    | {
        allowed: true;
        http_status: 200;
        context: VerifiedRequestContext;
        }
    | {
        allowed: false;
        http_status: 400 | 401 | 429 | 500;
        error_body: StandardErrorEnvelope;
        };

    /**
     * LỚP ĐIỀU PHỐI TỔNG MODULE 3 (AuthAndGuardrailsPipeline)
     */
    export class AuthAndGuardrailsPipeline {
    public readonly jwtManager: JwtContextManager;
    public readonly sanitizer: InputSanitizer;
    public readonly rateLimiter: RateLimiter;
    public readonly quotaGate: TokenQuotaGate;

    constructor(registry: DependencyRegistry) {
        this.jwtManager = new JwtContextManager(registry.config.JWT_SECRET);
        this.sanitizer = new InputSanitizer();
        this.rateLimiter = new RateLimiter(registry.cache);
        this.quotaGate = new TokenQuotaGate(registry.storage);
    }

    /**
     * Chạy tuần tự qua 4 trạm kiểm soát:
     * 1. JWT Verification (HTTP 401 nếu sai token)
     * 2. Input Sanitizer (HTTP 400 nếu câu hỏi rỗng/chứa thẻ cấm)
     * 3. Rate Limiter (HTTP 429 nếu spam quá nhanh)
     * 4. Token Quota Pre-Flight Gate (HTTP 429 nếu hết hạn mức token)
     */
    public async verifyIncomingPrompt(params: {
        authHeader?: string;
        rawPrompt: string;
        rawCourseTag: string;
    }): Promise<GuardrailGateResult> {
        try {
        // Trạm 1: Xác thực JWT -> Lấy user_id bất biến
        const principal = this.jwtManager.verifyAndExtractPrincipal(params.authHeader);

        // Trạm 2: Làm sạch văn bản đầu vào
        const sanitized = this.sanitizer.sanitizeChatInput(
            params.rawPrompt,
            params.rawCourseTag
        );

        // Trạm 3: Kiểm tra tốc độ gửi request (Rate Limit)
        const rate_limit = await this.rateLimiter.checkAndIncrement(principal.user_id);

        // Trạm 4: Kiểm tra hạn mức Token (Token Quota Pre-Flight)
        const quota_profile = await this.quotaGate.verifyPreFlightQuota(principal.user_id);

        return {
            allowed: true,
            http_status: 200,
            context: {
            principal,
            sanitized,
            rate_limit,
            quota_profile,
            },
        };
        } catch (err) {
        // Quy đổi từng loại lỗi sang đúng mã HTTP chuẩn của Blueprint
        if (err instanceof UnauthorizedError) {
            return { allowed: false, http_status: 401, error_body: err.envelope };
        }
        if (err instanceof InputValidationError) {
            return { allowed: false, http_status: 400, error_body: err.envelope };
        }
        if (err instanceof RateLimitExceededError || err instanceof QuotaExceededError) {
            return { allowed: false, http_status: 429, error_body: err.envelope };
        }
        if (err instanceof BackendBaseError) {
            return { allowed: false, http_status: 400, error_body: err.envelope };
        }

        // Lỗi ngoài dự kiến
        return {
            allowed: false,
            http_status: 500,
            error_body: {
            error_code: "INTERNAL_GUARDRAIL_ERROR",
            message: err instanceof Error ? err.message : "Unknown error",
            retryable: false,
            details: null,
            },
        };
        }
    }
}