/**
 * Read-only check of the configured routes against each provider: GET <base_url>/models with the Vault key,
 * then reports whether each route's model id is listed. When a provider has no /models listing, sends a
 * 1-token chat probe to that model instead.
 * Prints provider names, model ids, HTTP status and provider error text with any key-like string redacted.
 *
 * Run in src/module (after migrate_env_to_vault.js):  node --env-file=.env db/check_models.js
 */

import { createPostgresStorage } from './postgres_storage.js';
import { createRuntimeConfig } from '../config/runtime_config.js';

const storage = createPostgresStorage();
const redact = (s, key) => String(s).split(key).join('[key]').replace(/[A-Za-z0-9_\-.]{24,}/g, '[redacted]').slice(0, 160);

try {
  const cfg = await createRuntimeConfig({ storage, env: {}, warn: (m) => console.log(m) }).get();
  if (cfg.source !== 'db') { console.log(`config source is "${cfg.source}" – run migrate_env_to_vault.js first`); process.exit(1); }

  const listed = {};
  for (const [name, p] of Object.entries(cfg.providers)) {
    try {
      const res = await fetch(`${p.base_url}/models`, { headers: { Authorization: `Bearer ${p.api_key}` }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) { console.log(`${name}: /models HTTP ${res.status} ${redact(await res.text(), p.api_key)}`); continue; }
      const j = await res.json();
      listed[name] = new Set((j.data || j.models || []).map((m) => String(m.id || m.name || '').replace(/^models\//, '')));
      console.log(`${name}: /models OK (${listed[name].size} models)`);
    } catch (err) { console.log(`${name}: /models ${err.name}`); }
  }

  for (const [role, r] of Object.entries(cfg.routes)) {
    const p = cfg.providers[r.provider];
    if (listed[r.provider]?.has(r.model)) { console.log(`route ${role}: ${r.provider} ${r.model} – listed`); continue; }
    // not listed (or no listing): tiny live probe
    try {
      const res = await fetch(`${p.base_url}/chat/completions`, {
        method: 'POST', signal: AbortSignal.timeout(30000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.api_key}` },
        body: JSON.stringify({ model: r.model, messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 5 }),
      });
      const body = await res.text();
      let answeredBy = '';
      try { answeredBy = JSON.parse(body).model || ''; } catch {}
      console.log(`route ${role}: ${r.provider} ${r.model} – ${res.ok ? `probe OK${answeredBy ? ` (answered by ${answeredBy})` : ''}` : `probe HTTP ${res.status} ${redact(body, p.api_key)}`}`);
    } catch (err) { console.log(`route ${role}: ${r.provider} ${r.model} – probe ${err.name}`); }
  }
} finally {
  await storage.close();
}
