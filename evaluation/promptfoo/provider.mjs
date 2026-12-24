/**
 * promptfoo custom provider with three modes (config.mode):
 *   app        : the study app, through its own HTTP API (new account, notebook and PDF upload per question)
 *   plain      : the same model, the question only
 *   plain_doc  : the same model, with the full text of the same notebook files pasted into the prompt
 * Every reply is appended to a JSONL file as soon as it arrives; a rerun reuses finished replies.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chat, docsOf, newUser, setupNotebook, EVAL } from '../scripts/app.mjs';
import { gemini } from '../scripts/gemini.mjs';
const MODEL = 'gemini-flash-lite-latest';
export const SYSTEM_PLAIN = 'You are a helpful study assistant. Answer in the language of the question.';
export const SYSTEM_DOC = 'You are a helpful study assistant. Answer in the language of the question. Answer from the course documents below and name the file and page you used. If the documents do not cover the question, say so.';
const docText = (nb) => docsOf(nb).map((d) => `=== ${d.file} ===\n${readFileSync(join(EVAL, 'datasets/documents', d.file.replace('.pdf', '.txt')), 'utf8')}`).join('\n');
export default class {
  constructor(o) { this.mode = o.config.mode; }
  id() { return this.mode; }
  async callApi(_prompt, ctx) {
    const item = JSON.parse(ctx.vars.item), file = join(process.env.EVAL_RAW_DIR, `answers_${this.mode}.jsonl`);
    const done = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((r) => r.id === item.id && r.answer && !r.error) : null;
    if (done) return { output: done.answer, metadata: { citations: done.citations || [] } };
    const rec = { id: item.id, mode: this.mode, ts: new Date().toISOString() };
    try {
      if (this.mode === 'app') {
        const url = process.env.EVAL_APP_URL, u = await newUser(url, 'qa');
        await setupNotebook(url, u, item.notebook);
        const r = await chat(url, u, `qa-${item.id}`, { message: item.q, course_tag: item.notebook, mode: 'answer' });
        Object.assign(rec, { answer: r.answer, citations: r.citations, widgets: r.widgets.map((w) => ({ type: w.type, status: w.status })), finish: r.finish, ttft_ms: r.ttft_ms, total_ms: r.total_ms, ...(r.errors.length ? { error: r.errors.join(' | ') } : {}) });
      } else {
        const system = this.mode === 'plain' ? SYSTEM_PLAIN : `${SYSTEM_DOC}\n\n${docText(item.notebook)}`;
        const r = await gemini({ model: MODEL, maxTokens: 2048, messages: [{ role: 'system', content: system }, { role: 'user', content: item.q }] });
        Object.assign(rec, { answer: r.text, finish: r.finish, model: r.model, total_ms: r.ms, usage: r.usage && { prompt: r.usage.prompt_tokens, completion: r.usage.completion_tokens } });
      }
    } catch (e) { rec.error = e.message; }
    appendFileSync(file, `${JSON.stringify(rec)}\n`);
    return rec.error && !rec.answer ? { error: rec.error } : { output: rec.answer, metadata: { citations: rec.citations || [] } };
  }
}
