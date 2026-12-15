import { expect, test, type Page } from "@playwright/test";

async function openBuilder(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /体验 3D 讲解/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "架构搭建", exact: true }).click();
  return dialog.getByRole("region", { name: "3D 架构搭建器" });
}

test("builds and rearranges a 3D route and presents only after review", async ({ page }) => {
  const builder = await openBuilder(page);
  const stage = builder.getByRole("group", { name: "请求路径画布" });
  const nodes = stage.getByRole("button", { name: /^节点 / });
  const add = (name: string) => builder.getByRole("button", { name: "添加 " + name, exact: true });
  const confirm = builder.getByRole("checkbox");
  const present = builder.getByRole("button", { name: "带入项目答辩" });
  await expect(confirm).toBeDisabled();
  await add("Nginx").dragTo(stage);
  await expect(nodes).toHaveCount(1);
  await add("MySQL").click();
  await add("重构订单服务").dragTo(nodes.last());
  await expect(nodes).toHaveText([/Nginx/, /重构订单服务/, /MySQL/]);
  await nodes.nth(1).dragTo(nodes.first());
  await expect(nodes).toHaveText([/重构订单服务/, /Nginx/, /MySQL/]);
  await builder.getByRole("button", { name: "后移" }).click();
  await expect(nodes).toHaveText([/Nginx/, /重构订单服务/, /MySQL/]);
  await builder.getByRole("button", { name: "播放路径" }).click();
  await expect(builder.getByRole("status")).toContainText("重构订单服务 → MySQL");
  await expect(nodes.last()).toHaveAttribute("aria-pressed", "true");
  await expect(present).toBeDisabled();
  await confirm.check();
  const name = builder.getByRole("textbox", { name: "节点名称" });
  await name.fill("10.0.0.11");
  await expect(builder.getByRole("alert")).toContainText("敏感信息");
  await expect(confirm).not.toBeChecked();
  await expect(confirm).toBeDisabled();
  await name.fill("订单库");
  await confirm.check();
  await present.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "项目答辩", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog).toContainText("当前使用你确认的架构示意");
});

test("supports six nodes, keyboard editing and removal on narrow screens without motion", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const builder = await openBuilder(page);
  const add = builder.getByRole("button", { name: "添加 MQ" });
  for (let index = 0; index < 6; index++) await add.click();
  await expect(add).toBeDisabled();
  await builder.getByRole("checkbox").check();
  await builder.getByRole("button", { name: "前移" }).press("Enter");
  await expect(builder.getByRole("checkbox")).not.toBeChecked();
  const yaw = builder.getByRole("slider", { name: "旋转视角" });
  await yaw.press("ArrowRight");
  await expect(yaw).toHaveValue("1");
  await builder.getByRole("button", { name: "移除", exact: true }).click();
  await expect(add).toBeEnabled();
  await expect(builder.getByRole("button", { name: /^节点 / })).toHaveCount(5);
  expect(await page.getByRole("dialog").evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
});
