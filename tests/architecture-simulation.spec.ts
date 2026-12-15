import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function openBuilder(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /体验 3D 讲解/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "架构搭建", exact: true }).click();
  return dialog.getByRole("region", { name: "3D 架构搭建器" });
}

test("uses matching nodes, falls back to examples and restores the untouched mobile path", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const builder = await openBuilder(page);
  await builder.getByRole("button", { name: "添加 Redis", exact: true }).click();
  await builder.getByRole("button", { name: "添加 MySQL", exact: true }).click();
  await builder.getByRole("textbox", { name: "节点名称" }).fill("订单库");
  await builder.getByRole("button", { name: "故障模拟" }).click();
  const lab = builder.getByRole("region", { name: "架构故障模拟" });
  await expect(lab.getByRole("img")).toHaveAccessibleName(/Redis → 订单库/);
  await lab.getByRole("button", { name: "切换到示例" }).click();
  await expect(lab.getByRole("img")).toHaveAccessibleName(/应用服务 → Redis → MySQL/);
  await lab.getByRole("button", { name: "使用我的路径" }).click();
  await lab.getByRole("combobox").selectOption("2");
  await lab.getByRole("button", { name: "播放模拟" }).click();
  await lab.getByRole("button", { name: "暂停模拟" }).click();
  const timeline = lab.getByRole("slider", { name: "模拟进度" });
  for (const mode of ["Redis 失效", "数据库慢", "突发流量", "横向扩容", "MQ 削峰"]) {
    await lab.getByRole("button", { name: mode, exact: true }).click();
    await timeline.fill("5");
    await expect(lab.getByText("积压", { exact: true })).toBeVisible();
    await timeline.fill("9");
    await expect(lab.getByText("恢复中", { exact: true })).toBeVisible();
    await timeline.press("End");
    await expect(lab.getByText("已恢复", { exact: true })).toBeVisible();
  }
  await expect(lab).toContainText("本次使用示例路径");
  expect(await page.getByRole("dialog").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await builder.getByRole("button", { name: "搭建路径" }).click();
  await expect(builder.getByRole("button", { name: /^节点 / })).toHaveText([/Redis/, /订单库/]);
});

test("records an example without posting any data and supports cancellation", async ({ page }, testInfo) => {
  test.setTimeout(65_000);
  const builder = await openBuilder(page);
  const writes: string[] = [];
  page.on("request", request => { if (request.method() === "POST") writes.push(request.url()); });
  await builder.getByRole("button", { name: "故障模拟" }).click();
  const lab = builder.getByRole("region", { name: "架构故障模拟" });
  await lab.getByRole("combobox").selectOption("2");
  const record = lab.getByRole("button", { name: "录制并下载视频" });
  await record.click();
  await lab.getByRole("button", { name: "取消录制" }).click();
  await expect(lab.getByRole("status")).toContainText("已取消录制");
  const download = page.waitForEvent("download");
  await record.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/架构模拟.*\.(webm|mp4)$/);
  const path = testInfo.outputPath(file.suggestedFilename());
  await file.saveAs(path);
  const bytes = await readFile(path);
  const size = await page.evaluate(async src => {
    const video = document.createElement("video");
    video.muted = true;
    video.src = src;
    await video.play();
    video.pause();
    return [video.videoWidth, video.videoHeight];
  }, "data:video/" + path.split(".").pop() + ";base64," + bytes.toString("base64"));
  expect(size).toEqual([1280, 720]);
  expect(writes).toEqual([]);
});
