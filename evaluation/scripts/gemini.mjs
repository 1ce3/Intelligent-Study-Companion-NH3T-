/** Minimal Gemini call (OpenAI-compatible endpoint) with back-off on 429/503. Key: GEMINI_API_KEY, or the placeholder used behind a key-injecting proxy. */
const URL_ = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function gemini({ model, messages, maxTokens = 2048, temperature, tries = 5, timeoutMs = 180000, json = false }) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    const t0 = Date.now();
    try {
      const r = await fetch(URL_, { method: 'POST', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GEMINI_API_KEY || 'proxy-injected'}` },
        body: JSON.stringify({ model, messages, max_tokens: maxTokens, ...(temperature !== undefined ? { temperature } : {}), ...(json ? { response_format: { type: 'json_object' } } : {}) }) });
      const body = await r.text();
      if (r.ok) { const j = JSON.parse(body); return { text: j.choices?.[0]?.message?.content || '', finish: j.choices?.[0]?.finish_reason, model: j.model, usage: j.usage, ms: Date.now() - t0, attempts: i + 1 }; }
      last = new Error(`HTTP ${r.status} ${body.replace(/\s+/g, ' ').slice(0, 300)}`); last.status = r.status;
      if (![429, 500, 503].includes(r.status) || /limit: 0/.test(body)) throw last;
      const wait = Number(body.match(/retry in ([\d.]+)s/i)?.[1]) || 5 * 2 ** i;
      await sleep(Math.min(60, wait) * 1000 + 500);
    } catch (e) { last = e; if (e.status && ![429, 500, 503].includes(e.status)) throw e; if (!e.status) await sleep(3000); }
  }
  throw last;
}
