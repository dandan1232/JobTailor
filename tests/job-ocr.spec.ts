import { expect, test } from "@playwright/test";

test("a real Chinese and English screenshot stays local until reviewed text is appended", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  const jd = page.getByRole("textbox", { name: /目标岗位 JD/ });
  await jd.fill("原有岗位说明");
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 360;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "black";
    ctx.font = '48px "Microsoft YaHei", Arial, "Noto Sans SC", sans-serif';
    ["岗位要求", "Python Redis Docker", "3 年工作经验", "Experience with Linux"].forEach((line, i) => ctx.fillText(line, 48, 70 + i * 76));
    return canvas.toDataURL().split(",")[1];
  });
  const outbound: string[] = [];
  const resources: string[] = [];
  const origin = new URL(page.url()).origin;
  page.context().on("request", request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/ocr/")) resources.push(url.pathname);
    if (request.method() !== "GET" || (url.protocol.startsWith("http") && url.origin !== origin)) outbound.push(url.href);
  });

  await jd.evaluate((el, bytes) => {
    const file = new File([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], "截图.png", { type: "image/png" });
    const data = new DataTransfer();
    data.items.add(file);
    el.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
  }, data);
  const start = page.getByRole("button", { name: "开始本机识别" });
  await expect(start).toBeVisible();
  expect(resources).toEqual([]);
  await start.click();
  await page.getByRole("button", { name: "取消识别" }).click();
  await expect(start).toBeEnabled();
  await expect(jd).toHaveValue("原有岗位说明");
  await page.getByLabel("选择岗位截图").setInputFiles({ name: "job.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
  await start.click();
  const preview = page.getByRole("textbox", { name: /识别结果/ });
  await expect(preview).toBeVisible({ timeout: 95_000 });
  await expect(preview).toHaveValue(/岗位要求/);
  await expect(preview).toHaveValue(/Python.*Redis.*Docker/i);
  await expect(page.getByText("Python、Redis、Docker", { exact: true })).toBeVisible();
  await expect(page.getByText(/^3\s*年$/)).toBeVisible();
  await expect(jd).toHaveValue("原有岗位说明");
  expect(resources).toEqual(expect.arrayContaining(["/api/ocr/worker.min.js", "/api/ocr/chi_sim.traineddata.gz", "/api/ocr/eng.traineddata.gz"]));
  await preview.fill("");
  await expect(page.getByRole("button", { name: "确认替换岗位描述" })).toBeDisabled();
  await preview.fill("使用 Python 开发，要求至少 3 年工作经验");
  await page.getByRole("button", { name: "追加到岗位描述" }).click();
  await expect(jd).toHaveValue("原有岗位说明\n使用 Python 开发，要求至少 3 年工作经验");
  expect(outbound).toEqual([]);
});

test("OCR assets only allow known filenames and images are checked before starting", async ({ page, request }) => {
  expect((await request.get("/api/ocr/package.json")).status()).toBe(404);
  await page.goto("/");
  await page.getByRole("button", { name: "识别岗位截图" }).click();
  await page.getByLabel("选择岗位截图").setInputFiles({ name: "doc.txt", mimeType: "text/plain", buffer: Buffer.from("bad") });
  await expect(page.getByText(/请选择 10 MB/)).toBeVisible();
  await expect(page.getByRole("button", { name: "开始本机识别" })).toHaveCount(0);
});
