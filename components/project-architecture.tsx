"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { drawProjectModel } from "../lib/project-geometry";
import type { ProjectShot } from "../lib/project-scene";
import styles from "./project-architecture.module.css";

const colors = { api: "#92caff", cache: "#ffad86", database: "#71e0ca", general: "#cbb5ff" };
const stepDuration = 2600;

function Model({ kind, yaw }: { kind: ProjectShot["kind"]; yaw: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 600, 432);
    ctx.save();
    ctx.translate(300, 287);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    drawProjectModel(ctx, kind, 2, Math.PI / 4 + yaw * Math.PI / 180, 0.54, colors[kind], 0);
    ctx.restore();
  }, [kind, yaw]);
  return <canvas ref={canvas} width={600} height={432} aria-hidden="true" />;
}

// Turn around the outside of the last node so the downward link clears its label.
function Link({ turn, moving, passed }: { turn: boolean; moving: boolean; passed: boolean }) {
  return <svg aria-hidden="true" className={turn ? styles.turn : styles.link}
    data-moving={moving} data-passed={passed} viewBox="0 0 100 100" preserveAspectRatio="none">
    <path pathLength={100} d={turn ? "M0 1 H70 Q95 1 95 12 V88 Q95 99 70 99 H0" : "M0 50 H100"} />
    <path d={turn ? "M80 42 L95 50 L110 42" : "M38 16 L59 50 L38 84"} />
  </svg>;
}

function RequestPath({ shots }: { shots: ProjectShot[] }) {
  const [order, setOrder] = useState(() => shots.map((_, index) => index));
  const [included, setIncluded] = useState(() => shots.map(() => true));
  const [confirmed, setConfirmed] = useState(false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [yaw, setYaw] = useState(0);
  const ids = order.filter(id => included[id]);
  const columns = ids.length === 4 ? 2 : Math.min(3, ids.length);
  const selected = shots[ids[step]];
  const last = ids.length - 1;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setStep(step + 1);
      if (step + 1 >= last) setPlaying(false);
    }, stepDuration);
    return () => window.clearTimeout(timer);
  }, [playing, step, last]);

  function showStep(index: number) {
    setPlaying(false);
    setStep(index);
  }

  function resetPath() {
    setConfirmed(false);
    showStep(0);
  }

  function move(from: number, to: number) {
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    setOrder(next);
    resetPath();
  }

  return <section aria-label="请求路径演示" className={styles.room}>
    <div className={styles.layout}>
      <div className={styles.preview}>
        <div className={styles.tools}>
          <strong>{confirmed ? "已确认的请求路径" : "节点预览 · 关系未核对"}</strong>
          <label>视角
            <input type="range" min="-40" max="40" value={yaw} aria-label="旋转视角" aria-valuetext={yaw + " 度"}
              onChange={event => setYaw(event.target.valueAsNumber)} />
          </label>
          <button type="button" disabled={!yaw} onClick={() => setYaw(0)} aria-label="重置视角"><RotateCcw size={16} /></button>
        </div>
        {selected ? <>
          <div className={styles.stage} role="group" aria-label="选择节点查看原文"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {ids.map((id, index) => {
              const row = Math.floor(index / columns);
              const reverse = row % 2 === 1;
              const column = index % columns;
              return <button type="button" key={id} className={styles.node}
                style={{ gridRow: row + 1, gridColumn: reverse ? columns - column : column + 1 }}
                data-reverse={reverse} aria-pressed={index === step} aria-label={`查看第 ${index + 1} 个节点，${shots[id].title}`}
                onClick={() => showStep(index)}>
                <Model kind={shots[id].kind} yaw={yaw} />
                <span>{index + 1} · {shots[id].tech || shots[id].title}</span>
                {confirmed && index < last ? <Link turn={column === columns - 1}
                  moving={playing && step === index} passed={index < step} /> : null}
              </button>;
            })}
          </div>
          <div className={styles.controls}>
            <button type="button" disabled={step === 0} onClick={() => showStep(step - 1)}>
              <ChevronLeft size={16} />上一步
            </button>
            <button type="button" disabled={!confirmed} onClick={() => {
              if (step === last) setStep(0);
              setPlaying(!playing);
            }}>
              {playing ? <Pause size={16} /> : <Play size={16} />}
              {playing ? "暂停演示" : "播放请求"}
            </button>
            <button type="button" disabled={step === last} onClick={() => showStep(step + 1)}>
              下一步<ChevronRight size={16} />
            </button>
          </div>
          <div className={styles.evidence} aria-live="polite" aria-atomic="true">
            <span>节点 {step + 1} / {ids.length} · 简历原文</span>
            <strong>{selected.title}</strong>
            <blockquote>{selected.caption}</blockquote>
          </div>
        </> : <p className={styles.empty}>勾选讲解片段，预览对应的节点。</p>}
      </div>
      <div className={styles.setup}>
        <h4>选择节点，调整请求顺序</h4>
        <p>默认按讲解顺序排列。请只勾选同一次请求实际经过的节点。连线仅演示你确认的顺序。</p>
        <ol>
          {order.map((id, i) => <li key={id}>
            <label>
              <input type="checkbox" checked={included[id]} onChange={() => {
                setIncluded(included.map((value, key) => key === id ? !value : value));
                resetPath();
              }} />
              <span>{shots[id].title}</span>
            </label>
            <button type="button" aria-label={`上移 ${shots[id].title}`} disabled={i === 0} onClick={() => move(i, i - 1)}>
              <ArrowUp size={16} />
            </button>
            <button type="button" aria-label={`下移 ${shots[id].title}`} disabled={i === order.length - 1} onClick={() => move(i, i + 1)}>
              <ArrowDown size={16} />
            </button>
          </li>)}
        </ol>
        <label className={styles.confirm}>
          <input type="checkbox" checked={confirmed} disabled={ids.length < 2} onChange={event => {
            showStep(0);
            setConfirmed(event.target.checked);
          }} />
          我已核对节点和请求顺序
        </label>
        {ids.length < 2 ? <p role="status">{shots.length < 2 ? "请先在讲解室添加至少两个片段。" : "至少选择两个节点才能演示传递。"}</p> : null}
      </div>
    </div>
  </section>;
}

export function ProjectArchitecture({ shots }: { shots: ProjectShot[] }) {
  // A changed source or edited caption must invalidate the old confirmation.
  return <RequestPath key={JSON.stringify(shots)} shots={shots} />;
}
