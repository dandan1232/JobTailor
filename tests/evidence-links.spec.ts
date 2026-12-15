import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("links private evidence on demand and requires explicit re-association after a draft edit", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();
  const editor = page.getByLabel("优化版简历正文");
  const panel = page.locator("details").filter({ has: page.locator("summary", { hasText: "简历证据链" }) });
  await expect(panel.locator('input[type="file"]')).toHaveCount(0);
  await panel.locator("summary").click();
  const requests: string[] = [];
  page.on("request", req => {
    if ((req.method() === "POST" && req.url().includes("/api/")) || req.url().includes("private.example")) requests.push(req.url());
  });
  const before = "优化查询，耗时降低 20%。";
  const after = "优化查询，耗时降低 10%。";
  await editor.fill(before + "完成数据整理。");
  const quotes = panel.getByRole("combobox");
  await quotes.selectOption(before);
  const git = panel.getByLabel("Git 提交哈希或链接");
  const add = panel.getByRole("button", { name: "关联提交" });
  await git.fill("https://token@private.example/team/a/commit/abcdef1");
  await add.click();
  await expect(panel.getByRole("alert")).toContainText("不含凭据");
  for (const value of ["abc1234", "https://private.example/team/a/commit/abcdef1"]) {
    await git.fill(value);
    await add.click();
  }
  const files = panel.locator('input[type="file"]');
  await files.setInputFiles([
    { name: "run.html", mimeType: "text/html", buffer: Buffer.from('<img src="https://private.example/secret">仅本机报告内容') },
    { name: "screen.png", mimeType: "image/png", buffer: Buffer.from(await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 22;
      return canvas.toDataURL().split(",")[1];
    }), "base64") },
  ]);
  const records = panel.getByRole("article");
  await expect(records).toHaveCount(4);
  await expect(panel.locator("pre, canvas, video")).toHaveCount(0);
  await records.nth(2).getByRole("button", { name: "预览附件" }).click();
  await expect(panel.locator("pre")).toContainText("仅本机报告内容");
  await expect(panel.locator("img,iframe")).toHaveCount(0);
  await records.nth(3).getByRole("button", { name: "预览附件" }).click();
  await expect(panel.locator("canvas")).toHaveAttribute("width", "32");
  await panel.locator("summary").click();
  await expect(panel.locator("canvas")).toHaveCount(0);
  await panel.locator("summary").click();
  const save = panel.getByRole("button", { name: /导出证据目录/ });
  await expect(save).toBeDisabled();
  await records.first().getByRole("checkbox").check();
  await records.nth(2).getByRole("checkbox").check();
  const downloading = page.waitForEvent("download");
  await save.click();
  const output = testInfo.outputPath("directory.txt");
  await (await downloading).saveAs(output);
  const text = await readFile(output, "utf8");
  expect(text).toContain(before);
  expect(text).toContain("run.html");
  expect(text).toContain("abc1234");
  expect(text).not.toMatch(/private.example|仅本机报告内容|screen.png|完成数据整理/);
  await editor.fill(after + "完成数据整理。");
  await expect(panel.getByRole("status")).toContainText("过期");
  await expect(save).toBeDisabled();
  await quotes.selectOption(after);
  await records.first().getByRole("button", { name: "重新关联到所选原句" }).click();
  await expect(records.first().getByRole("checkbox")).not.toBeChecked();
  await records.first().getByRole("checkbox").check();
  await expect(save).toBeEnabled();
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await records.first().getByRole("button", { name: "移除关联" }).click();
  await expect(save).toBeDisabled();
  expect(requests).toEqual([]);
});
