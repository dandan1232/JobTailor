import { paintProjectFrame } from "./project-scene";
import { projectVideoFormats } from "./project-video";
import { bookend, filmLength, height, pictureHeight, screenLayout, width, type ScreenFilm } from "./screen-timeline";

const fps = 24;
const font = (size: number) => `600 ${size}px "Microsoft YaHei", "PingFang SC", sans-serif`;

function paintCard(canvas: HTMLCanvasElement, film: ScreenFilm, closing: boolean, seconds: number) {
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0c1728";
  ctx.fillRect(0, 0, width, height);
  const grow = 1 - (1 - Math.min(1, seconds * 2)) ** 3;
  ctx.fillStyle = "#90ceff";
  ctx.fillRect(88, 168, 56 + 140 * grow, 6);
  ctx.font = font(28);
  ctx.fillText("JobTailor   /   项目演示", 88, 235);
  ctx.fillStyle = "#edf6ff";
  ctx.font = font(76);
  ctx.fillText(closing ? "谢谢观看" : film.title, 88, 395 + 16 * (1 - grow), 1104);
  ctx.font = font(30);
  ctx.fillStyle = "#c2d3ea";
  ctx.fillText(closing ? film.title : `${film.parts.length} 个片段`, 88, 489, 1104);
}

function paintPart(canvas: HTMLCanvasElement, video: HTMLVideoElement, film: ScreenFilm, index: number, seconds: number) {
  const part = film.parts[index];
  if (part.kind === "scene") {
    paintProjectFrame(canvas, [part.shot], seconds);
    return;
  }
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0c1728";
  ctx.fillRect(0, 0, width, height);
  if (video.readyState < 2 || !video.videoWidth || video.seeking) return;
  const view = screenLayout(video.videoWidth, video.videoHeight, part);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, pictureHeight);
  ctx.clip();
  ctx.drawImage(video, view.left, view.top, view.w, view.h);
  if (part.highlight) {
    const { x, y } = view.project(part.focus);
    ctx.beginPath();
    ctx.arc(x, y, 32 + 4 * Math.sin(seconds * 5), 0, Math.PI * 2);
    ctx.fillStyle = "#ffca3638";
    ctx.fill();
    ctx.strokeStyle = "#ffc83d";
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.fillStyle = "#09101a";
  for (const mask of film.masks) {
    const rect = view.cover(mask);
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }
  ctx.restore();
  ctx.fillStyle = "#95ccff";
  ctx.font = font(26);
  ctx.fillText(`${index + 1} / ${film.parts.length}`, 38, 694);
  ctx.fillStyle = "#eff5fc";
  ctx.font = font(29);
  ctx.fillText(part.label.trim() || film.title, 157, 695, 1075);
}

export function showScreenStill(canvas: HTMLCanvasElement, video: HTMLVideoElement, film: ScreenFilm, index: number) {
  const part = film.parts[index];
  const render = () => paintPart(canvas, video, film, index, 0);
  video.addEventListener("seeked", render);
  if (part.kind === "clip" && Number.isFinite(part.from) && part.from !== video.currentTime) {
    video.currentTime = Math.max(0, Math.min(part.from, video.duration));
  }
  render();
  return () => video.removeEventListener("seeked", render);
}

function silentRecorder(stream: MediaStream) {
  for (const mimeType of projectVideoFormats(false)) {
    try {
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
      recorder.start();
      return recorder;
    } catch { /* Try the next supported codec. */ }
  }
  throw new Error("当前浏览器无法导出，仍可预览。请尝试新版 Edge 或 Chrome。");
}

/** Preview and export share a timeline. Only the composited canvas is recorded. */
export async function runScreenFilm(
  canvas: HTMLCanvasElement, video: HTMLVideoElement, film: ScreenFilm, save: boolean,
  signal: AbortSignal, progress: (fraction: number) => void,
) {
  const length = filmLength(film.parts);
  let animation = 0, timeout = 0;
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  const chunks: Blob[] = [];
  const background = () => { if (document.hidden) fail(new Error("切到后台会中断剪辑，请保持页面可见后重试。")); };
  const cancel = () => fail(new DOMException("已取消", "AbortError"));
  let fail: (reason: Error) => void;
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      fail = reject;
      if (signal.aborted) return cancel();
      if (document.hidden) return background();
      signal.addEventListener("abort", cancel);
      document.addEventListener("visibilitychange", background);
      timeout = window.setTimeout(() => reject(new Error("视频处理超时，请缩短片段后重试。")), (length + 25) * 1000);
      video.pause();
      video.muted = true;
      paintCard(canvas, film, false, 0);
      let finished = false;
      if (save) {
        if (!canvas.captureStream || typeof MediaRecorder === "undefined") throw new Error("浏览器不支持视频导出，请使用新版 Edge 或 Chrome。");
        stream = canvas.captureStream(fps);
        recorder = silentRecorder(stream);
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder.onerror = () => reject(new Error("视频编码失败，请重试。"));
        recorder.onstop = () => {
          if (!finished || !chunks.length) return reject(new Error("成片不完整，请重新导出。"));
          resolve(new Blob(chunks, { type: (chunks[0].type || recorder!.mimeType).split(";")[0] }));
        };
      }
      let index = -1, started = performance.now(), completed = 0, lastTick = -1;
      function next(now: number) {
        const part = film.parts[index];
        const duration = !part ? bookend : part.kind === "scene" ? 8 : part.to - part.from;
        const wall = (now - started) / 1000;
        const elapsed = part?.kind === "clip" ? video.currentTime - part.from : wall;
        if (part?.kind === "clip") {
          if (video.error) throw new Error("录屏解码失败，请更换视频。");
          if (video.seeking || video.readyState < 2) return;
          if (lastTick < 0) {
            // Render the first selected frame before playing. A sparse WebM can
            // otherwise report ended immediately after seeking its last frame.
            paintPart(canvas, video, film, index, 0);
            lastTick = 0;
            started = now;
            if (!video.ended) void video.play().catch(() => reject(new Error("无法读取选中的录屏片段，请检查时间范围。")));
            return;
          }
          if ((video.ended || elapsed >= duration) && wall < duration) return;
        }
        if (elapsed < duration && !(part?.kind === "clip" && video.ended)) {
          const tick = Math.floor(elapsed * fps);
          if (tick === lastTick || elapsed < 0) return;
          lastTick = tick;
          if (!part) paintCard(canvas, film, index >= 0, elapsed);
          else paintPart(canvas, video, film, index, elapsed);
          progress((completed + elapsed) / length);
          return;
        }
        video.pause();
        completed += duration;
        index++;
        if (index > film.parts.length) {
          finished = true;
          if (recorder) recorder.stop();
          else resolve(null);
          return;
        }
        started = now;
        lastTick = -1;
        const upcoming = film.parts[index];
        if (upcoming?.kind === "clip") {
          video.currentTime = upcoming.from;
        }
      }
      function render(now: number) {
        try {
          next(now);
          if (!finished) animation = requestAnimationFrame(render);
        } catch (error) { reject(error); }
      }
      render(started);
    });
  } finally {
    clearTimeout(timeout);
    cancelAnimationFrame(animation);
    signal.removeEventListener("abort", cancel);
    document.removeEventListener("visibilitychange", background);
    video.pause();
    if (recorder?.state === "recording") recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
  }
}
