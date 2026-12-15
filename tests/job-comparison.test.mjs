import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load(name, analysis) {
  const exports = {};
  const input = readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(input, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, { exports, require: () => analysis });
  return exports;
}
const { compareJob, jobFileName } = load("job-comparison", load("analysis"));
const resume = "陈默\n项目甲\n• 开发 FastAPI 接口\n• 使用 Redis 缓存订单\n项目乙\n• 编写文档\n• 使用 PostgreSQL 优化订单报表";

test("job comparison keeps project boundaries, preferred and required evidence distinct without importing missing skills", () => {
  const version = compareJob(resume, { name: "数据平台", description: "熟悉 PostgreSQL、Kubernetes。Redis 使用经验优先。" }, 0);
  assert.equal(version.missing[0].label, "Kubernetes");
  assert.equal(version.preferred[0].label, "Redis");
  assert.equal(version.content, "陈默\n求职意向：数据平台\n项目甲\n• 使用 Redis 缓存订单\n• 开发 FastAPI 接口\n项目乙\n• 使用 PostgreSQL 优化订单报表\n• 编写文档");
  assert.doesNotMatch(version.content, /Kubernetes/);
});

test("unscorable comparisons and denied experience cannot invent facts", () => {
  const unscored = compareJob(resume, { name: "编辑", description: "负责专题策划与日常内容运营。" }, 0);
  assert.equal(unscored.score, null);
  assert.equal(unscored.content.replace("求职意向：编辑\n", ""), resume);
  const denied = compareJob("陈默\n• 负责交付\n• 未使用过 Redis", { name: "运维", description: "要求熟悉 Redis" }, 1);
  assert.equal(denied.missing[0].label, "Redis");
  assert.match(denied.content, /负责交付\n• 未使用过 Redis/);
});

test("zip names cannot traverse directories or collide after normalization", () => {
  assert.equal(jobFileName("../../报表开发", 1), "02-报表开发.docx");
  assert.equal(jobFileName("..／..\\", 2), "03-简历.docx");
  assert.notEqual(jobFileName("NUL", 0), jobFileName("NUL", 1));
  assert.ok(jobFileName("甲".repeat(250), 1).length < 60);
});

test("existing intention keeps adjacent fields and nested bullet context", () => {
  const text = "求职意向：开发｜工作地点：上海\n• 负责接口\n• 使用 Redis\n  • 配置缓存";
  const version = compareJob(text, { name: "平台工程师", description: "熟悉 Redis" }, 0);
  assert.equal(version.content, text.replace("开发", "平台工程师"));
});
