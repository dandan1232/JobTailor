import { paintProjectFrame, type ProjectShot } from "./project-scene";
import { projectVideoFormats } from "./project-video";

export const defenseLimit = 120;
const fps = 24;

/** Draw the camera and project together so the preview and saved frames are identical. */
export function drawDefense(canvas: HTMLCanvasElement, video: HTMLVideoElement, shots: ProjectShot[], index: number, animate: boolean) {
  const scene = document.createElement("canvas");
  scene.width = 944;
  scene.height = 531;
  const ctx = canvas.getContext("2d")!;
  const start = performance.now();
  let previous = -1;
  let frame = 0;

  function paint(now: number) {
    if (animate) frame = requestAnimationFrame(paint);
    const elapsed = (now - start) / 1000;
    const tick = Math.floor(elapsed * fps);
    if (previous === tick) return;
    previous = tick;
    // Keep the selected chapter moving without rolling into the next one.
    const t = elapsed < 4 ? elapsed : 4 + 3.2 * Math.sin((elapsed - 4) / 3.2);
    paintProjectFrame(scene, shots, index * 8 + t);
    ctx.fillStyle = "#0a1220";
    ctx.fillRect(0, 0, 1280, 720);
    ctx.drawImage(scene, 0, 32);
    ctx.textAlign = "center";
    ctx.font = '600 24px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = "#dcefff";
    ctx.fillText("项目答辩", 1092, 91);
    const x = 944, y = 124, w = 296, h = 402;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 18);
    ctx.clip();
    const vw = video.videoWidth, vh = video.videoHeight;
    if (animate && video.readyState >= 2 && vw && vh) {
      const scale = Math.max(w / vw, h / vh);
      ctx.drawImage(video, x + (w - vw * scale) / 2, y + (h - vh * scale) / 2, vw * scale, vh * scale);
    } else {
      ctx.fillStyle = "#162840";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "#aac5e0";
      ctx.fillText("摄像头预览", 1092, 330);
    }
    ctx.restore();

    const step = 1180 / shots.length;
    shots.forEach((shot, i) => {
      const left = 50 + step * i;
      ctx.fillStyle = i === index ? "#8bcaff" : "#31445e";
      ctx.fillRect(left, 597, step - 12, 5);
      ctx.fillStyle = i === index ? "#e3f3ff" : "#94aeca";
      ctx.textAlign = "left";
      ctx.font = '500 23px "Microsoft YaHei", sans-serif';
      ctx.fillText(`${i + 1}  ${shot.title}`, left, 655, step - 18);
    });
  }
  paint(start);
  return () => cancelAnimationFrame(frame);
}

/** Start delivering canvas frames during preview, before the microphone is recorded. */
export function prepareDefense(canvas: HTMLCanvasElement, microphone: MediaStreamTrack) {
  const output = canvas.captureStream(fps);
  if (!output.getVideoTracks().length || microphone.readyState !== "live") {
    output.getTracks().forEach(track => track.stop());
    throw new Error("缺少画面或声音。");
  }
  output.addTrack(microphone);
  return output;
}

export function startDefense(output: MediaStream, preferWebm: boolean) {
  const formats = projectVideoFormats(true);
  if (preferWebm) formats.sort((a, b) => Number(a.startsWith("video/mp4")) - Number(b.startsWith("video/mp4")));
  for (const mimeType of formats) {
    try {
      const recorder = new MediaRecorder(output, { mimeType, videoBitsPerSecond: 4_000_000 });
      recorder.start();
      return recorder;
    } catch {
      // Check constructor and start as well as the advertised format support.
    }
  }
  throw new Error("当前浏览器无法录制答辩，请尝试新版 Edge 或 Chrome。");
}

// A busy encoder can finish successfully yet produce an audio-only file. Check
// the decoded blob, not just the tracks that were passed to the recorder.
export async function verifyDefense(url: string, signal: AbortSignal) {
  const video = document.createElement("video") as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    audioTracks?: { length: number };
  };
  video.muted = true;
  video.playsInline = true;
  const clear = () => {
    video.removeAttribute("src");
    video.load();
  };
  signal.addEventListener("abort", clear);
  try {
    video.src = url;
    await video.play();
    if (!video.videoWidth || !video.videoHeight) return false;
    const stream = video.captureStream?.();
    if (!stream) return video.audioTracks?.length !== 0;
    const complete = stream.getVideoTracks().length > 0 && stream.getAudioTracks().length > 0;
    stream.getTracks().forEach(track => track.stop());
    return complete;
  } finally {
    signal.removeEventListener("abort", clear);
    clear();
  }
}
