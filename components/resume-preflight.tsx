"use client";

import { useMemo } from "react";
import { checkResumeBeforeApplying } from "@/lib/resume-preflight";

type Props = {
  content: string;
  originalText: string;
};

function listExamples(values: string[]) {
  const examples = values.slice(0, 6).join("、");
  return values.length > 6 ? `${examples} 等 ${values.length} 项` : examples;
}

export function ResumePreflight({ content, originalText }: Props) {
  const check = useMemo(() => checkResumeBeforeApplying(originalText, content), [content, originalText]);
  if (!content.trim()) return null;

  const reminders = [
    { title: "联系方式", text: check.hasContact ? "" : "草稿里没找到电话或邮箱。建议补充一种常用联系方式。" },
    { title: "占位文字", text: listExamples(check.placeholders) },
    { title: "新增数字", text: listExamples(check.addedNumbers) },
    { title: "新增技术或英文词", text: listExamples(check.addedTerms) },
  ].filter((reminder) => reminder.text);

  return (
    <details className="resume-preflight">
      <summary className="resume-preflight-summary">
        <span>投递前检查</span>
        <span className="resume-preflight-status" data-has-reminders={Boolean(reminders.length)}>
          {reminders.length ? `${reminders.length} 项待核对` : "未发现明显问题"}
        </span>
      </summary>
      <div className="resume-preflight-body">
        {reminders.length ? (
          <ul className="resume-preflight-list">
            {reminders.map(({ title, text }) => (
              <li key={title}><strong>{title}</strong>{" "}<span>{text}</span></li>
            ))}
          </ul>
        ) : null}
        <p className="resume-preflight-note">检查只看草稿文字。投递前，请根据自己的经历核实内容。</p>
      </div>
    </details>
  );
}
