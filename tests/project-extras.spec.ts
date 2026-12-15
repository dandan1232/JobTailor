import { expect, test, type Page } from "@playwright/test";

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
