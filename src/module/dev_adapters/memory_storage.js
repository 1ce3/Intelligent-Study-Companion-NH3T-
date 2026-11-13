/**
 * DEV ONLY – in-memory stand-in for the Database team's `storagePort` (PostgreSQL).
 * Data lives in process memory and is lost on restart.
 * shortcut: no persistence, no per-user session ownership check; replace with the real Postgres adapter
 *           (same method names) when the Database team ships it – see docs/INTEGRATION.md.
 */

export function createMemoryStorage({ tokenLimit = 200000 } = {}) {
  const quotas = new Map();   // userId -> { token_limit, tokens_used }
  const sessions = new Map(); // sessionId -> MessageRecord[]

  const quotaOf = (userId) => {
    if (!quotas.has(userId)) quotas.set(userId, { token_limit: tokenLimit, tokens_used: 0 });
    return quotas.get(userId);
  };

  return {
    // --- Module 4 contract ---
    async getUserQuota(userId) {
      return { ...quotaOf(userId) };
    },
    async incrementUserTokens(userId, deltaTokens) {
      const q = quotaOf(userId);
      q.tokens_used += Math.max(0, Number(deltaTokens) || 0);
      return { ...q };
    },
    async getSessionMessages(sessionId, _userId, limit) {
      return (sessions.get(sessionId) || []).slice(-limit);
    },
    async appendMessage(record) {
      const list = sessions.get(record.session_id) || [];
      list.push(record);
      sessions.set(record.session_id, list);
      return record;
    },

    // --- Module 5 contract ---
    // No document store exists yet: the frontend's Sources are still mock data, so RAG finds nothing.
    async searchDocumentChunks() {
      return [];
    },
  };
}
