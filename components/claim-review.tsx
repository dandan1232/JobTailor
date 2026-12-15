"use client";

import { useMemo, useState } from "react";
import { reviewClaims } from "@/lib/claim-review";
import styles from "./experience-coach.module.css";

type Props = { content: string; onPreview: (value: string) => void };

export function ClaimReview({ content, onPreview }: Props) {
  const items = useMemo(() => reviewClaims(content), [content]);
  const [open, setOpen] = useState(false);
  return <details className={styles.coach} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>简历表述自查<span>{items.length ? items.length + " 行值得准备追问" : "暂未识别到常见强表述"}</span></summary>
    {open && <div className={styles.body}>
      <p>这些话在面试时可能被追问。检查只在本机匹配常见用词，不能判断经历真假，也不会影响评分或下载。</p>
      {items.length ? <ClaimEditor key={content} content={content} items={items} onPreview={onPreview} /> :
        <p>也可以自己检查每段经历能否说清个人贡献、实际做法和成果依据。</p>}
    </div>}
  </details>;
}

function ClaimEditor({ content, onPreview, items }: Props & { items: ReturnType<typeof reviewClaims> }) {
  const [selected, setSelected] = useState(0);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const item = items[selected];
  const revised = edits[selected] ?? item.line;
  const tooLong = content.length - item.line.length + revised.length > 60_000;
  return <>
    <label className={styles.field}>选择要核对的原句
      <select value={selected} onChange={event => setSelected(Number(event.target.value))}>
        {items.map(({ line, index }, i) => <option key={index} value={i}>第 {index + 1} 行 · {line.trim().slice(0, 48)}</option>)}
      </select>
    </label>
    <div className={styles.preview}><strong>草稿原句</strong><p>{item.line}</p></div>
    {item.cues.map(({ tag, phrase, ask, tip }) => <div key={tag}>
      <strong>{tag} · 「{phrase}」</strong>
      <p>{ask}</p><p>{tip}</p>
    </div>)}
    <label className={styles.field}>核实后修改这一行
      <textarea rows={3} value={revised} onChange={event => setEdits({ ...edits, [selected]: event.target.value })} />
    </label>
    {tooLong && <p role="alert">修改后超过 60,000 字，请先精简。</p>}
    <div className="draft-controls">
      <button className="action-button" type="button" disabled={tooLong || !revised.trim() || item.line === revised}
        onClick={() => {
          const lines = content.split("\n");
          lines[item.index] = revised;
          onPreview(lines.join("\n"));
        }}>对照这条修改</button>
      <span>只预览选中行的修改，其他行保持原样。</span>
    </div>
  </>;
}
