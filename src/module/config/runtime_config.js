/**
 * Runtime config: non-secret settings from `app_settings` + provider keys from Supabase Vault,
 * cached for TTL_MS so a model or key change applies without a restart.
 *
 * Bootstrap secrets (DATABASE_URL, SESSION_SECRET) stay in the environment and never pass through here.
 * Fallback: if the DB has no usable LLM config, the .env LLM_* values are used and a warning names
 * the missing key (never a value).
 *
 * Shapes (also validated by validateSettingsPatch for PUT /api/admin/settings):
 *   llm_providers  {"<name>": {kind:"openai_compatible", base_url, secret_name}}
 *   llm_routes     {"<role>": {provider, model, fallback?: "<role>"|null}}
 *   quota_defaults {token_limit}
 *   redis          {rest_url, secret_name}
 */

export const TTL_MS = 60_000;
export const ROLES = Object.freeze(['default', 'router', 'reasoning', 'code', 'vision', 'planning', 'quiz', 'research']);
export const SETTING_KEYS = Object.freeze(['llm_providers', 'llm_routes', 'quota_defaults', 'redis']);
export const SECRET_NAME_RE = /^(provider|service):[a-z0-9_-]{1,32}:[a-z0-9_]{1,32}$/;
const PROVIDER_NAME_RE = /^[a-z0-9_-]{1,32}$/;
const MODEL_RE = /^[A-Za-z0-9._:/@-]{1,120}$/;
const MAX_PROVIDERS = 20;
const ENV_PROVIDER = 'env';

/** https anywhere, http only for localhost (Ollama / fake test server). */
function validUrl(u) {
  if (typeof u !== 'string' || u.length > 300) return false;
  try {
    const p = new URL(u);
    return p.protocol === 'https:' || (p.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(p.hostname));
  } catch { return false; }
}

/**
 * Validates a PUT /api/admin/settings body against the current settings.
 * → {ok:true, value:{key: value}} | {ok:false, error}
 */
export function validateSettingsPatch(body, current = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Body must be an object' };
  const keys = Object.keys(body);
  if (!keys.length) return { ok: false, error: 'Nothing to update' };
  const unknown = keys.filter((k) => !SETTING_KEYS.includes(k));
  if (unknown.length) return { ok: false, error: `Unknown setting: ${unknown[0].slice(0, 40)}` };
  const out = {};

  if ('llm_providers' in body) {
    const p = body.llm_providers;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, error: 'llm_providers must be an object' };
    const names = Object.keys(p);
    if (names.length > MAX_PROVIDERS) return { ok: false, error: `At most ${MAX_PROVIDERS} providers` };
    out.llm_providers = {};
    for (const name of names) {
      const v = p[name];
      if (!PROVIDER_NAME_RE.test(name)) return { ok: false, error: `Invalid provider name: ${name.slice(0, 40)}` };
      if (!v || typeof v !== 'object') return { ok: false, error: `Provider ${name} must be an object` };
      if ((v.kind ?? 'openai_compatible') !== 'openai_compatible') return { ok: false, error: `Provider ${name}: kind must be openai_compatible` };
      if (!validUrl(v.base_url)) return { ok: false, error: `Provider ${name}: base_url must be an https URL (≤ 300 chars)` };
      if (!SECRET_NAME_RE.test(String(v.secret_name || ''))) return { ok: false, error: `Provider ${name}: secret_name must look like provider:${name}:api_key` };
      out.llm_providers[name] = { kind: 'openai_compatible', base_url: v.base_url.replace(/\/+$/, ''), secret_name: v.secret_name };
    }
  }

  if ('llm_routes' in body) {
    const r = body.llm_routes;
    if (!r || typeof r !== 'object' || Array.isArray(r)) return { ok: false, error: 'llm_routes must be an object' };
    const providers = out.llm_providers || current.llm_providers || {};
    out.llm_routes = {};
    for (const role of Object.keys(r)) {
      const v = r[role];
      if (!ROLES.includes(role)) return { ok: false, error: `Unknown role: ${role.slice(0, 40)} (roles: ${ROLES.join(', ')})` };
      if (!v || typeof v !== 'object') return { ok: false, error: `Route ${role} must be an object` };
      if (!providers[v.provider]) return { ok: false, error: `Route ${role}: unknown provider ${String(v.provider).slice(0, 40)}` };
      if (!MODEL_RE.test(String(v.model || ''))) return { ok: false, error: `Route ${role}: invalid model id` };
      const fallback = v.fallback ?? null;
      if (fallback !== null && (!ROLES.includes(fallback) || fallback === role)) return { ok: false, error: `Route ${role}: invalid fallback` };
      out.llm_routes[role] = { provider: v.provider, model: v.model, fallback };
    }
    if (!out.llm_routes.default) return { ok: false, error: 'llm_routes must include a default route' };
  }

  if ('quota_defaults' in body) {
    const t = body.quota_defaults?.token_limit;
    if (!Number.isInteger(t) || t < 1000 || t > 10_000_000) return { ok: false, error: 'quota_defaults.token_limit must be an integer 1000–10000000' };
    out.quota_defaults = { token_limit: t };
  }

  if ('redis' in body) {
    const v = body.redis;
    if (!v || !validUrl(v.rest_url) || !SECRET_NAME_RE.test(String(v.secret_name || ''))) {
      return { ok: false, error: 'redis must be {rest_url: https URL, secret_name: service:redis:rest_token}' };
    }
    out.redis = { rest_url: v.rest_url, secret_name: v.secret_name };
  }
  return { ok: true, value: out };
}

