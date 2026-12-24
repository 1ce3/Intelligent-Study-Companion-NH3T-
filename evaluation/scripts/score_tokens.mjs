/** Tokens per model call as reported by the provider (from the call logs).   node scripts/score_tokens.mjs <label> */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVAL, SCRATCH } from './app.mjs';
const label = process.argv[2], out = {};
for (const part of ['answers', 'tools']) { const f = join(SCRATCH, `llm_${part}_${label}.jsonl`); if (!existsSync(f)) continue;
  const l = readFileSync(f, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)), ok = l.filter((x) => x.status === 200 && x.prompt_tokens), m = (a) => Math.round(a.reduce((s, x) => s + x, 0) / a.length);
  out[part] = { calls: l.length, ok: ok.length, rate_limited_429: l.filter((x) => x.status === 429).length, overloaded_503: l.filter((x) => x.status === 503).length, stopped_at_token_limit: l.filter((x) => x.finish === 'length').length, mean_prompt_tokens: m(ok.map((x) => x.prompt_tokens)), mean_first_call_prompt_tokens: m(ok.filter((x) => x.step === 0).map((x) => x.prompt_tokens)), mean_completion_tokens: m(ok.map((x) => x.completion_tokens || 0)) }; }
writeFileSync(join(EVAL, 'results', label, 'tokens.json'), JSON.stringify(out, null, 1)); console.log(out);
