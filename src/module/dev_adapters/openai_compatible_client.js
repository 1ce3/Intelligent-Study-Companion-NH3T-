/**
 * `ports.aiClient` adapter for any OpenAI-compatible Chat Completions API
 * (OpenAI, Gemini's OpenAI endpoint, Groq, DeepSeek, Ollama, ...). Uses global fetch – no SDK dependency.
 *
 * Implements Module 4's contract:
 *   async *streamChatStep({ messages, tools }) yields
 *     { type: 'text_delta', delta } | { type: 'tool_call', tool_call: { id, name, arguments } } | { type: 'usage', usage }
 */

/** Converts Module 4 message records into the OpenAI wire format (drops DB-only fields). */
export function toWireMessages(messages, { echoExtraContent = true } = {}) {
  const knownCallIds = new Set();
  const out = [];
  for (const m of messages) {
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      out.push({
        role: 'assistant',
        content: m.content ?? null,
        tool_calls: m.tool_calls.map((c) => {
          knownCallIds.add(c.id);
          return {
            id: c.id,
            type: 'function',
            function: {
              name: c.name,
              arguments: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments ?? {}),
            },
            // Gemini thinking models reject the next step unless the call's thought_signature is echoed back.
            // Other providers may reject the unknown field, so the routed client turns this off for them.
            // Lệnh gọi không có chữ ký (chạy trên Groq rồi chuyển sang Gemini, hoặc chat cũ nạp lại từ DB): dùng chữ ký giả
            // mà Gemini cho phép cho đúng trường hợp này, nếu không Gemini trả 400 "missing thought_signature".
            ...(echoExtraContent ? { extra_content: c.extra_content || { google: { thought_signature: 'skip_thought_signature_validator' } } } : {}),
          };
        }),
      });
    } else if (m.role === 'tool') {
      // The sliding window can cut off the assistant message that requested this tool; providers reject orphans.
      if (knownCallIds.has(m.tool_call_id)) {
        out.push({ role: 'tool', tool_call_id: m.tool_call_id, content: String(m.content ?? '') });
      }
    } else {
      out.push({ role: m.role, content: m.content ?? '' });
    }
  }
  return out;
}

/** Parses one OpenAI-style SSE body into Module 4 chunks. Exported for tests. */
export async function* parseCompletionStream(body) {
  const calls = [];
  let modelReported = false;
  const decoder = new TextDecoder();
  let buf = '';
  for await (const bytes of body) {
    buf += decoder.decode(bytes, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      let json;
      try { json = JSON.parse(data); } catch { continue; }

      // The model id the provider says answered (an alias like *-latest resolves here). Module 4 ignores this chunk type.
      if (!modelReported && typeof json.model === 'string' && json.model) { modelReported = true; yield { type: 'model', model: json.model }; }
      if (json.usage) yield { type: 'usage', usage: json.usage };
      const delta = json.choices?.[0]?.delta;
      if (!delta) continue;
      if (delta.content) yield { type: 'text_delta', delta: delta.content };
      for (const tc of delta.tool_calls || []) {
        // Some providers (e.g. Gemini) send each call whole and may omit `index`.
        const idx = tc.index ?? calls.length;
        const call = (calls[idx] ||= { id: '', name: '', arguments: '' });
        if (tc.id) call.id = tc.id;
        if (tc.function?.name) call.name = tc.function.name;
        if (tc.function?.arguments) call.arguments += tc.function.arguments;
        if (tc.extra_content) call.extra_content = tc.extra_content; // e.g. Gemini { google: { thought_signature } }
      }
    }
  }
  let n = 0;
  for (const call of calls) {
    if (!call) continue;
    // The tool result must reference the same id the assistant message stored, so never leave it empty.
    if (!call.id) call.id = `call_${Date.now()}_${n}`;
    n += 1;
    yield { type: 'tool_call', tool_call: call };
  }
}

