import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/github-experience.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports });
const { repositoryPath, parseLocalLog, analyzeContribution } = exports;

test("public repository input accepts only a GitHub repository, without credentials or query strings", () => {
  for (const path of ["org/demo", "https://github.com/org/demo.git", " org/demo/ "]) {
    assert.equal(repositoryPath(path), "org/demo");
  }
  for (const path of ["org/.", "org/..", "org/demo/issues", "org/demo?ref=main", "https://github.com.example.org/org/demo",
    "http://github.com/org/demo", "https://me@github.com/org/demo", "https://github.com/org/%2E%2E"]) {
    assert.equal(repositoryPath(path), "");
  }
});

test("local logs keep subjects and changed file hints separate for each commit", () => {
  const a = "a".repeat(40);
  const b = "b".repeat(40);
  const commits = parseLocalLog([
    "not a commit", a + "\t2026-09-24\tfix(import): 修正重复导入问题 (#20)", "",
    "lib/jobs.ts", "views/import.tsx", "lib/jobs.sql", b + "\t2026-09-20\tperf: 缩短订单查询耗时",
    "build/Dockerfile", "src/query.py",
  ].join("\r\n"));
  assert.equal(commits.length, 2);
  assert.equal(commits[1].date, "2026-09-20");
  const first = analyzeContribution(commits[0]);
  assert.equal(first.kind, "问题修复");
  assert.equal(first.action, "修正重复导入问题");
  assert.deepEqual(Array.from(first.tech), ["TypeScript", "SQL"]);
  const second = analyzeContribution(commits[1]);
  assert.match(second.question, /瓶颈/);
  assert.deepEqual(Array.from(second.tech), ["Docker", "Python"]);
  assert.equal(parseLocalLog("badsha\t2026-09-09\tignore").length, 0);
  assert.equal(parseLocalLog((a + "\t2026-09-09\tlog\n").repeat(31)).length, 30);
});
