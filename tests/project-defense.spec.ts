import { expect, test, type Page } from "@playwright/test";
import { stat } from "node:fs/promises";

type MockDevices = { requests: number; tracks: MediaStreamTrack[] };

async function openDefense(page: Page, denied = false) {
  await page.addInitScript(deny => {
    const state: MockDevices = { requests: 0, tracks: [] };
    Object.assign(window, { defenseDevices: state });
    // Only synthetic media goes to the real browser recorder.
    navigator.mediaDevices.getUserMedia = async constraints => {
      state.requests++;
      if (deny) throw new DOMException("Denied", "NotAllowedError");
      if (!constraints?.audio || !constraints.video) throw new Error("Missing track request");
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d")!;
      const stream = canvas.captureStream(15);
      const audio = new AudioContext();
      const oscillator = audio.createOscillator();
      const output = audio.createMediaStreamDestination();
      oscillator.connect(output);
      oscillator.start();
      stream.addTrack(output.stream.getAudioTracks()[0]);
      state.tracks.push(...stream.getTracks());
      const timer = window.setInterval(() => {
        if (!stream.active) {
          clearInterval(timer);
          void audio.close();
          return;
        }
        ctx.fillStyle = "#22e85a";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }, 65);
      return stream;
    };
  }, denied);
  const posts: string[] = [];
  page.on("request", request => { if (request.method() === "POST" && request.url().includes("/api/")) posts.push(request.url()); });
  await page.goto("/");
  await page.getByRole("button", { name: "体验 3D 讲解" }).click();
  const dialog = page.getByRole("dialog", { name: "3D 项目讲解室" });
  const button = (name: string) => dialog.getByRole("button", { name, exact: true });
  const devices = () => page.evaluate(() => {
    const state = (window as Window & typeof globalThis & { defenseDevices: MockDevices }).defenseDevices;
    return { requests: state.requests, live: state.tracks.filter(t => t.readyState === "live").map(t => t.kind).sort() };
  });
  await button("项目答辩").click();
  await expect(dialog.getByLabel("项目答辩合成预览")).toBeVisible();
  expect(await devices()).toEqual({ requests: 0, live: [] });
  await button("开启摄像头和麦克风").click();
  return { dialog, button, devices, posts };
}

test("records the presentation, camera and microphone into one playable local download", async ({ page }) => {
  const { dialog, button, devices, posts } = await openDefense(page);
  await expect(button("开始答辩")).toBeVisible();
  expect(await devices()).toEqual({ requests: 1, live: ["audio", "video"] });
  await button("开始答辩").click();
  await button("下一章").click();
  await expect(dialog.getByText(/^2 \/ 3/)).toBeVisible();
  await expect(dialog.getByText(/录制中 · [2-9]\d* 秒/)).toBeVisible({ timeout: 10_000 });
  await button("结束答辩").click();
  const replay = dialog.getByLabel("答辩回放");
  await expect(replay).toHaveAttribute("src", /^blob:/);
  expect(await devices()).toEqual({ requests: 1, live: [] });
  const decoded = await replay.evaluate(async (video: HTMLVideoElement) => {
    video.muted = true;
    await video.play();
    // Playback can start with audio before drawImage has a decoded video frame.
    await new Promise<void>(resolve => video.requestVideoFrameCallback(() => resolve()));
    const capture = (video as HTMLVideoElement & { captureStream(): MediaStream }).captureStream();
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(video, 0, 0);
    video.pause();
    const tracks = capture.getTracks().map(t => t.kind).sort();
    capture.getTracks().forEach(t => t.stop());
    return {
      width: video.videoWidth, height: video.videoHeight, tracks,
      cameraGreen: ctx.getImageData(1092, 330, 1, 1).data[1],
      sceneGreen: ctx.getImageData(30, 330, 1, 1).data[1],
    };
  });
  expect(decoded).toMatchObject({ width: 1280, height: 720, tracks: ["audio", "video"] });
  expect(decoded.cameraGreen).toBeGreaterThan(190);
  expect(decoded.sceneGreen).toBeLessThan(100);
  const ready = page.waitForEvent("download");
  await dialog.getByRole("link", { name: "下载答辩视频" }).click();
  const download = await ready;
  expect(download.suggestedFilename()).toMatch(/项目答辩\.(mp4|webm)$/);
  expect((await stat(await download.path())).size).toBeGreaterThan(1000);
  const original = await replay.getAttribute("src");
  await button("重新预览").click();
  await expect(button("开始答辩")).toBeVisible();
  await button("取消").click();
  await expect(replay).toHaveAttribute("src", original!);
  await expect.poll(() => replay.evaluate((video: HTMLVideoElement) => video.videoWidth)).toBe(1280);
  expect(await devices()).toEqual({ requests: 2, live: [] });
  expect(posts).toEqual([]);
});

test("a recorder returning audio only cannot offer a broken video for download", async ({ page }) => {
  const { dialog, button, devices } = await openDefense(page);
  await page.evaluate(() => {
    const NativeRecorder = window.MediaRecorder;
    window.MediaRecorder = class extends NativeRecorder {
      constructor(stream: MediaStream) {
        super(new MediaStream(stream.getAudioTracks()), { mimeType: "audio/webm;codecs=opus" });
      }
    };
  });
  await button("开始答辩").click();
  await expect(dialog.getByText(/录制中 · [1-9]\d* 秒/)).toBeVisible();
  await button("结束答辩").click();
  await expect(dialog.getByText(/缺少可播放的画面或声音/)).toBeVisible();
  await expect(dialog.getByLabel("答辩回放")).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "下载答辩视频" })).toHaveCount(0);
  expect(await devices()).toEqual({ requests: 1, live: [] });
});

test("cancelling and leaving defense preview release the devices", async ({ page }) => {
  const { dialog, button, devices } = await openDefense(page);
  await button("开始答辩").click();
  await button("取消录制").click();
  expect(await devices()).toEqual({ requests: 1, live: [] });
  await expect(dialog.getByLabel("答辩回放")).toHaveCount(0);
  await button("开启摄像头和麦克风").click();
  await expect(button("开始答辩")).toBeVisible();
  await button("片段与视频").click();
  await expect.poll(devices).toEqual({ requests: 2, live: [] });
});

test("permission denial keeps chapter rehearsal available on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { dialog, button, devices } = await openDefense(page, true);
  await expect(dialog.getByText(/无法使用摄像头或麦克风/)).toBeVisible();
  expect(await devices()).toEqual({ requests: 1, live: [] });
  await button("下一章").click();
  await expect(dialog.getByText(/^2 \/ 3/)).toBeVisible();
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
});
