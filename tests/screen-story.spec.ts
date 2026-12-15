import { expect, test } from "@playwright/test";
import { stat } from "node:fs/promises";

// One second of a 96×54 progress bar, two VP8 keyframes. A fixed WebM keeps
// local playback tests independent of a headless browser's recording support.
const recording = {
  name: "项目演示.webm",
  mimeType: "video/webm",
  buffer: Buffer.from(
    "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZ0FjFUmpZpoq17GDD0JATYCDSlRBV0GDSlRBRImERHoA" +
    "ABZUrmujrqHXgQFzxYEBg4EBhoVWX1ZQOCPjg4QdzWUA4IawgWC6gTYfQ7Z1QRbngQCj+IEAAIDwBACdASpgADYAPqFMoEsm" +
    "JKMhqUgAwBQJYwCExgcqIMQO2akVLl9M4Xsl1jgqIAAA/u+9V/1rn7IwA/4NJCa712A8ePL8B7q1JvvdjYG6Ih1DDYFUs09q" +
    "L4eitVASv9AvpjKczYQ3YMwsNiBLbCuBQAAAAKNAloEB9ICwBQCdASpgADYAPp1Cm0ilpCKhMUgAsBOJQBoQU5ARo6UOv716" +
    "FqpKcTzvvTMGqGkumBx2HQAA/u/eX+Rab8x/1RHN2kwASPkDfgPcDlN/ml2b65iGu66qllsuovh6jC4H/V3/m2XwbqeK2epn" +
    "cQnwGxdnINjyh/AaGwCOv0M0NVo8to+xzhkbdroWAUTEAAAAAA==",
    "base64",
  ),
};

test("screen clips, a masked zoom and a résumé scene render into a silent local movie", async ({ page }) => {
  test.setTimeout(75_000);
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();
  const writes: string[] = [];
  page.on("request", request => { if (request.method() === "POST" && request.url().includes("/api/")) writes.push(request.url()); });
  await page.locator("summary", { hasText: "从录屏整理经历" }).click();
  await page.getByLabel("选择本地录屏").setInputFiles(recording);
  await page.getByRole("button", { name: "剪辑项目视频", exact: true }).click();
  const panel = page.getByRole("region", { name: "录屏剪辑" });
  const button = (name: string) => panel.getByRole("button", { name, exact: true });
  await panel.getByLabel("片名").fill("订单演示");
  await panel.getByLabel("结束秒数").fill("0.5");
  await panel.getByLabel("文字标注").fill("验证进度");
  await panel.getByLabel(/局部放大/).fill("2");
  const canvas = panel.getByLabel("录屏剪辑画面");
  await canvas.click();
  await expect(panel.getByLabel("高亮鼠标焦点")).toBeChecked();
  await button("添加遮挡").click();
  await panel.getByLabel("遮挡 1 左").fill("40");
  await panel.getByLabel("遮挡 1 上").fill("45");
  await expect.poll(() => canvas.evaluate((node: HTMLCanvasElement) =>
    [...node.getContext("2d")!.getImageData(640, 324, 1, 1).data])).toEqual([9, 16, 26, 255]);
  await button("添加录屏片段").click();
  await expect(panel.getByLabel("开始秒数")).toHaveValue("0.5");
  await button("插入 3D 章节").click();
  await button("前移").click();
  await expect(panel.getByRole("button", { name: /2 · 3D FastAPI/ })).toHaveAttribute("aria-pressed", "true");
  await button("预览整片").click();
  await button("取消预览").click();
  await button("导出剪辑视频").click();
  const download = panel.getByRole("link", { name: /下载剪辑成片/ });
  await expect(download).toBeVisible({ timeout: 40_000 });
  const actual = await panel.getByLabel("剪辑成片回放").evaluate(async (video: HTMLVideoElement) => {
    video.muted = true;
    await video.play();
    const stream = (video as HTMLVideoElement & { captureStream(): MediaStream }).captureStream();
    const tracks = stream.getTracks().map(track => track.kind);
    stream.getTracks().forEach(track => track.stop());
    video.pause();
    return { tracks, width: video.videoWidth, height: video.videoHeight };
  });
  expect(actual).toEqual({ tracks: ["video"], width: 1280, height: 720 });
  const ready = page.waitForEvent("download");
  await download.click();
  const file = await ready;
  expect(file.suggestedFilename()).toMatch(/\.(mp4|webm)$/);
  expect((await stat(await file.path())).size).toBeGreaterThan(20_000);
  await button("后移").click();
  await expect(download).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(writes).toEqual([]);
});

test("screen story keeps video local and previews only verified text from a marked frame", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: "开始匹配分析" }).click();
  await page.getByRole("button", { name: "用原文进入编辑" }).click();
  const editor = page.getByLabel("优化版简历正文");
  const original = await editor.inputValue();
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/api/")) writes.push(request.url());
  });
  const story = page.locator("details").filter({ has: page.locator("summary", { hasText: "从录屏整理经历" }) });
  await expect(story.locator('input[type="file"]')).toHaveCount(0);
  await story.locator("summary").click();
  const input = story.locator('input[type="file"]');
  await input.setInputFiles({ ...recording, buffer: Buffer.from("unplayable") });
  await expect(story.getByRole("alert")).toContainText("无法播放");
  await input.setInputFiles(recording);
  const capture = story.getByRole("button", { name: "标记当前画面" });
  await expect(capture).toBeEnabled();
  await capture.click();
  await expect(story.locator("canvas")).toBeVisible();
  await expect(story.getByRole("button", { name: /^回看/ })).toBeVisible();
  await story.getByRole("button", { name: "移除录屏" }).click();
  await expect(story.locator("video, canvas")).toHaveCount(0);
  await input.setInputFiles(recording);
  await capture.click();
  await story.getByLabel("这部分由你完成了什么？").fill("实现导入进度显示");
  await story.getByLabel("画面里能核实什么变化？").fill("用户能实时查看进度");
  const compare = story.getByRole("button", { name: "查看录屏经历对照" });
  await expect(compare).toBeDisabled();
  await story.getByRole("checkbox").check();
  await story.getByLabel("画面里能核实什么变化？").fill("进度条随导入更新");
  await expect(compare).toBeDisabled();
  await story.getByRole("checkbox").check();
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await compare.click();
  const preview = page.getByRole("region", { name: "新版本对照" });
  const entry = "• 实现导入进度显示，进度条随导入更新";
  await expect(preview).toContainText(entry);
  await expect(preview).not.toContainText(recording.name);
  await expect(editor).toHaveValue(original);
  await page.getByRole("button", { name: "替换当前草稿" }).click();
  await expect(editor).toHaveValue(original + "\n" + entry);
  expect(writes).toEqual([]);
});
