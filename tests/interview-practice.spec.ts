import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

type MediaTestWindow = Window & typeof globalThis & {
  practiceDevices: { calls: number; tracks: MediaStreamTrack[] };
};

async function openPractice(page: Page, deny = false, ai = true) {
  // Exercise the browser's real MediaRecorder with generated frames and audio.
  // No test ever grants access to the computer's microphone or camera.
  await page.addInitScript((denied) => {
    const state = { calls: 0, tracks: [] as MediaStreamTrack[] };
    (window as MediaTestWindow).practiceDevices = state;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      state.calls++;
      if (denied) throw new DOMException("Denied", "NotAllowedError");
      if (!constraints?.audio || !constraints.video) throw new Error("Expected audio and video");
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 90;
      const ctx = canvas.getContext("2d")!;
      const stream = canvas.captureStream(15);
      const audio = new AudioContext();
      const tone = audio.createOscillator();
      const output = audio.createMediaStreamDestination();
      tone.connect(output);
      tone.start();
      stream.addTrack(output.stream.getAudioTracks()[0]);
      state.tracks.push(...stream.getTracks());
      let frame = 0;
      const timer = window.setInterval(() => {
        if (!stream.active) {
          window.clearInterval(timer);
          void audio.close();
          return;
        }
        ctx.fillStyle = frame++ % 2 ? "#3284cd" : "#52c4a1";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }, 65);
      return stream;
    };
  }, deny);
  const sent: unknown[] = [];
  await page.route("**/api/health", route => route.fulfill({ json: { status: "ok", analysis_mode: ai ? "ai" : "local" } }));
  await page.route("**/api/interview", route => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { feedback: "说明你负责的接口边界。", followUp: "你是怎么验证异常分支的？" } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "体验 3D 讲解" }).click();
  const dialog = page.getByRole("dialog", { name: "3D 项目讲解室" });
  const button = (name: string) => dialog.getByRole("button", { name, exact: true });
  await button("练追问").click();
  await expect(button("录制回答")).toBeVisible();
  const devices = () => page.evaluate(() => {
    const { calls, tracks } = (window as MediaTestWindow).practiceDevices;
    return { calls, active: tracks.filter(t => t.readyState === "live").map(t => t.kind).sort() };
  });
  expect(await devices()).toEqual({ calls: 0, active: [] });
  return { dialog, button, devices, sent };
}

test("interview records only on click, replays locally and releases both tracks on stop, cancel and topic change", async ({ page }) => {
  const { dialog, button, devices, sent } = await openPractice(page);
  await button("录制回答").click();
  const preview = dialog.getByLabel("实时预览");
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(1.5);
  expect(await devices()).toEqual({ calls: 1, active: ["audio", "video"] });
  await button("停止录制").click();
  const replay = dialog.getByLabel("回答回放");
  await expect(replay).toHaveAttribute("src", /^blob:/);
  await expect.poll(() => replay.evaluate((video: HTMLVideoElement) => video.videoWidth)).toBe(160);
  expect(await devices()).toEqual({ calls: 1, active: [] });
  await button("清除录像").click();
  await expect(replay).toHaveCount(0);
  await button("录制回答").click();
  await expect(preview).toBeVisible();
  await button("取消录制").click();
  expect(await devices()).toEqual({ calls: 2, active: [] });
  await button("录制回答").click();
  await expect(preview).toBeVisible();
  await button("换一题").click();
  await expect.poll(devices).toEqual({ calls: 3, active: [] });
  await expect(button("录制回答")).toBeVisible();
  await expect(replay).toHaveCount(0);
  expect(sent).toEqual([]);
});

