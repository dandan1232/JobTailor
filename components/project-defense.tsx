"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Download, Square } from "lucide-react";
import { defenseLimit, drawDefense, prepareDefense, startDefense, verifyDefense } from "@/lib/project-defense";
import type { ProjectShot } from "@/lib/project-scene";
import styles from "./project-defense.module.css";

type Session = {
  devices?: MediaStream;
  output?: MediaStream;
  recorder?: MediaRecorder;
  timer?: number;
  saving?: boolean;
  check?: AbortController;
};
type Phase = "idle" | "request" | "preview" | "record" | "saving";

function release(session: Session) {
  window.clearInterval(session.timer);
  session.check?.abort();
  const recorder = session.recorder;
  if (recorder && recorder.state !== "inactive") recorder.stop();
  session.output?.getTracks().forEach(track => track.stop());
  session.devices?.getTracks().forEach(track => track.stop());
}

export function ProjectDefense({ shots }: { shots: ProjectShot[] }) {
  return shots.length ? <Defense key={JSON.stringify(shots)} shots={shots} /> : <p>请先选择要讲解的经历。</p>;
}

function Defense({ shots }: { shots: ProjectShot[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef<HTMLVideoElement>(null);
  const active = useRef<Session | null>(null);
  const preferWebm = useRef(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [index, setIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [notice, setNotice] = useState("");
  const [clip, setClip] = useState<{ url: string; extension: string } | null>(null);
  const live = phase === "preview" || phase === "record";
  const replay = phase === "idle" && clip;

  useEffect(() => {
    if (!canvas.current || !camera.current) return;
    return drawDefense(canvas.current, camera.current, shots, index, live);
  }, [shots, index, live]);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  const close = useCallback((message = "") => {
    const session = active.current;
    if (!session) return;
    active.current = null;
    release(session);
    if (camera.current) camera.current.srcObject = null;
    setPhase("idle");
    setNotice(message);
  }, []);

  useEffect(() => {
    const leave = () => close("页面切到后台，已关闭设备并取消本次答辩。");
    const visibility = () => { if (document.hidden) leave(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
      const session = active.current;
      active.current = null;
      if (session) release(session);
    };
  }, [close]);

  async function preview() {
    if (active.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !canvas.current?.captureStream || typeof MediaRecorder === "undefined") {
      setNotice("录制需要支持音视频的浏览器和 HTTPS 或本机页面。仍可切换章节练习。");
      return;
    }
    const session: Session = {};
    active.current = session;
    setNotice("");
    setPhase("request");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: { echoCancellation: true },
      });
      session.devices = stream;
      // A dismissed permission request can resolve after navigation or cancellation.
      if (active.current !== session || !camera.current || document.hidden) {
        release(session);
        if (active.current === session) close();
        return;
      }
      if (!stream.getAudioTracks().length || !stream.getVideoTracks().length) throw new Error();
      stream.getTracks().forEach(track => track.addEventListener("ended", () => {
        if (active.current === session && !session.saving) close("设备连接中断，请检查后重新开启。");
      }, { once: true }));
      camera.current.srcObject = stream;
      await camera.current.play();
      if (active.current !== session || !canvas.current) return;
      session.output = prepareDefense(canvas.current, stream.getAudioTracks()[0]);
      setPhase("preview");
    } catch {
      if (active.current === session) close("无法使用摄像头或麦克风，请检查设备和权限。仍可切换章节练习。");
    }
  }

  function finish() {
    const session = active.current;
    if (!session?.recorder || session.saving) return;
    session.saving = true;
    setPhase("saving");
    window.clearInterval(session.timer);
    session.recorder.stop();
    // Release hardware immediately, but let the canvas track flush until onstop.
    session.devices?.getTracks().forEach(track => track.stop());
    session.timer = window.setTimeout(() => close("视频生成超时，请重新录制。"), 8000);
  }

  function record() {
    const session = active.current;
    if (!session?.output || !canvas.current || session.recorder) return;
    try {
      const recorder = startDefense(session.output, preferWebm.current);
      session.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { if (active.current === session) close("录制中断，请检查设备后重试。"); };
      recorder.onstop = async () => {
        if (active.current !== session) return;
        session.output?.getVideoTracks().forEach(track => track.stop());
        if (!session.saving || !chunks.length) return close("没有获得完整视频，请重新录制。");
        const type = (chunks[0].type || recorder.mimeType).split(";")[0];
        const url = URL.createObjectURL(new Blob(chunks, { type }));
        session.check = new AbortController();
        const complete = await verifyDefense(url, session.check.signal).catch(() => false);
        if (active.current !== session || !complete) {
          URL.revokeObjectURL(url);
          if (active.current === session) {
            preferWebm.current = type === "video/mp4";
            close("本次录制缺少可播放的画面或声音，请关闭其他占用设备的应用后重录。");
          }
          return;
        }
        setClip({ url, extension: type === "video/mp4" ? "mp4" : "webm" });
        close();
      };
      setPhase("record");
      setElapsed(0);
      const start = Date.now();
      session.timer = window.setInterval(() => {
        const seconds = Math.floor((Date.now() - start) / 1000);
        if (seconds >= defenseLimit) finish();
        else setElapsed(seconds);
      }, 250);
    } catch {
      close("当前浏览器无法录制答辩，请尝试新版 Edge 或 Chrome。");
    }
  }

  return <section className={styles.defense} aria-label="画中画项目答辩">
    <div className={styles.stage}>
      <video ref={camera} className={styles.source} muted playsInline aria-hidden="true" />
      <canvas aria-label="项目答辩合成预览" ref={canvas} width={1280} height={720} hidden={Boolean(replay)} />
      {replay && <video aria-label="答辩回放" controls playsInline src={replay.url} />}
    </div>
    <div className={styles.panel}>
      <h3>{replay ? "回看答辩" : "画中画答辩"}</h3>
      {!replay && <>
        <p>先预览构图，再开始录制。按你的节奏切换章节，满 {defenseLimit} 秒自动结束。</p>
        <div className={styles.script}>
          <strong>{index + 1} / {shots.length}　{shots[index].title}</strong>
          <p>{shots[index].caption}</p>
        </div>
        <div className={styles.controls}>
          <button type="button" className="action-button" disabled={!index || phase === "saving"} onClick={() => setIndex(index - 1)}>上一章</button>
          <button type="button" className="action-button" disabled={index + 1 === shots.length || phase === "saving"} onClick={() => setIndex(index + 1)}>下一章</button>
        </div>
      </>}
      <p>画面、声音和所选原文仅在本机合成。关闭讲解室或切换工具会清除未下载的视频。</p>
      <div className={styles.controls}>
        {phase === "idle" && (replay ? <>
          <a className={styles.main} href={replay.url} download={`JobTailor-项目答辩.${replay.extension}`}><Download size={16} />下载答辩视频</a>
          <button type="button" className="action-button" onClick={() => { setIndex(0); void preview(); }}>重新预览</button>
        </> : <button type="button" className={styles.main} onClick={preview}><Camera size={16} />开启摄像头和麦克风</button>)}
        {phase === "request" && <span role="status">等待设备授权</span>}
        {phase === "preview" && <button type="button" className={styles.main} onClick={record}>开始答辩</button>}
        {phase === "record" && <>
          <span className={styles.timer}>录制中 · {elapsed} 秒</span>
          <button type="button" className={styles.main} onClick={finish}><Square size={14} />结束答辩</button>
        </>}
        {phase === "saving" && <span role="status">正在生成回放…</span>}
        {phase !== "idle" && <button type="button" className="action-button" onClick={() => close()}>{phase === "record" ? "取消录制" : "取消"}</button>}
      </div>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
    </div>
  </section>;
}