export function createOpenAICompatibleClient({
  baseUrl,
  apiKey,
  model,
  embeddingModel = null,
  timeoutMs = 45000,
  firstTokenTimeoutMs = 0,
  echoExtraContent = true,
}) {
  if (!baseUrl || !apiKey || !model) {
    throw new Error('createOpenAICompatibleClient requires baseUrl, apiKey and model.');
  }
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const url = `${cleanBase}/chat/completions`;
  const embedUrl = `${cleanBase}/embeddings`;

  return {
    async *streamChatStep({ messages, tools = [], model: callModel = null, maxTokens = null, remainingTokens = null, signal = null }) {
      const effectiveModel = callModel && callModel !== 'auto' ? callModel : model;
      const requestedCap = Number.isFinite(Number(maxTokens)) && Number(maxTokens) > 0 ? Math.round(Number(maxTokens)) : 2048;
      const quotaCap = Number.isFinite(Number(remainingTokens)) && Number(remainingTokens) > 0
        ? Math.max(256, Math.min(4096, Math.round(Number(remainingTokens))))
        : 4096;
      const max_tokens = Math.min(requestedCap, quotaCap);

      const controller = new AbortController();
      let timedOutReason = null;
      const onCallerAbort = () => controller.abort();
      if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener('abort', onCallerAbort, { once: true });
      }
      const overallTimer = setTimeout(() => {
        timedOutReason = `AI provider timeout (${timeoutMs}ms)`;
        controller.abort();
      }, timeoutMs);
      let firstTokenTimer = null;
      if (firstTokenTimeoutMs > 0 && firstTokenTimeoutMs < timeoutMs) {
        firstTokenTimer = setTimeout(() => {
          timedOutReason = `AI provider first-token timeout (${firstTokenTimeoutMs}ms)`;
          controller.abort();
        }, firstTokenTimeoutMs);
      }
      const clearFirstTokenTimer = () => {
        if (firstTokenTimer) { clearTimeout(firstTokenTimer); firstTokenTimer = null; }
      };

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model: effectiveModel,
            stream: true,
            max_tokens,
            stream_options: { include_usage: true },
            messages: toWireMessages(messages, { echoExtraContent }),
            tools: tools.length ? tools.map((t) => ({ type: 'function', function: t })) : undefined,
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          clearFirstTokenTimer();
          const raw = await res.text().catch(() => '');
          console.error(`[aiClient] provider ${res.status} (${effectiveModel}):`, raw.slice(0, 1000));
          // Providers wrap errors as {error:{message}} or [{error:{message}}]; show only the message to the user.
          let detail = raw.slice(0, 200);
          try { const j = JSON.parse(raw); detail = (Array.isArray(j) ? j[0] : j)?.error?.message || detail; } catch {}
          const wait = Number(res.headers.get('retry-after')) || Number(detail.match(/try again in ([\d.]+)s/i)?.[1]) || null;   // giây
          throw Object.assign(new Error(`AI provider error ${res.status}: ${detail.slice(0, 200)}`), { providerStatus: res.status, retryAfterSec: wait });
        }
        for await (const ch of parseCompletionStream(res.body)) {
          if ((ch.type === 'text_delta' && String(ch.delta || '').trim().length > 0) || ch.type === 'tool_call') {
            clearFirstTokenTimer();
          }
          yield ch;
        }
      } catch (err) {
        if (timedOutReason) {
          throw Object.assign(new Error(timedOutReason), { code: 'FIRST_TOKEN_TIMEOUT' });
        }
        throw err;
      } finally {
        clearFirstTokenTimer();
        clearTimeout(overallTimer);
        if (signal) signal.removeEventListener('abort', onCallerAbort);
      }
    },

    async generateEmbeddings(texts = [], { model: embedOverride = null } = {}) {
      if (!Array.isArray(texts) || texts.length === 0) return [];
      const targetModel = embedOverride || embeddingModel || process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
      try {
        const res = await fetch(embedUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ model: targetModel, input: texts }),
          signal: AbortSignal.timeout(Math.min(timeoutMs, 30000)),
        });
        if (!res.ok) return null;
        const json = await res.json();
        if (!Array.isArray(json?.data)) return null;
        return json.data
          .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
          .map((item) => item.embedding);
      } catch {
        return null;
      }
    },
  };
}
