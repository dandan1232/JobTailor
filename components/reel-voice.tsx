"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./reel-voice.module.css";

type Props = {
  duration: number;
  disabled: boolean;
  onVoice: (audio: AudioBuffer | null) => void;
  onRecording: (recording: boolean) => void;
  onBusy: (busy: boolean) => void;
};
type Take = { recorder?: MediaRecorder; timer?: number; recording?: boolean };
type Clip = { name: string; audio: AudioBuffer };

function release(take: Take) {
  window.clearTimeout(take.timer);
  const recorder = take.recorder;
  if (!recorder) return;
  if (recorder.state !== "inactive") recorder.stop();
  recorder.stream.getTracks().forEach(track => track.stop());
}

export function ReelVoice({ duration, disabled, onVoice, onRecording, onBusy }: Props) {
  const section = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const active = useRef<Take | null>(null);
  const audition = useRef<AudioContext | null>(null);
  const callbacks = useRef({ onVoice, onRecording });
  const [phase, setPhase] = useState<"idle" | "permission" | "recording" | "decoding">("idle");
  useEffect(() => onBusy(phase !== "idle"), [onBusy, phase]);
  const [clip, setClip] = useState<Clip | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => { callbacks.current = { onVoice, onRecording }; }, [onVoice, onRecording]);

  const stopListening = useCallback(() => {
    const context = audition.current;
    if (!context) return;
    audition.current = null;
    void context.close().catch(() => {});
    setPlaying(false);
  }, []);

  const stopDevice = useCallback((take: Take) => {
    release(take);
    if (take.recording) {
      take.recording = false;
      callbacks.current.onRecording(false);
    }
  }, []);

  const cancel = useCallback((message = "") => {
    const take = active.current;
    if (!take) return;
    active.current = null;
    stopDevice(take);
    setPhase("idle");
    setNotice(message);
  }, [stopDevice]);

  useEffect(() => {
    const leave = () => {
      stopListening();
      cancel("已中止本次配音，麦克风已关闭。");
    };
    const hide = () => { if (document.hidden) leave(); };
    const collapse = (event: Event) => {
      const parent = event.target;
      if ((parent instanceof HTMLDetailsElement || parent instanceof HTMLDialogElement)
        && !parent.open && parent.contains(section.current)) leave();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    document.addEventListener("toggle", collapse, true);
    document.addEventListener("close", collapse, true);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      document.removeEventListener("toggle", collapse, true);
      document.removeEventListener("close", collapse, true);
      leave();
    };
  }, [cancel, stopListening]);

  useEffect(() => { if (disabled) stopListening(); }, [disabled, stopListening]);

  function update(next: Clip | null) {
    stopListening();
    setClip(next);
    setNotice("");
    callbacks.current.onVoice(next?.audio ?? null);
  }

  async function decode(take: Take, file: Blob, name: string) {
    setPhase("decoding");
    try {
      const bytes = await file.arrayBuffer();
      if (active.current !== take) return;
      const audio = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(bytes);
      if (active.current !== take) return;
      if (!audio.length || !Number.isFinite(audio.duration)) throw new Error();
      active.current = null;
      setPhase("idle");
      update({ name, audio });
    } catch {
      if (active.current === take) cancel("无法读取这段音频。可以重新录制，或换用 MP3、WAV 文件。");
    }
  }

  function finish(take: Take) {
    if (active.current !== take || !take.recording) return;
    stopDevice(take);
    setPhase("decoding");
    take.timer = window.setTimeout(() => {
      if (active.current === take) cancel("录音未能保存，请重试。");
    }, 5000);
  }

  async function begin() {
    if (disabled || active.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setNotice("当前页面不能录音。请在支持录音的浏览器中使用 HTTPS，或选择本机音频文件。");
      return;
    }
    stopListening();
    const take: Take = {};
    active.current = take;
    setNotice("");
    setPhase("permission");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (active.current !== take || document.hidden) {
        stream.getTracks().forEach(track => track.stop());
        if (active.current === take) cancel();
        return;
      }
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find(type => MediaRecorder.isTypeSupported?.(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      take.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { if (active.current === take) cancel("录音中断，请检查麦克风或选择本机文件。"); };
      recorder.onstop = () => {
        if (active.current !== take) return;
        stopDevice(take);
        if (!chunks.length) return cancel("录音为空，请多录几秒再试。");
        void decode(take, new Blob(chunks, { type: chunks[0].type || recorder.mimeType }), "麦克风录音");
      };
      recorder.start();
      take.recording = true;
      callbacks.current.onRecording(true);
      setPhase("recording");
      setElapsed(0);
      const start = performance.now();
      const tick = () => {
        if (active.current !== take || !take.recording) return;
        const seconds = (performance.now() - start) / 1000;
        if (seconds >= duration) return finish(take);
        setElapsed(seconds);
        take.timer = window.setTimeout(tick, Math.min(200, (duration - seconds) * 1000));
      };
      tick();
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (active.current === take) cancel("无法开始录音，请检查麦克风权限，或选择本机音频文件。");
    }
  }

  async function listen() {
    if (!clip || disabled) return;
    if (audition.current) return stopListening();
    setNotice("");
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      audition.current = context;
      setPlaying(true);
      await context.resume();
      if (audition.current !== context) return;
      const source = context.createBufferSource();
      source.buffer = clip.audio;
      source.connect(context.destination);
      source.onended = () => { if (audition.current === context) stopListening(); };
      source.start();
    } catch {
      if (context && audition.current !== context) return;
      stopListening();
      setNotice("浏览器无法试听，请检查本机音频输出。");
    }
  }

  return <section ref={section} className={styles.voice} aria-label="短片配音">
    <strong>短片配音（选填）</strong>
    <p>选择本机中文配音，或点击录音跟着短片讲解。录音时从头播放，片尾自动停止。音频只在本页处理，不上传。</p>
    <div className={styles.actions}>
      {phase === "idle" ? <>
        <input type="file" hidden ref={input} accept="audio/*,.m4a,.wav,.mp3,.ogg,.webm" aria-label="选择配音音频" disabled={disabled}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file || disabled || active.current) return;
            stopListening();
            setNotice("");
            const take: Take = {};
            active.current = take;
            void decode(take, file, file.name);
          }} />
        <button type="button" className="action-button" disabled={disabled} onClick={() => input.current?.click()}>选择配音文件</button>
        <button type="button" className="action-button" disabled={disabled || !(duration > 0)} onClick={begin}>开始录音</button>
        {clip && <>
          <button type="button" className="action-button" disabled={disabled} onClick={listen}>{playing ? "停止试听" : "试听配音"}</button>
          <button type="button" className="action-button" disabled={disabled} onClick={() => update(null)}>移除配音</button>
        </>}
      </> : <>
        {phase === "recording" && <button type="button" className="action-button" onClick={() => { if (active.current) finish(active.current); }}>停止录音</button>}
        <button type="button" className="action-button" onClick={() => cancel()}>{phase === "decoding" ? "取消读取" : "取消录音"}</button>
        <span>{phase === "permission" ? "等待麦克风授权" : phase === "decoding" ? "正在读取音频" : `录音中 · ${elapsed.toFixed(1)} / ${duration} 秒`}</span>
      </>}
    </div>
    {clip && <p role="status">已选配音　{clip.name} · {clip.audio.duration.toFixed(1)} 秒</p>}
    {clip && clip.audio.duration > duration && <p className={styles.warning}>配音超出短片时长，片尾之后的声音不会导出。</p>}
    {notice && <p className={styles.warning} role="alert">{notice}</p>}
  </section>;
}
