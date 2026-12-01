import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import mammoth from "mammoth";

test("can edit and download the original resume without accepting a suggestion", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByText("查看已提取文本").click();
  await expect(page.getByText("请核对姓名、联系方式和正文。")).toBeVisible();
  const original = await page.locator(".resume-preview pre").innerText();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  const recommendation = page.locator(".revision-item", { hasText: "让开头直接回应目标岗位" });
  await recommendation.getByRole("button", { name: "跳过", exact: true }).click();
  await expect(page.getByRole("button", { name: "重新生成简历" })).toBeDisabled();

  const editOriginal = page.getByRole("button", { name: "用原文进入编辑" });
  const editor = page.getByLabel("优化版简历正文");
  await editOriginal.click();
  await expect(editor).toHaveValue(original);
  const manualEdit = "手工补充的项目经历";
  const edited = `${original}\n${manualEdit}`;
  await editor.fill(edited);

  await editOriginal.click();
  await expect(editor).toHaveValue(edited);
  await page.getByRole("button", { name: "保留当前草稿" }).click();
  await expect(editor).toHaveValue(edited);
  await editOriginal.click();
  await page.getByRole("button", { name: "替换当前草稿" }).click();
  await expect(editor).toHaveValue(original);
  await page.getByRole("button", { name: "撤销上一步" }).click();
  await expect(editor).toHaveValue(edited);

  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载 DOCX" }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("示例-后端工程师简历-优化版.docx");
  const { value } = await mammoth.extractRawText({ buffer: await readFile(await download.path()) });
  expect(value).toContain(manualEdit);
});
