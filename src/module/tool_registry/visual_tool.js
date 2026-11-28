/**
 * Công cụ `create_visual`: trợ lý vẽ biểu đồ / sơ đồ / hình minh họa thay vì chỉ viết chữ.
 * Đăng ký từ server.js: `toolRegistry.registerTool(CREATE_VISUAL_TOOL_SCHEMA, createVisualHandler())`.
 *
 *   bar · line · pie   : số liệu (labels + series) -> frontend tự vẽ SVG theo màu của app (js/visuals.js)
 *   timeline           : các mốc theo thứ tự
 *   flow               : sơ đồ khối (nodes + edges), frontend xếp tầng
 *   svg                : hình tự do. Server lọc theo danh sách cho phép (không script, không on*, không link ngoài);
 *                        frontend còn đặt trong iframe sandbox không có allow-scripts + CSP default-src 'none' (2 lớp).
 * Dữ liệu sai / quá lớn -> trả lỗi cho trợ lý (không có widget).
 */

const KINDS = ['bar', 'line', 'pie', 'timeline', 'flow', 'svg'];
const MAX_POINTS = 24, MAX_SERIES = 4, MAX_NODES = 30, MAX_SVG = 20_000;

export const CREATE_VISUAL_TOOL_SCHEMA = Object.freeze({
  name: 'create_visual',
  description:
    'Draws a visual in the chat when a picture explains better than text: a chart (bar, line, pie) for numbers, ' +
    'a timeline for ordered steps or events, a flow diagram for processes, call graphs or structures, or a small SVG illustration. ' +
    'Prefer bar/line/pie/timeline/flow (drawn in the app\'s style); use svg only for drawings those cannot express. ' +
    'Keep labels short. Only plot numbers that come from the student\'s files or that you are certain of.',
  parameters: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: KINDS },
      title: { type: 'string' },
      caption: { type: 'string', description: 'One sentence explaining what to notice' },
      labels: { type: 'array', items: { type: 'string' }, description: 'bar/line/pie: category or x-axis labels' },
      series: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, values: { type: 'array', items: { type: 'number' } } }, required: ['values'] } },
      items: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, detail: { type: 'string' } }, required: ['label'] }, description: 'timeline steps in order' },
      nodes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' } }, required: ['id', 'label'] } },
      edges: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } }, required: ['from', 'to'] } },
      svg: { type: 'string', description: 'svg only: a complete <svg> element with a viewBox, no scripts or external links' },
    },
    required: ['kind', 'title'],
    additionalProperties: false,
  },
});

// ── lọc SVG theo danh sách cho phép ─────────────────────────────────────────
const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'title', 'desc',
  'defs', 'lineargradient', 'radialgradient', 'stop', 'marker', 'clippath', 'mask', 'pattern', 'use', 'symbol']);
const SVG_ATTRS = new Set(['viewbox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'transform',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
  'opacity', 'font-size', 'font-weight', 'font-family', 'font-style', 'text-anchor', 'dominant-baseline', 'dx', 'dy', 'id', 'class',
  'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'markerwidth', 'markerheight', 'refx', 'refy', 'orient',
  'marker-start', 'marker-mid', 'marker-end', 'clip-path', 'mask', 'patternunits', 'preserveaspectratio', 'href', 'xlink:href', 'xmlns', 'xmlns:xlink', 'role', 'aria-label']);
const DROP_WITH_CONTENT = /<(script|style|foreignobject|iframe|object|embed|audio|video|image|a)\b[\s\S]*?<\/\1\s*>/gi;

