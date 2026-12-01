import { expect, test, type Page } from "@playwright/test";
import type { AnalysisSummary } from "../lib/analysis-validation";

const baseline: AnalysisSummary = {
  analysis_mode: "local",
  score: 50,
  verdict: "需要继续补充岗位要求的证据。",
  dimensions: ["关键词覆盖", "经历证据", "岗位相关性", "表达清晰度"].map((name) => ({ name, score: 50, note: "结合已有文字核对。" })),
  requirements: [
    { label: "Kubernetes", status: "missing", evidence: "简历中未找到直接证据。" },
    { label: "微服务", status: "missing", evidence: "简历中未找到直接证据。" },
  ],
  matched: [],
  gaps: [],
};

const rechecked: AnalysisSummary = {
  ...baseline,
  requirements: [
    { label: "Kubernetes", status: "pass", evidence: "负责维护 Kubernetes 集群与发布流程。" },
    ...baseline.requirements.slice(1),
    { label: "AWS", status: "missing", evidence: "还可以补充云端部署证据。", importance: "preferred" },
  ],
};

function analysisResponse(summary: AnalysisSummary, complete = true) {
  const rows = [{ type: "summary", data: summary }, ...(complete ? [{ type: "done" }] : [])];
  return { contentType: "application/x-ndjson", body: rows.map((row) => JSON.stringify(row)).join("\n") + "\n" };
}

const draftRequest = (url: URL) => url.pathname === "/api/analyze" && url.searchParams.get("purpose") === "draft";

async function openSampleDraft(page: Page) {
  await page.route((url) => url.pathname === "/api/analyze" && !draftRequest(url), (route) => route.fulfill(analysisResponse(baseline)));
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();
}

test("the local analysis detects a newly supported requirement in the edited draft", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();
  const editor = page.getByLabel("优化版简历正文");
  const evidence = "维护 Kubernetes 集群，负责发布和服务排查";
  await editor.fill(`${await editor.inputValue()}\n${evidence}`);
  await expect(page.getByText("启用 AI 时，草稿和岗位描述会发送给站点配置的模型服务。", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "复查当前草稿" }).click();
  const result = page.getByRole("region", { name: "草稿复查结果" });
  await expect(result.getByText("本地复查已完成。")).toBeVisible();
  await expect(result.getByRole("region", { name: "新补齐" })).toContainText(evidence);
});

test("a pending recheck can be cancelled and started again without changing the draft", async ({ page }) => {
  let completeFirst = () => {};
  let firstRequest = true;
  const firstResponse = new Promise<void>((resolve) => { completeFirst = resolve; });
  await page.route(draftRequest, async (route) => {
    if (firstRequest) {
      firstRequest = false;
      await firstResponse;
      await route.fulfill(analysisResponse(rechecked)).catch(() => {});
    } else {
      await route.fulfill(analysisResponse(rechecked));
    }
  });
  await openSampleDraft(page);
  const editor = page.getByLabel("优化版简历正文");
  const original = await editor.inputValue();
  const check = page.getByRole("button", { name: "复查当前草稿" });
  const request = page.waitForRequest((request) => draftRequest(new URL(request.url())));
  await check.click();
  await request;
  await page.getByRole("button", { name: "取消复查" }).click();
  await expect(page.getByText("已取消复查。")).toBeVisible();
  await expect(editor).toHaveValue(original);
  completeFirst();
  await check.click();
  await expect(page.getByRole("region", { name: "草稿复查结果" })).toBeVisible();
});

