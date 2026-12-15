import { expect, test, type Page } from "@playwright/test";

const commits = "/repos/owner/demo/commits";
const sha = "a".repeat(40);
const title = "fix: 修正重复导入问题";

function commit(id: string, login: string, message: string, parents = 1) {
  return {
    sha: id, author: { login },
    commit: { message, author: { date: "2026-11-01T09:00:00Z" } },
    parents: Array.from({ length: parents }, (_, index) => ({ sha: String(index + 1).repeat(40) })),
  };
}

async function openGitHub(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();
  const panel = page.locator("details").filter({ has: page.locator("summary", { hasText: "从 GitHub 挖掘经历" }) });
  await panel.locator("summary").click();
  await panel.getByLabel("GitHub 用户名").fill("alice");
  return panel;
}

test("GitHub experience filters merged and unrelated commits and previews only verified contributions", async ({ page }) => {
  const panel = await openGitHub(page);
  const editor = page.getByLabel("优化版简历正文");
  const original = await editor.inputValue();
  const selected = commit(sha, "alice", title + "\n\n内部备注不可写入正文");
  const calls: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname === "api.github.com" || url.pathname.startsWith("/api/")) {
      url.searchParams.sort();
      calls.push(`${request.method()} ${url.pathname}${url.search}`);
    }
  });
  await page.route("https://api.github.com/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === commits) return route.fulfill({ json: [
      selected,
      commit("b".repeat(40), "bob", "别人的提交"),
      commit("c".repeat(40), "alice", "合并其他分支", 2),
    ] });
    if (path === commits + "/" + sha) return route.fulfill({ json: {
      ...selected, files: [{ filename: "src/imports/validate.ts" }], stats: { additions: 16, deletions: 3, total: 19 },
    } });
    return route.abort();
  });
  await panel.getByLabel("公开仓库").fill("owner/demo");
  await panel.getByRole("button", { name: "读取我的提交" }).click();
  const pick = panel.getByRole("button", { name: /修正重复导入问题/ });
  await expect(pick).toBeVisible();
  await expect(panel).not.toContainText(/别人的提交|合并其他分支/);
  await pick.click();
  await expect(panel).toContainText("TypeScript");
  await panel.getByLabel("我负责的改动").fill("为导入流程增加重复校验");
  await panel.getByLabel("实际效果（选填）").fill("避免重复写入订单");
  const review = panel.getByRole("button", { name: "查看 GitHub 经历对照" });
  await expect(review).toBeDisabled();
  await panel.getByLabel("我已核对提交和本人贡献").check();
  await review.click();
  const preview = page.getByRole("region", { name: "新版本对照" });
  await expect(preview).toContainText("为导入流程增加重复校验");
  await expect(preview).toContainText("避免重复写入订单");
  await expect(preview).not.toContainText(/aaaaaaa|内部备注|validate\.ts/);
  await expect(editor).toHaveValue(original);
  await preview.getByRole("button", { name: "替换当前草稿" }).click();
  await expect(editor).toHaveValue(/为导入流程增加重复校验，避免重复写入订单/);
  await expect(editor).not.toHaveValue(/aaaaaaa|内部备注|validate\.ts/);
  await page.getByRole("button", { name: "撤销上一步" }).click();
  await expect(editor).toHaveValue(original);
  expect(calls).toEqual([`GET ${commits}?author=alice&per_page=30`, `GET ${commits}/${sha}`]);
});

test("GitHub rejects invalid repositories before a request, allows retry and cancels without modifying the resume", async ({ page }) => {
  const panel = await openGitHub(page);
  const editor = page.getByLabel("优化版简历正文");
  const original = await editor.inputValue();
  const repo = panel.getByLabel("公开仓库");
  const read = panel.getByRole("button", { name: "读取我的提交" });
  let count = 0;
  let release = () => {};
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("https://api.github.com/**", async (route) => {
    if (++count === 1) return route.fulfill({ status: 404, json: { message: "Not Found" } });
    await pending;
    await route.abort().catch(() => {});
  });
  await repo.fill("owner/../private");
  if (await read.isEnabled()) {
    await read.click();
    await expect(panel.getByRole("alert")).toBeVisible();
  }
  expect(count).toBe(0);
  await repo.fill("owner/demo");
  await read.click();
  await expect.poll(() => count).toBe(1);
  await expect(panel.getByRole("alert")).toBeVisible();
  await read.click();
  await expect.poll(() => count).toBe(2);
  await panel.getByRole("button", { name: /取消/ }).click();
  release();
  await expect(read).toBeEnabled();
  await expect(editor).toHaveValue(original);
});

test("private log import stays local and approved entries are available in the 3D studio", async ({ page }) => {
  const panel = await openGitHub(page);
  const calls: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.host === "api.github.com" || url.pathname.startsWith("/api/")) calls.push(request.url());
  });
  await panel.getByRole("button", { name: "粘贴本地记录" }).click();
  await panel.getByLabel("本地提交记录").fill(sha + "\t2026-08-18\t" + title + "\n\nprivate/imports.ts");
  await panel.getByRole("button", { name: "解析本地记录" }).click();
  await panel.getByRole("button", { name: /修正重复导入问题/ }).click();
  await expect(panel).toContainText("TypeScript");
  await panel.getByLabel("我已核对提交和本人贡献").check();
  await panel.getByRole("button", { name: "查看 GitHub 经历对照" }).click();
  await page.getByRole("button", { name: "替换当前草稿" }).click();
  await expect(page.getByLabel("优化版简历正文")).not.toHaveValue(/aaaaaaa|imports\.ts/);
  await page.getByRole("button", { name: "3D 项目讲解室" }).click();
  await expect(page.getByRole("checkbox", { name: /修正重复导入问题/ })).toBeVisible();
  expect(calls).toEqual([]);
});
