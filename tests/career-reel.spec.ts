import { expect, test, type Page } from "@playwright/test";

async function openReel(page: Page, one = false) {
  await page.goto("/");
  await page.getByRole("button", { name: "体验 3D 讲解" }).click();
  const room = page.getByRole("dialog");
  if (one) {
    await room.getByRole("checkbox", { name: /FastAPI/ }).uncheck();
    await room.getByRole("checkbox", { name: /PostgreSQL/ }).uncheck();
  }
  await room.getByRole("button", { name: "个人宣传片" }).click();
  return room.getByRole("region", { name: "个人求职宣传片" });
}

test("a portrait reel includes the selected caption, a local voice take and no uploads", async ({ page }) => {
  test.setTimeout(105000);
  const uploads: string[] = [];
  page.on("request", r => { if (r.method() === "POST") uploads.push(r.url()); });
  const reel = await openReel(page, true);
  await expect(reel).toContainText("30 秒");
  await expect(reel).toContainText("降低 42%");
  await expect(reel).not.toContainText("PostgreSQL");
  const generate = reel.getByRole("button", { name: "生成宣传片" });
  const review = reel.getByRole("checkbox", { name: /已核对字幕/ });
  await review.check();
  await reel.getByRole("button", { name: /竖屏/ }).click();
  await expect(generate).toBeDisabled();
  const wav = Buffer.alloc(16000*2+44);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length-8,4); wav.write("WAVEfmt ",8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(16000,24); wav.writeUInt32LE(32000,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
  wav.write("data",36); wav.writeUInt32LE(wav.length-44,40);
  for(let i = 0; i < 16000; i++) wav.writeInt16LE(Math.round(10000*Math.sin(i*.15)),44+2*i);
  await reel.getByLabel("选择配音音频").setInputFiles({ name: "配音.wav", mimeType: "audio/wav", buffer: wav });
  await expect(reel).toContainText("已选配音");
  await review.check();
  await generate.click();
  await reel.getByRole("button", { name: "取消生成" }).click();
  await expect(generate).toBeDisabled();
  await review.check();
  await generate.click();
  const movie = reel.getByLabel("宣传片成片");
  await expect(movie).toBeVisible({ timeout: 55000 });
  const playback = await movie.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    await v.play();
    const media = (v as HTMLVideoElement & { captureStream(): MediaStream }).captureStream();
    v.pause();
    return [v.videoWidth, v.videoHeight, media.getAudioTracks().length];
  });
  expect(playback).toEqual([720,1280,1]);
  const pending = page.waitForEvent("download");
  await reel.getByRole("link", { name: "下载宣传片" }).click();
  expect((await pending).suggestedFilename()).toMatch(/宣传片\.(mp4|webm)$/);
  await reel.getByLabel("个人总结").fill("工程师");
  await expect(movie).toHaveCount(0);
  expect(uploads).toEqual([]);
});

test("recording starts the visual rehearsal from the beginning, then releases the microphone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const output = ac.createMediaStreamDestination();
      const tone = ac.createOscillator();
      tone.connect(output); tone.start();
      Object.assign(window, { voiceTrack: output.stream.getAudioTracks()[0] });
      return output.stream;
    };
  });
  const reel = await openReel(page);
  await reel.getByRole("button", { name: /片尾/ }).click();
  await reel.getByRole("button", { name: "开始录音" }).click();
  await expect(reel.getByText(/录音中 · [1-9]/)).toBeVisible();
  expect(Number(await reel.getByRole("slider").inputValue())).toBeLessThan(10);
  await reel.getByRole("button", { name: "停止录音" }).click();
  await expect(reel).toContainText("已选配音");
  expect(await page.evaluate(() => (window as Window & {voiceTrack?:MediaStreamTrack}).voiceTrack?.readyState)).toBe("ended");
  expect(await reel.evaluate(el => el.scrollWidth <= el.clientWidth+1)).toBe(true);
});
