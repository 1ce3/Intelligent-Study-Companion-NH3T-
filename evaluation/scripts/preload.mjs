/**
 * Loaded with `node --import` in front of the unmodified server.js. It changes no app file:
 *  1. MX look-ups: this container has no DNS, so signup would refuse every address. dns.resolveMx is replaced by a
 *     stub that answers for the made-up domain "aura-eval.dev". Everything else in email_policy.js still runs.
 *  2. If EVAL_LLM_LOG is set, every model call is logged (status, time, finish reason, tool names, pages in the prompt).
 *     Never logs headers or keys. EVAL_MIN_GAP_MS spaces the calls out.
 */
import dns from 'node:dns';
import { appendFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const stub = async () => [{ exchange: 'mx.aura-eval.dev', priority: 10 }];
dns.promises.resolveMx = stub; dns.resolveMx = (_d, cb) => cb(null, [{ exchange: 'mx.aura-eval.dev', priority: 10 }]);
syncBuiltinESMExports();

const LOG = process.env.EVAL_LLM_LOG;
const GAP = Number(process.env.EVAL_MIN_GAP_MS || 0);   // spacing between model calls, to stay under the 15 requests/minute of the free key (off for timing runs)
let nextAt = 0;
if (LOG) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url?.url || url);
    if (!/\/(chat\/completions|embeddings)/.test(u)) return real(url, init);
    if (GAP) { const at = Math.max(Date.now(), nextAt); nextAt = at + GAP; if (at > Date.now()) await new Promise((r) => setTimeout(r, at - Date.now())); }
    const t0 = Date.now();
    const req = (() => { try { return JSON.parse(init?.body); } catch { return {}; } })();
    const sys = String(req.messages?.[0]?.content || '');
    const lastUser = [...(req.messages || [])].reverse().find((m) => m.role === 'user');
    const rec = { ts: new Date().toISOString(), kind: u.includes('embeddings') ? 'embeddings' : 'chat', model: req.model, max_tokens: req.max_tokens,
      user: String(lastUser?.content || '').slice(0, 300), step: (req.messages || []).filter((m) => m.role === 'tool').length, tools_offered: (req.tools || []).map((t) => t.function?.name),
      excerpts: [...sys.matchAll(/<untrusted_document_content>\s*\[Source: ([^|\]]+) \| Page: (\d+)\]\s*([\s\S]*?)<\/untrusted_document_content>/g)].map((m) => ({ file: m[1].trim(), page: Number(m[2]), text: m[3].trim() })),
      zero_hits: sys.includes('found 0 excerpts') };
    let res;
    try { res = await real(url, init); } catch (e) { appendFileSync(LOG, `${JSON.stringify({ ...rec, error: e.message, ms: Date.now() - t0 })}\n`); throw e; }
    rec.status = res.status; rec.headers_ms = Date.now() - t0;
    if (!res.ok || !res.body) {
      const t = await res.clone().text().catch(() => '');
      appendFileSync(LOG, `${JSON.stringify({ ...rec, error_body: t.replace(/\s+/g, ' ').slice(0, 400), ms: Date.now() - t0 })}\n`);
      return res;
    }
    const [a, b] = res.body.tee();
    (async () => {
      const t = await new Response(b).text().catch(() => '');
      const finish = [...t.matchAll(/"finish_reason":\s*"(\w+)"/g)].at(-1)?.[1] || null;
      const called = t.split('\n').filter((l) => l.startsWith('data:') && l.includes('tool_calls')).flatMap((l) => { try { return (JSON.parse(l.slice(5)).choices?.[0]?.delta?.tool_calls || []).map((c) => ({ name: c.function?.name, args_chars: (c.function?.arguments || '').length })); } catch { return []; } });
      const usage = t.split('\n').filter((l) => l.includes('"usage"')).at(-1);
      let tok = null; try { tok = JSON.parse(usage.slice(5)).usage; } catch {}
      appendFileSync(LOG, `${JSON.stringify({ ...rec, finish, called, completion_tokens: tok?.completion_tokens, prompt_tokens: tok?.prompt_tokens, ms: Date.now() - t0 })}\n`);
    })();
    return new Response(a, { status: res.status, headers: res.headers });
  };
}
