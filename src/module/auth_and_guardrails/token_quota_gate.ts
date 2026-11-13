/**
 * ============================================================================
 * FILE: src/auth_and_guardrails/4_token_quota_gate.ts
 * SUB-MODULE: 3.4 token_quota_gate
 * MỤC ĐÍCH: Thực thi Rule 4 (Token Quota Gate):
 * - Pre-flight check: Nếu tokens_used >= token_limit -> Chặn ngay với lỗi HTTP 429.
 * - Post-flight increment: Cộng dồn số token thực tế đã tiêu thụ sau khi AI chạy xong.
 * ============================================================================
 */

import {
    IStoragePort,
    QuotaExceededError,
    UserQuotaProfile,
} from "../core_contracts/index.js";

export class TokenQuotaGate {
    constructor(private readonly storage: IStoragePort) {}

    /**
     * GIAI ĐOẠN 1 (PRE-FLIGHT): Kiểm tra hạn mức TRƯỚC khi gọi AI.
     * - Nếu còn hạn mức: Trả về UserQuotaProfile hiện tại (để biết còn dư bao nhiêu token).
     * - Nếu đã chạm hoặc vượt trần (tokens_used >= token_limit): Ném QuotaExceededError (HTTP 429).
     */
    public async verifyPreFlightQuota(userId: string): Promise<UserQuotaProfile> {
        const profile = await this.storage.getUserQuota(userId);

        // Rule 4: tokens_used < token_limit mới được phép đi tiếp
        if (profile.tokens_used >= profile.token_limit) {
        throw new QuotaExceededError(userId, profile.token_limit);
        }

        return profile;
    }

    /**
     * GIAI ĐOẠN 2 (POST-FLIGHT): Cộng dồn số token đã dùng SAU khi AI trả lời xong.
     * Chỉ cộng khi deltaTokens > 0 để tránh ghi thừa vào Database.
     */
    public async recordPostFlightUsage(
        userId: string,
        deltaTokens: number
    ): Promise<UserQuotaProfile> {
        if (deltaTokens <= 0) {
        return this.storage.getUserQuota(userId);
        }

        // Gọi hàm cộng dồn nguyên tử (atomic increment) qua cổng IStoragePort
        return this.storage.incrementUserTokens(userId, deltaTokens);
    }
}