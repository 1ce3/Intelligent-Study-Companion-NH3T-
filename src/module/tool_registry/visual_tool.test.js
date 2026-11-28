// create_visual: dữ liệu biểu đồ được kiểm, SVG tự do được lọc sạch script / link ngoài.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVisualHandler, sanitizeSvg } from './visual_tool.js';

test('sanitizeSvg keeps drawing elements and strips scripts, handlers, external links and HTML', () => {
  const dirty = `<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script>
    <rect x="1" y="1" width="8" height="8" fill="url(#g)" style="fill:red"/>
    <a href="https://evil.example"><text x="1" y="5">click</text></a>
    <image href="https://evil.example/x.png"/><use href="#ok"/><use href="https://evil.example/s.svg#x"/>
    <foreignObject><div>html</div></foreignObject><circle cx="5" cy="5" r="2" fill="url(https://evil.example/p)"/></svg>`;
  const clean = sanitizeSvg(dirty);
  assert.match(clean, /^<svg viewBox="0 0 10 10">/);
  assert.match(clean, /<rect x="1" y="1" width="8" height="8" fill="url\(#g\)"\/>/);   // style bị bỏ, url(#id) giữ
  assert.match(clean, /<use href="#ok"\/>/);
  for (const bad of ['onload', 'script', 'alert', 'evil.example', 'foreignObject', '<div', 'style=', 'click']) assert.ok(!clean.includes(bad), `still contains ${bad}`);
  assert.equal(sanitizeSvg('<div>not svg</div>'), null);
});

test('create_visual validates chart data and returns a widget', async () => {
  const run = createVisualHandler();
  const ok = await run({ kind: 'bar', title: 'Sort comparisons (n = 1000)', labels: ['Bubble', 'Merge', 'Quick'], series: [{ name: 'Comparisons', values: [499500, 8977, 11000] }] });
  assert.equal(ok.ui_widget.widget_type, 'visual');
  assert.deepEqual(ok.ui_widget.series[0].values, [499500, 8977, 11000]);
  assert.equal((await run({ kind: 'bar', title: 'x', labels: ['a', 'b'], series: [{ values: [1, 'oops'] }] })).status, 'error');
  assert.equal((await run({ kind: 'pie', title: 'x', labels: ['a', 'b'], series: [{ values: [1, -2] }] })).status, 'error');
  const flow = await run({ kind: 'flow', title: 'Recursion', nodes: [{ id: 'f3', label: 'fact(3)' }, { id: 'f2', label: 'fact(2)' }], edges: [{ from: 'f3', to: 'f2' }, { from: 'f3', to: 'ghost' }] });
  assert.equal(flow.ui_widget.edges.length, 1);   // cạnh trỏ tới nút không có bị bỏ
  assert.equal((await run({ kind: 'svg', title: 'x', svg: '<p>no</p>' })).status, 'error');
});
