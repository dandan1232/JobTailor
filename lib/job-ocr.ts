import { recognizedSkills } from "./analysis";
import { API_BASE } from "./api-base";

export function normalizeJobText(text: string) {
  return text.replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g, "$1")
    .replace(/[ \t]+/g, " ").replace(/ *\r?\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function jobHighlights(text: string) {
  const requirements: string[] = [];
  let section = false;
  for (const raw of text.split(/\n/)) {
    const line = raw.trim();
    if (/^(?:任职要求|岗位要求|职位要求|任职资格|岗位资格|requirements|qualifications)\s*[：:]?$/i.test(line)) {
      section = true;
      continue;
    }
    if (/^(?:职责|工作内容|岗位职责|福利|薪资|公司介绍|benefits|responsibilities)/i.test(line)) section = false;
    if (line && (section || /熟练|掌握|要求|熟悉|经验|学历|本科|优先|具备|能力|\b(?:required|experience|proficient|must)\b/i.test(line))) {
      requirements.push(line);
    }
    if (requirements.length === 6) break;
  }
  const experience = text.match(/(?:\d+(?:\.\d+)?\s*(?:[-–—~至到]\s*\d+)?\s*\+?\s*(?:年(?:以上|及以上)?|years?\b)|经验不限|应届生?)/gi) ?? [];
  return { skills: recognizedSkills(text), experience: [...new Set(experience)].slice(0, 4), requirements };
}

async function screenshotBytes(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    if (width * height > 24_000_000) throw new Error("截图像素过多，请裁剪后再试。");
    const scale = Math.min(Math.max(1, 1300 / width), 2, 6800 / height, 4200 / width, Math.sqrt(8_000_000 / (width * height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject()));
    return new Uint8Array(await png.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

export async function readJobScreenshot(file: File, signal: AbortSignal, status: (label: string) => void) {
  const image = await screenshotBytes(file);
  signal.throwIfAborted();
  const base = new URL(`${API_BASE}/ocr`, window.location.origin).href;
  // Own the pinned Tesseract 6 worker from creation so cancel also interrupts
  // initialization and model loading, before any image bytes are dispatched.
  const worker = new Worker(`${base}/worker.min.js`);
  const langs = "chi_sim+eng";
  const steps = [
    { action: "load", payload: { options: { lstmOnly: true, corePath: base } } },
    { action: "loadLanguage", payload: { langs, options: { langPath: base, gzip: true, cacheMethod: "none" } } },
    { action: "initialize", payload: { langs, oem: 1, config: {} } },
    { action: "recognize", payload: { image, options: { tessedit_pageseg_mode: "6" }, output: { text: true } } },
  ];
  let cancel: () => void;
  try {
    return await new Promise<string>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel);
      worker.onerror = worker.onmessageerror = () => reject(new Error("无法加载本地识别工具。"));
      let index = 0;
      function send() {
        worker.postMessage({ workerId: "job", jobId: String(index), ...steps[index] });
      }
      worker.onmessage = ({ data: message }) => {
        if (message.jobId !== String(index)) return;
        if (message.status === "progress") {
          if (message.action === "recognize") status(`正在识别 · ${Math.round(message.data.progress * 100)}%`);
          return;
        }
        if (message.status !== "resolve") return reject(new Error("本机识别失败。"));
        if (message.action === "recognize") return resolve(normalizeJobText(message.data.text ?? ""));
        index++;
        if (steps[index].action === "recognize") status("正在识别文字…");
        send();
      };
      status("正在加载中英文识别工具…");
      send();
    });
  } finally {
    signal.removeEventListener("abort", cancel!);
    worker.terminate();
  }
}
