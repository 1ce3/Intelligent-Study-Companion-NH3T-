/**
 * ============================================================================
 * FILE: src/auth_and_guardrails/1_jwt_context.ts
 * SUB-MODULE: 3.1 jwt_context
 * MỤC ĐÍCH: Xác thực JWT Token bằng node:crypto (Zero Hard Dependencies) và
 * trích xuất danh tính người dùng bất biến (Immutable RequestPrincipal).
 * ============================================================================
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { BackendBaseError } from "../core_contracts/index.js";

/**
 * 1. LỖI XÁC THỰC (UnauthorizedError - HTTP 401)
 * Ném ra khi người dùng không gửi token, token sai chữ ký, hoặc đã hết hạn.
 */
export class UnauthorizedError extends BackendBaseError {
    constructor(reason: string) {
        super(
            "UNAUTHORIZED",
            `Authentication failed: ${reason}`,
            false, // Không thể tự thử lại nếu không đổi token mới
            { reason }
        );
    }
}

/**
 * 2. SCHEMA CHO REQUEST PRINCIPAL (Danh tính người dùng đã xác thực)
 * Đây là nguồn sự thật duy nhất (Single Source of Truth) về user_id.
 * Module 5 (Tool Sandbox) sẽ lấy user_id từ đây để tiêm vào các công cụ AI.
 */
export const RequestPrincipalSchema = z.object({
    user_id: z.string().uuid(),
    email: z.string().email(),
    roles: z.array(z.string()).default(["student"]),
    issued_at: z.number().int().optional(),
    expires_at: z.number().int().optional(),
});
export type RequestPrincipal = z.infer<typeof RequestPrincipalSchema>;

/**
 * 3. LỚP XỬ LÝ JWT (JwtContextManager)
 * Sử dụng thuật toán chuẩn HS256 (HMAC-SHA256) qua thư viện gốc node:crypto.
 */
export class JwtContextManager {
    constructor(private readonly jwtSecret: string) {}

    /**
     * Phương thức chính: Kiểm tra header "Authorization: Bearer <token>"
     * và trả về đối tượng RequestPrincipal đã bị đóng băng (Immutable).
     */
    public verifyAndExtractPrincipal(authHeader?: string): Readonly<RequestPrincipal> {
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            throw new UnauthorizedError("Missing or malformed Authorization Bearer header.");
        }

        const token = authHeader.slice("Bearer ".length).trim();
        const parts = token.split(".");

        // Một JWT chuẩn luôn có 3 phần ngăn cách bởi dấu chấm: Header.Payload.Signature
        if (parts.length !== 3) {
            throw new UnauthorizedError("Invalid JWT structure (expected 3 segments).");
        }

        const [encodedHeader, encodedPayload, providedSignature] = parts;

        // Bước A: Tính toán lại chữ ký số từ Header + Payload bằng khóa bí mật của Server
        const signingInput = `${encodedHeader}.${encodedPayload}`;
        const expectedSignature = this.signHmacSha256(signingInput);

        // Bước B: So sánh chữ ký bằng timingSafeEqual để chống tấn công dò thời gian (Timing Attack)
        const providedBuf = Buffer.from(providedSignature);
        const expectedBuf = Buffer.from(expectedSignature);

        if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)){
            throw new UnauthorizedError("Invalid JWT signature.");
        }

        // Bước C: Giải mã phần Payload từ Base64Url sang JSON
        let rawPayload: Record<string, unknown>;
        try {
            const jsonString = Buffer.from(encodedPayload, "base64url").toString("utf8");
            rawPayload = JSON.parse(jsonString);
        } catch {
            throw new UnauthorizedError("Malformed JWT payload JSON.");
        }

        // Bước D: Kiểm tra thời hạn sử dụng của token (exp tính bằng giây)
        const nowSeconds = Math.floor(Date.now() / 1000);
        if (typeof rawPayload.exp === "number" && nowSeconds >= rawPayload.exp) {
            throw new UnauthorizedError("JWT token has expired.");
        }

        // Bước E: Kiểm tra cấu trúc dữ liệu bằng Zod và đóng băng kết quả
        const parsed = RequestPrincipalSchema.safeParse({
            user_id: rawPayload.sub ?? rawPayload.user_id,
            email: rawPayload.email,
            roles: rawPayload.roles ?? ["student"],
            issued_at: rawPayload.iat,
            expires_at: rawPayload.exp,
        });

        if (!parsed.success) {
            throw new UnauthorizedError("JWT payload missing valid user_id (UUID) or email.");
        }

        // Object.freeze đảm bảo không ai sửa được principal.user_id trong suốt vòng đời request
        return Object.freeze(parsed.data);
    }

    /**
     * Hàm tiện ích: Tạo một JWT hợp lệ (Dùng khi đăng nhập hoặc tạo token giả lập khi chạy Test)
     */
    public issueToken(
        payload: { user_id: string; email: string; roles?: string[] },
        ttlSeconds = 3600
    ): string {
        const nowSeconds = Math.floor(Date.now() / 1000);

        const headerObj = { alg: "HS256", typ: "JWT" };
        const payloadObj = {
            sub: payload.user_id,
            user_id: payload.user_id,
            email: payload.email,
            roles: payload.roles ?? ["student"],
            iat: nowSeconds,
            exp: nowSeconds + ttlSeconds,
        };

        const encodedHeader = Buffer.from(JSON.stringify(headerObj)).toString("base64url");
        const encodedPayload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
        const signature = this.signHmacSha256(`${encodedHeader}.${encodedPayload}`);

        return `${encodedHeader}.${encodedPayload}.${signature}`;
    }

    /** Hàm nội bộ: Ký chuỗi dữ liệu bằng HMAC-SHA256 định dạng Base64Url */
    private signHmacSha256(data: string): string {
        return createHmac("sha256", this.jwtSecret).update(data).digest("base64url");
    }
}