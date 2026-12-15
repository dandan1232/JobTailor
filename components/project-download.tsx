"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { type ProjectShot } from "@/lib/project-scene";
import { exportProjectVideo } from "@/lib/project-video";
import styles from "./project-studio.module.css";

export function ProjectDownload({ shots }: { shots: ProjectShot[] }) {
  const [confirmed, setConfirmed] = useState(false);
  const [music, setMusic] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function download() {
    if (!confirmed || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setMessage("");
    setProgress(0);
    try {
      const { blob, extension } = await exportProjectVideo(shots, setProgress, controller.signal, music);
      if (controller.signal.aborted) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "JobTailor-项目讲解." + extension;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
      setMessage("已生成 " + extension.toUpperCase() + "，请在浏览器下载列表中查看。");
    } catch (error) {
      setMessage(controller.signal.aborted ? "已取消导出。" : error instanceof Error ? error.message : "视频导出失败，请重试。");
    } finally {
      active.current = null;
      setProgress(null);
    }
  }

  return <div className={styles.download}>
    <p>在本机生成 {shots.length * 8} 秒横屏视频。请保持页面可见，切换片段、离开或关闭讲解室会中断导出。</p>
    <label><input type="checkbox" checked={music} disabled={progress !== null}
      onChange={event => setMusic(event.target.checked)} />添加配乐（设备不支持时静音）</label>
    <label><input type="checkbox" checked={confirmed} disabled={progress !== null}
      onChange={event => setConfirmed(event.target.checked)} />我已核对所有片段和数字，确认可以导出</label>
    <div className="draft-controls">
      {progress === null ? <button type="button" className="action-button accept-button" disabled={!confirmed} onClick={download}>
        <Download size={16} />导出视频
      </button> : <>
        <progress aria-label="导出进度" value={progress} max={1} />
        <span>{Math.floor(progress * 100)}%</span>
        <button className="action-button" type="button" onClick={() => active.current?.abort()}>取消导出</button>
      </>}
      <small>优先使用 MP4，不支持时尝试 WebM</small>
    </div>
    {message && <p role="status">{message}</p>}
  </div>;
}
