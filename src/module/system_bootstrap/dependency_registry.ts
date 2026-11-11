/**
 * ============================================================================
 * FILE: src/system_bootstrap/2_dependency_registry.ts
 * SUB-MODULE: 2.4 dependency_registry
 * MỤC ĐÍCH: Quản lý và cung cấp các Adapters (Database, Cache, AI, External API).
 * Giúp chuyển đổi mượt mà giữa Mock Adapters (RAM) và Production Adapters.
 * ============================================================================
 */

import {
    IAIClientPort,
    ICachePort,
    IExternalResourcePort,
    IStoragePort,
    InMemoryStorageAdapter,
    InMemoryCacheAdapter,
    DeterministicMockAIAdapter,
} from "../core_contracts/index.js";
import { SystemConfig } from "./config_loader.js";

/**
 * 1. MOCK EXTERNAL RESOURCE ADAPTER (Bản giả lập cho Cổng số 4 - IExternalResourcePort)
 * Ở Module 1.6 chúng ta đã có Mock cho Storage, Cache và AI.
 * Tại đây ta tạo thêm một Mock nhỏ cho IExternalResourcePort (tìm báo khoa học, Wikipedia, YouTube)
 * để hộp công cụ có đủ cả 4 cổng kết nối.
 */
export class InMemoryExternalResourceAdapter implements IExternalResourcePort {
    async searchAcademicPapers(query: string, limit = 3): Promise<Record<string, unknown>[]> {
    return [
    {
        title: `Academic Paper on ${query}`,
        source: "OpenAlex Mock",
        year: 2026,
    },
    ].slice(0, limit);
}

async fetchConceptSummary(concept: string): Promise<string | null> {
    return `[Mock Wikipedia Summary]: Khái niệm "${concept}" là một phần quan trọng trong bài học.`;
}

async searchLearningVideos(topic: string, limit = 3): Promise<Record<string, unknown>[]> {
    return [
    {
        title: `Video hướng dẫn ${topic} dễ hiểu`,
        channel: "Study Assistant Academy",
        url: "https://youtube.com/watch?v=mock123",
    },
    ].slice(0, limit);
}
}

/**
 * 2. GIAO DIỆN HỘP CÔNG CỤ (DependencyOverrides)
 * Cho phép truyền các Adapter thật (PostgreSQL, Redis, Gemini/OpenAI) từ bên ngoài vào
 * khi hệ thống chạy ở chế độ Production.
 */
export interface DependencyOverrides {
    storage?: IStoragePort;
    cache?: ICachePort;
    aiClient?: IAIClientPort;
    externalResource?: IExternalResourcePort;
}

/**
 * 3. LỚP QUẢN LÝ PHỤ THUỘC TRUNG TÂM (DependencyRegistry)
 * Mọi Module từ 3 đến 8 khi cần gọi Database, Cache hay AI đều sẽ lấy từ class này.
 */
export class DependencyRegistry {
    public readonly config: Readonly<SystemConfig>;
    public readonly storage: IStoragePort;
    public readonly cache: ICachePort;
    public readonly aiClient: IAIClientPort;
    public readonly externalResource: IExternalResourcePort;

    constructor(config: Readonly<SystemConfig>, overrides: DependencyOverrides = {}) {
        this.config = config;

        // Nếu đang ở chế độ dùng Mock (USE_MOCK_ADAPTERS = true):
        // Tự động khởi tạo các bộ giả lập trong RAM từ Module 1.6 (hoặc dùng bản override nếu có)
        if (config.USE_MOCK_ADAPTERS) {
            this.storage = overrides.storage ?? new InMemoryStorageAdapter();
            this.cache = overrides.cache ?? new InMemoryCacheAdapter();
            this.aiClient = overrides.aiClient ?? new DeterministicMockAIAdapter();
            this.externalResource = overrides.externalResource ?? new InMemoryExternalResourceAdapter();
        } else {
            // Nếu chạy Production (USE_MOCK_ADAPTERS = false):
            // Bắt buộc các team khác phải cung cấp đủ Adapter thật, nếu thiếu sẽ báo lỗi ngay lúc bật server!
            if (!overrides.storage || !overrides.cache || !overrides.aiClient || !overrides.externalResource) {
                throw new Error(
                    "[DependencyRegistry] LỖI KHỞI ĐỘNG: Khi USE_MOCK_ADAPTERS=false, bạn bắt buộc phải truyền đủ Production Adapters (storage, cache, aiClient, externalResource)."
                );
            }
            this.storage = overrides.storage;
            this.cache = overrides.cache;
            this.aiClient = overrides.aiClient;
            this.externalResource = overrides.externalResource;
        }
    }
}