"use client";

import { useState } from "react";
import styles from "./experience-coach.module.css";

type Props = {
  gaps: { skill: string; suggestion: string }[];
  content: string;
  onPreview: (content: string) => void;
};

const comparable = (text: string) => text.replace(/^\s*[-•·*]\s*/, "").replace(/[\s，。,]+/g, "").replace(/\.$/, "");

export function ExperienceCoach({ gaps, content, onPreview }: Props) {
  const [started, setStarted] = useState(false);
  const [topic, setTopic] = useState(gaps[0]?.skill ?? "");
  const gap = gaps.find((item) => item.skill === topic);
  const skill = gap?.skill ?? "";

  return <details className={styles.coach} onToggle={() => setStarted(true)}>
    <summary>经历挖掘<span>把做过的事写进简历</span></summary>
    {started && <div className={styles.body}>
      {gaps.length > 0 && <label className={styles.field}>从初次诊断的缺口开始，或自选项目
        <select value={skill} onChange={(event) => setTopic(event.target.value)}>
          {gaps.map((item, index) => <option key={index} value={item.skill}>{item.skill}</option>)}
          <option value="">自选项目</option>
        </select>
      </label>}
      {gap && <p>{gap.suggestion}</p>}
      <ExperienceEntry key={skill} content={content} skill={skill} onPreview={onPreview} />
    </div>}
  </details>;
}

function ExperienceEntry({ skill, content, onPreview }: Omit<Props, "gaps"> & { skill: string }) {
  const [answer, setAnswer] = useState("");
  const [project, setProject] = useState("");
  const [action, setAction] = useState("");
  const [outcome, setOutcome] = useState("");
  const [anchor, setAnchor] = useState({ index: -1, text: "" });
  const confirmed = answer === "yes";
  const lines = content.split("\n");
  const selected = lines[anchor.index] === anchor.text ? anchor.index : -1;
  const work = action.trim().replace(/[，。；,;]+$/, "");
  const result = outcome.trim();
  const ready = confirmed && Boolean(comparable(work) && comparable(result));
  const entry = `• ${project.trim() ? project.trim() + "：" : ""}${work}，${result}`;
  const phrase = comparable(work + result);
  const duplicate = ready && lines.some((line) => comparable(line).includes(phrase));
  const next = [...lines];
  next.splice(selected === -1 ? lines.length : selected + 1, 0, entry);
  const proposed = content.trim() ? next.join("\n") : entry;
  const issue = duplicate ? "草稿中已有这段经历，请核对后再添加。" :
    proposed.length > 60_000 ? "添加后将超过正文 60,000 字上限，请先精简。" : "";

  return <>
    <fieldset className={styles.choice}>
      <legend>{skill ? `你在实际项目中用过 ${skill} 吗？` : "你亲自参与过这个项目吗？"}</legend>
      <label><input type="radio" name="experience" checked={confirmed} onChange={() => setAnswer("yes")} />做过</label>
      <label><input type="radio" name="experience" checked={answer === "skip"} onChange={() => setAnswer("skip")} />没做过或不确定</label>
    </fieldset>
    {answer === "skip" && <p role="status">先跳过这项，草稿保持不变。可以换一个项目继续。</p>}
    {confirmed && <>
      <label className={styles.field}>项目名称（选填）
        <input value={project} maxLength={80} placeholder="已有项目标题时可留空" onChange={(event) => setProject(event.target.value)} />
      </label>
      <label className={styles.field}>你具体做了什么？
        <input value={action} maxLength={320} placeholder={skill ? `写清你如何使用 ${skill}` : "写清你负责的部分和具体做法"} onChange={(event) => setAction(event.target.value)} />
      </label>
      <label className={styles.field}>带来了什么结果？
        <input value={outcome} maxLength={320} placeholder="没有准确数字时，描述能核实的变化" onChange={(event) => setOutcome(event.target.value)} />
      </label>
      <label className={styles.field}>插入位置
        <select value={selected} onChange={(event) => {
          const index = Number(event.target.value);
          setAnchor({ index, text: lines[index] ?? "" });
        }}>
          <option value={-1}>正文末尾</option>
          {lines.map((line, index) => line.trim() && <option key={index} value={index}>第 {index + 1} 行后 · {line.trim().slice(0, 48)}</option>)}
        </select>
      </label>
      <div className={styles.preview}>
        <strong>新增经历预览</strong>
        <p>{ready ? entry : "填好做法和结果后，这里会显示完整的一句话。"}</p>
      </div>
      {ready && issue && <p className={styles.warning} role="status">{issue}</p>}
      <div className="draft-controls">
        <button className="action-button" type="button" disabled={!ready || Boolean(issue)} onClick={() => onPreview(proposed)}>查看全文对照</button>
        <span>只使用你填写的内容，确认后才会写入草稿。</span>
      </div>
    </>}
  </>;
}
