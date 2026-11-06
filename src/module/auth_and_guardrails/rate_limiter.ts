/**
 * ============================================================================
 * FILE: src/auth_and_guardrails/3_rate_limiter.ts
 * SUB-MODULE: 3.3 rate_limiter
 * MỤC ĐÍCH: Giới hạn số lượng request của mỗi người dùng trong một khung thời
 * gian (Sliding/Fixed Window) thông qua ICachePort để chống spam server.
 * ============================================================================
 */

import { BackendBaseError, ICachePort } from "../core_contracts/index.js";

/**
 * 1. LỖI VƯỢT QUÁ TỐC ĐỘ GỬI REQUEST (RateLimitExceededError - HTTP 429)
 */
export class RateLimitExceededError extends BackendBaseError {
    constructor(userId: string, maxRequests: number, windowSeconds: number) {
        super(
        "RATE_LIMIT_EXCEEDED",
        `Too many requests. Maximum allowed is ${maxRequests} requests per ${windowSeconds} seconds.`,
        true, // retryable = true (Người dùng chỉ cần đợi hết khung thời gian là gửi lại được)
        {
            user_id: userId,
            max_requests: maxRequests,
            window_seconds: windowSeconds,
        }
        );
    }
    }

    /**
     * Kết quả kiểm tra Rate Limit
     */
    export interface RateLimitStatus {
    allowed: boolean;
    current_count: number;
    max_requests: number;
    remaining_requests: number;
    window_seconds: number;
    }

    /**
     * 2. BỘ GIỚI HẠN TỐC ĐỘ (RateLimiter)
     */
    export class RateLimiter {
    constructor(
        private readonly cache: ICachePort,
        private readonly maxRequestsPerWindow = 20, // Mặc định: tối đa 20 request
        private readonly windowSeconds = 60         // Trong vòng 60 giây (1 phút)
    ) {}

    /**
     * Kiểm tra và tăng bộ đếm cho một user_id cụ thể.
     * Nếu vượt quá giới hạn -> Ném lỗi RateLimitExceededError (HTTP 429).
     */
    public async checkAndIncrement(userId: string): Promise<RateLimitStatus> {
        // Tạo khóa (key) theo từng khung thời gian (ví dụ mỗi phút một bucket mới)
        const currentBucket = Math.floor(Date.now() / (this.windowSeconds * 1000));
        const cacheKey = `ratelimit:${userId}:${currentBucket}`;

        // Gọi qua ICachePort (Rule 1: Không phụ thuộc cứng vào Redis)
        const currentCount = await this.cache.incrementRateLimit(cacheKey, this.windowSeconds);

        if (currentCount > this.maxRequestsPerWindow) {
        throw new RateLimitExceededError(userId, this.maxRequestsPerWindow, this.windowSeconds);
        }

        return {
        allowed: true,
        current_count: currentCount,
        max_requests: this.maxRequestsPerWindow,
        remaining_requests: Math.max(0, this.maxRequestsPerWindow - currentCount),
        window_seconds: this.windowSeconds,
        };
    }
}