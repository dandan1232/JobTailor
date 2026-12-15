"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { recruiterScan, scanRows } from "../lib/recruiter-view";
import styles from "./recruiter-view.module.css";

type Props = { content: string; job: string };
type Scan = ReturnType<typeof recruiterScan>;

// Measure the last visible character after browser line wrapping, including on narrow screens.
function measure(sheet: HTMLDivElement) {
  const bottom = sheet.getBoundingClientRect().bottom;
  return Array.from(sheet.children, row => {
    const node = row.firstChild!;
    const box = row.getBoundingClientRect();
    if (box.top >= bottom) return 0;
    let high = node.textContent!.length;
    if (box.bottom <= bottom) return high;
    const range = document.createRange();
    range.setStart(node, 0);
    let low = 0;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      range.setEnd(node, middle);
      if (range.getBoundingClientRect().bottom <= bottom) low = middle;
      else high = middle - 1;
    }
    return low;
  });
}

function Findings({ title, items }: { title: string; items: Scan["visible"] }) {
  return <section>
    <h4>{title}</h4>
    {!items.length && <p>没有找到对应文字。</p>}
    {items.map(item => <div key={item.label} className={styles.evidence}>
      <strong>{item.label}</strong> · {item.preferred ? "加分" : "必需"} · 第 {item.line} 行 · {["关键词", "做法线索", "做法和结果线索"][item.level]}
      <blockquote>{item.text}</blockquote>
    </div>)}
  </section>;
}

function ScanResult({ scan, recall }: { scan: Scan; recall: string }) {
  const { visible, later, missing, recalled } = scan;
  const priority = later.find(item => !item.preferred && item.level > 0) ?? later.find(item => item.level > 0) ?? later[0];
  const missed = visible.find(item => !recalled.includes(item.label));
  return <>
    <h3>扫读结果</h3>
    <p>根据模拟窗口结束时可见的文字和常见技术词判断，不代表真实招聘结论。行号对应当前草稿。</p>
    {recall.trim() && <div className={styles.note}>
      <p>你记下了「{recall.trim()}」</p>
      <p>与首屏重合的岗位要求　{recalled.join("、") || "未识别到相同关键词"}</p>
    </div>}
    {!visible.length && !later.length && !missing.length ? <p>未识别出这个岗位的技术要求。请自行核对开头是否说清了负责的工作和结果。</p> : <>
      <div className={styles.note}>
        <strong>可以先试试</strong>
        {priority ? <p>第 {priority.line} 行的 {priority.skills.join("、")} {priority.level > 0 ? "有更具体的经历。可把这条要点放到对应项目开头，再扫读一次。" : "只在靠后位置出现。如确实做过，请在相关项目开头补一句你的做法和结果。"}</p>
          : missed ? <p>第 {missed.line} 行提到了 {missed.skills.join("、")}。可以把个人动作和结果放在同一句，看看是否更容易记住。</p>
          : <p>挑一条真实项目经历，把职责、做法和可核对的结果放在一起，保留必要的上下文。</p>}
      </div>
      <Findings title="首屏可见" items={visible} />
      <Findings title="在更靠后的位置" items={later} />
      {!!missing.length && <p>全文未找到明确依据的要求有 {missing.join("、")}。只补充自己做过的内容。</p>}
    </>}
  </>;
}

function Session({ content, job, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [rows] = useState(() => scanRows(content));
  const [remaining, setRemaining] = useState(10);
  const [lengths, setLengths] = useState<number[] | null>(null);
  const [recall, setRecall] = useState("");
  const [scan, setScan] = useState<Scan | null>(null);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    const leave = () => { if (document.hidden) close(); };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", close);
      modal.close();
    };
  }, [close]);

  useEffect(() => {
    if (lengths) return;
    const deadline = performance.now() + 10_000;
    const timer = window.setInterval(() => {
      const seconds = Math.ceil((deadline - performance.now()) / 1000);
      if (seconds > 0) setRemaining(seconds);
      else if (sheet.current) setLengths(measure(sheet.current));
    }, 100);
    return () => window.clearInterval(timer);
  }, [lengths]);

  return <dialog ref={dialog} className={styles.modal} aria-label="招聘官视角模拟" onCancel={close}>
    <div className={styles.head}>
      <strong>招聘官视角模拟</strong>
      <button type="button" className="action-button" onClick={close}>退出模拟</button>
    </div>
    {!lengths ? <>
      <p role="timer">剩余 {remaining} 秒 · 留意岗位、本人做法和成果</p>
      <div className={styles.sheet} ref={sheet} aria-label="草稿首屏">
        {rows.slice(0, 30).map(row => <p key={row.line}>{row.text.slice(0, 1800)}</p>)}
      </div>
      <button type="button" className="action-button" onClick={() => setLengths(measure(sheet.current!))}>提前结束扫读</button>
    </> : scan ? <ScanResult scan={scan} recall={recall} /> : <>
      <h3 role="status">刚才记住了什么？</h3>
      <label>回想要点（选填）
        <textarea value={recall} maxLength={400} onChange={event => setRecall(event.target.value)}
          placeholder="记得哪些技术、具体做法或成果？" rows={4} />
      </label>
      <button type="button" className="action-button accept-button"
        onClick={() => setScan(recruiterScan(rows, lengths, job, recall))}>查看扫读结果</button>
    </>}
  </dialog>;
}

export function RecruiterView({ content, job }: Props) {
  const [session, setSession] = useState<{ content: string; job: string } | null>(null);
  const close = useCallback(() => setSession(null), []);
  if (session && (session.content !== content || session.job !== job)) setSession(null);
  return <details className={styles.entry}>
    <summary>招聘官视角模拟</summary>
    <p>用 10 秒看一遍当前草稿开头，再对照岗位回想。按本机窗口模拟，和实际 Word 或 PDF 排版可能不同。不上传、不改稿。</p>
    <button type="button" className="action-button" disabled={!content.trim() || !job.trim()}
      onClick={() => setSession({ content, job })}>开始 10 秒扫读</button>
    {session && <Session {...session} close={close} />}
  </details>;
}