test("recheck uses the draft's job and keeps editing and download available", async ({ page }) => {
  let release = () => {};
  const responseReady = new Promise<void>((resolve) => { release = resolve; });
  await page.route(draftRequest, async (route) => {
    await responseReady;
    await route.fulfill(analysisResponse(rechecked));
  });
  await page.route("**/api/resume/export", (route) => route.fulfill({ status: 200, body: "export", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
  await openSampleDraft(page);
  const job = page.locator("#jd-input textarea");
  const savedJob = await job.inputValue();
  await job.fill("这是另外一个岗位的要求，考核方向为产品设计、用户研究和业务交付，和先前上传的岗位无关。");
  const editor = page.getByLabel("优化版简历正文");
  const edited = `${await editor.inputValue()}\n负责维护 Kubernetes 集群与发布流程。`;
  await editor.fill(edited);
  await page.getByRole("checkbox", { name: /在此设备自动保存草稿/ }).check();
  await expect.poll(() => page.evaluate(() => {
    const stored = localStorage.getItem("jobtailor:draft:v1");
    const draft = stored ? JSON.parse(stored).draft : null;
    return draft && { content: draft.content, jobDescription: draft.jobDescription, hasBaseline: "baseline" in draft };
  })).toEqual({ content: edited, jobDescription: savedJob, hasBaseline: false });
  const checkRequest = page.waitForRequest((request) => draftRequest(new URL(request.url())));
  await page.getByRole("button", { name: "复查当前草稿" }).click();
  expect((await checkRequest).postDataJSON()).toEqual({ resume_text: edited, job_description: savedJob });
  await expect(editor).toBeEnabled();
  await expect(page.getByRole("button", { name: "取消复查" })).toBeVisible();

  const exportRequest = page.waitForRequest("**/api/resume/export");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载 DOCX" }).click();
  expect((await exportRequest).postDataJSON()).toMatchObject({ content: edited, format: "docx" });
  await downloadEvent;

  release();
  const result = page.getByRole("region", { name: "草稿复查结果" });
  await expect(result.getByRole("region", { name: "新补齐" })).toContainText("负责维护 Kubernetes 集群与发布流程。");
  await expect(result.getByRole("region", { name: "仍待补充" })).toContainText("微服务");
  await expect(result.getByRole("region", { name: "当前待补充" })).toContainText("AWS");
  await expect(editor).toHaveValue(edited);
});

test("editing invalidates completed and in-flight draft rechecks", async ({ page }) => {
  let release = () => {};
  let settle = () => {};
  const responseReady = new Promise<void>((resolve) => { release = resolve; });
  const lateResponseSettled = new Promise<void>((resolve) => { settle = resolve; });
  let requestCount = 0;
  await page.route(draftRequest, async (route) => {
    requestCount++;
    if (requestCount !== 2) {
      await route.fulfill(analysisResponse(requestCount === 3 ? { ...rechecked, analysis_mode: "ai" } : rechecked));
      return;
    }
    await responseReady;
    await route.fulfill(analysisResponse(rechecked)).catch(() => {});
    settle();
  });
  await openSampleDraft(page);
  const editor = page.getByLabel("优化版简历正文");
  const original = await editor.inputValue();
  const check = page.getByRole("button", { name: "复查当前草稿" });
  const result = page.getByRole("region", { name: "草稿复查结果" });
  await check.click();
  await expect(result).toBeVisible();
  await editor.fill(`${original}\n先改一处内容。`);
  await expect(result).toHaveCount(0);

  const nextRequest = page.waitForRequest((request) => draftRequest(new URL(request.url())));
  await check.click();
  await nextRequest;
  await editor.fill(`${original}\n再改一处内容。`);
  await expect(check).toBeEnabled();
  release();
  await lateResponseSettled;
  await expect(result).toHaveCount(0);
  await check.click();
  await expect(result.getByText("原诊断与本次复查使用的模式不同，以下是当前的覆盖情况。")).toBeVisible();
  await expect(result.getByRole("region", { name: "当前已达标" })).toContainText("Kubernetes");
  await expect(result.getByRole("region", { name: "新补齐" })).toHaveCount(0);
});

test("a restored draft shows current coverage, rejects an incomplete result, and can retry", async ({ page }) => {
  const original = "使用 Kubernetes 维护业务集群、完成服务发布并参与生产环境排查。".repeat(2);
  const job = "后端开发岗位，要求具备 Kubernetes 服务部署经验，能够参与微服务开发和生产环境排查。";
  let completed = false;
  await page.route(draftRequest, (route) => route.fulfill(analysisResponse(rechecked, completed)));
  await page.goto("/");
  await page.evaluate(({ original, job }) => {
    localStorage.setItem("jobtailor:draft:v1", JSON.stringify({ version: 1, draft: {
      content: original, jobDescription: job,
      resume: { filename: "旧简历.pdf", characters: original.length, text: original },
    } }));
  }, { original, job });
  await page.getByRole("button", { name: "恢复本机草稿" }).click();
  const panel = page.getByRole("region", { name: "岗位要求复查" });
  const check = panel.getByRole("button", { name: "复查当前草稿" });
  await check.click();
  await expect(panel.getByRole("alert")).toContainText("复查结果未完整返回");
  await expect(panel.getByRole("region", { name: "草稿复查结果" })).toHaveCount(0);

  completed = true;
  await check.click();
  await expect(panel.getByRole("region", { name: "当前已达标" })).toContainText("Kubernetes");
  await expect(panel.getByRole("region", { name: "当前待补充" })).toContainText("微服务");
  await expect(panel.getByRole("region", { name: "新补齐" })).toHaveCount(0);
  await expect(panel.getByRole("region", { name: "仍待补充" })).toHaveCount(0);
});
