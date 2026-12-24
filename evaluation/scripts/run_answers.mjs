/** Part 1.  node scripts/run_answers.mjs <baseline|after> [app-only] */
import { spawnSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, EVAL, SCRATCH } from './app.mjs';
const [label, only] = process.argv.slice(2);
const dir = join(EVAL, 'results', label); mkdirSync(dir, { recursive: true });
const app = await startApp({ port: 8131, llmLog: join(SCRATCH, `llm_answers_${label}.jsonl`) });
const code = await new Promise((res) => spawn('npx', ['promptfoo', 'eval', '-c', 'promptfoo/promptfooconfig.yaml', '--no-cache', '--no-table', '--no-progress-bar', '-j', '2', '-o', join(SCRATCH, `promptfoo_${label}.json`), ...(only ? ['--filter-providers', '^app$'] : [])],
  { cwd: EVAL, stdio: 'inherit', env: { ...process.env, EVAL_APP_URL: app.url, EVAL_RAW_DIR: dir, PROMPTFOO_DISABLE_TELEMETRY: '1', PROMPTFOO_DISABLE_UPDATE: '1', PROMPTFOO_DISABLE_REMOTE_GENERATION: 'true', PROMPTFOO_CONFIG_DIR: join(SCRATCH, 'promptfoo') } }).on('exit', res));
app.stop();
console.log('promptfoo exit code', code, '(100 = some tests failed)');
