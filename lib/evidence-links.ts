export type Evidence = {
  id: number;
  quote: string;
  kind: "Git 提交" | "截图" | "录屏" | "测试报告";
  reference: string;
  file?: File;
  checked: boolean;
  stale: boolean;
};

// Line numbers are display hints only. A quote can move, but if it disappears
// or gets duplicated we cannot safely decide which sentence the user meant.
export function evidenceSentences(content: string) {
  const lines = new Map<string, number>();
  content.split(/\r?\n/).forEach((line, index) => {
    for (const part of line.split(/(?<=[。！？；;])|(?<=[.!?])\s+/u)) {
      const quote = part.trim();
      if (quote) lines.set(quote, lines.has(quote) ? 0 : index + 1);
    }
  });
  return lines;
}

export function invalidateEvidence(items: Evidence[], lines: Map<string, number>) {
  if (!items.some(item => !item.stale && !lines.get(item.quote))) return items;
  return items.map(item => lines.get(item.quote) ? item : { ...item, checked: false, stale: true });
}

const hash = /^(?:[0-9a-f]{7,40}|[0-9a-f]{64})$/i;

export function commitReference(value: string) {
  const text = value.trim();
  if (hash.test(text)) return text.toLowerCase();
  if (text.length > 512 || !/^https:\/\//i.test(text) || /[\s?#@\\]/u.test(text)) return "";
  try {
    const url = new URL(text);
    const parts = url.pathname.replace(/\/$/, "").split("/");
    const id = parts.pop() ?? "";
    const suffix = parts.pop();
    if (url.username || url.password || !hash.test(id) || !["commit", "commits"].includes(suffix ?? "")) return "";
    url.pathname = [...parts, suffix, id.toLowerCase()].join("/");
    return url.href;
  } catch { return ""; }
}

export const evidenceAccept = ".png,.jpg,.jpeg,.webp,.mp4,.webm,.mov,.txt,.md,.log,.csv,.json,.xml,.html,.htm,.pdf";

export function attachmentKind(file: File): Evidence["kind"] | null {
  if (file.size === 0) return null;
  if (/\.(png|jpe?g|webp)$/i.test(file.name)) return "截图";
  if (/\.(mp4|webm|mov)$/i.test(file.name)) return "录屏";
  if (/\.(txt|md|log|csv|json|xml|html?|pdf)$/i.test(file.name)) return "测试报告";
  return null;
}

// Never hand a playlist, SVG or HTML document disguised as a local media file
// to the native player. Use a fixed MIME type after checking the file header.
export async function localMedia(file: File, kind: Evidence["kind"]) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const header = String.fromCharCode(...bytes);
  let type = "";
  if (kind === "截图") {
    if (header.startsWith("\x89PNG\r\n\x1a\n")) type = "image/png";
    if (header.startsWith("\xff\xd8\xff")) type = "image/jpeg";
    if (header.startsWith("RIFF") && header.slice(8, 12) === "WEBP") type = "image/webp";
  } else if (kind === "录屏") {
    if (header.startsWith("\x1a\x45\xdf\xa3")) type = "video/webm";
    if (header.slice(4, 8) === "ftyp") type = header.slice(8, 12) === "qt  " ? "video/quicktime" : "video/mp4";
  }
  if (!type) throw new Error("媒体格式不受支持。");
  return file.slice(0, file.size, type);
}

function plain(text: string) {
  return text.replace(/[\r\n\t\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu, " ");
}

/** Write only the fields on the allowlist. Never serialize the underlying files. */
export function evidenceDirectory(items: Evidence[]) {
  const groups = new Map<string, string[]>();
  for (const { quote, kind, reference, checked, stale } of items) {
    if (!checked || stale) continue;
    if (!groups.has(quote)) groups.set(quote, []);
    groups.get(quote)!.push(`  • ${kind}　${plain(reference)}`);
  }
  const entries = Array.from(groups, ([quote, references], i) => `${i + 1}. ${plain(quote)}\n${references.join("\n")}`);
  return ["JobTailor · 简历证据目录", "以下关联由本人核对，仅列原句和材料索引，不含附件。", ...entries].join("\n\n");
}
