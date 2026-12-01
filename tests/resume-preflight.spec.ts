import { expect, test } from "@playwright/test";

test("preflight reminders update with the draft and allow downloading", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();

  const editor = page.getByLabel("优化版简历正文");
  const original = await editor.inputValue();
  const panel = page.locator(".resume-preflight");
  await expect(panel.getByText("1 项待核对")).toBeVisible();
  await panel.locator("summary").click();
  await expect(panel.getByText("联系方式", { exact: true })).toBeVisible();

  const revised = `${original}\n[待补充项目经历]\n待填写联系电话\n使用 Kubernetes 提升 52%`;
  await editor.fill(revised);
  await expect(panel.getByText("4 项待核对")).toBeVisible();
  await expect(panel.getByText("待补充项目经历、待填写联系电话", { exact: true })).toBeVisible();
  await expect(panel.getByText("52%", { exact: true })).toBeVisible();
  await expect(panel.getByText("Kubernetes", { exact: true })).toBeVisible();

  await page.route("**/api/resume/export", (route) => route.fulfill({
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    body: "example export",
  }));
  const request = page.waitForRequest((request) => request.url().endsWith("/api/resume/export"));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载 DOCX" }).click();
  expect((await request).postDataJSON().content).toBe(revised);
  expect((await download).suggestedFilename()).toMatch(/\.docx$/);

  await editor.fill(`${original}\n邮箱：chen@example.com`);
  await expect(panel.getByText("未发现明显问题")).toBeVisible();
  await expect(panel.getByText("联系方式", { exact: true })).toHaveCount(0);
});