export function sanitizeSvg(raw) {
  let s = String(raw || '').slice(0, MAX_SVG)
    .replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<![^>]*>/g, '').replace(/<\?[\s\S]*?\?>/g, '')
    .replace(DROP_WITH_CONTENT, '');
  const out = [];
  let last = 0;
  const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
  for (let m; (m = TAG.exec(s));) {
    out.push(s.slice(last, m.index).replace(/</g, '&lt;'));   // chữ giữa các thẻ: không cho lọt thẻ lạ
    last = TAG.lastIndex;
    const [, close, nameRaw, attrs, selfClose] = m;
    const name = nameRaw.toLowerCase();
    if (!SVG_TAGS.has(name)) continue;
    if (close) { out.push(`</${nameRaw}>`); continue; }
    const kept = [];
    for (const a of attrs.matchAll(/([^\s=>/]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      const key = a[1].toLowerCase(), val = a[3] ?? a[4] ?? a[5] ?? '';
      if (!SVG_ATTRS.has(key) || key.startsWith('on')) continue;
      if ((key === 'href' || key === 'xlink:href') && !/^#[\w-]+$/.test(val)) continue;          // chỉ liên kết nội bộ
      if (/url\(\s*(?!['"]?#)/i.test(val) || /javascript:|data:/i.test(val)) continue;           // url(#id) được, url ngoài thì không
      kept.push(`${a[1]}="${val.replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`);
    }
    out.push(`<${nameRaw}${kept.length ? ' ' + kept.join(' ') : ''}${selfClose ? '/' : ''}>`);
  }
  out.push(s.slice(last).replace(/</g, '&lt;'));
  const clean = out.join('').trim();
  return /^<svg\b/i.test(clean) ? clean : null;
}

// ── kiểm dữ liệu ───────────────────────────────────────────────────────────
const str = (v, n = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const fail = (message) => ({ status: 'error', message });

export function createVisualHandler() {
  return async (args) => {
    const kind = KINDS.includes(args.kind) ? args.kind : null;
    if (!kind) return fail(`kind must be one of ${KINDS.join(', ')}`);
    const base = { widget_type: 'visual', kind, title: str(args.title, 120), caption: str(args.caption, 300) };

    if (kind === 'bar' || kind === 'line' || kind === 'pie') {
      const labels = (args.labels || []).slice(0, MAX_POINTS).map((l) => str(l, 40));
      const series = (args.series || []).slice(0, kind === 'pie' ? 1 : MAX_SERIES).map((s, i) => ({
        name: str(s.name || `Series ${i + 1}`, 40),
        values: labels.map((_, k) => Number(s.values?.[k])),
      }));
      if (labels.length < 2 || !series.length) return fail('A chart needs at least 2 labels and one series of numbers.');
      if (series.some((s) => s.values.some((v) => !Number.isFinite(v)))) return fail('Every series needs one finite number per label.');
      if (kind === 'pie' && series[0].values.some((v) => v < 0)) return fail('Pie values cannot be negative.');
      return { ui_widget: { ...base, labels, series } };
    }
    if (kind === 'timeline') {
      const items = (args.items || []).slice(0, MAX_POINTS).map((it) => ({ label: str(it.label, 80), detail: str(it.detail, 200) })).filter((it) => it.label);
      if (items.length < 2) return fail('A timeline needs at least 2 items.');
      return { ui_widget: { ...base, items } };
    }
    if (kind === 'flow') {
      const nodes = (args.nodes || []).slice(0, MAX_NODES).map((n) => ({ id: str(n.id, 40), label: str(n.label, 60) })).filter((n) => n.id && n.label);
      const ids = new Set(nodes.map((n) => n.id));
      const edges = (args.edges || []).slice(0, MAX_NODES * 2).map((e) => ({ from: str(e.from, 40), to: str(e.to, 40), label: str(e.label, 30) }))
        .filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
      if (nodes.length < 2) return fail('A flow diagram needs at least 2 nodes.');
      return { ui_widget: { ...base, nodes, edges } };
    }
    const svg = sanitizeSvg(args.svg);
    if (!svg) return fail('svg must be a single <svg> element (no scripts, external links or HTML).');
    return { ui_widget: { ...base, svg } };
  };
}
