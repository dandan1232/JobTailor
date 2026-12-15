import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

test("orbital evidence follows accepted alternatives and keeps the offline file private by default", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "体验 3D 讲解" }).click();
  await page.getByRole("button", { name: "技能星球" }).click();
  const panel = page.getByRole("region", { name: "技能星球" });
  await expect(panel.getByRole("button", { name: "Django" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Kubernetes" }).click();
  await expect(panel).toContainText("Kubernetes · 缺少依据");
  await panel.getByRole("button", { name: "Redis" }).click();
  await expect(panel).toContainText("接口响应时间降低 42%");
  await panel.getByLabel("对照目标岗位").uncheck();
  await expect(panel.getByRole("button", { name: "Kubernetes" })).toHaveCount(0);
  const html = panel.getByRole("button", { name: /下载交互星图/ });
  await expect(html).toBeDisabled();
  await panel.getByLabel(/我已核对本组/).check();
  await panel.getByRole("button", { name: "Redis" }).click();
  await expect(html).toBeDisabled();
  await panel.getByLabel(/我已核对本组/).check();
  const pending = page.waitForEvent("download");
  await html.click();
  const path = testInfo.outputPath("skills.html");
  await (await pending).saveAs(path);
  expect(await readFile(path, "utf-8")).not.toMatch(/陈默|42%|Kubernetes/);
  await page.goto(pathToFileURL(path).href);
  await page.getByRole("button", { name: "PostgreSQL" }).click();
  await expect(page.locator("p")).toContainText("PostgreSQL");
  await page.getByLabel("旋转").fill("1");
  expect(await page.locator("canvas").evaluate((c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(640,330,1,1).data[3])).toBe(255);
});

test("a skills movie is a playable local recording", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "体验 3D 讲解" }).click();
  await page.getByRole("button", { name: "技能星球" }).click();
  const panel = page.getByRole("region", { name: "技能星球" });
  await panel.getByLabel(/我已核对本组/).check();
  const pending = page.waitForEvent("download");
  await panel.getByRole("button", { name: /导出 12 秒/ }).click();
  const src = await (await pending).path();
  const bytes = await readFile(src);
  expect(await page.evaluate(async data => {
    const v = document.createElement("video");
    v.muted = true;
    v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), x => x.charCodeAt(0))]));
    await v.play();
    return [v.videoWidth, v.videoHeight];
  }, bytes.toString("base64"))).toEqual([1280,720]);
});
