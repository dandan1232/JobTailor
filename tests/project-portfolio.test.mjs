import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exports = {};
const source = readFileSync(new URL("../lib/project-portfolio.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports });
const { portfolioHtml } = exports;
const image = "data:image/webp;base64,AAAA";
const shot = { kind: "database", tech: "PostgreSQL", title: "订单报表", caption: "优化慢查询" };

test("portfolio includes selected fields and inline images only with responsive, script-free navigation", () => {
  const html = portfolioHtml([
    { ...shot, resume: "hidden@example.test", metric: { before: "18 秒", after: "6 秒", label: "报表耗时" } },
    { ...shot, tech: "Redis", metric: { after: "42%", label: "接口耗时降幅" } },
  ], [image, image], "陈默", "后端工程师");
  for (const term of ["陈默", "后端工程师", "订单报表", "优化慢查询", "18 秒 → 6 秒", "42%", "Redis", "PostgreSQL", "href=\"#work-1\"", "width=device-width", "default-src 'none'"]) {
    assert.ok(html.includes(term), term);
  }
  assert.equal(html.split(image).length, 3);
  assert.doesNotMatch(html, /hidden@example|https?:|<script|<iframe|<form|undefined/i);
});

test("user content cannot introduce HTML, scripts or external assets", () => {
  const hostile = `</title><script>alert("x")</script><img src=x onerror='oops'>&`;
  const injected = { ...shot, title: hostile, tech: hostile, caption: hostile, metric: { label: hostile, before: hostile, after: hostile } };
  const html = portfolioHtml([injected], [image], hostile, hostile);
  assert.doesNotMatch(html, /<script|<img src=x/i);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)/);
  assert.match(html, /&#39;oops&#39;&gt;&amp;/);
  for (const url of ["https://example.test/a.png", "data:image/svg+xml;base64,AAAA", image + '" onerror="x']) {
    assert.throws(() => portfolioHtml([shot], [url], "", ""), /图片无效/);
  }
});

test("anonymous pages invent no results and cannot export empty or incomplete galleries", () => {
  const html = portfolioHtml([shot], [image], "", "");
  assert.match(html, /<h1>项目精选<\/h1>/);
  assert.doesNotMatch(html, /<dl>|<dd>|→/);
  assert.throws(() => portfolioHtml([], [], "", ""), /片段/);
  assert.throws(() => portfolioHtml([shot], [], "", ""), /片段/);
});
