"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import styles from "./screen-story.module.css";

const ScreenEditor = dynamic(() => import("./screen-editor"), {
  loading: () => <p role="status">正在准备剪辑…</p>,
});
type Props = { content: string; onPreview: (content: string) => void };
type Frame = { time: number; image: ImageData | null };

function timestamp(time: number) {
  const tenths = Math.floor(time * 10);
  return [Math.floor(tenths / 600), Math.floor(tenths / 10) % 60].map((part) => String(part).padStart(2, "0")).join(":") + "." + tenths % 10;
}

function snapshot(video: HTMLVideoElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 144;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  context.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export function ScreenStory({ content, onPreview }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [clip, setClip] = useState<{ file: File; id: number } | null>(null);
  const [error, setError] = useState("");

  function selectFile(file: File) {
    setError("");
    if (!file.size || (file.type && !file.type.startsWith("video/"))) {
      setError("请选择能在本机播放的视频文件。");
      return;
    }
    setClip((previous) => ({ file, id: (previous?.id ?? 0) + 1 }));
  }

  return <details className={styles.story} onToggle={(event) => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) event.currentTarget.querySelector("video")?.pause();
  }}>
    <summary>从录屏整理经历<span>标记画面、剪辑项目视频</span></summary>
    <p>录屏和截图只在页面内处理，不上传。可剪辑演示视频，或自行核实画面并填写个人贡献。</p>
    <div className="draft-controls">
      {open && <input ref={picker} type="file" hidden accept="video/*" aria-label="选择本地录屏" onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) selectFile(file);
      }} />}
      <button type="button" className="action-button" onClick={() => picker.current?.click()}>{clip ? "更换录屏" : "选择录屏"}</button>
      {clip && <>
        <button type="button" className="action-button" onClick={() => { setClip(null); setError(""); }}>移除录屏</button>
        <span>{clip.file.name}</span>
      </>}
    </div>
    {error && <p role="alert">{error}</p>}
    {clip && <ClipReview key={clip.id} file={clip.file} content={content} open={open} onPreview={onPreview}
      onError={() => { setClip(null); setError("当前浏览器无法播放这段录屏，请更换 MP4 或 WebM 视频。"); }} />}
  </details>;
}

function ClipReview({ file, content, open, onPreview, onError }: Props & { file: File; open: boolean; onError: () => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [source, setSource] = useState("");
  const [editing, setEditing] = useState(false);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [action, setAction] = useState("");
  const [result, setResult] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    const video = player.current!;
    const url = URL.createObjectURL(file);
    video.src = url;
    return () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  function capture() {
    const video = player.current;
    if (!video || video.seeking || video.readyState < 2) return;
    video.pause();
    const time = video.currentTime;
    let image: ImageData | null = null;
    try { image = snapshot(video); } catch { /* Keep the timestamp if this browser cannot read pixels. */ }
    setFrames((previous) => [...previous.filter((item) => timestamp(item.time) !== timestamp(time)), { time, image }].sort((a, b) => a.time - b.time));
  }

  const work = action.trim().replace(/[，。；,;]+$/, "");
  const entry = work && result.trim() ? `• ${work}，${result.trim()}` : "";
  const proposed = content.trim() ? content + (content.endsWith("\n") ? "" : "\n") + entry : entry;
  const duplicate = entry && content.replace(/\s/g, "").includes(entry.slice(2).replace(/\s/g, ""));
  const issue = duplicate ? "草稿中已有这段经历，请核对后再添加。" :
    proposed.length > 60_000 ? "添加后将超过正文 60,000 字上限，请先精简。" : "";

  return <><div className={styles.review}>
    <div className={styles.media}>
      <video ref={player} aria-label="本地录屏" controls playsInline preload="auto" onError={onError}
        onLoadedData={() => setReady(true)} onSeeking={() => setReady(false)} onSeeked={() => setReady(true)} />
      <div className="draft-controls">
        <button className="action-button" type="button" disabled={!ready || frames.length >= 4} onClick={capture}>标记当前画面</button>
        <button className="action-button" type="button" aria-expanded={editing} disabled={!source && !ready} onClick={() => {
          const video = player.current;
          if (!video) return;
          video.pause();
          setSource(video.currentSrc);
          setEditing(!editing);
        }}>{editing ? "收起剪辑" : "剪辑项目视频"}</button>
        <span role="status">{frames.length} / 4 张 · 点击标记可回看</span>
      </div>
      <div className={styles.frames}>
        {frames.map(({ time, image }) => <div key={time}>
          <button className={styles.frame} type="button" aria-label={`回看 ${timestamp(time)}`} onClick={() => {
            const video = player.current;
            if (video) { video.pause(); video.currentTime = time; }
          }}>
            {image && <canvas width={image.width} height={image.height} aria-hidden="true"
              ref={(canvas) => { canvas?.getContext("2d")?.putImageData(image, 0, 0); }} />}
            {timestamp(time)}
          </button>
          <button type="button" className="text-button" aria-label={`移除标记 ${timestamp(time)}`} onClick={() => setFrames(frames.filter((item) => item.time !== time))}>移除</button>
        </div>)}
      </div>
    </div>
    <div className={styles.notes}>
      {!frames.length ? <p>把视频拖到能看出变化的地方，标记改进前后的画面，再写下自己的贡献。</p> : <>
        <label>这部分由你完成了什么？
          <input value={action} maxLength={320} placeholder="写明项目和你实际负责的改动" onChange={(event) => { setAction(event.target.value); setConfirmed(false); }} />
        </label>
        <label>画面里能核实什么变化？
          <input value={result} maxLength={320} placeholder="描述可见的变化，没有数据也可以" onChange={(event) => { setResult(event.target.value); setConfirmed(false); }} />
        </label>
        <div className={styles.preview}>
          <strong>正文末尾预览</strong>
          <p>{entry || "填好做法和结果后，这里会显示完整的一句话。"}</p>
        </div>
        {issue && <p role="alert">{issue}</p>}
        <label className={styles.check}><input type="checkbox" checked={confirmed} disabled={!entry} onChange={(event) => setConfirmed(event.target.checked)} />我已核实以上内容是我的实际贡献</label>
        <button className="action-button" type="button" disabled={!confirmed || !entry || Boolean(issue)} onClick={() => onPreview(proposed)}>查看录屏经历对照</button>
        <small>进入对照后只保留文字。更换或移除录屏会清空本次标记和填写内容。</small>
      </>}
    </div>
  </div>
    {source && <div hidden={!editing}><ScreenEditor src={source} content={content} original={player} active={open && editing} /></div>}
  </>;
}