test("denied camera access still permits offline review and only an explicit AI request sends three text fields", async ({ page }) => {
  const { dialog, button, devices, sent } = await openPractice(page, true);
  await button("录制回答").click();
  await expect(dialog.getByText(/无法使用摄像头或麦克风/)).toBeVisible();
  expect(await devices()).toEqual({ calls: 1, active: [] });
  const answer = "我负责订单接口，响应时间降低了 99%。";
  const text = dialog.getByRole("textbox", { name: "回答要点" });
  await text.fill(answer);
  await button("本机自查").click();
  await expect(dialog.getByText(/回答里有原文未提到的.*99%/)).toBeVisible();
  await expect(dialog.getByText(/点击「AI 点评」.*不发送音视频/)).toBeVisible();
  expect(sent).toEqual([]);
  await button("AI 点评").click();
  await expect(dialog.getByText("说明你负责的接口边界。")).toBeVisible();
  await expect(dialog.getByText("你是怎么验证异常分支的？")).toBeVisible();
  expect(sent).toEqual([{ caption: expect.stringContaining("FastAPI"), question: "你负责了接口的哪一部分？", answer }]);
  await button("换一题").click();
  await expect(text).toHaveValue("");
  await expect(dialog.getByText("你是怎么验证异常分支的？")).toHaveCount(0);
});

test("multi-round rehearsal sends only explicit AI turns with prior text and saves a private report locally", async ({ page }, testInfo) => {
  const { dialog, button, sent, devices } = await openPractice(page);
  const text = dialog.getByRole("textbox", { name: "回答要点" });
  await button("开始连续追问").click();
  await expect(dialog.getByText(/本次全部文字问答/)).toBeVisible();
  const answer = "我负责校验订单，效率提高 99%。";
  await text.fill(answer);
  await button("本机追问").click();
  await expect(dialog.getByText(/你提到的「99%」/)).toBeVisible();
  expect(sent).toEqual([]);
  await text.fill("我对比了导入记录。");
  await button("AI 追问").click();
  await expect(dialog.getByText("你是怎么验证异常分支的？")).toBeVisible();
  expect(sent).toEqual([{
    caption: expect.stringContaining("FastAPI"), question: expect.stringContaining("99%"),
    answer: "我对比了导入记录。", history: [{ question: "你负责了接口的哪一部分？", answer }],
  }]);
  await text.fill("我补充了失败场景的回归测试。");
  await button("结束并查看复盘").click();
  const report = dialog.getByRole("region", { name: "面试复盘报告" });
  await expect(report).toContainText("共回答 3 轮，其中 1 轮使用 AI 点评");
  await expect(report).toContainText("说明你负责的接口边界");
  const pending = page.waitForEvent("download");
  await button("下载复盘 TXT").click();
  const path = testInfo.outputPath("report.txt");
  await (await pending).saveAs(path);
  const content = await readFile(path, "utf8");
  expect(content).toContain("99%");
  expect(content).toContain("回归测试");
  expect(sent).toHaveLength(1);
  expect(await devices()).toEqual({ calls: 0, active: [] });
  await button("清空并返回单题").click();
  await expect(text).toHaveValue("");
});

test("offline multi-round interview finishes at five answers without using the model", async ({ page }) => {
  const { dialog, button, sent } = await openPractice(page, false, false);
  await button("开始连续追问").click();
  await expect(button("AI 追问")).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  for (let index = 1; index <= 5; index++) {
    await expect(dialog.getByText(new RegExp(`第 ${index} / 5 轮`))).toBeVisible();
    await dialog.getByRole("textbox", { name: "回答要点" }).fill("我负责订单导入");
    await button(index < 5 ? "本机追问" : "本机点评并复盘").click();
  }
  await expect(dialog.getByRole("region", { name: "面试复盘报告" })).toContainText("共回答 5 轮，其中 0 轮使用 AI 点评");
  expect(sent).toEqual([]);
});

test("AI failure retains the answer and permits a local follow-up without restarting", async ({ page }) => {
  const { dialog, button } = await openPractice(page);
  await page.route("**/api/interview", route => route.fulfill({ status: 429, json: { detail: "本次请求超限" } }));
  await button("开始连续追问").click();
  const text = dialog.getByRole("textbox", { name: "回答要点" });
  await text.fill("我负责订单导入");
  await button("AI 追问").click();
  await expect(dialog.getByRole("alert")).toContainText("本次请求超限");
  await expect(text).toHaveValue("我负责订单导入");
  await button("本机追问").click();
  await expect(dialog.getByText(/第 2 \/ 5 轮/)).toBeVisible();
  await button("换一题").click();
  await expect(button("开始连续追问")).toBeVisible();
  await expect(text).toHaveValue("");
});
