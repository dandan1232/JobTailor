"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { projectExcerpts, projectShot } from "@/lib/project-script";
import { runScreenFilm, showScreenStill } from "@/lib/screen-film";
import { filmError, filmLength, height, maxParts, screenClip, screenLayout, width, type Part, type ScreenClip, type ScreenFilm } from "@/lib/screen-timeline";
import styles from "./screen-editor.module.css";

type Props = { src: string; content: string; original: RefObject<HTMLVideoElement | null>; active: boolean };

export default function ScreenEditor({ src, ...props }: Props) {
  const [source, setSource] = useState<{ video: HTMLVideoElement; duration: number } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    const timeout = window.setTimeout(() => setFailed(true), 12_000);
    function ready() {
      // Browser-recorded WebM often has no duration until the last frame is sought.
      const duration = Number.isFinite(video.duration) ? video.duration : video.currentTime;
      clearTimeout(timeout);
      if (!Number.isFinite(duration) || duration <= 0 || duration >= 1e8) return setFailed(true);
      setFailed(false);
      setSource({ video, duration });
      video.onseeked = null;
    }
    video.onloadeddata = () => {
      if (Number.isFinite(video.duration)) ready();
      else { video.onseeked = ready; video.currentTime = 1e8; }
    };
    video.onerror = () => setFailed(true);
    video.src = src;
    return () => {
      clearTimeout(timeout);
      video.onloadeddata = video.onseeked = video.onerror = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [src]);
  if (failed) return <p role="alert">无法读取这段录屏的时长，请换一份可拖动进度的 MP4 或 WebM。</p>;
  if (!source) return <p role="status">正在读取录屏时长…</p>;
  return <Editor {...props} {...source} />;
}

