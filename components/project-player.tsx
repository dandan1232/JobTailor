"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { paintProjectFrame, type ProjectShot } from "@/lib/project-scene";
import { practiceQuestions } from "@/lib/project-script";
import { InterviewPractice } from "./interview-practice";
import styles from "./project-studio.module.css";

function clock(time: number) {
  return "00:" + String(Math.floor(time)).padStart(2, "0");
}

function Practice({ shot }: { shot: ProjectShot }) {
  const questions = practiceQuestions(shot);
  const [index, setIndex] = useState(0);
  const [question, tip] = questions[index];
  return <div className={styles.practice}>
    <small>面试官追问</small>
    <h3 aria-live="polite">{question}</h3>
    <div className="draft-controls">
      <button type="button" className="text-button" onClick={() => setIndex((index + 1) % questions.length)}>换一题</button>
      <details key={index}><summary>看答题提示和原文</summary>
        <p>{tip}</p><blockquote>{shot.caption}</blockquote>
      </details>
    </div>
    <InterviewPractice key={index} shot={shot} question={question} />
  </div>;
}

export function ProjectPlayer({ shots }: { shots: ProjectShot[] }) {
  const duration = shots.length * 8;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [practice, setPractice] = useState(false);
  const start = useRef(0);
  const angle = useRef(0);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const index = Math.min(shots.length - 1, Math.floor(time / 8));
  const current = shots[index];

  useEffect(() => {
    const canvas = canvasRef.current!;
    const resize = () => {
      const width = canvas.clientWidth;
      const vertical = width < 500;
      canvas.width = Math.min(1920, Math.round(width * Math.max(2, window.devicePixelRatio)));
      canvas.height = Math.round(canvas.width * (vertical ? 1.25 : 9 / 16));
      paintProjectFrame(canvas, shots, Number(canvas.dataset.time), angle.current);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => observer.disconnect();
  }, [shots]);

  useEffect(() => {
    paintProjectFrame(canvasRef.current!, shots, time, angle.current);
  }, [shots, time]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = (now: number) => {
      const elapsed = Math.max(0, (now - start.current) / 1000);
      setTime(Math.min(elapsed, duration));
      if (elapsed >= duration) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    const pauseHidden = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange", pauseHidden);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", pauseHidden);
    };
  }, [duration, playing]);

  function seek(next: number) {
    setPlaying(false);
    setTime(next);
  }

  return <>
    <div className={styles.stage}>
      <canvas ref={canvasRef} data-time={time} aria-label={current.title + "。 " + current.caption}
        onPointerDown={event => {
          drag.current = { x: event.clientX, angle: angle.current };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          if (!drag.current) return;
          angle.current = Math.max(-0.5, Math.min(0.5, drag.current.angle + (event.clientX - drag.current.x) / 160));
          paintProjectFrame(event.currentTarget, shots, time, angle.current);
        }}
        onLostPointerCapture={() => { drag.current = null; }} />
    </div>
    <div className={styles.controls}>
      <button type="button" className={styles.play} aria-label={playing ? "暂停讲解" : "播放讲解"} onClick={() => {
        setPractice(false);
        start.current = performance.now() - (time >= duration ? 0 : time * 1000);
        setPlaying(!playing);
      }}>{playing ? <Pause size={17} /> : time >= duration ? <RotateCcw size={17} /> : <Play size={17} />}</button>
      <span>{clock(time)}</span>
      <input type="range" aria-label="讲解进度（秒）" min={0} max={duration} step={0.1} value={time}
        onChange={event => seek(event.target.valueAsNumber)} />
      <span>{clock(duration)}</span>
      <button type="button" className="action-button" aria-expanded={practice}
        onClick={() => { setPlaying(false); setPractice(!practice); }}>练追问</button>
    </div>
    <div className={styles.chapters}>
      {shots.map((shot, i) => <button key={shot.caption} type="button" aria-pressed={i === index} onClick={() => seek(i * 8)}>
        0{i + 1}　{shot.tech === "项目经历" ? shot.title : shot.tech}
      </button>)}
    </div>
    {practice ? <Practice key={index} shot={current} /> :
      <p className={styles.tip}>左右拖动画面可旋转模型。点击「练追问」，练习讲清这段经历。</p>}
  </>;
}
