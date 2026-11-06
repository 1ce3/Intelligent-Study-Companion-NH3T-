/**
 * FILE: src/test_module_2.ts
 * MỤC ĐÍCH: Kiểm thử toàn bộ Module 2 (Khởi động, Hộp công cụ, và Cổng chặn lỗi 503).
 */

import { bootstrapSystem, DependencyRegistry, loadSystemConfig, PreFlightGate } from "../system_bootstrap/index.js";
import { InMemoryStorageAdapter } from "../core_contracts/index.js";

async function testModule2() {
    console.log("=== BẮT ĐẦU KIỂM THỬ MODULE 2 (SYSTEM BOOTSTRAP) ===\n");

    // 1. Test khởi động hệ thống ở chế độ chuẩn (Mock Adapters khỏe mạnh)
    const system = await bootstrapSystem();
    console.log("1. Cấu hình đã tải thành công:");
    console.log(`   - Chế độ: ${system.config.NODE_ENV}`);
    console.log(`   - MAX_ITERATIONS (Rule 4): ${system.config.MAX_ITERATIONS}`);
    console.log(`   - TOOL_TIMEOUT_MS (Rule 4): ${system.config.TOOL_TIMEOUT_MS}ms`);

    console.log("\n2. Báo cáo Sức khỏe lúc Khởi động (Startup Probe Report):");
    console.log("  ", system.startupReport);

    // 3. Test giả lập tình huống Database bị sập (ping trả về false)
    // xem PreFlightGate có chặn request và trả về đúng HTTP 503 không!
    console.log("\n3. Giả lập sự cố: Database bị mất kết nối...");
    class BrokenStorageAdapter extends InMemoryStorageAdapter {
        async ping(): Promise<boolean> {
        return false; // Giả vờ Database bị sập!
        }
    }

    const brokenRegistry = new DependencyRegistry(loadSystemConfig(), {
        storage: new BrokenStorageAdapter(),
    });
    const gateWithBrokenDB = new PreFlightGate(brokenRegistry);

    const gateResponse = await gateWithBrokenDB.verifyRequest();
    console.log("   - Có cho phép xử lý chat không? (allowed):", gateResponse.allowed);
    console.log("   - Mã phản hồi HTTP:", gateResponse.http_status);
    console.log("   - Gói tin lỗi trả về cho Frontend:", gateResponse.error_body);

    console.log("\n=== HOÀN TẤT KIỂM THỬ MODULE 2 THÀNH CÔNG! ===");
}

testModule2();