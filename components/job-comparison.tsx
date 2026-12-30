"use client";

import { useEffect, useRef, useState } from "react";
import { compareJob, type Job } from "../lib/job-comparison";
import { API_BASE } from "../lib/api-base";
import { findPreflightRange } from "../lib/resume-preflight";
import { ResumePreflight } from "./resume-preflight";
import styles from "./job-comparison.module.css";

type Props = { resumeText: string; jobDescription: string };
type Version = ReturnType<typeof compareJob>;
const emptyJob = { name: "", description: "" };
const fromDescription = (description: string): Job => ({
  name: description.match(/^(?:岗位|职位|岗位名称|职位名称|目标岗位|Job Title)\s*[:：]\s*([^\n\r]{1,60})$/im)?.[1].trim() ?? "",
  description,
});

async function bundle(versions: Version[], signal: AbortSignal, report: (value: string) => void) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const [i, { content, filename }] of versions.entries()) {
    signal.throwIfAborted();
    report(`正在生成 ${i + 1} / ${versions.length} · ${filename}`);
    const response = await fetch(`${API_BASE}/resume/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, format: "docx", filename }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw new Error(`${filename} 导出失败，${detail?.detail || "请稍后重试"}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) throw new Error(`${filename} 返回的文件无效，请重试。`);
    zip.file(filename, bytes);
  }
  signal.throwIfAborted();
  report("正在打包所选简历…");
  const blob = await zip.generateAsync({ type: "blob" });
  signal.throwIfAborted();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "岗位定制简历.zip";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function Comparison({ resumeText, jobDescription }: Props) {
  const [jobs, setJobs] = useState<Job[]>(() => [fromDescription(jobDescription), emptyJob]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const editors = useRef<(HTMLTextAreaElement | null)[]>([]);
  useEffect(() => () => request.current?.abort(), []);
  const ready = jobs.every(({ name, description }) => name.trim() && name.length <= 60 && description.trim().length >= 30 && description.length <= 20_000);
  const selected = versions.filter((version) => version.selected);
  const invalid = selected.some(({ content }) => !content.trim() || content.length > 60_000);

  function updateJob(index: number, patch: Partial<Job>) {
    setJobs(jobs.map((job, id) => id === index ? { ...job, ...patch } : job));
  }

  function updateVersion(index: number, patch: Partial<Version>) {
    setProgress("");
    setError("");
    setVersions(versions.map((version, id) => id === index ? { ...version, ...patch } : version));
  }

  function locate(index: number, example: string) {
    const editor = editors.current[index];
    if (!editor || editor.disabled) return;
    editor.focus();
    editor.setSelectionRange(...findPreflightRange(editor.value, example));
  }

  async function download() {
    if (request.current || !selected.length || invalid) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setProgress("准备打包…");
    setError("");
    try {
      await bundle(selected, controller.signal, setProgress);
      setProgress(`已开始下载，共 ${selected.length} 份简历。`);
    } catch (reason) {
      setProgress(controller.signal.aborted ? "已取消打包，定制稿仍可编辑。" : "");
      if (!controller.signal.aborted) setError(reason instanceof Error && reason.name === "Error" ? reason.message : "打包超时或网络异常，请重试。");
    } finally {
      request.current = null;
      setBusy(false);
    }
  }

  if (!versions.length) return <>
    <p>用上传的原文对比 2 至 5 个岗位。这里的岗位和版本独立编辑，不影响上方资料或原草稿。对比在浏览器内完成，不调用模型。</p>
    <div className={styles.grid}>
      {jobs.map((job, index) => <div className={styles.job} key={index}>
        <label>岗位名称 {index + 1}
          <input maxLength={60} value={job.name} onChange={(event) => updateJob(index, { name: event.target.value })} placeholder="将用于求职意向和文件名" />
        </label>
        <label>岗位描述 {index + 1}
          <textarea rows={5} maxLength={20_000} value={job.description} onChange={(event) => updateJob(index, { description: event.target.value })} placeholder="粘贴岗位职责、必需条件和加分项" />
        </label>
        <div className="draft-controls">
          <small>至少 30 字 · {job.description.trim().length} / 20,000</small>
          {jobs.length > 2 && <button type="button" className="text-button" onClick={() => setJobs(jobs.filter((_, i) => i !== index))}>移除岗位 {index + 1}</button>}
        </div>
      </div>)}
    </div>
    <div className="draft-controls">
      <button type="button" className="action-button" disabled={jobs.length >= 5} onClick={() => setJobs([...jobs, emptyJob])}>添加岗位</button>
      <button type="button" className="action-button accept-button" disabled={!ready || !resumeText.trim()}
        onClick={() => setVersions(jobs.map((job, index) => compareJob(resumeText, job, index)))}>对比并生成定制稿</button>
    </div>
  </>;

  return <>
    <p>本地评分只参考原文中的常见技术关键词、成果和表达线索，不能代表录用概率。缺少加分项不扣分，手动编辑后评分仍对应原文。</p>
    <div className={styles.grid}>
      {versions.map(({ content, score, note, selected, requirements, required, missing, preferred, filename }, index) =>
        <section key={index} className={styles.job} aria-label={`岗位 ${index + 1} 定制稿`}>
          <h3>{index + 1} · {jobs[index].name}</h3>
          <strong>{score === null ? "无法评分" : `原稿 ${score} 分 · 必需覆盖 ${required.length - missing.length}/${required.length}`}</strong>
          {score === null && <span>{note}</span>}
          <span>必需缺口　{missing.map((item) => item.label).join("、") || (required.length ? "无" : "未识别必需项")}</span>
          <span>加分项　{preferred.map((item) => item.label + (item.status === "pass" ? "（有依据）" : "（未找到）")).join("、") || "未识别"}</span>
          {!!requirements.length && <details>
            <summary>查看原文依据</summary>
            {requirements.map((item, id) => <p key={id}><b>{item.label}</b>　{item.evidence}</p>)}
          </details>}
          <label>定制简历 {index + 1}
            <textarea ref={(node) => { editors.current[index] = node; }} rows={10} maxLength={60_000} disabled={busy} value={content} onChange={(event) => updateVersion(index, { content: event.target.value })} />
          </label>
          <label className={styles.select}>
            <input type="checkbox" disabled={busy} checked={selected} onChange={(event) => updateVersion(index, { selected: event.target.checked })} />
            打包 {filename}
          </label>
          {selected && <ResumePreflight content={content} originalText={resumeText}
            onLocate={busy ? undefined : (example) => locate(index, example)} />}
        </section>)}
    </div>
    <p>按岗位名称设置求职意向，把同一组要点里有匹配依据的原句前移。下载前请逐份核对。打包时只将勾选的正文和文件名发给本站生成 Word，不发送岗位描述或调用模型。</p>
    {invalid && <p role="alert">勾选的正文不能为空或超过 60,000 字。</p>}
    <div className="draft-controls">
      <button type="button" className="action-button accept-button" disabled={busy || !selected.length || invalid} onClick={download}>打包下载 Word（{selected.length}）</button>
      {busy ? <button type="button" className="action-button" onClick={() => request.current?.abort()}>取消打包</button> :
        <button type="button" className="text-button" onClick={() => { setVersions([]); setProgress(""); setError(""); }}>清空定制稿并调整岗位</button>}
    </div>
    {progress && <p role="status">{progress}</p>}
    {error && <p role="alert">{error}</p>}
  </>;
}

export function JobComparison({ resumeText, jobDescription }: Props) {
  const [started, setStarted] = useState(false);
  return <details className={styles.panel} onToggle={() => setStarted(true)}>
    <summary>多岗位对比</summary>
    {started && <Comparison key={resumeText} resumeText={resumeText} jobDescription={jobDescription} />}
  </details>;
}
