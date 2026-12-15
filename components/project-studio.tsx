"use client";

import { Activity, useMemo, useState } from "react";
import { ArchitectureBuilder } from "./architecture-builder";
import type { ProjectShot } from "@/lib/project-scene";
import { excerptError, projectExcerpts, projectShot } from "@/lib/project-script";
import { ProjectPlayer } from "./project-player";
import { ProjectDownload } from "./project-download";
import { ProjectDefense } from "./project-defense";
import { ProjectArchitecture } from "./project-architecture";
import { ProjectPortfolio } from "./project-portfolio";
import { SkillGalaxy } from "./skill-galaxy";
import { CareerReel } from "./career-reel";
import styles from "./project-studio.module.css";

export default function ProjectStudio({ content, demo, job }: { content: string; demo: boolean; job: string }) {
  const suggestions = useMemo(() => projectExcerpts(content), [content]);
  const [selected, setSelected] = useState(() => demo ? suggestions.slice(0, 3) : suggestions.slice(0, 1));
  const [excerpt, setExcerpt] = useState("");
  const [mode, setMode] = useState("片段与视频");
  const [built, setBuilt] = useState<ProjectShot[] | null>(null);
  const [openedBuilder, setOpenedBuilder] = useState(false);
  const shots = useMemo(() => selected.map(projectShot), [selected]);
  const custom = selected.filter(text => !suggestions.includes(text));
  const text = excerpt.trim();
  const issue = excerptError(content, text) || (selected.includes(text) ? "已选中这段原文。" : "");

  function toggle(value: string) {
    setBuilt(null);
    setSelected(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  }

  return <div className={styles.studio}>
    <nav className={styles.modes} aria-label="讲解室工具">
      {["片段与视频", "技能星球", "个人宣传片", "架构演示", "架构搭建", "项目答辩", "作品集"].map(label =>
        <button key={label} type="button" disabled={!shots.length && (["架构演示", "个人宣传片", "作品集"].includes(label) || (label === "项目答辩" && !built))}
          aria-pressed={mode === label} onClick={() => {
            if (label === "架构搭建") setOpenedBuilder(true);
            setMode(label);
          }}>{label}</button>)}
    </nav>
    {mode === "个人宣传片" && <CareerReel shots={shots} demo={demo} />}
    {mode === "技能星球" && <SkillGalaxy content={content} job={demo ? "要求 Python，FastAPI 或 Django，Redis，PostgreSQL，Kubernetes。AWS 优先" : job} />}
    {openedBuilder && <Activity mode={mode === "架构搭建" ? "visible" : "hidden"}>
      <ArchitectureBuilder shots={shots} onInvalidate={() => setBuilt(null)} onPresent={nodes => {
        setBuilt(nodes);
        setMode("项目答辩");
      }} />
    </Activity>}
    {mode === "项目答辩" && <>
      {built && <p>当前使用你确认的架构示意。{shots.length > 0 &&
        <button type="button" className="text-button" onClick={() => setBuilt(null)}>改用简历片段</button>}</p>}
      <ProjectDefense shots={built ?? shots} />
    </>}
    {mode === "作品集" && <ProjectPortfolio shots={shots} />}
    {mode === "架构演示" && <ProjectArchitecture shots={shots} />}
    {mode === "片段与视频" && <div className={styles.workspace}>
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
