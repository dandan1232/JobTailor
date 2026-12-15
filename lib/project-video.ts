import { paintProjectFrame, type ProjectShot } from "./project-scene";

type ProjectVideo = { blob: Blob; extension: "mp4" | "webm" };
const fps = 30;
const unsupported = "当前浏览器无法导出视频，请尝试使用新版 Edge 或 Chrome。";
const background = "切换到后台会中断视频录制，请保持当前页面可见并重新导出。";

// An eight-second plucked melody, routed only to the recording, never to speakers.
function makeScore(context: AudioContext, music: boolean, voice?: AudioBuffer) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, 8 * rate, rate);
  const data = buffer.getChannelData(0);
  function note(start: number, midi: number, volume: number, decay: number) {
    const offset = Math.round(start * rate);
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    const length = Math.min(data.length - offset, Math.round(6 * decay * rate));
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const phase = Math.PI * 2 * frequency * t;
      const envelope = Math.min(1, t / 0.005, (length - i) / 500) * Math.exp(-t / decay);
      data[offset + i] += volume * envelope * (Math.sin(phase) + 0.19 * Math.sin(2 * phase) + 0.07 * Math.sin(3.98 * phase));
    }
  }
  const bars = [[38, 69, 73, 76, 74], [42, 73, 69, 66, 64], [43, 71, 74, 76, 71], [38, 69, 66, 62]];
  if (music) bars.forEach(([bass, ...notes], bar) => {
    note(bar * 2, bass, 0.19, 0.43);
    note(bar * 2 + 1, bass + 7, 0.1, 0.21);
    notes.forEach((n, i) => {
      const time = bar * 2 + [0, 0.25, 0.75, 1.25][i];
      note(time, n, 0.18, 0.22);
      note(time + 0.37, n, 0.04, 0.17);
    });
  });
  const output = context.createMediaStreamDestination();
  return {
    track: output.stream.getAudioTracks()[0],
    play() {
      const sources: AudioBufferSourceNode[] = [];
      function playTrack(audio: AudioBuffer, loop: boolean, volume: number) {
        const source = context.createBufferSource();
        source.buffer = audio;
        source.loop = loop;
        const gain = context.createGain();
        gain.gain.value = volume;
        source.connect(gain).connect(output);
        source.start();
        sources.push(source);
      }
      if (music) playTrack(buffer, true, voice ? .24 : 1);
      if (voice) playTrack(voice, false, .92);
      return { stop() { sources.forEach(source => source.stop()); } };
    },
  };
}

// Some browsers advertise a codec yet reject it when the encoder actually starts.
class EncoderUnavailable extends Error {}

export function projectVideoFormats(withAudio: boolean) {
  return [
    withAudio ? "video/mp4;codecs=avc1.42E01F,mp4a.40.2" : "video/mp4;codecs=avc1.42E01F",
    "video/mp4",
    withAudio ? "video/webm;codecs=vp8,opus" : "video/webm;codecs=vp8",
    "video/webm",
  ].filter(type => !MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(type));
}

export async function exportProjectVideo(
  shots: ProjectShot[],
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
  music = true,
): Promise<ProjectVideo> {
  if (!shots.length) throw new Error("请先选择要讲解的项目经历。");
  return renderMovie((canvas, time) => paintProjectFrame(canvas, shots, time), shots.length * 8, onProgress, signal, music);
}

