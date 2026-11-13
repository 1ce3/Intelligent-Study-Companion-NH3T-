// Kiểm thử richText() trong js/markdown.js (không cần trình duyệt).
// Chạy: node --test Frontend/tests/markdown.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "AI_study_assistant", "js");
// lấy đúng hàm esc() từ core.js để test dùng cùng cách escape với ứng dụng
const escLine = fs.readFileSync(path.join(root, "core.js"), "utf8").match(/^const esc = .*$/m)[0];
const ctx = vm.createContext({});
vm.runInContext(escLine.replace(/^const /, "var ") + "\n" + fs.readFileSync(path.join(root, "markdown.js"), "utf8"), ctx);
const md = (s) => vm.runInContext(`richText(${JSON.stringify(s)})`, ctx);

test("headings, bold, italic, inline code, hr", () => {
  assert.equal(md("## 2. Các phép toán"), "<h4>2. Các phép toán</h4>");
  assert.equal(md("**Hợp** và *giao* và `x+1`"), "<p><strong>Hợp</strong> và <em>giao</em> và <code>x+1</code></p>");
  assert.equal(md("a\n\n---\n\nb"), "<p>a</p><hr><p>b</p>");
});

test("lists: unordered, ordered, nested by indent", () => {
  assert.equal(md("- a\n- b"), "<ul><li>a</li><li>b</li></ul>");
  assert.equal(md("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>");
  assert.equal(md("* a\n  * b"), '<ul><li>a</li><li class="l1">b</li></ul>');
});

test("inline and display math become .math placeholders with escaped TeX", () => {
  assert.equal(md("Nếu $|A| = n$ thì"), '<p>Nếu <span class="math" data-tex="|A| = n">|A| = n</span> thì</p>');
  assert.equal(md("$$A \\cup B = \\{x \\mid x \\in A\\}$$"),
    '<div class="math display" data-tex="A \\cup B = \\{x \\mid x \\in A\\}">A \\cup B = \\{x \\mid x \\in A\\}</div>');
  assert.match(md("\\(a<b\\)"), /data-tex="a&lt;b"/);
  // markdown must not touch the inside of a formula
  assert.match(md("$a*b*c$"), /data-tex="a\*b\*c"/);
});

test("prices are not math", () => {
  assert.equal(md("costs $5 and $10"), "<p>costs $5 and $10</p>");
});

test("tables and fenced code", () => {
  assert.equal(md("| a | b |\n|---|---|\n| 1 | **2** |"),
    '<div class="md-table"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td><strong>2</strong></td></tr></tbody></table></div>');
  assert.equal(md("```js\nif (a < b) x = '*y*';\n```"), "<pre><code>if (a &lt; b) x = &#39;*y*&#39;;</code></pre>");
});

test("XSS: raw HTML is escaped, only http(s) links are linked", () => {
  assert.equal(md('<img src=x onerror="alert(1)">'), "<p>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>");
  assert.equal(md("[x](javascript:alert(1))"), "<p>[x](javascript:alert(1))</p>");
  assert.equal(md('[ok](https://a.b/"onmouseover=)'), '<p><a href="https://a.b/&quot;onmouseover=" target="_blank" rel="noopener noreferrer">ok</a></p>');
  assert.match(md('$"><script>$'), /data-tex="&quot;&gt;&lt;script&gt;"/);
});
