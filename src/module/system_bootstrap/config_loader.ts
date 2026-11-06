/**
 * ============================================================================
 * FILE: src/system_bootstrap/1_config_loader.ts
 * SUB-MODULE: 2.1 config_loader
 * MỤC ĐÍCH: Đọc biến môi trường, kiểm tra tính hợp lệ bằng Zod và khóa chặt
 * các hằng số bảo vệ hệ thống theo đúng Rule 4 của Blueprint.
 * ============================================================================
 */

import { z } from "zod";

/**
 * 1. ĐỊNH NGHĨA SCHEMA CẤU HÌNH HỆ THỐNG
 * Sử dụng Zod để vừa kiểm tra kiểu dữ liệu, vừa tự động điền giá trị mặc định (.default)
 * nếu máy tính của bạn chưa tạo file .env.
 */
export const SystemConfigSchema = z.object({
  // Chế độ chạy của ứng dụng:
  // - "development" / "test": Tự động dùng In-Memory Mock Adapters (RAM)
  // - "production": Dùng Database & AI thật
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Cổng mạng (Port) mà server Node.js sẽ lắng nghe
  PORT: z.coerce.number().int().positive().default(3000),

  // ==========================================================================
  // CÁC HẰNG SỐ BẮT BUỘC THEO RULE 4 (MANDATORY GUARDRAILS)
  // Dùng z.literal() để KHÓA CỨNG giá trị. Không ai có thể vô tình sửa thành 10 hay 20.
  // ==========================================================================

  // Loop Circuit Breaker: AI chỉ được phép chạy tối đa 5 vòng suy nghĩ/gọi tool cho 1 câu hỏi
  MAX_ITERATIONS: z.literal(5).default(5),

  // Graceful Tool Failures: Mỗi công cụ (RAG search, tạo Quiz...) chỉ được chạy tối đa 5000ms (5 giây)
  TOOL_TIMEOUT_MS: z.literal(5000).default(5000),

  // Thời gian chờ tối đa (ms) khi kiểm tra kết nối mạng/DB lúc khởi động (Module 2.2)
  PROBE_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),

  // ==========================================================================
  // FEATURE FLAGS (Cờ bật/tắt tính năng để dễ dàng test trên máy cá nhân)
  // ==========================================================================

  // Có ép buộc dùng Mock Adapters (RAM) hay không? (Mặc định: true để bạn test ngay lập tức)
  USE_MOCK_ADAPTERS: z.coerce.boolean().default(true),

  // Có kiểm tra kết nối Internet ra bên ngoài không?
  // (Khi ngồi code offline ở quán cafe không có mạng, bạn có thể đổi thành false)
  ENABLE_OUTBOUND_INTERNET_PROBE: z.coerce.boolean().default(true),

  // Khóa bí mật dùng để kiểm tra thẻ căn cước kỹ thuật số JWT (sẽ dùng ở Module 3.1)
  JWT_SECRET: z.string().min(8).default("dev-secret-key-change-in-prod"),
});

// Xuất kiểu dữ liệu TypeScript để các file khác có gợi ý code (Autocomplete)
export type SystemConfig = z.infer<typeof SystemConfigSchema>;

/**
 * 2. HÀM TẢI CẤU HÌNH (loadSystemConfig)
 * Nhiệm vụ: Đọc từ process.env của Node.js, đưa qua màng lọc SystemConfigSchema,
 * sau đó đóng băng (Object.freeze) để không đoạn code nào sửa được cấu hình khi đang chạy.
 */
export function loadSystemConfig(env: NodeJS.ProcessEnv = process.env): Readonly<SystemConfig> {
  const parsed = SystemConfigSchema.parse({
    NODE_ENV: env.NODE_ENV,
    PORT: env.PORT,
    // Khóa cứng 2 hằng số Rule 4 bất chấp file .env viết gì
    MAX_ITERATIONS: 5,
    TOOL_TIMEOUT_MS: 5000,
    PROBE_TIMEOUT_MS: env.PROBE_TIMEOUT_MS,
    USE_MOCK_ADAPTERS: env.USE_MOCK_ADAPTERS !== undefined ? env.USE_MOCK_ADAPTERS === "true" : true,
    ENABLE_OUTBOUND_INTERNET_PROBE:
      env.ENABLE_OUTBOUND_INTERNET_PROBE !== undefined
        ? env.ENABLE_OUTBOUND_INTERNET_PROBE === "true"
        : true,
    JWT_SECRET: env.JWT_SECRET,
  });

  // Object.freeze giúp biến object này thành bất biến (Immutable)
  return Object.freeze(parsed);
}