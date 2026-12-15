import { expect, test } from "@playwright/test";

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
