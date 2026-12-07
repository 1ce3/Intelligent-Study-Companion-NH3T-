/**
 * Multi-provider model routing for one chat turn.
 *
 *   1. pickRole(): explicit model choice from the chat picker > keyword rules > a cheap classifier call
 *      on the `router` route (temperature 0, JSON) > `default`.
 *   2. createRoutedClient(): a `ports.aiClient` for Module 4 that
 *        - streams from the chosen route's provider/model,
 *        - appends the per-user system context (instructions + course notes) to the system message,
 *        - on a provider error BEFORE any output, retries once on the route's fallback (or `default`)
 *          and stays on it for the rest of the turn,
 *        - records {route, model, provider, fallback_used, latency_ms, tokens} for logging and storage.
 *
 * Secrets: provider keys come from runtime_config (Vault) and are only placed in the Authorization header.
 */

import { createOpenAICompatibleClient } from '../dev_adapters/openai_compatible_client.js';
import { getAllLangPacks } from '../i18n/index.js';

export const ROLE_LABELS = Object.freeze({
  default: 'Fast answers', reasoning: 'Math & deep reasoning', code: 'Code', vision: 'Images & PDFs',
  planning: 'Planning', quiz: 'Quizzes & flashcards', research: 'Research',
});
const PICKABLE = ['default', 'reasoning', 'code', 'vision', 'planning', 'quiz', 'research'];
const CLASSIFIER_TIMEOUT_MS = 4000;
const NON_DEFAULT_FIRST_TOKEN_TIMEOUT_MS = 16000;

// Bilingual (EN + VI) ordered rules from src/module/i18n/ — avoids extra 1–4s LLM classifier calls on Vietnamese & common English messages!
const RULES = getAllLangPacks().flatMap((pack) => pack.routerRules || []);

// Everyday conceptual/Q&A/Socratic turns that belong directly on `default` (0 LLM classifier tokens!)
const FAST_DEFAULT_RE =
  /(?:^|[^\p{L}\p{N}])(hello|hi|hey|thanks|thank you|ok|okay|explain|compare|contrast|summarize|summary|overview|what is|what are|why does|how does|difference between|does my|is there|give me a hint|reveal full solution|check my try|xin chào|chào|cảm ơn|giải thích|giai thich|so sánh|so sanh|tóm tắt|tom tat|sự khác nhau|khác nhau|là gì|la gi|có dạy về|co day ve|gợi ý|goi y|lời giải đầy đủ|kiểm tra bài làm)(?=$|[^\p{L}\p{N}])/iu;

// Short conversational turns (<= 10 words) without specialized signals don't need a ~500-token LLM classifier call
function isFastDefaultMessage(message) {
  const txt = String(message || '').trim();
  if (!txt) return true;
  if (FAST_DEFAULT_RE.test(txt)) return true;
  const words = txt.split(/\s+/).filter(Boolean);
  if (words.length <= 10 && !/[=^]|\\/.test(txt)) return true;
  return false;
}

/** Rule-based role, or null. */
export function ruleRole(message) {
  for (const [role, re] of RULES) if (re.test(message)) return role;
  return null;
}

/** Builds a client for one route; Gemini gets its thought_signature echoed back, others do not. */
function clientFor(config, role) {
  const route = config.routes[role];
  const provider = route && config.providers[route.provider];
  if (!route || !provider) return null;
  return {
    role, model: route.model, provider: route.provider, fallback: route.fallback ?? null,
    client: createOpenAICompatibleClient({
      baseUrl: provider.base_url, apiKey: provider.api_key, model: route.model,
      echoExtraContent: /generativelanguage\.googleapis\.com/.test(provider.base_url),
      firstTokenTimeoutMs: role === 'default' || role === 'router' ? 0 : NON_DEFAULT_FIRST_TOKEN_TIMEOUT_MS,
    }),
  };
}

/** One non-streamed-to-user classifier step on the `router` route. → role | null */
async function classify(config, message, { onUsage = null } = {}) {
  const c = clientFor(config, 'router');
  if (!c) return null;
  const roles = PICKABLE.filter((r) => config.routes[r]);
  const prompt = [
    { role: 'system', content: `Reply ONLY with JSON {"role":"<one of:${roles.join('|')}>"}.` },
    { role: 'user', content: message.slice(0, 600) },
  ];
  let text = '';
  let reportedTokens = 0;
  const promptChars = prompt.reduce((s, m) => s + m.content.length, 0);
  const run = (async () => {
    for await (const ch of c.client.streamChatStep({ messages: prompt, tools: [], maxTokens: 32 })) {
      if (ch.type === 'text_delta') text += ch.delta;
      if (ch.type === 'usage' && ch.usage) {
        // Providers like Gemini emit cumulative usage per SSE chunk — take max, never sum!
        reportedTokens = Math.max(
          reportedTokens,
          Number(ch.usage.total_tokens ?? (Number(ch.usage.prompt_tokens || 0) + Number(ch.usage.completion_tokens || 0)))
        );
      }
    }
  })();
  try {
    await Promise.race([run, new Promise((_, rej) => setTimeout(() => rej(new Error('classifier timeout')), CLASSIFIER_TIMEOUT_MS))]);
  } finally {
    const delta = reportedTokens > 0 ? reportedTokens : (text.length > 0 ? Math.ceil((promptChars + text.length) / 4) : 0);
    if (delta > 0 && typeof onUsage === 'function') onUsage(delta);
  }
  const m = text.match(/"role"\s*:\s*"([a-z_]+)"/);
  return m && roles.includes(m[1]) ? m[1] : null;
}

