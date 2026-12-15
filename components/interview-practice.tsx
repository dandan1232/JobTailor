"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Video } from "lucide-react";
import { isInterviewFeedback, maxAnswerLength, reviewAnswer, type InterviewFeedback } from "@/lib/interview";
import type { ProjectShot } from "@/lib/project-scene";
import styles from "./interview-practice.module.css";

type Capture = { recorder?: MediaRecorder; timer?: number };
const limit = 60;

function release(capture: Capture) {
  window.clearInterval(capture.timer);
  const recorder = capture.recorder;
  if (!recorder) return;
  if (recorder.state !== "inactive") recorder.stop();
  recorder.stream.getTracks().forEach(track => track.stop());
}

function AnswerRecorder() {
  const preview = useRef<HTMLVideoElement>(null);
  const active = useRef<Capture | null>(null);
  const [phase, setPhase] = useState<"idle" | "requesting" | "recording" | "saving">("idle");
  const [remaining, setRemaining] = useState(limit);
  const [recording, setRecording] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => () => { if (recording) URL.revokeObjectURL(recording); }, [recording]);

  const cancel = useCallback((message = "") => {
    const capture = active.current;
    if (!capture) return;
    active.current = null;
    release(capture);
    if (preview.current) preview.current.srcObject = null;
    setPhase("idle");
    setNotice(message);
  }, []);

  useEffect(() => {
    const video = preview.current;
    const leave = () => cancel("已取消本次录制，摄像头和麦克风已关闭。");
    const visibility = () => { if (document.hidden) leave(); };
    const collapse = (event: Event) => {
      if (event.target instanceof HTMLDetailsElement && !event.target.open && event.target.contains(video)) leave();
    };
    document.addEventListener("toggle", collapse, true);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("toggle", collapse, true);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
      const capture = active.current;
      active.current = null;
      if (capture) release(capture);
    };
  }, [cancel]);

  function finish() {
    const capture = active.current;
    if (!capture?.recorder || capture.recorder.state === "inactive") return;
    setPhase("saving");
    release(capture);
    if (preview.current) preview.current.srcObject = null;
    capture.timer = window.setTimeout(() => cancel("录像未能保存，请重新录制。"), 5000);
  }

  async function begin() {
    if (active.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setNotice("当前页面无法录像。请在支持录制的浏览器中使用 HTTPS，或直接填写回答要点。");
      return;
    }
    const capture: Capture = {};
    active.current = capture;
    setPhase("requesting");
    setNotice("");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 360 } },
      });
      // A permission dialog may resolve after cancellation, a topic change, or unmount.
      if (active.current !== capture || document.hidden || !preview.current) {
        stream.getTracks().forEach(track => track.stop());
        if (active.current === capture) cancel();
        return;
      }
      const formats = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus"];
      const mimeType = formats.find(type => MediaRecorder.isTypeSupported?.(type));
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000 });
      } catch {
        recorder = new MediaRecorder(stream);
      }
      capture.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        if (active.current === capture) cancel("录制中断，请检查设备，或直接填写回答要点。");
      };
      recorder.onstop = () => {
        if (active.current !== capture) return;
        if (chunks.length) setRecording(URL.createObjectURL(new Blob(chunks, { type: chunks[0].type || recorder.mimeType })));
        cancel(chunks.length ? "" : "本次录像为空，请重新录制。");
      };
      preview.current.srcObject = stream;
      recorder.start();
      const start = Date.now();
      setRemaining(limit);
      setPhase("recording");
      capture.timer = window.setInterval(() => {
        const seconds = limit - Math.floor((Date.now() - start) / 1000);
        if (seconds <= 0) finish();
        else setRemaining(seconds);
      }, 250);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (active.current === capture) cancel("无法使用摄像头或麦克风，请检查设备和权限。也可以直接填写回答要点。");
    }
  }

  return <>
    <div className={styles.actions}>
      {phase === "idle" ? <>
        <button type="button" className="action-button" onClick={begin}><Video size={16} />{recording ? "重新录制" : "录制回答"}</button>
        {recording && <button type="button" className="action-button" onClick={() => setRecording("")}>清除录像</button>}
      </> : <>
        {phase === "recording" && <button type="button" className="action-button" onClick={finish}>停止录制</button>}
        <button type="button" className="action-button" onClick={() => cancel()}>取消录制</button>
        <span>{phase === "requesting" ? "等待设备授权" : phase === "saving" ? "正在准备回放" : `录制中 · 剩余 ${remaining} 秒`}</span>
      </>}
    </div>
    <p>可选用摄像头和麦克风录制 {limit} 秒。音视频只供本机回看，切题或离开后清除。</p>
    {notice && <p role="status" className={styles.warning}>{notice}</p>}
    <video aria-label="实时预览" ref={preview} autoPlay playsInline muted hidden={phase !== "recording"} />
    {recording && phase === "idle" && <video aria-label="回答回放" src={recording} playsInline controls
      onError={() => { setRecording(""); setNotice("这次录制无法回放，请多录几秒后再试，或直接填写回答。"); }} />}
  </>;
}

export function InterviewPractice({ shot, question }: { shot: ProjectShot; question: string }) {
  const [answer, setAnswer] = useState("");
  const [aiEnabled, setAiEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<(InterviewFeedback & { label: string }) | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/health", { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted) setAiEnabled(data?.analysis_mode === "ai"); })
      .catch(() => {});
    return () => { controller.abort(); pending.current?.abort(); };
  }, []);

  async function ask() {
    if (pending.current || !answer.trim()) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    setResult(null);
    const timer = window.setTimeout(() => controller.abort("timeout"), 55_000);
    try {
      const response = await fetch("/api/interview", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ caption: shot.caption, question, answer: answer.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !isInterviewFeedback(data)) {
        setError(typeof data?.detail === "string" ? data.detail : "点评不完整，请重试或使用本机自查。");
      } else if (!controller.signal.aborted) {
        setResult({ ...data, label: "AI 点评" });
      }
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") setError("暂时无法获取点评，请重试或使用本机自查。");
    } finally {
      window.clearTimeout(timer);
      pending.current = null;
      setBusy(false);
    }
  }

  return <div className={styles.practice}>
    <AnswerRecorder />
    <label>回答要点
      <textarea rows={3} maxLength={maxAnswerLength} value={answer} readOnly={busy}
        placeholder="手动写下你的回答。可以说说当时的问题、你做了什么、怎么验证结果。"
        onChange={event => { setAnswer(event.target.value); setResult(null); setError(""); }} />
    </label>
    <p>本机自查只比对文字。{aiEnabled && "点击「AI 点评」会将本题、选中的经历原文和回答要点发给模型，不发送音视频。请先移除敏感信息。"}</p>
    <div className={styles.actions}>
      <button type="button" className="action-button" disabled={busy || !answer.trim()}
        onClick={() => { setError(""); setResult({ ...reviewAnswer(shot.caption, question, answer), label: "本机自查" }); }}>本机自查</button>
      {aiEnabled && (busy
        ? <button type="button" className="action-button" onClick={() => pending.current?.abort()}>取消点评</button>
        : <button type="button" className="action-button" disabled={!answer.trim()} onClick={ask}>AI 点评</button>)}
    </div>
    {error && <p className={styles.warning} role="alert">{error}</p>}
    {result && <div className={styles.result} role="status">
      <strong>{result.label}</strong><p>{result.feedback}</p>
      <strong>继续追问</strong><p>{result.followUp}</p>
    </div>}
  </div>;
}
