/**
 * One-time: move LLM config out of .env.
 *   - .env LLM_API_KEY            -> Vault secret provider:gemini:api_key
 *   - .env LLM_BASE_URL/LLM_MODEL -> app_settings.llm_providers.gemini / the Gemini routes
 *   - then asks (hidden input, nothing echoed or written to disk) for the other provider keys;
 *     press Enter to skip one. Each key goes straight into Vault.
 *   - writes app_settings.llm_providers, llm_routes and quota_defaults (unless llm_routes already exists; --force overwrites)
 * Prints only "migrated: <name>" (and "skipped: <name>"). Never prints a value.
 *
 * Needs migration 002 applied. Run in src/module:
 *   node --env-file=.env db/migrate_env_to_vault.js            (interactive)
 *   node --env-file=.env db/migrate_env_to_vault.js --no-prompt (only the .env values)
 *
 * Replacing a key later (e.g. after rotation): Admin Settings -> Secrets -> Replace, or re-run this script
 * and paste only that key (Enter skips the rest).
 */

import { createPostgresStorage } from './postgres_storage.js';

const args = new Set(process.argv.slice(2));
const env = process.env;
if (!env.DATABASE_URL) { console.error('DATABASE_URL is not set'); process.exit(1); }

// Non-secret provider endpoints (OpenAI-compatible). Gemini's comes from .env when present.
const PROVIDERS = {
  gemini: { base_url: (env.LLM_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, ''), secret_name: 'provider:gemini:api_key' },
  groq: { base_url: 'https://api.groq.com/openai/v1', secret_name: 'provider:groq:api_key' },
  openrouter: { base_url: 'https://openrouter.ai/api/v1', secret_name: 'provider:openrouter:api_key' },
  cohere: { base_url: 'https://api.cohere.ai/compatibility/v1', secret_name: 'provider:cohere:api_key' },
};
const GEMINI_MODEL = env.LLM_MODEL || 'gemini-flash-lite-latest';
// Agreed routing table. `fallback` names another ROLE (one retry, on errors before any output).
const ROUTES = {
  router: { provider: 'groq', model: 'openai/gpt-oss-20b', fallback: null },
  default: { provider: 'groq', model: 'openai/gpt-oss-20b', fallback: 'planning' },        // -> Gemini flash-lite
  reasoning: { provider: 'openrouter', model: 'deepseek/deepseek-r1-0528', fallback: 'default' },
  code: { provider: 'cohere', model: 'north-mini-code-1.0', fallback: 'reasoning' },
  vision: { provider: 'gemini', model: GEMINI_MODEL, fallback: 'default' },
  planning: { provider: 'gemini', model: GEMINI_MODEL, fallback: 'quiz' },                // -> Groq Llama 3.3 70B
  quiz: { provider: 'groq', model: 'llama-3.3-70b-versatile', fallback: 'default' },
  // research: not set -> answered by `default` until a search provider exists
};

/** Reads one line from the terminal without echoing it. */
function askHidden(question) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    stdout.write(question);
    if (!stdin.isTTY) {                       // piped input: read one line (pipes are not echoed)
      let buf = '';
      const onData = (d) => {
        buf += d;
        const nl = buf.indexOf('\n');
        if (nl >= 0) { stdin.off('data', onData); stdin.pause(); stdout.write('\n'); resolve(buf.slice(0, nl).trim()); }
      };
      stdin.setEncoding('utf8'); stdin.on('data', onData); stdin.resume();
      return;
    }
    let value = '';
    stdin.setRawMode(true); stdin.setEncoding('utf8'); stdin.resume();
    const onKey = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(false); stdin.pause(); stdin.off('data', onKey); stdout.write('\n'); resolve(value.trim());
      } else if (ch === '\u0003') { stdout.write('\n'); process.exit(130); }
      else if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
      else value += ch;
    };
    stdin.on('data', onKey);
  });
}

const storage = createPostgresStorage();
try {
  const keys = [];
  if (env.LLM_API_KEY) keys.push(['gemini', env.LLM_API_KEY]);
  else console.log('skipped: provider:gemini:api_key (LLM_API_KEY not in .env)');

  if (!args.has('--no-prompt')) {
    for (const name of ['groq', 'openrouter', 'cohere', ...(env.LLM_API_KEY ? [] : ['gemini'])]) {
      const v = await askHidden(`${name} API key (Enter to skip): `);
      if (!v) { console.log(`skipped: ${PROVIDERS[name].secret_name}`); continue; }
      if (/\s/.test(v) || v.length > 500) { console.log(`skipped: ${PROVIDERS[name].secret_name} (not a valid key)`); continue; }
      keys.push([name, v]);
    }
  }
  for (const [name, value] of keys) {
    await storage.setSecret(PROVIDERS[name].secret_name, value);
    console.log(`migrated: ${PROVIDERS[name].secret_name}`);
  }

  const current = await storage.getAppSettings();
  if (current.llm_routes && !args.has('--force')) {
    console.log('skipped: app_settings.llm_routes (already set; --force to overwrite)');
  } else {
    const providers = Object.fromEntries(Object.entries(PROVIDERS).map(([n, p]) => [n, { kind: 'openai_compatible', ...p }]));
    await storage.setAppSetting('llm_providers', providers);
    console.log('migrated: app_settings.llm_providers');
    await storage.setAppSetting('llm_routes', ROUTES);
    console.log('migrated: app_settings.llm_routes');
  }
  if (!current.quota_defaults) {
    await storage.setAppSetting('quota_defaults', { token_limit: 200000 });
    console.log('migrated: app_settings.quota_defaults');
  }
} catch (err) {
  console.error(`failed: ${err.code || err.message}`);
  process.exitCode = 1;
} finally {
  await storage.close();
}
