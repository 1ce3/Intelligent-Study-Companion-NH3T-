/**
 * Recommended material: tìm video + bài đọc cho một notebook rồi KIỂM CHỨNG từng mục trước khi hiện.
 * Path: src/module/external_hub/material_finder.js
 *
 * Nguồn (theo thứ tự): YouTube Data API v3 (YOUTUBE_API_KEY) cho video, Brave Search API (BRAVE_SEARCH_API_KEY)
 * cho bài đọc; thiếu khóa thì nhờ LLM gợi ý (dễ bịa link -> càng phải kiểm).
 * Kiểm chứng mỗi mục (chạy nền, kết quả lưu kèm mục):
 *   1. link sống: video -> oEmbed của YouTube trả 200; bài đọc -> GET trả 2xx (tối đa 3 lần chuyển hướng);
 *   2. tiêu đề khớp: tiêu đề thật của trang/video so với tiêu đề được gợi ý (trùng ≥ 50% từ);
 *   3. liên quan: tiêu đề + mô tả + đầu trang chứa từ khóa của bài đang học / notebook.
 * Mục không đạt bị loại. Chặn SSRF: chỉ https, tên miền phải phân giải ra IP công cộng (kiểm lại ở mỗi lần chuyển hướng).
 */
import { lookup as dnsLookup } from 'node:dns/promises';
import net from 'node:net';

const UA = 'StudyCompanion-LinkCheck/1.0';
const TIMEOUT_MS = 6000;
const MAX_BYTES = 300_000;
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'your', 'about', 'introduction', 'review', 'part', 'cont', 'week', 'lesson', 'chapter', 'notes', 'course']);

