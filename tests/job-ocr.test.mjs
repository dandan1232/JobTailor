import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(name, dependencies = {}) {
  const source = readFileSync(new URL("../" + name, import.meta.url), "utf8");
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, require: key => dependencies[key] ?? require(key), process, Response });
  return exports;
}
const { normalizeJobText, jobHighlights } = load("lib/job-ocr.ts", {
  "./analysis": load("lib/analysis.ts"),
  "./api-base": load("lib/api-base.ts"),
});
const { GET } = load("app/api/ocr/[asset]/route.ts");

test("OCR review normalizes Chinese spacing without changing requirements or adding qualifications", () => {
  const text = normalizeJobText("岗 位 要 求\r\n3-5 年 工 作 经 验\n熟 悉 Python 和 Redis\n无 需 提 供 证 书\n福利\n午餐");
  const result = jobHighlights(text);
  assert.deepEqual([...result.experience], ["3-5 年"]);
  assert.deepEqual([...result.skills], ["Python", "Redis"]);
  assert.deepEqual([...result.requirements], ["3-5 年工作经验", "熟悉 Python 和 Redis", "无需提供证书"]);
  assert.deepEqual([...jobHighlights("Requirements:\n3+ years of experience with Docker").experience], ["3+ years"]);
});

test("asset handler serves only known worker, core, and language assets", async () => {
  for (const asset of ["worker.min.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-lstm.wasm.js", "chi_sim.traineddata.gz", "eng.traineddata.gz"]) {
    const response = await GET(null, { params: Promise.resolve({ asset }) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cross-Origin-Resource-Policy"), "same-origin");
    assert.ok((await response.arrayBuffer()).byteLength > 10000);
  }
  for (const asset of ["__proto__", "package.json", "../package.json", "other.js"]) {
    assert.equal((await GET(null, { params: Promise.resolve({ asset }) })).status, 404);
  }
});
