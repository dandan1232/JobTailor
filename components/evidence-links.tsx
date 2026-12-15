"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  attachmentKind, commitReference, evidenceAccept, evidenceDirectory, evidenceSentences,
  invalidateEvidence, localMedia, type Evidence,
} from "../lib/evidence-links";
import shared from "./experience-coach.module.css";
import styles from "./evidence-links.module.css";

function LocalPreview({ file, kind }: { file: File; kind: Evidence["kind"] }) {
  const picture = useRef<HTMLCanvasElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState("");
  const pdf = /\.pdf$/i.test(file.name);

  useEffect(() => {
    let closed = false;
    const fail = () => { if (!closed) setMessage("无法预览这份材料，请在本机核对原文件。"); };
    const video = player.current;
    if (video) {
      let url = "";
      void localMedia(file, kind).then(blob => {
        if (closed) return;
        url = URL.createObjectURL(blob);
        video.src = url;
      }).catch(fail);
      return () => {
        closed = true;
        video.pause();
        video.removeAttribute("src");
        video.load();
        if (url) URL.revokeObjectURL(url);
      };
    }
    if (kind === "截图") {
      async function decode() {
        const bitmap = await createImageBitmap(await localMedia(file, kind));
        try {
          const canvas = picture.current;
          if (closed || !canvas) return;
          const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const ctx = canvas.getContext("2d");
          if (ctx) ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          else fail();
        } finally { bitmap.close(); }
      }
      void decode().catch(fail);
    } else if (!pdf) {
      // Reports, including HTML and XML, are untrusted text. Never embed them.
      void file.slice(0, 16_384).text().then(text => {
        if (!closed) setMessage(text + (file.size > 16_384 ? "\n…仅显示前 16 KB" : ""));
      }).catch(fail);
    }
    return () => { closed = true; };
  }, [file, kind, pdf]);

  return <div className={styles.preview}>
    {kind === "截图" && <canvas ref={picture} aria-label={file.name} hidden={!!message} />}
    {kind === "录屏" && <video ref={player} aria-label={file.name} controls playsInline preload="metadata"
      onError={() => setMessage("无法播放，请在本机核对原录屏。")} />}
    {pdf && <p>PDF · {Math.ceil(file.size / 1024)} KB。为避免加载外部内容，PDF 只显示文件信息，请在本机核对原件。</p>}
    {message && <pre>{message}</pre>}
  </div>;
}

