import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function openDemo(page: Page, feature: string) {
  await page.goto("/");
  await page.getByRole("button", { name: /体验 3D 讲解/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: feature, exact: true }).click();
  return dialog;
}

test("architecture only connects verified nodes and changing the route resets confirmation on mobile", async ({ page }) => {
  const dialog = await openDemo(page, "架构演示");
  const room = dialog.getByRole("region", { name: "请求路径演示" });
  const stage = room.getByRole("group", { name: "选择节点查看原文" });
  const nodes = stage.getByRole("button");
  const confirm = room.getByRole("checkbox", { name: "我已核对节点和请求顺序" });
  const play = room.getByRole("button", { name: "播放请求" });
  await expect(nodes).toHaveText([/FastAPI/, /Redis/, /PostgreSQL/]);
  await expect(play).toBeDisabled();
  await expect(stage.locator("svg")).toHaveCount(0);
  await confirm.check();
  await expect(play).toBeEnabled();
  await expect(stage.locator("svg")).toHaveCount(2);
  await room.getByRole("button", { name: "下一步" }).click();
  await expect(room.locator("blockquote")).toContainText("Redis");

  await page.setViewportSize({ width: 360, height: 800 });
  await room.getByRole("button", { name: /^上移 / }).nth(1).click();
  await expect(nodes).toHaveText([/Redis/, /FastAPI/, /PostgreSQL/]);
  await expect(confirm).not.toBeChecked();
  await expect(play).toBeDisabled();
  await expect(stage.locator("svg")).toHaveCount(0);
  await expect(nodes.first()).toHaveAttribute("aria-pressed", "true");
  await confirm.check();
  const included = room.getByRole("list").getByRole("checkbox");
  await included.last().uncheck();
  await expect(confirm).not.toBeChecked();
  await included.first().uncheck();
  await expect(confirm).toBeDisabled();
  await expect(room.getByRole("status")).toContainText("至少选择两个节点");
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
});

test("portfolio downloads exactly the reviewed self-contained page without unselected resume content", async ({ page }, testInfo) => {
  const dialog = await openDemo(page, "作品集");
  const panel = dialog.getByRole("region", { name: "个人作品集" });
  await panel.getByLabel(/署名/).fill("林岚");
  await panel.getByLabel(/个人简介/).fill("后端开发 <script>alert(1)</script>");
  await panel.getByRole("button", { name: "预览作品集" }).click();
  const frame = panel.locator('iframe[title="作品集预览"]');
  const preview = frame.contentFrame();
  await expect(preview.getByRole("heading", { level: 1 })).toHaveText("林岚");
  await expect(preview.locator("article")).toContainText([/FastAPI/, /Redis/, /PostgreSQL/]);
  await expect(preview.locator("img")).toHaveCount(3);
  await expect.poll(() => preview.locator("img").evaluateAll((images) =>
    images.every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);

  const confirm = panel.getByRole("checkbox", { name: /我已核对作品集内容/ });
  const save = panel.getByRole("button", { name: "下载作品集 HTML" });
  await expect(save).toBeDisabled();
  await confirm.check();
  await panel.getByLabel(/署名/).fill("林岚 L.");
  await expect(frame).toHaveCount(0);
  await panel.getByRole("button", { name: "预览作品集" }).click();
  await expect(save).toBeDisabled();
  await confirm.check();
  const reviewed = await frame.getAttribute("srcdoc");
  const download = page.waitForEvent("download");
  await save.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("portfolio.html");
  const path = testInfo.outputPath("portfolio.html");
  await file.saveAs(path);
  const html = await readFile(path, "utf8");
  expect(html).toBe(reviewed);
  expect(html).toContain("林岚 L.");
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toMatch(/<script|<iframe|https?:\/\/|陈默|3 年经验|通过 Docker|4 人团队|Kubernetes/i);
});