export const words = (s) => [...new Set(String(s || '').toLowerCase().normalize('NFC').split(/[^\p{L}\p{N}+#]+/u).filter((w) => w.length >= 3 && !STOP.has(w)))];
/** Độ trùng tiêu đề: tỉ lệ từ của tiêu đề ngắn hơn có trong tiêu đề kia (0..1) */
export function titleSimilarity(a, b) {
  const A = words(a), B = new Set(words(b));
  if (!A.length || !B.size) return 0;
  const [small, big] = A.length <= B.size ? [A, B] : [[...B], new Set(A)];
  return small.filter((w) => big.has(w)).length / small.length;
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:') && isPrivateIp(v.slice(7));
}
/** Chỉ https + tên miền phân giải ra IP công cộng. shortcut: kiểm DNS rồi fetch phân giải lại (khe DNS-rebinding nhỏ); muốn chặt hơn thì ghim IP qua agent riêng. */
export async function isPublicHttpsUrl(raw, lookup = dnsLookup) {
  let u;
  try { u = new URL(String(raw)); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port && u.port !== '443') return false;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (net.isIP(host)) return !isPrivateIp(host);
  try { const addrs = await lookup(host, { all: true }); return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address)); } catch { return false; }
}

async function timedFetch(fetchImpl, url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try { return await fetchImpl(url, { ...opts, signal: ctrl.signal, headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.5', ...(opts.headers || {}) } }); }
  finally { clearTimeout(t); }
}
async function readCapped(res) {
  const reader = res.body?.getReader?.();
  if (!reader) return (await res.text()).slice(0, MAX_BYTES);
  let out = '', size = 0;
  const dec = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length; out += dec.decode(value, { stream: true });
    if (size >= MAX_BYTES) { reader.cancel().catch(() => {}); break; }
  }
  return out;
}
const decodeEntities = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
const metaOf = (html, name) => decodeEntities(html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)`, 'i'))?.[1] || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, 'i'))?.[1] || '');

/** GET có kiểm SSRF ở mỗi bước chuyển hướng → {status, url, title, description, text} | null */
export async function fetchPage(url, { fetchImpl = fetch, lookup = dnsLookup } = {}) {
  let current = url;
  for (let hop = 0; hop <= 3; hop += 1) {
    if (!(await isPublicHttpsUrl(current, lookup))) return null;
    const res = await timedFetch(fetchImpl, current, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { current = new URL(res.headers.get('location'), current).href; continue; }
    if (!res.ok) return { status: res.status, url: current, title: '', description: '', text: '' };
    const html = /html|xml/i.test(res.headers.get('content-type') || '') ? await readCapped(res) : '';
    const title = metaOf(html, 'og:title') || decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
    const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 20_000);
    return { status: res.status, url: current, title, description: metaOf(html, 'og:description') || metaOf(html, 'description'), text };
  }
  return null;
}

const youtubeId = (url) => { try { const u = new URL(url); return /(^|\.)youtube\.com$/.test(u.hostname) ? u.searchParams.get('v') : u.hostname === 'youtu.be' ? u.pathname.slice(1) : null; } catch { return null; } };

/** Kiểm một mục → mục kèm `verification` (ok=false nghĩa là không được hiện) */
export async function verifyItem(item, keywords, deps = {}) {
  const { fetchImpl = fetch } = deps;
  const vid = item.type === 'video' ? youtubeId(item.url) : null;
  let live = false, realTitle = '', blob = '', status = 0;
  try {
    if (item.type === 'video') {
      if (!vid) throw new Error('not a YouTube link');
      const res = await timedFetch(fetchImpl, `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}`);
      status = res.status;
      if (res.ok) { const j = await res.json(); live = true; realTitle = j.title || ''; blob = `${j.title} ${j.author_name} ${item.description || ''}`; }
    } else {
      const page = await fetchPage(item.url, deps);
      status = page?.status || 0;
      if (page && page.status >= 200 && page.status < 300) { live = true; realTitle = page.title; blob = `${page.title} ${page.description} ${page.text}`; }
    }
  } catch { live = false; }
  const titleMatch = realTitle ? titleSimilarity(item.title || realTitle, realTitle) : 0;
  const hay = new Set(words(blob));
  const hits = keywords.filter((k) => hay.has(k));
  const relevance = keywords.length ? hits.length / keywords.length : 0;
  const ok = live && titleMatch >= 0.5 && hits.length > 0;
  return {
    ...item,
    title: realTitle || item.title,
    verification: { ok, live, status, title_match: Number(titleMatch.toFixed(2)), relevance: Number(relevance.toFixed(2)), matched: hits.slice(0, 6), checked_at: new Date().toISOString() },
  };
}

// ── nguồn gợi ý ────────────────────────────────────────────────────────────
async function youtubeSearch(q, key, fetchImpl) {
  const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=4&safeSearch=strict&q=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}`;
  const res = await timedFetch(fetchImpl, url);
  if (!res.ok) return [];
  return ((await res.json()).items || []).filter((i) => i.id?.videoId).map((i) => ({
    type: 'video', title: decodeEntities(i.snippet.title), url: `https://www.youtube.com/watch?v=${i.id.videoId}`, source: decodeEntities(i.snippet.channelTitle), description: decodeEntities(i.snippet.description), origin: 'youtube',
  }));
}
async function braveSearch(q, key, fetchImpl) {
  const res = await timedFetch(fetchImpl, `https://api.search.brave.com/res/v1/web/search?count=5&safesearch=strict&q=${encodeURIComponent(q)}`, { headers: { 'X-Subscription-Token': key, Accept: 'application/json' } });
  if (!res.ok) return [];
  return ((await res.json()).web?.results || []).map((r) => ({
    type: 'article', title: decodeEntities(r.title).replace(/<[^>]+>/g, ''), url: r.url, source: (() => { try { return new URL(r.url).hostname.replace(/^www\./, ''); } catch { return ''; } })(), description: decodeEntities(r.description || '').replace(/<[^>]+>/g, ''), origin: 'brave',
  }));
}
async function aiSuggest(aiClient, course, topics) {
  let raw = '';
  for await (const ch of aiClient.streamChatStep({
    messages: [
      { role: 'system', content: 'You recommend real study material. Output strictly valid JSON only.' },
      { role: 'user', content: `Course: "${course}". Topics: ${topics.map((t) => `"${t}"`).join(', ')}.\nSuggest up to 6 items: YouTube videos and articles/tutorials (official docs, university pages, well-known tutorial sites) that you are certain exist at that exact URL. Use the exact page or video title.\nJSON: [{"type":"video"|"article","title":"...","url":"https://...","source":"site or channel","why":"one sentence"}]` },
    ],
    tools: [], remainingTokens: 1500,
  })) if (ch?.type === 'text_delta') raw += ch.delta;
  try { const arr = JSON.parse(raw.match(/\[[\s\S]*\]/)?.[0] || '[]'); return Array.isArray(arr) ? arr.slice(0, 8).map((x) => ({ type: x.type === 'video' ? 'video' : 'article', title: String(x.title || ''), url: String(x.url || ''), source: String(x.source || ''), reason: String(x.why || ''), origin: 'ai' })) : []; } catch { return []; }
}

/**
 * Tìm + kiểm cho một notebook. topics: tên các bài sắp học (hoặc mục tiêu / tên notebook).
 * → { items: [đã đạt], rejected: số mục bị loại, checked_at }
 */
export async function findMaterial({ course, topics, env = process.env, aiClient = null, fetchImpl = fetch, lookup = dnsLookup, limit = 6 }) {
  const q = `${course} ${topics[0] || ''}`.trim();
  let candidates = [];
  if (env.YOUTUBE_API_KEY) candidates.push(...await youtubeSearch(q, env.YOUTUBE_API_KEY, fetchImpl).catch(() => []));
  if (env.BRAVE_SEARCH_API_KEY) candidates.push(...await braveSearch(`${q} tutorial`, env.BRAVE_SEARCH_API_KEY, fetchImpl).catch(() => []));
  if (!candidates.length && aiClient) candidates = await aiSuggest(aiClient, course, topics).catch(() => []);
  const seen = new Set();
  candidates = candidates.filter((c) => c.url && !seen.has(c.url) && seen.add(c.url)).slice(0, 12);
  const keywords = words(`${topics.join(' ')} ${course}`).slice(0, 12);
  const checked = await Promise.all(candidates.map((c) => verifyItem(c, keywords, { fetchImpl, lookup }).catch(() => null)));
  const good = checked.filter((c) => c?.verification.ok)
    .sort((a, b) => b.verification.relevance - a.verification.relevance)
    .slice(0, limit)
    .map((c, i) => ({ id: `${Date.now().toString(36)}_${i}`, course, reason: c.reason || (c.verification.matched.length ? `Covers ${c.verification.matched.slice(0, 3).join(', ')}` : ''), ...c }));
  return { items: good, rejected: checked.length - good.length, checked_at: new Date().toISOString() };
}
