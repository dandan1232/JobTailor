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
const { scanRows, recruiterScan } = load("recruiter-view", load("analysis"));

test("uses real visible text and highlights stronger project evidence below the fold", () => {
  const rows = scanRows("技能：Redis\n\n使用 FastAPI 开发接口\n引入 Redis 缓存，响应时间降低 42%\n通过 Docker 部署版本");
  const scan = recruiterScan(rows, [8, 20], "要求 Redis 和 FastAPI 或 Django。Docker 经验优先。", "记得 FastAPI 和 Docker");
  assert.equal(scan.visible.length, 2);
  assert.equal(scan.later[0].line, 4);
  assert.equal(scan.later[0].level, 2);
  assert.equal(scan.later[1].preferred, true);
  assert.equal(scan.recalled.length, 1);
  assert.match(scan.recalled[0], /FastAPI/);
});

test("contact data, job targets and denied experience cannot become evidence even if clipped", () => {
  const rows = scanRows("微信：Docker\n电话：13812345678\nredis@example.com\n求职意向：Java\nPython 从未使用过\nhttps://example.com/vue");
  assert.doesNotMatch(JSON.stringify(rows), /13812345678|docker|example\.com|redis/i);
  const scan = recruiterScan(rows, [100, 100, 100, 100, 6, 100], "熟悉 Docker、Java、Vue、Python、Redis。", "Python");
  assert.equal(scan.visible.length, 0);
  assert.equal(scan.later.length, 0);
  assert.equal(scan.missing.length, 5);
});

test("unsupported roles and a partly visible long paragraph are handled without fabricated scores", () => {
  const rows = scanRows("负责业务服务开发，使用 PostgreSQL 优化慢查询");
  const scan = recruiterScan(rows, [6], "熟悉 PostgreSQL", "");
  assert.equal(scan.visible.length, 0);
  assert.equal(scan.later[0].line, 1);
  const unrelated = recruiterScan(rows, [120], "负责内容运营和编辑", "");
  assert.equal(unrelated.visible.length + unrelated.later.length + unrelated.missing.length, 0);
});
