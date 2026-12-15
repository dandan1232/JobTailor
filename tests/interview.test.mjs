import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(file, dependencies = {}, extra = {}) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, {
    exports, require: name => dependencies[name] ?? require(name),
    Response, Request, Headers, AbortSignal, AbortController, ReadableStream, Buffer, Uint8Array, URL, setTimeout, clearTimeout, ...extra,
  });
  return exports;
}

const interview = load("lib/interview.ts", { "./resume-review": load("lib/resume-review.ts") });
const caption = "引入 Redis 缓存热点商品数据，接口响应时间降低 42%";
const question = "这次优化的效果是怎样测量的？";
const answer = "我比较了优化前后的监控记录。";

test("local checks are anchored to the selected achievement and flag new figures", () => {
  const check = interview.reviewAnswer(caption, question, "我把商品数据放进了 Redis。");
  assert.match(check.followUp, /42%/);
  assert.match(interview.reviewAnswer(caption, question, "响应时间降低了 90%").feedback, /90%/);
  assert.match(interview.reviewAnswer(caption, question, answer).followUp, /缓存/);
  assert.match(interview.reviewAnswer(caption, "为什么选择这个方案？", "我引入了 Redis").feedback, /原因/);
  assert.match(interview.reviewAnswer(caption, "数据更新后，怎样避免用户读到旧内容？", "我引入了 Redis").feedback, /数据更新/);
});

function endpoint(fetch, enabled = true) {
  const protection = load("lib/api-protection.ts");
  const { POST } = load("app/api/interview/route.ts", {
    "@/lib/analysis": { aiIsConfigured: () => enabled },
    "@/lib/api-protection": protection,
    "@/lib/interview": interview,
  }, { fetch, process: { env: { AI_BASE_URL: "https://model.invalid/v1/", AI_MODEL: "test" } } });
  return (body, signal) => POST(new Request("https://test.invalid/api/interview", {
    method: "POST", body: JSON.stringify(body), signal,
  }));
}
const sample = { caption, question, answer };
const feedback = { feedback: "补充对照时段。", followUp: "你如何选择时段？" };
const modelResponse = (value, finish_reason = "stop") => Response.json({
  choices: [{ finish_reason, message: { content: JSON.stringify(value) } }],
});

test("only the three text fields reach the model and only feedback and follow-up return", async () => {
  let request;
  const post = endpoint(async (_, options) => {
    request = JSON.parse(options.body);
    return modelResponse({ ...feedback, other: "omit" });
  });
  const response = await post(sample);
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(request.messages[1].content), sample);
  assert.deepEqual(await response.json(), feedback);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
});

test("bad input and disabled AI never call the model", async () => {
  let sent = false;
  const fetch = () => { sent = true; };
  const post = endpoint(fetch);
  for (const input of [{ answer: " " }, { answer: "字".repeat(2001) }, { question: null }, { caption: [] }, { video: "blob" }]) {
    const response = await post({ ...sample, ...input });
    assert.equal(response.status, 422);
    await response.text();
  }
  const response = await endpoint(fetch, false)(sample);
  assert.equal(response.status, 503);
  await response.text();
  assert.equal(sent, false);
});

test("partial or malformed feedback is rejected", async () => {
  for (const model of [modelResponse({ ...feedback, followUp: " " }), modelResponse(feedback, "length"), new Response("invalid")]) {
    const response = await endpoint(async () => model)(sample);
    assert.equal(response.status, 502);
    assert.match((await response.json()).detail, /本机自查/);
  }
});

test("multi-round requests send only bounded text history with a separate coach instruction", async () => {
  const history = [{ question: "你负责哪一步？", answer: "我负责缓存。" }];
  let sent;
  const response = await endpoint(async (_, options) => {
    sent = JSON.parse(options.body).messages;
    return modelResponse(feedback);
  })({ ...sample, history });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), feedback);
  assert.deepEqual(JSON.parse(sent[1].content), { ...sample, history });
  assert.match(sent[0].content, /避免重复/);
  for (const invalid of [null, {}, [null], [{ question, answer, video: "blob" }],
    [{ question, answer: " " }], [{ question, answer: "字".repeat(2001) }], Array(5).fill({ question, answer })]) {
    const result = await endpoint(() => assert.fail("invalid history reached model"))({ ...sample, history: invalid });
    assert.equal(result.status, 422);
    await result.text();
  }
});

test("local interview follows the user's answer, avoids repeated questions and summarizes checkable details", () => {
  const history = [];
  let current = "你在项目里负责哪部分？";
  const response = "我负责订单导入";
  for (let i = 0; i < interview.maxRounds; i++) {
    const turn = { question: current, answer: response, source: "本机", ...interview.reviewAnswer(caption, current, response) };
    const next = interview.nextQuestion(history, turn);
    if (!i) assert.match(next.text, /订单导入/);
    history.push(turn);
    current = next.text;
  }
  assert.equal(new Set(history.map(turn => turn.question)).size, interview.maxRounds);
  const ai = { question, answer: "我核对日志，耗时降低 88%。", source: "AI", ...feedback };
  assert.equal(interview.nextQuestion([], ai).source, "AI");
  assert.equal(interview.nextQuestion(history, { ...ai, followUp: history[0].question }).source, "本机");
  const report = interview.interviewReport(caption, [history[0], ai]);
  for (const text of ["共回答 2 轮", "1 轮使用 AI", "验证过程（第 2 轮）", "88%", "下一次练习", feedback.feedback]) assert.ok(report.includes(text));
});
