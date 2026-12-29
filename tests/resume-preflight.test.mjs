import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function loadModule(path, imports = {}) {
  const exports = {};
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, { exports, require: (path) => imports[path] });
  return exports;
}

const review = loadModule("../lib/resume-review.ts");
const { checkResumeBeforeApplying, findPreflightRange } = loadModule("../lib/resume-preflight.ts", { "./resume-review": review });

test("recognizes common local and international contact formats", () => {
  const examples = [
    "邮箱：alex+jobs@careers.example.co.uk",
    "联系：alex＠example.com",
    "联系电话：13800138000",
    "号码：１３８　００１３　８０００",
    "手机：＋８６-１３８-００１３-８０００",
    "座机：(010) 1234 5678",
    "Phone: (415) 555‑2671.",
    "Tel: +44 20 7946 0958",
    "Telephone +852 9123 4567",
  ];
  for (const example of examples) {
    assert.equal(checkResumeBeforeApplying("", example).hasContact, true, example);
  }
});

test("dates, short numbers and job achievements do not look like contact details", () => {
  const text = "2026.12.01\n2026-12-01\n优化费用 10,000 元，增长 120%\n工号 554433\n@resume-account";
  assert.equal(checkResumeBeforeApplying("", text).hasContact, false);
});

test("recognizes explicit placeholders while ignoring ordinary words, emails and usernames", () => {
  const ordinary = "todo@example.com\n@todo\nTODO_today\ntbd-design\ntodo.py\nautotodo\nhttps://github.com/tbd\n整理待补充材料。\n待填写联系电话@example.com";
  assert.deepEqual(Array.from(checkResumeBeforeApplying("", ordinary).placeholders), []);

  const draft = `${ordinary}\n职责（待补充）\n项目成果：ＴＯＤＯ\n下一份经历 TBD.\n结果［待填写］\n备注 todo`;
  assert.deepEqual(Array.from(checkResumeBeforeApplying("", draft).placeholders), ["待补充", "TODO", "TBD", "待填写"]);
});

test("reports descriptive placeholders in brackets and on standalone lines", () => {
  const draft = "整理待补充材料\r\n项目经历 [待补充项目经历]\r\n  待填写联系电话  \r\n职责【 待完善说明 】";
  const check = checkResumeBeforeApplying("", draft);
  assert.deepEqual(Array.from(check.placeholders), ["待补充项目经历", "待填写联系电话", "待完善说明"]);
});

test("preflight selection uses original offsets and preserves the spelling of placeholders", () => {
  for (const token of ["ＴＯＤＯ", "ＴoＤo", "ｔｂｄ", "TBC", "待补充㍿经历"]) {
    const prefix = "📄 ㍿ e\u0301\n项目成果：【 ";
    const draft = prefix + token + " 】";
    const [example] = checkResumeBeforeApplying("", draft).placeholders;
    const [start, end] = findPreflightRange(draft, example);
    assert.equal(start, prefix.length);
    assert.equal(draft.slice(start, end), token);
  }
});

test("preflight selection skips contacts and keeps the contact edit action at the start", () => {
  const draft = "redis@example.com\n📌 ㍿ 使用 Ｒｅｄｉｓ 提升 ３５％";
  const check = checkResumeBeforeApplying("原稿", draft);
  assert.equal(draft.slice(...findPreflightRange(draft, check.addedTerms[0])), "Ｒｅｄｉｓ");
  assert.equal(draft.slice(...findPreflightRange(draft, check.addedNumbers[0])), "３５％");
  assert.deepEqual(Array.from(findPreflightRange(draft, "")), [0, 0]);
});

test("checks a long draft with unmatched opening brackets and keeps later reminders", () => {
  const draft = `${"[待补充项目经历".repeat(7_000)}\n[待完善项目指标]\n待填写联系方式`;
  assert.deepEqual(Array.from(checkResumeBeforeApplying("", draft).placeholders), ["待完善项目指标", "待填写联系方式"]);
});

test("reuses original fact comparison without listing contact details or placeholders as facts", () => {
  const original = "使用 Python，性能提升 20%\n13800138000\nold@example.com";
  const draft = "使用 PYTHON 和 Redis，性能提升 35%\n13900139000\nnew+job@example.com\nTODO：待填写";
  const check = checkResumeBeforeApplying(original, draft);
  assert.equal(check.hasContact, true);
  assert.deepEqual(Array.from(check.addedNumbers), ["35%"]);
  assert.deepEqual(Array.from(check.addedTerms), ["Redis"]);
  assert.deepEqual(Array.from(check.placeholders), ["TODO", "待填写"]);
});