export async function renderMovie(
  paint: (canvas: HTMLCanvasElement, seconds: number) => void,
  duration: number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
  music = false,
  portrait = false,
  voice?: AudioBuffer,
): Promise<ProjectVideo> {
  if (signal.aborted) throw new DOMException("已取消导出", "AbortError");
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") throw new Error(unsupported);
  if (document.hidden) throw new Error(background);
  const canvas = document.createElement("canvas");
  if (!canvas.captureStream) throw new Error(unsupported);
  canvas.width = portrait ? 720 : 1280;
  canvas.height = portrait ? 1280 : 720;
  let context: AudioContext | undefined;
  let score: ReturnType<typeof makeScore> | undefined;
  let stream: MediaStream | undefined;
  try {
    paint(canvas, 0);
    stream = canvas.captureStream(fps);
    if (!stream.getVideoTracks().length) throw new Error(unsupported);
    if ((music || voice) && typeof AudioContext !== "undefined") {
      try {
        context = new AudioContext();
        if (context.state !== "running") {
          await Promise.race([context.resume(), new Promise(resolve => setTimeout(resolve, 350))]);
        }
        if (context.state === "running") score = makeScore(context, music, voice);
      } catch {
        // Audio may be blocked by browser settings. Keep silent export available.
      }
    }
    if (voice && !score?.track) throw new Error("当前设备无法合成配音，请检查浏览器的音频权限。");
    if (score?.track) stream.addTrack(score.track);
    for (const withAudio of score?.track ? [true, false] : [false]) {
      if (!withAudio && voice) break;
      if (!withAudio && score?.track) stream.removeTrack(score.track);
      for (const mimeType of projectVideoFormats(withAudio)) {
        if (signal.aborted) throw new DOMException("已取消导出", "AbortError");
        if (document.hidden) throw new Error(background);
        let recorder: MediaRecorder;
        try {
          recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
        } catch {
          continue;
        }
        try {
          return await record(recorder, withAudio ? score : undefined);
        } catch (error) {
          if (!(error instanceof EncoderUnavailable)) throw error;
        }
      }
    }
    throw new Error(unsupported);
  } finally {
    stream?.getTracks().forEach(track => track.stop());
    score?.track?.stop();
    void context?.close().catch(() => {});
    canvas.width = canvas.height = 0;
  }

  function record(recorder: MediaRecorder, audio?: ReturnType<typeof makeScore>): Promise<ProjectVideo> {
    const chunks: Blob[] = [];
    let frame = 0;
    let timeout = 0;
    let source: { stop(): void } | undefined;
    const started = performance.now();
    let finished = false;
    let lastFrame = -1;
    let cancel: () => void;
    let hide: () => void;
    return new Promise<ProjectVideo>((resolve, reject) => {
      cancel = () => reject(new DOMException("已取消导出", "AbortError"));
      hide = () => { if (document.hidden) reject(new Error(background)); };
      signal.addEventListener("abort", cancel);
      document.addEventListener("visibilitychange", hide);
      timeout = window.setTimeout(() => reject(new Error("视频导出超时，请重试。")), (duration + 6) * 1000);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => reject(performance.now() - started < 1500
        ? new EncoderUnavailable() : new Error("录制中断，请关闭其他占用资源的应用后重试。"));
      recorder.onstop = () => {
        if (!finished || !chunks.length) return reject(new Error("视频录制不完整，请重新导出。"));
        const type = (chunks[0].type || recorder.mimeType).split(";")[0].toLowerCase();
        resolve({ blob: new Blob(chunks, { type }), extension: type === "video/mp4" ? "mp4" : "webm" });
      };
      function render() {
        try {
          const elapsed = (performance.now() - started) / 1000;
          if (elapsed >= duration) {
            finished = true;
            recorder.stop();
            onProgress(1);
            return;
          }
          const index = Math.floor(elapsed * fps);
          if (index !== lastFrame) {
            paint(canvas, elapsed);
            lastFrame = index;
            onProgress(elapsed / duration);
          }
          frame = requestAnimationFrame(render);
        } catch (error) {
          reject(error);
        }
      }
      try {
        recorder.start();
        source = audio?.play();
      } catch {
        return reject(new EncoderUnavailable());
      }
      render();
    }).finally(() => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      document.removeEventListener("visibilitychange", hide);
      recorder.onstop = recorder.onerror = recorder.ondataavailable = null;
      if (recorder.state !== "inactive") recorder.stop();
      source?.stop();
    });
  }
}