/**
 * @param {Object} config - runtime_config.get() result
 * @param {string} message
 * @param {string} [requested] - chat picker value: 'auto' | a role id
 * @param {Object} [opts] - optional { onUsage } callback for metering classifier tokens
 * @returns {Promise<{role:string, reason:'picked'|'rule'|'fast_default'|'classifier'|'default'}>}
 */
export async function pickRole(config, message, requested = 'auto', { onUsage = null } = {}) {
  if (requested && requested !== 'auto' && PICKABLE.includes(requested) && config.routes[requested]) return { role: requested, reason: 'picked' };
  const r = ruleRole(message);
  if (r && config.routes[r]) return { role: r, reason: 'rule' };
  if (isFastDefaultMessage(message)) return { role: 'default', reason: 'fast_default' };
  try {
    const c = await classify(config, message, { onUsage });
    if (c) return { role: c, reason: 'classifier' };
  } catch (err) {
    console.warn(`[router] classifier failed: ${err.message.slice(0, 120)}`);
  }
  return { role: 'default', reason: 'default' };
}

/** GET /api/models: "Auto" + one entry per configured role (never exposes provider keys or URLs). */
export function modelsList(config) {
  return [
    { id: 'auto', label: 'Auto', description: 'Picks the best model for each message', default: true },
    ...PICKABLE.filter((r) => config.routes[r]).map((r) => ({ id: r, label: ROLE_LABELS[r], description: config.routes[r].model })),
  ];
}

/**
 * @param {Object} p
 * @param {Object} p.config - runtime_config.get() result
 * @param {string} p.role
 * @param {string} [p.systemContext] - appended to the system message of every step
 * @param {(info:Object)=>void} [p.onRoute] - called when the answering route is known / changes (fallback)
 */
/** Câu báo lỗi nhà cung cấp cho học sinh: không lộ thông báo thô (mã tổ chức, gói cước…) – bản đầy đủ chỉ ở log server. */
export const publicProviderMessage = (err) => (err?.providerStatus === 429
  ? 'The AI is busy right now (too many requests this minute). Wait a few seconds and try again.'
  : `The AI service had a problem (error ${err?.providerStatus}). Please try again.`);

export function createRoutedClient({ config, role, systemContext = '', onRoute = () => {} }) {
  const primary = clientFor(config, role) || clientFor(config, 'default');
  if (!primary) return null;
  let active = primary;
  let fallbackUsed = false;
  let reportedModel = null;
  const startedAt = Date.now();
  const tokens = { prompt: 0, completion: 0, total: 0 };
  let announced = false;

  const withContext = (messages) => (systemContext && messages[0]?.role === 'system'
    ? [{ ...messages[0], content: `${messages[0].content}\n\n${systemContext}` }, ...messages.slice(1)]
    : messages);
  const info = () => ({ route: active.role, model: reportedModel || active.model, provider: active.provider, fallback_used: fallbackUsed });

  async function* step(c, args) {
    let stepPrompt = 0;
    let stepCompletion = 0;
    let stepTotal = 0;
    try {
      for await (const ch of c.client.streamChatStep(args)) {
        if (ch.type === 'model') { reportedModel = ch.model; continue; }
        if (ch.type === 'usage') {
          // Some OpenAI-compatible providers (e.g. Gemini) send cumulative usage on every SSE delta chunk;
          // record the final/highest value for this step and add once on exit.
          stepPrompt = Math.max(stepPrompt, Number(ch.usage.prompt_tokens || 0));
          stepCompletion = Math.max(stepCompletion, Number(ch.usage.completion_tokens || 0));
          stepTotal = Math.max(
            stepTotal,
            Number(ch.usage.total_tokens ?? (Number(ch.usage.prompt_tokens || 0) + Number(ch.usage.completion_tokens || 0)))
          );
        }
        if (!announced) { announced = true; onRoute(info()); }
        yield ch;
      }
    } finally {
      tokens.prompt += stepPrompt;
      tokens.completion += stepCompletion;
      tokens.total += stepTotal;
    }
  }

  return {
    async *streamChatStep(args) {
      const a = { ...args, messages: withContext(args.messages) };
      let produced = false;
      try {
        for await (const ch of step(active, a)) {
          if ((ch.type === 'text_delta' && String(ch.delta || '').trim().length > 0) || ch.type === 'tool_call') {
            produced = true;
          }
          yield ch;
        }
      } catch (first) {
        let err = first;
        // giới hạn token / phút (429): chờ đúng khoảng nhà cung cấp yêu cầu rồi thử lại một lần, trước khi đổi route
        if (!produced && err.providerStatus === 429) {
          await new Promise((r) => setTimeout(r, Math.min(20, err.retryAfterSec ?? 6) * 1000 + 250));
          try {
            for await (const ch of step(active, a)) {
              if ((ch.type === 'text_delta' && String(ch.delta || '').trim().length > 0) || ch.type === 'tool_call') {
                produced = true;
              }
              yield ch;
            }
            return;
          } catch (again) { err = again; }
        }
        if (produced || fallbackUsed) throw err;
        const fbRole = active.fallback || (active.role !== 'default' ? 'default' : null);
        const fb = fbRole ? clientFor(config, fbRole) : null;
        if (!fb || (fb.model === active.model && fb.provider === active.provider)) throw err;
        console.warn(`[router] route fallback: ${active.role} -> ${fb.role} (${err.message.slice(0, 120)})`);
        active = fb; fallbackUsed = true; reportedModel = null; announced = false;
        yield* step(active, a);
      }
    },
    /** {route, model, provider, fallback_used, latency_ms, tokens} for the log line and chat_messages.meta */
    meta() { return { ...info(), latency_ms: Date.now() - startedAt, tokens: { ...tokens } }; },
  };
}

