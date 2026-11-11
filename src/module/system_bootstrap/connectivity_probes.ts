/**
 * ============================================================================
 * FILE: src/system_bootstrap/3_connectivity_probes.ts
 * SUB-MODULE: 2.2 connectivity_probes
 * MỤC ĐÍCH: Thực hiện các bài kiểm tra sức khỏe (Readiness Probes) tới Database,
 * Cache, AI Provider và Internet trước khi cho phép hệ thống nhận request.
 * ============================================================================
 */

import dns from "node:dns/promises";
import { DependencyRegistry } from "./dependency_registry.js";

/**
 * Cấu trúc báo cáo kết quả kiểm tra sức khỏe hệ thống
 */
export interface ReadinessReport {
    is_ready: boolean;              // true nếu TẤT CẢ các thành phần đều khỏe mạnh
    outbound_internet_ok: boolean;  // Kết nối Internet ra ngoài có thông suốt không?
    storage_ok: boolean;            // Database (IStoragePort) có phản hồi ping() không?
    cache_ok: boolean;              // Redis/Cache (ICachePort) có phản hồi ping() không?
    ai_client_ok: boolean;          // AI Model (IAIClientPort) có phản hồi ping() không?
    failed_dependencies: string[];  // Danh sách tên các bộ phận bị lỗi (để báo lỗi HTTP 503 rõ ràng)
    checked_at: string;             // Thời điểm kiểm tra (ISO8601)
}

/**
 * Hàm phụ trợ: Chạy một lời gọi kiểm tra (Promise) kèm theo đồng hồ bấm giờ.
 * Nếu quá thời gian `timeoutMs` mà chưa xong, hoặc bị văng lỗi -> trả về `false` an toàn.
 */
async function checkWithTimeout(
    probePromise: Promise<boolean>,
    timeoutMs: number
): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;

    const timeoutPromise = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
    });

    try {
        // Đua tốc độ giữa lời gọi kiểm tra và đồng hồ bấm giờ (Promise.race)
        return await Promise.race([probePromise, timeoutPromise]);
    } catch {
        // Nếu hàm ping() bị crash hoặc văng Exception, coi như kết nối thất bại (false)
        return false;
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Hàm phụ trợ: Kiểm tra xem server có kết nối Internet ra thế giới bên ngoài không
 * bằng cách phân giải tên miền DNS của Google (dns.google) hoặc Cloudflare.
 */
async function probeOutboundInternet(enabled: boolean, timeoutMs: number): Promise<boolean> {
    // Nếu đang chạy bằng Mock Adapters hoặc tắt cờ kiểm tra Internet -> luôn cho qua (true)
    if (!enabled) return true;

    const lookupPromise = dns
    .lookup("dns.google")
    .then(() => true)
    .catch(() => false);

    return checkWithTimeout(lookupPromise, timeoutMs);
}

/**
 * HÀM CHÍNH: runConnectivityProbes
 * Nhiệm vụ: Kiểm tra song song (Promise.all) cả 4 thành phần cốt lõi của hệ thống
 * và xuất ra bản báo cáo ReadinessReport chi tiết.
 */
export async function runConnectivityProbes(
    registry: DependencyRegistry
): Promise<ReadinessReport> {
    const timeoutMs = registry.config.PROBE_TIMEOUT_MS;

    // Khi đang dùng Mock Adapters (RAM), ta không bắt buộc máy tính phải có mạng Wi-Fi
    const shouldCheckInternet =
    registry.config.ENABLE_OUTBOUND_INTERNET_PROBE && !registry.config.USE_MOCK_ADAPTERS;

    // Chạy đồng thời cả 4 bài kiểm tra để tiết kiệm thời gian chờ
    const [outbound_internet_ok, storage_ok, cache_ok, ai_client_ok] = await Promise.all([
        probeOutboundInternet(shouldCheckInternet, timeoutMs),
        checkWithTimeout(registry.storage.ping(), timeoutMs),
        checkWithTimeout(registry.cache.ping(), timeoutMs),
        checkWithTimeout(registry.aiClient.ping(), timeoutMs),
    ]);

    // Thu thập tên của bất kỳ bộ phận nào bị hỏng
    const failed_dependencies: string[] = [];
    if (!outbound_internet_ok) failed_dependencies.push("outbound_internet");
    if (!storage_ok) failed_dependencies.push("storage_adapter");
    if (!cache_ok) failed_dependencies.push("cache_adapter");
    if (!ai_client_ok) failed_dependencies.push("ai_client_adapter");

    return {
        is_ready: failed_dependencies.length === 0,
        outbound_internet_ok,
        storage_ok,
        cache_ok,
        ai_client_ok,
        failed_dependencies,
        checked_at: new Date().toISOString(),
    };
}