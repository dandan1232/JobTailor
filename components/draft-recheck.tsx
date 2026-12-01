"use client";

import { AlertTriangle, CheckCircle2, LoaderCircle, ScanSearch } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { parseAnalysisEvent, type AnalysisRequirement, type AnalysisSummary } from "@/lib/analysis-validation";

type Props = {
  content: string;
  jobDescription: string;
  baseline: AnalysisSummary | null;
  busy: boolean;
  analysisMode?: AnalysisSummary["analysis_mode"];
};

type RecheckState = { content: string; jobDescription: string } & (
  | { status: "pending" | "cancelled" }
  | { status: "error"; message: string }
  | { status: "done"; summary: AnalysisSummary }
);

function readSummary(body: string): AnalysisSummary {
  let summary: AnalysisSummary | null = null;
  let done = false;
  for (const line of body.split("\n")) {
    if (!line.trim()) continue;
    if (done) throw new Error("复查结果包含多余数据，请重试。");
    let row: unknown;
    try { row = JSON.parse(line); }
    catch { throw new Error("复查结果格式有误，请重试。"); }
    const event = parseAnalysisEvent(row);
    if (event.type === "error") throw new Error(event.detail);
    if (event.type === "summary") {
      if (summary) throw new Error("复查返回了重复的结果，请重试。");
      summary = event.data;
    } else if (event.type === "done") {
      done = true;
    }
  }
  if (!summary || !done) throw new Error("复查结果未完整返回，请重试。");
  return summary;
}

const requirementKey = (item: AnalysisRequirement) => `${item.importance ?? "required"}:${item.label.trim().replace(/\s+/g, " ").toLowerCase()}`;

function groupRequirements(summary: AnalysisSummary, baseline: AnalysisSummary | null) {
  const groups: Record<string, AnalysisRequirement[]> = {
    "新补齐": [], "仍待补充": [], "复查后缺少证据": [], "当前已达标": [], "当前待补充": [],
  };
  const previous = baseline?.analysis_mode === summary.analysis_mode ? baseline.requirements : [];
  const ordered = [...summary.requirements].sort((a, b) => Number(a.importance === "preferred") - Number(b.importance === "preferred"));
  for (const item of ordered) {
    const key = requirementKey(item);
    const matches = previous.filter((candidate) => requirementKey(candidate) === key);
    const prior = matches.length === 1 && ordered.filter((candidate) => requirementKey(candidate) === key).length === 1 ? matches[0] : undefined;
    if (item.status === "pass") {
      groups[prior?.status === "missing" ? "新补齐" : "当前已达标"].push(item);
    } else {
      groups[prior?.status === "missing" ? "仍待补充" : prior?.status === "pass" ? "复查后缺少证据" : "当前待补充"].push(item);
    }
  }
  return Object.entries(groups).filter(([, requirements]) => requirements.length);
}

export function DraftRecheck({ content, jobDescription, baseline, busy, analysisMode }: Props) {
  const [state, setState] = useState<RecheckState | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const matchesInput = state?.content === content && state.jobDescription === jobDescription;
  if (state && !matchesInput) setState(null);
  const current = matchesInput ? state : null;
  const pending = current?.status === "pending";
  const summary = current?.status === "done" ? current.summary : null;
  const ready = Boolean(content.trim() && jobDescription.trim());

  useEffect(() => () => {
    requestRef.current?.abort();
    requestRef.current = null;
  }, [content, jobDescription]);

  async function recheck() {
    if (busy || requestRef.current || !ready) return;
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(180_000);
    requestRef.current = controller;
    const input = { content, jobDescription };
    setState({ ...input, status: "pending" });
    try {
      const response = await fetch("/api/analyze?purpose=draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume_text: content, job_description: jobDescription }),
        signal: AbortSignal.any([controller.signal, timeout]),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.detail === "string" ? body.detail : `复查暂时不可用（HTTP ${response.status}），请稍后重试。`);
      }
      const summary = readSummary(await response.text());
      if (requestRef.current === controller) setState({ ...input, status: "done", summary });
    } catch (error) {
      if (requestRef.current !== controller) return;
      const message = timeout.aborted ? "复查等待时间过长，请稍后重试。" : error instanceof Error && !(error instanceof TypeError) ? error.message : "暂时无法获取复查结果，请检查网络后重试。";
      setState({ ...input, status: "error", message });
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  function cancelRecheck() {
    requestRef.current?.abort();
    requestRef.current = null;
    setState({ content, jobDescription, status: "cancelled" });
  }

  return <section className="draft-recheck" aria-label="岗位要求复查">
    <h3>岗位要求复查</h3>
    <p>{analysisMode === "local" ? "本地复查使用草稿和对应的岗位描述。" : "使用 AI 复查时，草稿和对应的岗位描述会发送给站点配置的模型服务。"}</p>
    <div className="draft-controls">
      <button className="action-button" type="button" disabled={busy || pending || !ready} onClick={recheck}>
        {pending ? <LoaderCircle className="spin" size={16} /> : <ScanSearch size={16} />}
        复查当前草稿
      </button>
      {pending ? <button className="text-button" type="button" onClick={cancelRecheck}>取消复查</button> : null}
    </div>
    {!ready ? <p>有简历正文和对应岗位描述后即可复查。</p> : null}
    {pending ? <p role="status">正在复查岗位要求和简历证据。</p> : null}
    {current?.status === "cancelled" ? <p role="status">已取消复查。</p> : null}
    {current?.status === "error" ? <p className="error-message" role="alert">{current.message}</p> : null}
    {summary ? <div aria-label="草稿复查结果" role="region">
      <p role="status">{summary.analysis_mode === "ai" ? "AI 复查已完成。" : "本地复查已完成。"}</p>
      {!baseline ? <p>当前草稿没有可对照的原诊断，以下是当前的覆盖情况。</p> : null}
      {baseline && baseline.analysis_mode !== summary.analysis_mode ? <p>原诊断与本次复查使用的模式不同，以下是当前的覆盖情况。</p> : null}
      {summary.scope_note ? <p className="scope-note">{summary.scope_note}</p> : null}
      {!summary.requirements.length ? <p>没有识别到可以核对的岗位要求。</p> : null}
      <div className="draft-recheck-groups">
        {groupRequirements(summary, baseline).map(([label, items]) => <section key={label} aria-label={label}>
          <h4>{label}</h4>
          <div className="requirement-list">
            {items.map((item, index) => <div className={`requirement ${item.status}`} key={`${requirementKey(item)}:${index}`}>
              {item.status === "pass" ? <CheckCircle2 size={17} aria-hidden="true" /> : <AlertTriangle size={17} aria-hidden="true" />}
              <div>
                <strong>{item.label} <span className="requirement-importance">{item.importance === "preferred" ? "加分" : "必需"}</span></strong>
                <small className="draft-recheck-evidence">{item.evidence}</small>
              </div>
            </div>)}
          </div>
        </section>)}
      </div>
    </div> : null}
  </section>;
}