/**
 * @param {Object} deps
 * @param {Object} deps.storage - getAppSettings / getSecrets (Postgres or memory)
 * @param {Object} [deps.env=process.env] - fallback LLM_* values
 * @param {number} [deps.ttlMs=TTL_MS]
 * @param {Function} [deps.warn=console.warn]
 * @param {Function} [deps.now=Date.now]
 */
export function createRuntimeConfig({ storage, env = process.env, ttlMs = TTL_MS, warn = console.warn, now = Date.now } = {}) {
  let cached = null;
  let loadedAt = 0;
  let inflight = null;
  const warned = new Set();
  const warnOnce = (msg) => { if (!warned.has(msg)) { warned.add(msg); warn(`[config] ${msg}`); } };

  function envFallback(reason) {
    const missing = ['LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL'].filter((k) => !env[k]);
    if (reason) warnOnce(`${reason} – falling back to .env LLM_* values${missing.length ? ` (also missing in .env: ${missing.join(', ')})` : ''}`);
    if (!env.LLM_API_KEY || !env.LLM_MODEL) return { providers: {}, routes: {}, source: 'none' };
    return {
      providers: { [ENV_PROVIDER]: { kind: 'openai_compatible', base_url: env.LLM_BASE_URL || 'https://api.openai.com/v1', secret_name: null, api_key: env.LLM_API_KEY } },
      routes: { default: { provider: ENV_PROVIDER, model: env.LLM_MODEL, fallback: null } },
      source: 'env',
    };
  }

  async function load() {
    let settings = {};
    try { settings = (await storage.getAppSettings?.()) || {}; }
    catch (err) { warnOnce(`app_settings unavailable (${err.code || err.message})`); }

    const base = { quotaDefaults: settings.quota_defaults || null, redis: settings.redis || null, settingsRaw: settings };
    const providersCfg = settings.llm_providers;
    const routesCfg = settings.llm_routes;
    if (!providersCfg || !routesCfg?.default) {
      return { ...base, ...envFallback(`app_settings.${!providersCfg ? 'llm_providers' : 'llm_routes.default'} missing`) };
    }

    const names = [...new Set(Object.values(providersCfg).map((p) => p.secret_name).filter(Boolean))];
    if (base.redis?.secret_name) names.push(base.redis.secret_name);
    let secrets = {};
    try { secrets = (await storage.getSecrets?.(names)) || {}; }
    catch (err) { warnOnce(`Vault unavailable (${err.code || err.message})`); }

    const providers = {};
    for (const [name, p] of Object.entries(providersCfg)) {
      const key = secrets[p.secret_name];
      if (!key) { warnOnce(`Vault secret ${p.secret_name} missing – provider ${name} disabled`); continue; }
      providers[name] = { ...p, api_key: key };
    }
    const routes = {};
    for (const [role, r] of Object.entries(routesCfg)) {
      if (providers[r.provider]) routes[role] = r;
      else warnOnce(`route ${role} uses provider ${r.provider} which has no key – route disabled`);
    }
    if (!routes.default) return { ...base, ...envFallback('default route has no usable provider') };
    const redisToken = base.redis?.secret_name ? secrets[base.redis.secret_name] : null;
    return { ...base, providers, routes, redisToken: redisToken || null, source: 'db' };
  }

  return {
    /** → {providers:{name:{base_url, api_key,...}}, routes:{role:{provider, model, fallback}}, quotaDefaults, source} */
    async get() {
      const reload = () => (inflight ||= load().then((c) => { cached = c; loadedAt = now(); return c; }).finally(() => { inflight = null; }));
      const age = now() - loadedAt;
      if (cached && age < ttlMs) {
        // làm mới trước khi hết hạn, chạy nền: request không phải chờ 2 câu đọc DB (app_settings + Vault) mỗi phút
        if (age > ttlMs * 0.8) reload().catch(() => {});
        return cached;
      }
      return reload();
    },
    /** Drop the cache (after an admin write) so the next get() reloads. */
    invalidate() { cached = null; loadedAt = 0; },
  };
}
