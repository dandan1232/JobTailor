"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play, RotateCcw } from "lucide-react";
import { duration, modes, simulationAt, simulationRoute, type SimulationMode, type SimulationNode } from "../lib/architecture-simulation";
import { makeSimulationPainter } from "../lib/architecture-simulation-scene";
import { recordSimulation } from "../lib/architecture-recording";
import styles from "./architecture-simulation.module.css";

export function ArchitectureSimulation({ nodes, yaw }: { nodes: SimulationNode[]; yaw: number }) {
  const [mode, setMode] = useState<SimulationMode>(modes[0]);
  const [demo, setDemo] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<ReturnType<typeof makeSimulationPainter> | null>(null);
  const active = useRef<AbortController | null>(null);
  const route = useMemo(() => simulationRoute(mode, demo ? [] : nodes), [mode, demo, nodes]);
  const state = simulationAt(mode, time);

  useEffect(() => {
    try { painter.current = makeSimulationPainter(canvas.current!, mode, route, yaw); }
    catch { painter.current = null; }
    return () => { active.current?.abort(); };
  }, [mode, route, yaw]);

  useEffect(() => {
    if (recording) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    painter.current?.(time, reduced);
  }, [mode, route, time, yaw, recording]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = 0;
    function tick(now: number) {
      if (now - last >= 1000 / 24) {
        const dt = (now - last) * speed / 1000;
        last = now;
        setTime(previous => Math.min(previous + dt, duration));
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed]);

  if (playing && time >= duration) setPlaying(false);

  function seek(value: number) {
    setPlaying(false);
    setTime(value);
    setMessage("");
  }

  async function download() {
    if (!painter.current || !canvas.current) return setMessage("浏览器无法录制当前画面。");
    const controller = new AbortController();
    active.current = controller;
    seek(0);
    setRecording(true);
    try {
      const video = await recordSimulation(canvas.current, painter.current, speed, controller.signal, setTime);
      if (controller.signal.aborted) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(video.blob);
      link.download = `JobTailor-架构模拟-${mode}.${video.extension}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
      setMessage("已生成模拟视频，下载已开始。");
    } catch (error) {
      setMessage(controller.signal.aborted ? "已取消录制。" : error instanceof Error ? error.message : "录制失败，请重试。");
    } finally {
      active.current = null;
      setRecording(false);
    }
  }

  return <section className={styles.lab} aria-label="架构故障模拟">
    <div className={styles.modes} role="group" aria-label="模拟场景">
      {modes.map(value => <button key={value} type="button" disabled={recording}
        aria-pressed={mode === value} onClick={() => { seek(0); setMode(value); }}>{value}</button>)}
    </div>
    <div className={styles.source}>
      <p>{route.need ? nodes.length && !demo ? `当前路径需要${route.need}，本次使用示例路径。` : "使用示例路径。"
        : "使用已搭建的路径。"} 观察节点 · {route.path[route.focus].title}</p>
      {nodes.length > 0 && (!route.need || demo) && <button type="button" disabled={recording}
        onClick={() => { seek(0); setDemo(!demo); }}>{demo ? "使用我的路径" : "切换到示例"}</button>}
    </div>
    <canvas ref={canvas} width="1280" height="720" role="img"
      aria-label={`${mode}模拟，${route.path.map(node => node.title).join(" → ")}`} />
    <div className={styles.scrub}>
      <button type="button" disabled={recording} onClick={() => {
        if (time >= duration) setTime(0);
        setPlaying(!playing);
      }}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? "暂停模拟" : "播放模拟"}</button>
      <button type="button" disabled={recording} aria-label="回到模拟起点" onClick={() => seek(0)}><RotateCcw size={16} /></button>
      <input type="range" min={0} max={duration} step={0.1} value={time} aria-label="模拟进度" disabled={recording}
        onChange={event => seek(event.target.valueAsNumber)} />
      <span>{time.toFixed(1)} / {duration} 秒</span>
      <select value={speed} aria-label="模拟倍速" disabled={recording} onChange={event => setSpeed(Number(event.target.value))}>
        {[0.5, 1, 2].map(value => <option key={value} value={value}>{value}×</option>)}
      </select>
    </div>
    <div className={styles.stats}>
      <span>流入 <b>{state.incoming}</b> / 秒</span>
      <span>处理上限 <b>{state.capacity}</b> / 秒</span>
      <span>完成 <b>{state.completed}</b> / 秒</span>
      <span>积压 <b>{state.backlog}</b></span>
    </div>
    <div className={styles.story} aria-live="polite"><strong>{state.phase}</strong>{state.explanation}</div>
    <div className={styles.export}>
      <p>数据为模拟值，假设请求不会丢失或重试。视频仅在本机录制，包含节点名称，请先核对。按当前倍速从头录制，共 {duration / speed} 秒。</p>
      {recording ? <button type="button" onClick={() => active.current?.abort()}>取消录制</button>
        : <button type="button" onClick={download}><Download size={16} />录制并下载视频</button>}
    </div>
    <p role="status">{recording ? "录制中，请保持页面可见。" : message}</p>
  </section>;
}
