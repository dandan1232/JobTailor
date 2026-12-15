"use client";

import { useMemo, useState } from "react";
import { excerptError, projectExcerpts, projectShot } from "@/lib/project-script";
import { ProjectPlayer } from "./project-player";
import { ProjectDownload } from "./project-download";
import { ProjectDefense } from "./project-defense";
import { ProjectArchitecture } from "./project-architecture";
import { ProjectPortfolio } from "./project-portfolio";
import styles from "./project-studio.module.css";

export default function ProjectStudio({ content, demo }: { content: string; demo: boolean }) {
  const suggestions = useMemo(() => projectExcerpts(content), [content]);
  const [selected, setSelected] = useState(() => demo ? suggestions.slice(0, 3) : suggestions.slice(0, 1));
  const [excerpt, setExcerpt] = useState("");
  const [mode, setMode] = useState("片段与视频");
  const shots = useMemo(() => selected.map(projectShot), [selected]);
  const custom = selected.filter(text => !suggestions.includes(text));
  const text = excerpt.trim();
  const issue = excerptError(content, text) || (selected.includes(text) ? "已选中这段原文。" : "");

  function toggle(value: string) {
    setSelected(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  }

  return <div className={styles.studio}>
    <nav className={styles.modes} aria-label="讲解室工具">
      {["片段与视频", "架构演示", "项目答辩", "作品集"].map(label =>
        <button key={label} type="button" disabled={label !== "片段与视频" && !shots.length}
          aria-pressed={mode === label} onClick={() => setMode(label)}>{label}</button>)}
    </nav>
    {mode === "项目答辩" ? <ProjectDefense shots={shots} /> :
      mode === "作品集" ? <ProjectPortfolio shots={shots} /> :
      mode === "架构演示" ? <ProjectArchitecture shots={shots} /> : <div className={styles.workspace}>
      <div className={styles.preview}>
        {shots.length ? <div key={JSON.stringify(selected)}>
          <ProjectPlayer shots={shots} />
          <ProjectDownload shots={shots} />
        </div> :
          <div className={styles.empty}>选择一段经历，或从草稿摘录原文，生成讲解。</div>}
      </div>
      <aside className={styles.picker} aria-label="选择经历">
        <h3>讲解片段 <span>{shots.length} / 6</span></h3>
        <p>按勾选顺序播放，每段 8 秒。先核对字幕，避免包含联系方式和公司机密。</p>
        <div className={styles.list}>
          {[...suggestions, ...custom].map(text => {
            const order = selected.indexOf(text);
            return <label key={text}>
              <input type="checkbox" checked={order >= 0} disabled={order < 0 && shots.length >= 6} onChange={() => toggle(text)} />
              <span>{order >= 0 && <b>0{order + 1} · </b>}{text}</span>
            </label>;
          })}
        </div>
        <details open={!suggestions.length}>
          <summary>从草稿摘录其他片段</summary>
          <pre>{content}</pre>
          <label>原文片段（最多 72 字）<textarea rows={3} value={excerpt}
            onChange={event => setExcerpt(event.target.value)} /></label>
          {text && issue && <p role="status">{issue}</p>}
          <button type="button" className="action-button" disabled={!!issue || shots.length >= 6}
            onClick={() => { toggle(text); setExcerpt(""); }}>加入讲解</button>
        </details>
      </aside>
    </div>}
  </div>;
}
