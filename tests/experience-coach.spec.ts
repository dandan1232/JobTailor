import { expect, test, type Page } from "@playwright/test";

async function openCoach(page: Page, job?: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  if (job) await page.getByLabel("目标岗位 JD").fill(job);
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();
  const coach = page.locator("details").filter({ has: page.locator("summary", { hasText: "经历挖掘" }) });
  await expect(coach).not.toHaveAttribute("open", "");
  await coach.locator("summary").click();
  return coach;
}

test("experience coach previews a confirmed project at the chosen line, then allows undo", async ({ page }) => {
  const coach = await openCoach(page);
  const editor = page.getByLabel("优化版简历正文");
  const original = await editor.inputValue();
  await coach.getByRole("combobox", { name: /从初次诊断/ }).selectOption("Kubernetes");
  await coach.getByLabel("没做过或不确定").check();
  await expect(coach.getByLabel("你具体做了什么？")).toHaveCount(0);
  await expect(editor).toHaveValue(original);
  await coach.getByLabel("做过", { exact: true }).check();
  const compare = coach.getByRole("button", { name: "查看全文对照" });
  await coach.getByLabel("你具体做了什么？").fill("为 Kubernetes 配置健康检查");
  await expect(compare).toBeDisabled();
  await coach.getByLabel("带来了什么结果？").fill("异常实例可自动重启");
  await coach.getByRole("combobox", { name: /插入位置/ }).selectOption("2");
  const entry = "• 为 Kubernetes 配置健康检查，异常实例可自动重启";
  await expect(coach.getByText(entry, { exact: true })).toBeVisible();
  await compare.click();
  await expect(page.getByRole("region", { name: "新版本对照" })).toContainText(entry);
  await expect(editor).toHaveValue(original);
  await page.getByRole("button", { name: "替换当前草稿" }).click();
  await expect(editor).toHaveValue(original.replace("电商订单系统", "电商订单系统\n" + entry));
  await page.getByRole("button", { name: "撤销上一步" }).click();
  await expect(editor).toHaveValue(original);
});

test("experience coach supports custom projects without gaps and blocks duplicates and overlong drafts on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const coach = await openCoach(page, "岗位要求：熟悉 Python 和 Redis，有电商系统经验，负责订单服务开发、维护及日常交付。");
  await expect(coach.getByRole("combobox", { name: /从初次诊断/ })).toHaveCount(0);
  await coach.getByLabel("做过", { exact: true }).check();
  await coach.getByLabel("项目名称（选填）").fill("订单服务");
  await coach.getByLabel("你具体做了什么？").fill("引入 Redis 缓存热点商品数据");
  await coach.getByLabel("带来了什么结果？").fill("接口响应时间降低 42%");
  await expect(coach.getByRole("status")).toContainText("已有这段经历");
  const compare = coach.getByRole("button", { name: "查看全文对照" });
  await expect(compare).toBeDisabled();
  await coach.getByLabel("带来了什么结果？").fill("减少数据库查询");
  await expect(coach).toContainText("• 订单服务：引入 Redis 缓存热点商品数据，减少数据库查询");
  await expect(compare).toBeEnabled();
  await page.getByLabel("优化版简历正文").fill("文".repeat(59_999));
  await expect(coach.getByRole("status")).toContainText("超过正文");
  await expect(compare).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