function download(items: Evidence[]) {
  const url = URL.createObjectURL(new Blob(["\ufeff", evidenceDirectory(items)], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "JobTailor-简历证据目录.txt";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function EvidenceLinks({ content }: { content: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Evidence[]>([]);
  const [selected, setSelected] = useState("");
  const [git, setGit] = useState("");
  const [warning, setWarning] = useState("");
  const [preview, setPreview] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const active = open || items.length > 0;
  const lines = useMemo(() => evidenceSentences(active ? content : ""), [active, content]);
  const quote = lines.get(selected) ? selected : "";
  const latest = invalidateEvidence(items, lines);
  if (latest !== items) setItems(latest);
  const outdated = items.filter(item => item.stale).length;
  const verified = items.filter(item => item.checked && !item.stale).length;

  function update(id: number, fields: Partial<Evidence>) {
    setItems(items.map(item => item.id === id ? { ...item, ...fields } : item));
    setWarning("");
  }

  function add(records: Pick<Evidence, "kind" | "reference" | "file">[]) {
    if (!quote) return;
    const next = [...items];
    for (const entry of records) {
      if (next.some(item => item.quote === quote && item.reference === entry.reference && item.kind === entry.kind)) {
        setWarning("同一句已关联同名材料或相同提交，请核对文件名或重新关联过期记录。");
        return;
      }
      next.push({ ...entry, quote, checked: false, stale: false, id: nextId.current++ });
    }
    setItems(next);
    setWarning("");
    if (records[0]?.kind === "Git 提交") setGit("");
  }

  return <details className={shared.coach} onToggle={event => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) setPreview(null);
  }}>
    <summary>简历证据链<span>{items.length ? `已核对 ${verified} / ${items.length}${outdated ? " · " + outdated + " 条已过期" : ""}`
      : "把项目原句与提交、截图、录屏和报告关联"}</span></summary>
    {open && <div className={shared.body}>
      <p>材料只留在当前页面，不上传、不写入简历或本机草稿。刷新、关闭页面或切换简历来源后会清空。Git 链接仅作记录，不会自动访问。</p>
      <label className={shared.field}>选择要关联的草稿原句
        <select value={quote} onChange={event => { setSelected(event.target.value); setGit(""); setWarning(""); }}>
          <option value="">请选择一句经历</option>
          {Array.from(lines, ([line, number]) => <option key={line} value={line} disabled={!number}>
            {number ? `第 ${number} 行` : "重复原句，需先区分"} · {line.slice(0, 58)}
          </option>)}
        </select>
      </label>
      {quote && <p className={styles.quote}>{quote}</p>}
      <div className={styles.add}>
        <label className={shared.field}>Git 提交哈希或链接
          <input value={git} maxLength={512} placeholder="例如 a1b2c3d 或 HTTPS 提交链接" disabled={!quote}
            autoComplete="off" spellCheck={false} onChange={event => { setGit(event.target.value); setWarning(""); }} />
        </label>
        <button type="button" className="action-button" disabled={!quote || !git.trim()} onClick={() => {
          const reference = commitReference(git);
          if (!reference) setWarning("请填写 7–40 位或 64 位十六进制哈希，或不含凭据、参数和锚点的 HTTPS 提交链接。");
          else add([{ kind: "Git 提交", reference }]);
        }}>关联提交</button>
        <input type="file" ref={picker} aria-label="关联本机附件" hidden multiple accept={evidenceAccept} disabled={!quote}
          onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            const records = [];
            for (const file of files) {
              const kind = attachmentKind(file);
              if (!kind) return setWarning("包含空文件或不支持的格式，本次未添加。请重新选择材料。");
              records.push({ kind, reference: file.name, file });
            }
            if (records.length) add(records);
          }} />
        <button type="button" className="action-button" disabled={!quote} onClick={() => picker.current?.click()}>关联本机附件</button>
      </div>
      <small>支持 PNG、JPEG、WebP 截图，MP4、WebM、MOV 录屏及文本、日志、CSV、JSON、XML、HTML、PDF 测试报告。PDF 仅查看文件信息。</small>
      {warning && <p role="alert" className={shared.warning}>{warning}</p>}
      {!!outdated && <p role="status" className={shared.warning}>原句已修改、删除或重复。过期关联不再参与导出，请先在上方选择正确原句，再逐项重新关联。</p>}
      {items.map(item => <article className={styles.record} key={item.id}>
        <p className={styles.quote}>{item.quote}</p>
        <p><strong>{item.kind}</strong> · {item.reference}</p>
        <div className={styles.controls}>
          {item.file && <button type="button" className="action-button" aria-expanded={preview === item.id}
            onClick={() => setPreview(preview === item.id ? null : item.id)}>{preview === item.id ? "收起预览" : "预览附件"}</button>}
          {item.stale ? <>
            <span className={shared.warning}>关联已过期</span>
            <button type="button" className="action-button" disabled={!quote} onClick={() => {
              if (items.some(other => other.id !== item.id && other.quote === quote && other.reference === item.reference)) {
                setWarning("所选原句已有这份材料。");
              } else update(item.id, { quote, checked: false, stale: false });
            }}>重新关联到所选原句</button>
          </> : <label><input type="checkbox" checked={item.checked} onChange={event => update(item.id, { checked: event.target.checked })} />我已核对这份材料</label>}
          <button type="button" className="text-button" onClick={() => {
            setItems(items.filter(entry => entry.id !== item.id));
            setWarning("");
          }}>移除关联</button>
        </div>
        {preview === item.id && item.file && <LocalPreview file={item.file} kind={item.kind} />}
      </article>)}
      {items.length > 0 && <div className={styles.export}>
        <p>目录仅包含已核对且有效的原句、Git 提交信息和附件名，不含附件内容。请在分享前检查是否涉及隐私或公司机密。</p>
        <button type="button" className="action-button" disabled={!verified} onClick={() => download(items)}>导出证据目录（{verified}）</button>
      </div>}
    </div>}
  </details>;
}
