"use client";

import { useEffect, useRef, useState } from "react";
import { analyzeContribution, parseLocalLog, publicCommits, repositoryPath, type Contribution } from "@/lib/github-experience";
import styles from "./experience-coach.module.css";
import view from "./github-experience.module.css";

type Props = { content: string; onPreview: (value: string) => void };

export function GitHubExperience(props: Props) {
  const [open, setOpen] = useState(false);
  return <details className={styles.coach} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>从 GitHub 挖掘经历<span>从自己的提交找项目素材</span></summary>
    {open && <Source {...props} />}
  </details>;
}

function Source(props: Props) {
  const [local, setLocal] = useState(false);
  const [repo, setRepo] = useState("");
  const [user, setUser] = useState("");
  const [log, setLog] = useState("");
  const [rows, setRows] = useState<Contribution[]>([]);
  const [selected, setSelected] = useState<Contribution | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  function reset() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setRows([]);
    setSelected(null);
    setError("");
  }

  async function read(item?: Contribution) {
    if (pending.current) return;
    setSelected(null);
    setError("");
    if (!item) setRows([]);
    if (local) {
      if (item) return setSelected(item);
      const commits = parseLocalLog(log);
      if (!commits.length) setError("没有识别到提交，请复制下方命令输出的完整记录。");
      return setRows(commits);
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const records = await publicCommits(repo, user.trim(), controller.signal, item?.sha);
      if (controller.signal.aborted) return;
      if (item) setSelected(records[0]);
      else setRows(records);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error && err.name === "Error" ? err.message : "连接 GitHub 失败或超时，请重试或粘贴本地记录。");
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return <div className={styles.body}>
    <div className="draft-controls">
      <button type="button" className="action-button" aria-pressed={!local}
        onClick={() => { if (local) { reset(); setLocal(false); } }}>GitHub 公开仓库</button>
      <button type="button" className="action-button" aria-pressed={local}
        onClick={() => { if (!local) { reset(); setLocal(true); } }}>粘贴本地记录</button>
    </div>
    {local ? <>
      <p>私有项目可在自己的仓库运行以下只读命令。把作者名换成你的 Git 提交作者，检查输出后再粘贴。记录只在本页处理。</p>
      <code className={view.command}>{'git log -30 --no-merges --author="你的作者名" --format="%H%x09%as%x09%s" --name-only'}</code>
      <label className={styles.field}>本地提交记录
        <textarea rows={4} maxLength={100_000} value={log} onChange={event => { reset(); setLog(event.target.value); }} />
      </label>
    </> : <>
      <p>点击读取后，浏览器会向 GitHub 发送仓库和用户名，查询默认分支最近 30 条作者记录。选择一条时再读取该提交详情。不会发送简历、岗位或登录凭据。</p>
      <div className={view.fields}>
        <label className={styles.field}>公开仓库
          <input autoComplete="off" maxLength={180} value={repo} placeholder="owner/repo 或 GitHub 仓库网址"
            onChange={event => { reset(); setRepo(event.target.value); }} />
        </label>
        <label className={styles.field}>GitHub 用户名
          <input autoComplete="off" maxLength={39} value={user} placeholder="你的账号名"
            onChange={event => { reset(); setUser(event.target.value); }} />
        </label>
      </div>
    </>}
    <div className="draft-controls">
      {busy ? <button className="text-button" type="button" onClick={() => pending.current?.abort()}>取消读取</button> :
        <button type="button" className="action-button" disabled={local ? !log.trim() : !repo.trim() || !user.trim()}
          onClick={() => read()}>{local ? "解析本地记录" : "读取我的提交"}</button>}
      {busy && <span role="status">正在读取 GitHub…</span>}
      <span>收起工具会清空本次输入和读取结果。</span>
    </div>
    {error && <p className={styles.warning} role="alert">{error}</p>}
    {!!rows.length && <>
      <strong>选择一条贡献 · {rows.length} 条记录</strong>
      <div className={view.list}>
        {rows.map((item, index) => <button key={index} type="button" disabled={busy} aria-pressed={selected?.sha === item.sha}
          onClick={() => read(item)}>
          <small>{item.date} · {item.sha.slice(0, 7)}</small>
          {item.subject}
        </button>)}
      </div>
    </>}
    {selected && <Evidence {...props} key={selected.sha} item={selected} repository={local ? "" : repositoryPath(repo)} />}
  </div>;
}

function Evidence({ item, repository, content, onPreview }: Props & { item: Contribution; repository: string }) {
  const facts = analyzeContribution(item);
  const [action, setAction] = useState(facts.action);
  const [result, setResult] = useState("");
  const [checked, setChecked] = useState(false);
  const work = action.trim().replace(/[，。,;；]+$/, "");
  const entry = "• " + work + (result.trim() ? "，" + result.trim() : "");
  const next = content + (content && !content.endsWith("\n") ? "\n" : "") + entry;
  const issue = next.length > 60_000 ? "添加后草稿超过 60,000 字，请先精简。" :
    work && content.includes(entry.slice(2)) ? "正文中已包含这段经历。" : "";
  return <>
    <div className={styles.preview}>
      <strong>{facts.kind} · {repository
        ? <a className={view.link} href={"https://github.com/" + repository + "/commit/" + item.sha}
            rel="noreferrer noopener" target="_blank">核对原提交 {item.sha.slice(0, 7)}</a> : item.sha.slice(0, 10)}</strong>
      <p>{item.subject}</p>
    </div>
    {facts.tech.length > 0 && <p>文件名提示可能用到了 {facts.tech.join("、")}。请核实你实际使用了哪些技术。</p>}
    <p>面试追问 · {facts.question}</p>
    <label className={styles.field}>我负责的改动
      <input value={action} maxLength={320} onChange={event => { setChecked(false); setAction(event.target.value); }} />
    </label>
    <label className={styles.field}>实际效果（选填）
      <input value={result} maxLength={320} placeholder="只填有依据的结果" onChange={event => { setChecked(false); setResult(event.target.value); }} />
    </label>
    <div className={styles.preview}><strong>正文末尾预览</strong><p>{work ? entry : "请先填写你负责的改动。"}</p></div>
    {issue && <p role="alert">{issue}</p>}
    <label className={view.confirm}><input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} />
      我已核对提交和本人贡献</label>
    <div className="draft-controls">
      <button className="action-button" type="button" disabled={!work || !checked || !!issue}
        onClick={() => onPreview(next)}>查看 GitHub 经历对照</button>
      <span>只带入预览中的文字，请移除内部信息。</span>
    </div>
  </>;
}
