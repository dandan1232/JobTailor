"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { reelChapters, reelPainter, type Reel } from "@/lib/career-reel";
import type { ProjectShot } from "@/lib/project-scene";
import { renderMovie } from "@/lib/project-video";
import { verifyDefense } from "@/lib/project-defense";
import { ReelVoice } from "./reel-voice";
import shared from "./project-studio.module.css";
import styles from "./career-reel.module.css";

type Credit = "name" | "role" | "summary" | "contact";
const credits: [Credit, string, number][] = [
  ["name","姓名或署名",16], ["role","求职方向",26], ["summary","个人总结",28], ["contact","公开联系方式（选填）",48],
];

export function CareerReel({ shots, demo }: { shots: ProjectShot[]; demo: boolean }) {
  const [info, setInfo] = useState({ name: demo ? "陈默" : "", role: demo ? "Python 后端工程师" : "", summary: "", contact: "", portrait: false });
  const [music, setMusic] = useState(true);
  const [voice, setVoice] = useState<AudioBuffer | null>(null);
  const [recording, setRecording] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const [output, setOutput] = useState<{ url: string; extension: string } | null>(null);
  const [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<AbortController | null>(null);
  const chapters = useMemo(() => reelChapters(shots), [shots]);
  const duration = chapters.at(-1)!.at + 6;
  const reel: Reel = useMemo(() => ({ ...info, shots }), [info, shots]);
  const paint = useMemo(() => reelPainter(reel), [reel]);
  const position = useRef(0);
  const busy = progress !== null;
  const locked = busy || recording || preparing;
  const chapter = chapters.filter(item => item.at <= time).at(-1)!;

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => () => { if (output) URL.revokeObjectURL(output.url); }, [output]);
  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - position.current*1000;
    let frame = 0;
    function tick(now: number) {
      const t = Math.max(0, Math.min(duration, (now-start)/1000));
      position.current = t;
      setTime(t);
      if (t < duration) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration]);
  useEffect(() => {
    if (canvas.current) paint(canvas.current, time);
  }, [paint, time]);

  function seek(next: number, play = false) {
    position.current = next;
    setPlaying(play);
    setTime(next);
    setOutput(null);
  }
  function invalidate() {
    setOutput(null);
    setConfirmed(false);
    setError("");
  }
  async function generate() {
    if (locked || active.current || !confirmed) return;
    invalidate(); seek(0);
    const controller = new AbortController();
    active.current = controller;
    setProgress(0);
    let url = "";
    try {
      const file = await renderMovie(paint, duration, setProgress, controller.signal, music, info.portrait, voice ?? undefined);
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(file.blob);
      if (voice && !await verifyDefense(url, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]))) {
        throw new Error("未获得完整的配音和画面，请更换浏览器后重试。");
      }
      if (controller.signal.aborted) return;
      setOutput({ url, extension: file.extension });
      url = "";
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "合成失败，请重试。");
    } finally {
      if (url) URL.revokeObjectURL(url);
      active.current = null;
      setProgress(null);
    }
  }
  return <section aria-label="个人求职宣传片" className={shared.workspace}>
    <div className={shared.preview}>
      <div className={styles.screen}>
        {output ? <video src={output.url} aria-label="宣传片成片" controls playsInline /> :
          <canvas ref={canvas} aria-label="宣传片画面" width={info.portrait ? 720 : 1280} height={info.portrait ? 1280 : 720} />}
      </div>
      {output ? <div className="draft-controls">
        <a className="action-button accept-button" href={output.url} download={"JobTailor-求职宣传片."+output.extension}>下载宣传片</a>
        <button type="button" className="text-button" onClick={() => seek(0)}>返回预览</button>
      </div> : <>
        <div className={shared.controls}>
          <button type="button" className="action-button" disabled={locked}
            onClick={() => seek(time >= duration ? 0 : time, !playing)}>{playing ? "暂停画面" : "预览画面"}</button>
          <input type="range" min={0} max={duration} step={.05} value={time} disabled={locked}
            aria-label="宣传片进度" onChange={e => seek(e.target.valueAsNumber)} />
          <span>{Math.floor(time)} / {duration} 秒</span>
        </div>
        <div className={shared.chapters}>
          {chapters.map((item,i) => <button type="button" key={item.at} disabled={locked} aria-pressed={chapter === item}
            onClick={() => seek(item.at+1)}>{i+1} · {item.title}</button>)}
        </div>
      </>}
      <ReelVoice duration={duration} disabled={busy} onBusy={setPreparing}
        onVoice={audio => { invalidate(); setVoice(audio); }}
        onRecording={live => { setRecording(live); if (live) { invalidate(); seek(0,true); } else setPlaying(false); }} />
    </div>
    <div className={shared.picker}>
      <h3>个人宣传片 <span>{duration} 秒</span></h3>
      <p>沿用「片段与视频」的勾选顺序，原句直接作为字幕。预览画面静音，合成后可试听成片。</p>
      <div className={shared.chapters}>
        {[false,true].map(v => <button key={String(v)} type="button" disabled={locked} aria-pressed={info.portrait === v}
          onClick={() => { invalidate(); setInfo({ ...info, portrait: v }); }}>{v ? "竖屏 9∶16" : "横屏 16∶9"}</button>)}
      </div>
      {credits.map(([key,label,length]) => <label key={key} className={styles.field}>{label}
        <input type="text" autoComplete="off" maxLength={length} disabled={locked} value={info[key]} onChange={e => {
          invalidate(); setInfo({ ...info, [key]: e.target.value }); seek(key === "name" || key === "role" ? 1 : duration-4);
        }} />
      </label>)}
      <div className={shared.download}>
        <label><input type="checkbox" checked={music} disabled={locked} onChange={e => { setMusic(e.target.checked); invalidate(); }} />背景音乐</label>
        {shots.map((s,i) => <p key={i}>{i+1} · {s.caption}</p>)}
        <label><input type="checkbox" checked={confirmed} disabled={locked} onChange={e => setConfirmed(e.target.checked)} />已核对字幕、配音和公开信息</label>
        {progress === null ? <button type="button" disabled={!confirmed || locked} className="action-button accept-button" onClick={generate}>生成宣传片</button> :
          <div className="draft-controls"><progress max={1} value={progress} /><span>{Math.round(progress*100)}%</span>
            <button type="button" className="text-button" onClick={() => active.current?.abort()}>取消生成</button></div>}
        <p>请保持页面可见。下载前离开本工具会清除成片及配音。</p>
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  </section>;
}