function Editor({ video, duration, content, original, active }: Omit<Props, "src"> & { video: HTMLVideoElement; duration: number }) {
  const [film, setFilm] = useState<ScreenFilm>(() => ({ title: "项目演示", parts: [screenClip(duration)], masks: [] }));
  const [selected, select] = useState(0);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ url: string; extension: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const playback = useRef<HTMLVideoElement>(null);
  const captions = useMemo(() => projectExcerpts(content), [content]);
  const excerpt = captions.includes(caption) ? caption : captions[0];
  const { parts, masks } = film;
  const part = parts[selected];
  const issue = filmError(film, duration, content);

  useEffect(() => {
    if (!active) playback.current?.pause();
    return () => abort.current?.abort();
  }, [active, content]);
  useEffect(() => () => { if (saved) URL.revokeObjectURL(saved.url); }, [saved]);
  useEffect(() => {
    if (!active || busy || !preview.current) return;
    return showScreenStill(preview.current, video, film, selected);
  }, [active, busy, video, film, selected]);

  function update(changes: Partial<ScreenFilm>) {
    setFilm({ ...film, ...changes });
    setError("");
    setSaved(null);
  }
  function edit(changes: Partial<ScreenClip>) {
    if (part.kind === "clip") update({ parts: parts.map((value, i) => i === selected ? { ...part, ...changes } : value) });
  }
  function append(next: Part) {
    update({ parts: [...parts, next] });
    select(parts.length);
  }
  function move(step: number) {
    const order = parts.slice();
    order.splice(selected, 1);
    order.splice(selected + step, 0, part);
    update({ parts: order });
    select(selected + step);
  }

  async function run(save: boolean) {
    if (!preview.current || abort.current || issue) return;
    const controller = new AbortController();
    abort.current = controller;
    original.current?.pause();
    playback.current?.pause();
    setBusy(save ? "导出" : "预览");
    setProgress(0);
    setError("");
    try {
      const blob = await runScreenFilm(preview.current, video, film, save, controller.signal, setProgress);
      if (blob && !controller.signal.aborted) {
        setSaved({ url: URL.createObjectURL(blob), extension: blob.type === "video/mp4" ? "mp4" : "webm" });
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "处理失败，请重试。");
    } finally {
      abort.current = null;
      setBusy("");
    }
  }

  return <section aria-label="录屏剪辑" className={styles.editor}>
    <h3>录屏剪辑</h3>
    <p>仅在本机处理，预览和导出均去掉原声。片头、片尾各 1.5 秒，3D 章节每段 8 秒。导出时请保持页面可见。</p>
    <fieldset disabled={!!busy} className={styles.track}>
      <legend>播放顺序</legend>
      <span>片头</span>
      {parts.map((item, i) => <button key={i} type="button" className="action-button" aria-pressed={i === selected}
        onClick={() => select(i)}>{i + 1} · {item.kind === "scene" ? "3D " + item.shot.tech : "录屏"}</button>)}
      <span>片尾</span>
    </fieldset>
    <div className={styles.columns}>
      <div className={styles.stage}>
        <canvas ref={preview} width={width} height={height} aria-label="录屏剪辑画面" onClick={event => {
          if (busy || part.kind !== "clip") return;
          const box = event.currentTarget.getBoundingClientRect();
          const point = screenLayout(video.videoWidth, video.videoHeight, part).unproject(
            (event.clientX - box.left) * width / box.width, (event.clientY - box.top) * height / box.height);
          if (point) edit({ focus: point, highlight: true });
        }} />
        <p>{busy ? `正在${busy} · ${Math.round(progress * 100)}%` : part.kind === "clip"
          ? "点击画面设置焦点。圆环固定在该位置，不会自动跟随鼠标。"
          : "3D 示意采用你选中的简历原文。"}</p>
        <div className={styles.row}>
          {busy ? <>
            <progress max={1} value={progress} aria-label={busy + "进度"} />
            <button type="button" className="action-button" onClick={() => abort.current?.abort()}>取消{busy}</button>
          </> : <>
            <button type="button" className="action-button" disabled={!!issue} onClick={() => run(false)}>预览整片</button>
            <button type="button" className="action-button" disabled={!!issue} onClick={() => run(true)}>导出剪辑视频</button>
            {!issue && <span>约 {filmLength(parts).toFixed(1)} 秒</span>}
          </>}
        </div>
        {(issue || error) && <p role="alert">{issue || error}</p>}
        {saved && !busy && !issue && <div className={styles.saved}>
          <video src={saved.url} ref={playback} aria-label="剪辑成片回放" controls playsInline />
          <a download={`JobTailor-项目演示.${saved.extension}`} href={saved.url}>下载剪辑成片 · {saved.extension.toUpperCase()}</a>
        </div>}
        <fieldset className={styles.masks} disabled={!!busy}>
          <legend>全程固定遮挡</legend>
          <p>按原始画面百分比设置，放大后仍遮住同一位置。仅遮挡录屏画面，不跟踪移动信息。请另行核对文字、3D 章节和未遮挡区域。</p>
          {masks.map((mask, i) => <div key={i} className={styles.mask}>
            {(["x","y","w","h"] as const).map((key, n) => <label key={key}>{["左","上","宽","高"][n]} %
              <input type="number" aria-label={`遮挡 ${i + 1} ${["左","上","宽","高"][n]}`} min={n < 2 ? 0 : 1} max={100} value={mask[key]}
                onChange={event => {
                  const value = Math.max(n < 2 ? 0 : 1, Math.min(n < 2 ? 99 : 100, Number(event.target.value)));
                  update({ masks: masks.map((m, j) => j === i ? { ...m, [key]: value } : m) });
                }} />
            </label>)}
            <button className="action-button" type="button" onClick={() => update({ masks: masks.filter((_, j) => i !== j) })}>移除遮挡 {i + 1}</button>
          </div>)}
          <button className="action-button" type="button" disabled={masks.length >= 4 || part.kind !== "clip"}
            onClick={() => update({ masks: [...masks, { x: 5, y: 5, w: 25, h: 12 }] })}>添加遮挡</button>
        </fieldset>
      </div>
      <fieldset className={styles.fields} disabled={!!busy}>
        <legend>编辑第 {selected + 1} 段</legend>
        <label>片名<input maxLength={26} value={film.title} onChange={event => update({ title: event.target.value })} /></label>
        {part.kind === "clip" ? <>
          <div className={styles.times}>
            {(["from","to"] as const).map((key, i) => <div key={key}>
              <label>{i ? "结束秒数" : "开始秒数"}
                <input type="number" min={0} max={duration} step="any" value={Number.isFinite(part[key]) ? Number(part[key].toFixed(3)) : ""}
                  onChange={event => edit({ [key]: event.target.valueAsNumber })} />
              </label>
              <button type="button" className="action-button" onClick={() => {
                const source = original.current;
                if (source) { source.pause(); edit({ [key]: source.currentTime }); }
              }}>{i ? "用原片当前位置结束" : "从原片当前位置开始"}</button>
            </div>)}
          </div>
          <span>原片时长 {duration.toFixed(2)} 秒</span>
          <label>文字标注<input maxLength={36} placeholder="留空时显示片名" value={part.label} onChange={event => edit({ label: event.target.value })} /></label>
          <label>局部放大 · {part.zoom.toFixed(1)} 倍
            <input type="range" min={1} max={3} step={0.1} value={part.zoom} onChange={event => edit({ zoom: Number(event.target.value) })} />
          </label>
          <div className={styles.times}>
            {(["x","y"] as const).map((axis, i) => <label key={axis}>{i ? "纵向焦点" : "横向焦点"} · {part.focus[axis]}%
              <input type="range" min={0} max={100} value={part.focus[axis]} onChange={event => edit({ focus: { ...part.focus, [axis]: Number(event.target.value) } })} />
            </label>)}
          </div>
          <label className={styles.check}><input type="checkbox" checked={part.highlight} onChange={event => edit({ highlight: event.target.checked })} />高亮鼠标焦点</label>
        </> : <p>{part.shot.caption}</p>}
        <div className={styles.row}>
          <button type="button" className="action-button" disabled={selected === 0} onClick={() => move(-1)}>前移</button>
          <button type="button" className="action-button" disabled={selected === parts.length - 1} onClick={() => move(1)}>后移</button>
          <button type="button" className="action-button" disabled={parts.length === 1} onClick={() => {
            update({ parts: parts.filter((_, i) => i !== selected) });
            select(Math.max(0, selected - 1));
          }}>移除片段</button>
        </div>
        <button type="button" className="action-button" disabled={parts.length >= maxParts}
          onClick={() => append(screenClip(duration, part.kind === "clip" ? part.to : 0))}>添加录屏片段</button>
        {excerpt ? <>
          <label>选择简历原文<select value={excerpt} onChange={event => setCaption(event.target.value)}>
            {captions.map(text => <option key={text} value={text}>{text}</option>)}
          </select></label>
          <button type="button" className="action-button" disabled={parts.length >= maxParts}
            onClick={() => append({ kind: "scene", shot: projectShot(excerpt) })}>插入 3D 章节</button>
        </> : <p>草稿中没有找到可用的项目原文，仍可剪辑录屏。</p>}
        <span>最多 {maxParts} 段。修改剪辑后需重新导出。</span>
      </fieldset>
    </div>
  </section>;
}
