/**
 * ============================================================================
 * FILE: src/system_bootstrap/index.ts
 * MỤC ĐÍCH: Gom toàn bộ các thành phần của Module 2 (system_bootstrap) về một
 * mối và cung cấp hàm khởi tạo nhanh `bootstrapSystem()`.
 * ============================================================================
 */

export * from "./config_loader.js";
export * from "./dependency_registry.js";
export * from "./connectivity_probes.js";
export * from "./preflight_gate.js";

import { loadSystemConfig } from "./config_loader.js";
import { DependencyOverrides, DependencyRegistry } from "./dependency_registry.js";
import { PreFlightGate } from "./preflight_gate.js";

/**
 * Hàm tiện ích khởi động toàn bộ Hệ thống Backend trong 1 bước:
 * 1. Tải và kiểm tra cấu hình (Config)
 * 2. Lắp ráp Hộp công cụ (DependencyRegistry)
 * 3. Dựng Cổng bảo vệ (PreFlightGate) và kiểm tra sức khỏe ban đầu
 */
export async function bootstrapSystem(overrides: DependencyOverrides = {}) {
    const config = loadSystemConfig();
    const registry = new DependencyRegistry(config, overrides);
    const preflightGate = new PreFlightGate(registry);

    // Chạy kiểm tra sức khỏe ngay lúc khởi động (Rule 2)
    const startupReport = await preflightGate.assertReadyOrThrow();

    return {
        config,
        registry,
        preflightGate,
        startupReport,
    };
}