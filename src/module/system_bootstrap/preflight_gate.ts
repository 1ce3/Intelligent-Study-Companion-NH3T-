/**
 * ============================================================================
 * FILE: src/system_bootstrap/4_preflight_gate.ts
 * SUB-MODULE: 2.3 preflight_gate
 * MỤC ĐÍCH: Chặn các request chat/prompt với mã lỗi HTTP 503 nếu bất kỳ
 * thành phần thiết yếu nào (DB, Cache, AI, Internet) chưa sẵn sàng.
 * ============================================================================
 */

import {
    DependencyUnavailableError,
    StandardErrorEnvelope,
} from "../core_contracts/index.js";
import { DependencyRegistry } from "./dependency_registry.js";
import { ReadinessReport, runConnectivityProbes } from "./connectivity_probes.js";

/**
 * Cấu trúc phản hồi HTTP chuẩn mà PreFlightGate trả về khi bạn gắn vào
 * bất kỳ web framework nào (Express, Fastify, hoặc Node HTTP thuần).
 */
export interface GateHttpResponse {
  allowed: boolean;                   // true = Cho phép xử lý tiếp | false = Chặn lại!
  http_status: 200 | 503;             // 200 OK hoặc 503 Service Unavailable
  report: ReadinessReport;            // Báo cáo chi tiết tình trạng các cổng
  error_body: StandardErrorEnvelope | null; // Nội dung JSON báo lỗi chuẩn (nếu bị chặn)
}

export class PreFlightGate {
    constructor(private readonly registry: DependencyRegistry) {}

    /**
     * PHƯƠNG THỨC 1: assertReadyOrThrow()
     * Dùng trực tiếp bên trong luồng code Backend (hoặc lúc khởi động Server).
     * - Nếu khỏe mạnh: Trả về bản báo cáo ReadinessReport.
     * - Nếu có lỗi: Lập tức ném ra DependencyUnavailableError (từ Module 1.6).
     */
    async assertReadyOrThrow(): Promise<ReadinessReport> {
        const report = await runConnectivityProbes(this.registry);

        if (!report.is_ready) {
            // Nối tên các bộ phận bị hỏng lại (ví dụ: "storage_adapter, ai_client_adapter")
            const failedList = report.failed_dependencies.join(", ");
            throw new DependencyUnavailableError(failedList);
        }

        return report;
    }

    /**
     * PHƯƠNG THỨC 2: verifyRequest()
     * Dùng làm Middleware chặn trước các API Endpoint (như POST /api/chat).
     * Không làm crash server mà bắt lỗi êm ái, đóng gói thành HTTP 503 + StandardErrorEnvelope.
     */
    async verifyRequest(): Promise<GateHttpResponse> {
        const report = await runConnectivityProbes(this.registry);

        if (report.is_ready) {
            return {
                allowed: true,
                http_status: 200,
                report,
                error_body: null,
            };
        }

        // Nếu không sẵn sàng -> Tạo lỗi chuẩn DependencyUnavailableError và trả về HTTP 503
        const failedList = report.failed_dependencies.join(", ");
        const error = new DependencyUnavailableError(failedList);

        return {
            allowed: false,
            http_status: 503,
            report,
            error_body: error.envelope,
        };
    }
}