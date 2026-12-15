import { expect, test } from "@playwright/test";

test("home demo plays, seeks, rotates and switches evidence with the question", async ({ page }, testInfo) => {
  await page.goto("/");
  const demo = page.getByRole("button", { name: "体验 3D 讲解" });
  await demo.click();
  const room = page.getByRole("dialog");
  await expect(room.getByText("00:24")).toBeVisible();
  const canvas = room.locator("canvas");
  await expect(canvas).toHaveAccessibleName(/重构订单服务/);
  const data = () => canvas.evaluate(c => (c as HTMLCanvasElement).toDataURL().slice(-9000));
  await page.waitForFunction(() => document.querySelector("dialog[open] canvas")?.getAttribute("width") !== null);
  const before = await data();
  await canvas.dragTo(canvas, { sourcePosition: { x: 220, y: 120 }, targetPosition: { x: 120, y: 120 } });
  expect(await data()).not.toBe(before);
  await room.getByRole("button", { name: "播放讲解" }).click();
  await expect.poll(async () => Number(await room.getByRole("slider").inputValue())).toBeGreaterThan(0);
  await room.getByRole("button", { name: /02.*Redis/ }).click();
  await expect(room.getByRole("slider")).toHaveValue("8");
  await room.getByRole("button", { name: "练追问" }).click();
  await expect(room.getByRole("heading", { name: /42%/ })).toBeVisible();
  await room.getByText("看答题提示和原文").click();
  await expect(room.locator("blockquote")).toContainText("缓存热点商品数据");
  await room.getByRole("button", { name: /03.*PostgreSQL/ }).click();
  await expect(room.getByRole("heading", { name: /18 秒.*6 秒/ })).toBeVisible();
  await room.getByRole("button", { name: "练追问" }).click();
  await room.screenshot({ path: testInfo.outputPath("studio.png") });
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 860 });
    await expect.poll(() => room.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (width === 390) await page.screenshot({ path: testInfo.outputPath("mobile.png") });
  }
  await page.keyboard.press("Escape");
  await expect(room).toHaveCount(0);
  await expect(demo).toBeFocused();
});

test("draft clips require verbatim text, skip private lines and reset after editing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();
  const editor = page.getByLabel("优化版简历正文");
  await editor.fill("负责平台开发 support@example.org\n项目记录\n转码队列排查");
  const launcher = page.getByRole("button", { name: "3D 项目讲解室" });
  await launcher.click();
  const room = page.getByRole("dialog");
  await expect(room.getByRole("checkbox")).toHaveCount(0);
  const excerpt = room.getByLabel(/原文片段/);
  await excerpt.fill("我会 Django");
  const add = room.getByRole("button", { name: "加入讲解" });
  await expect(add).toBeDisabled();
  await excerpt.fill("负责平台开发 support@example.org");
  await expect(add).toBeDisabled();
  await excerpt.fill("转码队列排查");
  await add.click();
  await expect(room.locator("canvas")).toHaveAccessibleName(/转码队列排查/);
  await room.getByRole("button", { name: "关闭讲解室" }).click();
  await editor.fill("• 使用 MySQL 优化数据库慢查询");
  await launcher.click();
  await expect(room.locator("canvas")).toHaveAccessibleName(/MySQL/);
  await expect(room).not.toContainText("转码队列");
});
