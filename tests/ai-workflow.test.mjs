import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

const compile = (path) => ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const fixture = { analysis_mode: "ai", score: 70, verdict: "已有证据，仍需核实岗位要求。", dimensions: ["关键词覆盖", "经历证据", "岗位相关性", "表达清晰度"].map((name) => ({ name, score: 70, note: "依据原简历核对。" })), requirements: [], matched: [], gaps: [] };
const encoder = new TextEncoder();
const require = createRequire(import.meta.url);
const globals = { Response, Request, Headers, TextEncoder, TextDecoder, ReadableStream, AbortController, AbortSignal, Uint8Array, URL };
const frame = (content, finish_reason = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;

function loadEditor(fetch) {
  const exports = {};
  vm.runInNewContext(compile("../lib/resume-editor.ts"), {
    exports, ...globals, process: { env: { AI_BASE_URL: "https://model.test/v1", AI_API_KEY: "test-only", AI_MODEL: "test" } },
    require: () => ({ aiIsConfigured: () => true }), fetch,
  });
  return exports;
}

test("AI editing streams complete text with an output budget and propagates cancellation", async () => {
  let options;
  const editor = loadEditor(async (_url, init) => {
    options = init;
    return new Response(frame("完整简历", "stop") + "data: [DONE]\n\n");
  });
  const caller = new AbortController();
  assert.equal(await (await editor.refineResumeStream("原稿", "精简", caller.signal)).text(), "完整简历");
  assert.equal(JSON.parse(options.body).max_tokens, 12_000);
  caller.abort();
  assert.equal(options.signal.aborted, true);
});

test("AI editing refuses truncation, malformed data and provider errors", async () => {
  for (const wire of [frame("半截内容"), frame("半截内容", "length"), frame("", "content_filter"), "data: {broken}\n\n", 'data: {"error":{"message":"failed"}}\n\n', frame("", "stop")]) {
    const editor = loadEditor(async () => new Response(wire));
    const response = await editor.refineResumeStream("原稿", "精简");
    await assert.rejects(response.text(), /未完成|中断|中止|格式|不完整|异常/);
  }
});

test("AI editing rejects oversized output and cancels the provider when the client stops reading", async () => {
  const tooLong = loadEditor(async () => new Response(frame("字".repeat(60_001), "stop")));
  await assert.rejects((await tooLong.refineResumeStream("原稿", "精简")).text(), /60000/);
  let cancelled = false;
  let signal;
  const editor = loadEditor(async (_url, options) => {
    signal = options.signal;
    return new Response(new ReadableStream({
      start(output) { output.enqueue(encoder.encode(frame("第一部分"))); },
      cancel() { cancelled = true; },
    }));
  });
  const response = await editor.refineResumeStream("原稿", "精简");
  await response.body.cancel();
  assert.equal(cancelled, true);
  assert.equal(signal.aborted, true);
});

const validation = {};
vm.runInNewContext(compile("../lib/analysis-validation.ts"), { exports: validation });

function loadAnalyzeRoute(wire, captureRequest) {
  const analysis = {};
  vm.runInNewContext(compile("../lib/analysis.ts"), {
    exports: analysis, ...globals, process: { env: wire === undefined ? {} : { AI_BASE_URL: "https://model.test/v1", AI_API_KEY: "test-only", AI_MODEL: "test" } },
    fetch: async (url, init) => { captureRequest?.(url, init); return new Response(wire); },
  });
  const review = {};
  vm.runInNewContext(compile("../lib/resume-review.ts"), { exports: review });
  const grounding = {};
  vm.runInNewContext(compile("../lib/analysis-grounding.ts"), {
    exports: grounding, require: (name) => ({ "./analysis": analysis, "./resume-review": review })[name],
  });
  const streaming = {};
  vm.runInNewContext(compile("../lib/analysis-stream.ts"), { exports: streaming, require: () => validation });
  const protection = {};
  vm.runInNewContext(compile("../lib/api-protection.ts"), {
    exports: protection, ...globals, require, Buffer, setTimeout, clearTimeout,
  });
  const exports = {};
  vm.runInNewContext(compile("../app/api/analyze/route.ts"), { exports, ...globals,
    require: (name) => {
      if (name === "@/lib/analysis") return analysis;
      if (name === "@/lib/analysis-grounding") return grounding;
      if (name === "@/lib/analysis-stream") return streaming;
      if (name === "@/lib/analysis-validation") return validation;
      if (name === "@/lib/api-protection") return protection;
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports.POST;
}

function analyzeRequest(resume = "真实简历文字".repeat(20), { purpose = "", job = "目标岗位描述".repeat(20), cookie, escape = false } = {}) {
  const url = new URL("https://jobtailor.test/api/analyze");
  if (purpose) url.searchParams.set("purpose", purpose);
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie) headers.set("Cookie", cookie);
  let body = JSON.stringify({ resume_text: resume, job_description: job });
  if (escape) body = body.replace(/[甲乙]/g, (value) => `\\u${value.charCodeAt(0).toString(16)}`);
  return new Request(url, { method: "POST", headers, body });
}

test("the analysis route emits done only after complete, valid model output", async () => {
  for (const [wire, success] of [
    [frame(JSON.stringify({ type: "summary", data: fixture }), "stop"), true],
    [frame(JSON.stringify({ type: "summary", data: fixture })), false],
    [frame('{"type":"summary","data":{} }', "stop"), false],
    [frame(`${JSON.stringify({ type: "summary", data: fixture })}\n{"type":"revision"`, "stop"), false],
  ]) {
    const response = await loadAnalyzeRoute(wire)(analyzeRequest());
    const events = (await response.text()).trim().split("\n").map(JSON.parse);
    assert.equal(events.some((event) => event.type === "done"), success);
    assert.equal(events.at(-1).type, success ? "done" : "error");
  }
});

test("AI analysis removes unsupported evidence, pauses scores and keeps genuine source quotes", async () => {
  const actual = "使用 Java 维护订单接口并编写接口测试。";
  const unsupported = "主导 Kubernetes 改造并将部署时间缩短 50%。";
  const requirements = [
    { label: "Java", status: "pass", evidence: actual },
    { label: "Kubernetes", status: "pass", evidence: unsupported },
  ];
  const data = { ...fixture, requirements, matched: requirements.map(({ label, evidence }) => ({ skill: label, evidence })) };
  const post = loadAnalyzeRoute(frame(JSON.stringify({ type: "summary", data }), "stop"));
  const response = await post(analyzeRequest(`陈默，软件工程师。\n${actual.replace("订单接口", "订单\n接口")}\n负责服务日志检查和项目文档整理。`));
  const events = (await response.text()).trim().split("\n").map(JSON.parse);
  assert.equal(events[0].data.score, null);
  assert.ok(events[0].data.dimensions.every(({ score }) => score === null));
  assert.equal(events[0].data.requirements[0].status, "pass");
  assert.equal(events[0].data.requirements[1].status, "missing");
  assert.match(events[0].data.requirements[1].evidence, /核对/);
  assert.deepEqual(events[0].data.matched, [{ skill: "Java", evidence: actual }]);
  assert.equal(events[0].data.gaps[0].skill, "Kubernetes");
  assert.equal(events.at(-1).type, "done");
});

test("grounded AI rewrites remain selectable, while unverified targets, numbers and skills become reminders", async () => {
  const original = "负责维护 Java 订单服务";
  const drafts = [
    [original, "维护 Java 订单服务", undefined],
    [original, "维护 Java 订单服务，响应时间降低 32%", "reminder"],
    [original, "负责 Kubernetes 部署", "reminder"],
    ["编写 Flutter 应用", "维护客户端应用", "reminder"],
    ["文档整理", "维护开发文档", "reminder"],
    [original, "集中维护订单服务", undefined],
  ];
  const events = [{ type: "summary", data: fixture }, ...drafts.map(([original, revised], index) => ({
    type: "revision", data: { id: String(index), priority: "高", category: "项目经历", title: "修改措辞", original, revised, reason: "聚焦现有经历。" },
  }))];
  const post = loadAnalyzeRoute(frame(events.map((event) => JSON.stringify(event)).join("\n"), "stop"));
  const response = await post(analyzeRequest(`陈默，软件工程师。\n${original}，编写接口测试及文档整理。\n负责例行排障与文档整理。`));
  const rows = (await response.text()).trim().split("\n").map(JSON.parse);
  assert.equal(rows[0].data.score, fixture.score);
  assert.deepEqual(rows.filter((row) => row.type === "revision").map(({ data }) => data.kind), drafts.map(([, , expected]) => expected));
  assert.equal(rows.at(-1).type, "done");
});

test("local draft review reads the complete escaped draft and job and sends summary and done only", async () => {
  const draftTail = "\n使用 Python 维护订单接口。";
  const jobTail = "\n任职要求：必须熟悉 Python";
  const draft = "甲".repeat(60_000 - draftTail.length) + draftTail;
  const job = "乙".repeat(20_000 - jobTail.length) + jobTail;
  const response = await loadAnalyzeRoute()(analyzeRequest(draft, { purpose: "draft", job, escape: true }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /^application\/x-ndjson/);
  const events = (await response.text()).trim().split("\n").map(JSON.parse);
  assert.deepEqual(events.map(({ type }) => type), ["summary", "done"]);
  assert.equal(events[0].data.analysis_mode, "local");
  assert.deepEqual(events[0].data.matched, [{ skill: "Python", evidence: "使用 Python 维护订单接口" }]);
  assert.equal("revisions" in events[0].data, false);
});

test("local analysis and draft review score all 36 requirements and return a valid summary of the first 32", async () => {
  const skills = ["Python", "Java", "JavaScript", "TypeScript", "Node.js", "React", "Vue", "Docker"];
  const single = skills.map((skill) => `具备 ${skill} 使用经历`);
  const alternatives = skills.flatMap((first, index) => skills.slice(index + 1).map((second) => `熟悉 ${first} 或 ${second} 的项目实践`));
  const job = ["全栈工程师", "任职要求：", ...single, ...alternatives].join("\n");
  const resume = "负责 Python、Java 界面工具开发，并用 React 实现内部数据面板和线上接口。";
  const post = loadAnalyzeRoute();
  for (const purpose of ["", "draft"]) {
    const response = await post(analyzeRequest(resume, { purpose, job }));
    assert.equal(response.status, 200);
    const events = (await response.text()).trim().split("\n").map((line) => validation.parseAnalysisEvent(JSON.parse(line)));
    assert.equal(events[0].type, "summary");
    assert.equal(events.at(-1).type, "done");
    const { data } = events[0];
    assert.equal(data.requirements.length, 32);
    assert.deepEqual(Array.from(data.requirements.slice(0, 8), ({ label }) => label), skills);
    assert.match(data.scope_note, /共识别 36 项岗位要求.*展示前 32 项/);
    assert.match(data.dimensions[0].note, /\/36 项/);
  }
});

test("draft review accepts a short edit while retaining ordinary analysis and job limits", async () => {
  for (const [draft, purpose, job, expected] of [
    ["正文", "draft", undefined, 200],
    ["  ", "draft", undefined, 422],
    ["正文", "", undefined, 422],
    ["a".repeat(30_001), "", undefined, 422],
    ["a".repeat(60_001), "draft", undefined, 422],
    ["有效正文", "draft", "短 JD", 422],
    ["有效正文", "draft", "a".repeat(20_001), 422],
  ]) {
    const response = await loadAnalyzeRoute()(analyzeRequest(draft, { purpose, job }));
    assert.equal(response.status, expected);
    await response.text();
  }
});

test("AI draft review asks for a summary, grounds it against the draft and omits model suggestions", async () => {
  const draft = "使用 Java 维护订单接口。";
  const job = "后端工程师，必须熟悉 Java 和 Kubernetes，负责线上服务维护和接口设计。";
  const requirements = [
    { label: "Java", status: "pass", evidence: draft },
    { label: "Kubernetes", status: "pass", evidence: "负责 Kubernetes 部署。" },
  ];
  const summary = { type: "summary", data: { ...fixture, requirements } };
  const revision = { type: "revision", data: { id: "unused", priority: "高", category: "项目经历", title: "改写", original: draft, revised: "维护 Java 订单服务。", reason: "突出当前职责。" } };
  let prompt;
  const post = loadAnalyzeRoute(frame(`${JSON.stringify(summary)}\n${JSON.stringify(revision)}`, "stop"), (_url, init) => {
    prompt = JSON.parse(init.body).messages[1].content;
  });
  const response = await post(analyzeRequest(draft, { purpose: "draft", job }));
  const events = (await response.text()).trim().split("\n").map(JSON.parse);
  assert.deepEqual(events.map(({ type }) => type), ["summary", "done"]);
  assert.ok(prompt.includes(`<resume>\n${draft}\n</resume>\n<job_description>\n${job}\n</job_description>`));
  assert.match(prompt, /只输出第 1 行诊断摘要/);
  assert.doesNotMatch(prompt, /输出 3 到 6 条 revision/);
  assert.equal(events[0].data.score, null);
  assert.match(events[0].data.verdict, /当前草稿/);
  assert.deepEqual(events[0].data.requirements.map(({ status }) => status), ["pass", "missing"]);
});

test("draft review reports invalid AI summaries and shares the normal AI quota", async () => {
  const invalid = await loadAnalyzeRoute(frame('{"type":"summary","data":{}}', "stop"))(analyzeRequest("正文", { purpose: "draft" }));
  assert.deepEqual((await invalid.text()).trim().split("\n").map(JSON.parse).map(({ type }) => type), ["error"]);

  const post = loadAnalyzeRoute(frame(JSON.stringify({ type: "summary", data: fixture }), "stop"));
  let cookie;
  for (let index = 0; index < 6; index++) {
    const response = await post(analyzeRequest(undefined, { purpose: index % 2 ? "draft" : "", cookie }));
    assert.equal(response.status, 200);
    cookie ??= response.headers.get("Set-Cookie").split(";")[0];
    await response.text();
  }
  const exceeded = await post(analyzeRequest(undefined, { purpose: "draft", cookie }));
  assert.equal(exceeded.status, 429);
  await exceeded.text();
});
