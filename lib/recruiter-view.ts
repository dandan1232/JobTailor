import { analyzeResume, statedSkills } from "./analysis";

type Row = { line: number; text: string };
type Evidence = Row & { label: string; preferred: boolean; skills: string[]; level: number };
const hidden = "〔联系方式已隐藏〕";

function maskContacts(value: string) {
  return value
    .replace(/(?:https?:\/\/|www\.|github\.com\/)\S+/gi, hidden)
    .replace(/[^\s|｜，,；;：:]{1,128}@[^\s|｜，,；;]+/g, hidden)
    .replace(/(?:微信号?|手机|电话|邮箱|联系方式|邮件|e-?mail|phone|contact|wechat|QQ)\s*[:：]\s*[^|｜，,；;]+/gi, hidden)
    .replace(/(?:\+?\d[() .-]*){7,14}\d/g, hidden);
}

export function scanRows(content: string): Row[] {
  return content.split(/\r?\n/).flatMap((text, index) => text.trim() ? [{ line: index + 1, text: maskContacts(text.trim()) }] : []);
}

function detailLevel(text: string) {
  if (!/负责|开发|设计|搭建|维护|实现|优化|引入|迁移|重构|排查|部署|改造|修复|接入|built|developed|implemented|deployed/i.test(text)) return 0;
  return /降低|提升|减少|从.+降|缩短|节约|节省|提高|增长|交付|reduced|improved/i.test(text) ? 2 : 1;
}

// A clip ending just before a denial must never create an affirmative match.
export function recruiterScan(rows: Row[], visibleLengths: number[], job: string, recall: string) {
  const { requirements } = analyzeResume("", job, "draft");
  const remembered = new Set(statedSkills(recall));
  const visible: Evidence[] = [];
  const later: Evidence[] = [];
  const missing: string[] = [];
  const candidates = rows.map((row, index) => {
    const text = row.text.slice(0, visibleLengths[index] ?? 0);
    const skills = /^\s*(求职意向|意向岗位|目标岗位|应聘职位)\s*[:：]/.test(row.text) ? [] : statedSkills(row.text);
    const shown = text === row.text ? skills : statedSkills(text).filter(skill => skills.includes(skill));
    return { row, text, skills, shown };
  });

  for (const { label, importance } of requirements) {
    const alternatives = label.split(" 或 ");
    const preferred = importance === "preferred";
    let first: Evidence | undefined;
    let deeper: Evidence | undefined;
    for (const { row, text, skills, shown } of candidates) {
      const matched = skills.filter(skill => alternatives.includes(skill));
      if (!matched.length) continue;
      const shownMatches = shown.filter(skill => alternatives.includes(skill));
      if (shownMatches.length && (!first || first.level < detailLevel(text))) {
        first = { line: row.line, text, skills: shownMatches, label, preferred, level: detailLevel(text) };
      }
      if (text.length < row.text.length && (!deeper || deeper.level < detailLevel(row.text))) {
        deeper = { ...row, skills: matched, label, preferred, level: detailLevel(row.text) };
      }
    }
    if (first) visible.push(first);
    if (deeper && (!first || deeper.level > first.level)) later.push(deeper);
    if (!first && !deeper) missing.push(label + (preferred ? "（加分）" : ""));
  }
  const recalled = visible.filter(item => item.skills.some(skill => remembered.has(skill))).map(item => item.label);
  return { visible, later, missing, recalled };
}
