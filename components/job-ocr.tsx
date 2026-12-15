"use client";

import { ScanText } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { jobHighlights, readJobScreenshot } from "@/lib/job-ocr";
import styles from "./job-ocr.module.css";

type Props = { value: string; disabled: boolean; onApply: (value: string) => void };

export function JobOcr({ value, disabled, onApply }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const summary = useMemo(() => jobHighlights(draft ?? ""), [draft]);
  const text = draft?.trim() ?? "";
  const appended = value + (value.endsWith("\n") ? "" : "\n") + text;

  function choose(file: File) {
    if (request.current) return;
    setOpen(true);
    setDraft(null);
    setError("");
    if (!file.size || file.size > 10 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/i.test(file.type)) {
      setImage(null);
      setError("请选择 10 MB 以内的 PNG、JPEG 或 WebP 截图。");
      return;
    }
    setImage(file);
  }

  useEffect(() => {
    const field = document.getElementById("jd-input");
    const panel = root.current;
    function paste(event: ClipboardEvent) {
      if (disabled || request.current) return;
      const file = Array.from(event.clipboardData?.files ?? []).find(item => item.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      choose(file);
    }
    field?.addEventListener("paste", paste);
    panel?.addEventListener("paste", paste);
    return () => {
      field?.removeEventListener("paste", paste);
      panel?.removeEventListener("paste", paste);
    };
  }, [disabled]);
  useEffect(() => () => request.current?.abort(), []);

  function clear() {
    request.current?.abort();
    request.current = null;
    setOpen(false);
    setImage(null);
    setError("");
    setStatus("");
    setDraft(null);
  }

  async function recognize() {
    if (!image || disabled || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), 90_000);
    setError("");
    setStatus("正在读取截图…");
    try {
      const result = await readJobScreenshot(image, controller.signal, setStatus);
      if (controller.signal.aborted) return;
      if (!result) setError("没有识别到文字，请裁剪到岗位描述区域或换一张更清晰的截图。");
      else setDraft(result);
    } catch {
      if (controller.signal.reason === "timeout") setError("本机识别超时，请缩小截图范围后重试。");
      else if (!controller.signal.aborted) setError("无法识别，请确认截图清晰可打开，或改为手动粘贴文字。");
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setStatus("");
      }
    }
  }

  function apply(next: string) {
    if (disabled || !text || next.length > 20_000) return;
    onApply(next);
    clear();
  }

  return <div className={styles.ocr} ref={root}>
    <button type="button" className="text-button" disabled={disabled && !open} aria-expanded={open}
      onClick={() => open ? clear() : setOpen(true)}>
      <ScanText size={16} />{open ? "关闭截图识别" : "识别岗位截图"}
    </button>
    {open && <div className={styles.panel}>
      <p>选择截图或在岗位输入框粘贴图片。首次使用会从本站加载中英文识别工具，截图仅在本机处理。确认后，文字会用于岗位分析。</p>
      <input hidden ref={input} type="file" aria-label="选择岗位截图" accept="image/png,image/jpeg,image/webp" disabled={disabled || !!status}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) choose(file);
        }} />
      <div className={styles.actions}>
        <button type="button" className="action-button" disabled={disabled || !!status} onClick={() => input.current?.click()}>{image ? "更换截图" : "选择截图"}</button>
        {image && <span>{image.name || "粘贴的截图"}</span>}
        {status ? <>
          <span role="status">{status}</span>
          <button type="button" className="action-button" onClick={() => request.current?.abort()}>取消识别</button>
        </> : image && draft === null && <button type="button" className="action-button" disabled={disabled} onClick={recognize}>开始本机识别</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {draft !== null && <>
        <label>识别结果（可修改）
          <textarea rows={7} value={draft} disabled={disabled} onChange={event => setDraft(event.target.value)} />
        </label>
        <dl>
          <dt>技术词</dt><dd>{summary.skills.join("、") || "未识别"}</dd>
          <dt>经验</dt><dd>{summary.experience.join("、") || "未识别"}</dd>
          <dt>要求摘录</dt><dd>{summary.requirements.join("\n") || "未识别"}</dd>
        </dl>
        <p>以上为关键词提示，请核对技术名、数字和否定词。{value.trim() && "替换将覆盖当前岗位描述。"}确认后会清空旧诊断。</p>
        {Math.max(text.length, value.trim() ? appended.length : 0) > 20_000 &&
          <p role="alert">{text.length > 20_000 ? "文字超过 20000 字，请精简后使用。" : "追加后会超过 20000 字，请精简后再追加。"}</p>}
        <div className={styles.actions}>
          <button type="button" className="action-button" disabled={disabled || !text || text.length > 20_000} onClick={() => apply(text)}>
            {value.trim() ? "确认替换岗位描述" : "确认填入岗位描述"}
          </button>
          {value.trim() && <button type="button" className="action-button" disabled={disabled || !text || appended.length > 20_000} onClick={() => apply(appended)}>追加到岗位描述</button>}
        </div>
      </>}
    </div>}
  </div>;
}
