import { duration } from "./architecture-simulation";
import { projectVideoFormats } from "./project-video";

export async function recordSimulation(canvas: HTMLCanvasElement, draw: (time: number) => void, speed: number,
  signal: AbortSignal, progress: (time: number) => void) {
  const unsupported = "当前浏览器无法录制，请尝试新版 Edge 或 Chrome。";
  if (!canvas.captureStream || typeof MediaRecorder === "undefined") throw new Error(unsupported);
  draw(0);
  const stream = canvas.captureStream(24);
  try {
    const failed = "录制未完成，请重试。";
    for (const type of projectVideoFormats(false)) {
      if (signal.aborted) throw new DOMException("已取消录制", "AbortError");
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3_500_000 });
      } catch { continue; }
      const chunks: Blob[] = [];
      let frame = 0;
      let timer = 0;
      const listeners = new AbortController();
      try {
        const success = await new Promise<boolean>((resolve, reject) => {
          const start = performance.now();
          let finished = false;
          let last = -1;
          const options = { signal: listeners.signal };
          signal.addEventListener("abort", () => reject(new DOMException("已取消录制", "AbortError")), options);
          document.addEventListener("visibilitychange", () => {
            if (document.hidden) reject(new Error("页面切到后台，录制已中止，请保持页面可见。"));
          }, options);
          timer = window.setTimeout(() => reject(new Error(failed)), (duration / speed + 6) * 1000);
          recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
          recorder.onerror = () => resolve(false);
          recorder.onstop = () => resolve(finished);
          function render() {
            try {
              const elapsed = (performance.now() - start) / 1000;
              const time = Math.min(duration, elapsed * speed);
              const next = Math.floor(elapsed * 24);
              if (next !== last) {
                draw(time);
                progress(time);
                last = next;
              }
              if (time >= duration) {
                finished = true;
                recorder.stop();
              } else frame = requestAnimationFrame(render);
            } catch (error) { reject(error); }
          }
          try { recorder.start(); } catch { resolve(false); return; }
          render();
        });
        if (!success || !chunks.length) continue;
        const mime = (chunks[0].type || type).split(";")[0];
        const blob = new Blob(chunks, { type: mime });
        if (blob.size > 1024) return { blob, extension: mime === "video/mp4" ? "mp4" : "webm" };
      } finally {
        listeners.abort();
        window.clearTimeout(timer);
        cancelAnimationFrame(frame);
        recorder.onstop = recorder.ondataavailable = recorder.onerror = null;
        if (recorder.state !== "inactive") recorder.stop();
      }
    }
    throw new Error(failed);
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}
