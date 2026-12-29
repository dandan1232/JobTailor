import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";

const job = "岗位要求：熟悉 PostgreSQL，能负责数据库查询优化和报表开发。具备 AWS 使用经验优先。";

async function openComparison(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  const panel = page.locator("details").filter({ has: page.getByText("多岗位对比", { exact: true }) });
  await panel.locator("summary").click();
  await panel.getByLabel("岗位名称 2").fill("报表开发");
  await panel.getByLabel("岗位描述 2").fill(job);
  return panel;
}

test("compares jobs locally and downloads real distinct DOCX files with safe names and isolated edits", async ({ page }, testInfo) => {
  const panel = await openComparison(page);
  const requests: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/api/")) requests.push(request.url()); });
  await panel.getByLabel("岗位名称 1").fill("../../报表开发");
  await panel.getByLabel("岗位名称 2").fill("../../报表开发");
  await panel.getByRole("button", { name: "对比并生成定制稿" }).click();
  const first = panel.getByLabel("定制简历 1");
  const second = panel.getByLabel("定制简历 2");
  const firstText = await first.inputValue();
  const secondText = await second.inputValue();
  expect(firstText.indexOf("FastAPI")).toBeLessThan(firstText.indexOf("PostgreSQL"));
  expect(secondText.indexOf("PostgreSQL")).toBeLessThan(secondText.indexOf("FastAPI"));
  expect(secondText).not.toContain("AWS");
  await expect(panel.getByRole("region", { name: "岗位 2 定制稿" })).toContainText("AWS（未找到）");
  const left = panel.getByRole("region", { name: "岗位 1 定制稿" });
  const right = panel.getByRole("region", { name: "岗位 2 定制稿" });
  await second.fill(secondText + "\nTODO");
  await expect(left.getByText("TODO", { exact: true })).toHaveCount(0);
  await expect(right.getByText("TODO", { exact: true })).toHaveCount(1);
  await right.getByRole("checkbox").uncheck();
  await expect(right.locator(".resume-preflight")).toHaveCount(0);
  await expect(left.locator(".resume-preflight")).toBeVisible();
  await expect(panel.getByRole("button", { name: "打包下载 Word（1）" })).toBeEnabled();
  await right.getByRole("checkbox").check();
  await right.locator(".resume-preflight-summary").click();
  await right.getByRole("button", { name: "定位占位文字" }).click();
  await expect(second).toBeFocused();
  expect(await second.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe("TODO");
  await second.fill(secondText + "\n独立修改");
  await expect(right.getByText("TODO", { exact: true })).toHaveCount(0);
  await expect(first).toHaveValue(firstText);
  await expect(page.getByLabel("目标岗位 JD")).not.toHaveValue(job);
  expect(requests).toEqual([]);
  const pending = page.waitForEvent("download");
  await panel.getByRole("button", { name: /打包下载 Word/ }).click();
  const download = await pending;
  const path = testInfo.outputPath("versions.zip");
  await download.saveAs(path);
  const archive = await JSZip.loadAsync(await readFile(path));
  expect(Object.keys(archive.files)).toEqual(["01-报表开发.docx", "02-报表开发.docx"]);
  for (const [i, entry] of Object.values(archive.files).entries()) {
    const docx = await JSZip.loadAsync(await entry.async("nodebuffer"));
    const body = await docx.file("word/document.xml")!.async("string");
    expect(body.includes("独立修改")).toBe(i === 1);
    expect(body).not.toContain("TODO");
    expect(body).not.toContain("具备 AWS 使用经验优先");
    expect(body).toContain("陈默");
  }
  expect(requests.map((url) => new URL(url).pathname)).toEqual(["/api/resume/export", "/api/resume/export"]);
});

test("locates the first full-width placeholder in the original draft, skipping email and word matches", async ({ page }) => {
  const panel = await openComparison(page);
  await panel.getByRole("button", { name: "对比并生成定制稿" }).click();
  const right = panel.getByRole("region", { name: "岗位 2 定制稿" });
  const editor = right.getByLabel("定制简历 2");
  const prefix = "todo@example.com\nTODO_today\n📌 ㍿ e\u0301 项目成果：";
  const draft = prefix + "ＴＯＤＯ\nTODO";
  await editor.fill(draft);
  await right.locator(".resume-preflight-summary").click();
  await right.getByRole("button", { name: "定位占位文字" }).click();
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue(draft);
  expect(await editor.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]))
    .toEqual([prefix.length, prefix.length + "ＴＯＤＯ".length]);
});

test("unscorable jobs stay editable, selection and cancelled or failed export preserve drafts", async ({ page }) => {
  const panel = await openComparison(page);
  await panel.getByRole("button", { name: "添加岗位" }).click();
  const create = panel.getByRole("button", { name: "对比并生成定制稿" });
  await expect(create).toBeDisabled();
  await panel.getByLabel("岗位名称 3").fill("内容编辑");
  await panel.getByLabel("岗位描述 3").fill("参与专题策划与日常内容运营，收集读者反馈，对内容进行分类、校对和整理。");
  await create.click();
  await expect(panel.getByText("无法评分", { exact: true })).toBeVisible();
  await panel.getByRole("checkbox").nth(2).uncheck();
  await panel.getByRole("checkbox").nth(1).uncheck();
  const save = panel.getByRole("button", { name: "打包下载 Word（1）" });
  await panel.getByLabel("定制简历 1").fill("");
  await expect(save).toBeDisabled();
  await panel.getByLabel("定制简历 1").fill("保留手动输入的简历");
  await page.route("**/api/resume/export", (route) => route.fulfill({ status: 429, json: { detail: "稍后再试" } }));
  await save.click();
  await expect(panel.getByRole("alert")).toContainText("稍后再试");
  let release = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/resume/export", async (route) => { await wait; await route.abort().catch(() => {}); });
  const request = page.waitForRequest("**/api/resume/export");
  await save.click();
  await request;
  await panel.getByRole("button", { name: "取消打包" }).click();
  release();
  await expect(panel.getByRole("status")).toContainText("已取消");
  await expect(panel.getByLabel("定制简历 1")).toHaveValue("保留手动输入的简历");
  await page.setViewportSize({ width: 360, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
