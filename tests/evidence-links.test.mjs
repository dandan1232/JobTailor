import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/evidence-links.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports, URL });
const { evidenceSentences, invalidateEvidence, commitReference, attachmentKind, localMedia, evidenceDirectory } = exports;

test("exact sentences survive reordering, not changes, ambiguous duplicates or a later undo", () => {
  const quote = "优化速度 12.3%。";
  const items = [{ quote, checked: true, stale: false }];
  const lines = evidenceSentences("实现接口。" + quote + "\r\nDone. More work.");
  assert.equal(lines.get(quote), 1);
  assert.equal(lines.get("More work."), 2);
  assert.equal(invalidateEvidence(items, evidenceSentences("其他项目\n" + quote)), items);
  for (const draft of ["", "优化速度 12.4%。", quote + "\n" + quote]) {
    const changed = invalidateEvidence(items, evidenceSentences(draft));
    assert.equal(changed[0].stale, true);
    assert.equal(changed[0].checked, false);
    assert.equal(invalidateEvidence(changed, lines)[0].stale, true);
  }
});

test("accepts hashes and HTTPS commit pages without credentials, queries or fragments", () => {
  assert.equal(commitReference(" ABC1234 "), "abc1234");
  assert.equal(commitReference("f".repeat(64)), "f".repeat(64));
  const url = "https://git.example.org/team/repo/-/commit/abcdef1";
  assert.equal(commitReference(url + "/"), url);
  for (const input of ["1", "abc123x", "javascript:alert(1)", "http://example.com/commit/abc1234",
    "https://secret@host/repo/commit/123abcd", url + "?token=secret", url + "#fragment", url + ".patch"]) {
    assert.equal(commitReference(input), "");
  }
});

test("file type restrictions keep renamed documents out of media previews", async () => {
  assert.equal(attachmentKind({ name: "run.log", size: 5 }), "测试报告");
  assert.equal(attachmentKind({ name: "image.png", size: 0 }), null);
  assert.equal(attachmentKind({ name: "script.svg", size: 123 }), null);
  await assert.rejects(localMedia(new Blob(["#EXTM3U\nhttps://example.com/stream"]), "录屏"));
  await assert.rejects(localMedia(new Blob(["<svg onload='alert()'/>"]), "截图"));
  assert.equal((await localMedia(new Blob([Buffer.from("1a45dfa3", "hex")]), "录屏")).type, "video/webm");
});

test("the exported directory groups verified entries and excludes all binary data and outdated links", () => {
  const item = { quote: "某项目", kind: "测试报告", checked: true, reference: "run.html", file: { text: "never-export" } };
  const result = evidenceDirectory([item, { ...item, reference: "shot.png", kind: "截图" },
    { ...item, reference: "stale", stale: true }, { ...item, quote: "unchecked", checked: false }]);
  assert.match(result, /run\.html/);
  assert.match(result, /shot\.png/);
  assert.equal(result.split("某项目").length, 2);
  assert.doesNotMatch(result, /never-export|stale|unchecked/);
});
