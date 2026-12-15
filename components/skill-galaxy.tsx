"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { orbitPage, paintOrbit, skillPlanets, type Planet } from "@/lib/skill-orbit";
import { renderMovie } from "@/lib/project-video";
import styles from "./project-studio.module.css";
import view from "./skill-galaxy.module.css";

function save(blob: Blob, extension: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "JobTailor-技能星球." + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}

export function SkillGalaxy({ content, job }: { content: string; job: string }) {
  const all = useMemo(() => skillPlanets(content, job), [content, job]);
  const [page, setPage] = useState(0);
  const [compare, setCompare] = useState(true);
  const list = compare ? all : all.filter(p => p.state === "岗位匹配" || p.state === "简历提及")
    .map(p => ({ ...p, state: "简历提及" as const }));
  const pages = Math.ceil(list.length / 8);
  return <section aria-label="技能星球">
    <div className={view.bar}>
      <label><input type="checkbox" checked={compare} onChange={e => { setCompare(e.target.checked); setPage(0); }} /> 对照目标岗位</label>
      <span>{compare ? "绿色为匹配，蓝色为其他提及，虚线为待核对项" : "只展示简历提到的技能"}</span>
      {pages > 1 && <label>选择星系 <select value={page} onChange={e => setPage(Number(e.target.value))}>
        {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i+1} / {pages}</option>)}
      </select></label>}
    </div>
    {list.length ? <Orbit key={page + String(compare)} planets={list.slice(page*8, page*8+8)} /> :
      <p>当前没有识别到可展示的技能。可以在草稿中补充实际用过的技术和项目。</p>}
  </section>;
}

function Orbit({ planets }: { planets: Planet[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const points = useRef<ReturnType<typeof paintOrbit>>([]);
  const [focus, setFocus] = useState(0);
  const [angle, setAngle] = useState(.28);
  const [zoom, setZoom] = useState(1);
  const [playing, setPlaying] = useState(false);
  const turn = useRef(angle);
  const [approved, setApproved] = useState(false);
  const [include, setInclude] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [issue, setIssue] = useState("");
  const active = useRef<AbortController | null>(null);
  const current = planets[focus];
  const busy = progress !== null;
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    const start = performance.now();
    let frame = 0;
    function draw(now: number) {
      if (!canvas.current) return;
      turn.current = (angle + (playing ? (now-start)/5000 : 0)) % (2*Math.PI);
      points.current = paintOrbit(canvas.current, planets, focus, turn.current, zoom);
      if (playing) frame = requestAnimationFrame(draw);
    }
    draw(start);
    return () => cancelAnimationFrame(frame);
  }, [focus, planets, zoom, angle, playing]);

  function select(i: number) {
    if (busy) return;
    setFocus(i); setApproved(false); setAngle(turn.current);
  }
  async function record() {
    if (!approved || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setIssue(""); setProgress(0);
    const start = turn.current;
    setAngle(start); setPlaying(false);
    try {
      const video = await renderMovie((target, t) => {
        paintOrbit(target, planets, focus, start+t*Math.PI/6, zoom);
        const g = target.getContext("2d")!;
        g.font = '600 24px "Microsoft YaHei", sans-serif';
        g.fillStyle = "#d6ecef"; g.fillText("技能星球  /  " + current.name, 36, 54);
        g.font = '20px "Microsoft YaHei", sans-serif';
        g.fillText("蓝色 · 简历提及     绿色 · 岗位匹配     虚线 · 待核对", 36, 693);
      }, 12, setProgress, controller.signal);
      if (!controller.signal.aborted) save(video.blob, video.extension);
    } catch (e) {
      if (!controller.signal.aborted) setIssue(e instanceof Error ? e.message : "视频导出失败。");
    } finally {
      active.current = null; setProgress(null);
    }
  }

  return <div className={styles.workspace}>
    <div className={styles.preview}>
      <canvas className={view.sky} ref={canvas} width="1280" height="720" aria-label="点击星球查看原句" onClick={e => {
        const el = e.currentTarget;
        const x = e.nativeEvent.offsetX*1280/el.clientWidth, y = e.nativeEvent.offsetY*720/el.clientHeight;
        const p = points.current.find(p => Math.hypot(x-p.x,y-p.y) < p.r+14);
        if (p) select(p.i);
      }} />
      <div className={view.bar}>
        <button type="button" className="action-button" disabled={busy}
          onClick={() => { setAngle(turn.current); setPlaying(!playing); }}>{playing ? "暂停公转" : "自动公转"}</button>
        <label>旋转 <input type="range" min={0} max={6.29} step={.01} disabled={busy} value={angle}
          onChange={e => { setPlaying(false); setAngle(e.target.valueAsNumber); }} /></label>
        <label>缩放 <input type="range" min={.75} max={1.12} step={.01} disabled={busy} value={zoom}
          onChange={e => { setAngle(turn.current); setZoom(e.target.valueAsNumber); }} /></label>
      </div>
      <p>点击星球切换中心。位置和大小只表示当前选择，不代表熟练程度。</p>
    </div>
    <div className={styles.picker}>
      <h3>技能与依据 <span>{planets.length} 项</span></h3>
      <div className={view.keys}>{planets.map((planet,i) => <button type="button" key={planet.name} disabled={busy}
        data-state={planet.state} aria-pressed={focus === i} onClick={() => select(i)}>{planet.name}</button>)}</div>
      <h3>{current.name} · {current.state}</h3>
      {current.lines.length ? current.lines.map(line => <p key={line}>{line}</p>) :
        <p>{current.state === "缺少依据" || current.state === "加分待核" ? "草稿中没找到这一项的明确依据，请结合岗位原文核对。" : "原句较长或可能含个人信息，请回草稿核对。"}</p>}
    </div>
    <div className={view.export}>
      <label><input type="checkbox" disabled={busy} checked={include} onChange={e => { setInclude(e.target.checked); setApproved(false); }} /> HTML 附上本组原句</label>
      {include && <div className={view.review}>{planets.flatMap(p => p.lines.map(line => <p key={p.name+line}>{p.name} · {line}</p>))}</div>}
      <label><input type="checkbox" disabled={busy} checked={approved} onChange={e => setApproved(e.target.checked)} /> 我已核对本组技能、岗位标记及导出信息</label>
      <div className="draft-controls">
        <button type="button" className="action-button" disabled={!approved || busy} onClick={() => {
          const html = orbitPage(planets.map(p => include ? p : { ...p, lines: [] }), focus);
          save(new Blob([html], { type: "text/html;charset=utf-8" }), "html");
        }}>下载交互星图 HTML</button>
        {progress === null ? <button type="button" disabled={!approved} className="action-button" onClick={record}>导出 12 秒星球视频</button> :
          <><progress value={progress} max={1} /><button type="button" className="text-button" onClick={() => active.current?.abort()}>取消生成</button></>}
      </div>
      {issue && <p role="alert">{issue}</p>}
    </div>
  </div>;
}
