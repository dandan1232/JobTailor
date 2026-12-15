import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/project-script.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports });
const { projectShot, projectExcerpts, practiceQuestions, excerptError } = exports;

test("only suggests original project statements without contact data, plans or negative skills", () => {
  const line = "重构接口并补充测试";
  const content = ["陈默 | Python 后端工程师", "• " + line, line, "参与开发平台，电话 138 0000 0000",
    "开发维护网站 https://example.com", "没有使用 Redis 经验", "预计开发新平台，负责页面实现"].join("\n");
  assert.deepEqual(Array.from(projectExcerpts(content)), [line]);
  assert.ok(excerptError(content, "部署 Kubernetes"));
  assert.ok(excerptError(content, "电话 138 0000 0000"));
  assert.equal(excerptError(content, line), "");
  assert.ok(excerptError(content, line + "\n" + line));
});

test("measurements stay with their own sentence and do not invent missing times", () => {
  const cache = projectShot("引入 Redis 缓存热点商品数据，接口响应时间降低 42%");
  const db = projectShot("使用 PostgreSQL 优化慢查询，订单报表生成时间从 18 秒降至 6 秒");
  assert.equal(cache.kind, "cache");
  assert.equal(cache.metric.before, undefined);
  assert.equal(cache.metric.after, "42%");
  assert.equal(db.kind, "database");
  assert.equal(db.metric.before, "18 秒");
  assert.equal(db.metric.after, "6 秒");
  assert.match(practiceQuestions(cache)[0][0], /42%/);
  assert.doesNotMatch(practiceQuestions(db)[0][0], /42%/);
  for (const line of ["协助 4 人交付", "成本降低约 40%", "耗时从 8 秒降至 5 秒以内", "预计响应时间降低 40%", "耗时降低 20%，延迟降低 40%"]) {
    assert.equal(projectShot(line).metric, undefined);
  }
});
