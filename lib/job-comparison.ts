import { analyzeResume, type Requirement } from "./analysis";

export type Job = { name: string; description: string };

export function jobFileName(name: string, index: number) {
  const safe = name.normalize("NFKC").replace(/[^\p{L}\p{N}_ -]+/gu, "-").replace(/^[ -]+|[ -]+$/g, "");
  return `${String(index + 1).padStart(2, "0")}-${Array.from(safe).slice(0, 45).join("") || "简历"}.docx`;
}

// Only reorder adjacent bullets at the same indentation. Never move sentences across a heading.
function tailor(text: string, role: string, requirements: Requirement[]) {
  const matches = requirements.filter((item) => item.status === "pass" && item.evidence);
  const rank = (line: string) => matches.reduce((sum, item) =>
    sum + (line.includes(item.evidence) ? (item.importance === "preferred" ? 1 : 100) : 0), 0);
  const lines = text.split(/\r?\n/);
  const bullet = /^(\s*(?:[•●▪]|[-*](?=\s)))/;
  for (let i = 0; i < lines.length;) {
    const prefix = lines[i].match(bullet)?.[1];
    let end = i + 1;
    if (prefix) {
      while (end < lines.length && lines[end].match(bullet)?.[1] === prefix) end++;
      if (end > i + 1 && !/^\s+\S/.test(lines[end] ?? "")) {
        const sorted = lines.slice(i, end).map((line) => ({ line, score: rank(line) })).sort((a, b) => b.score - a.score);
        sorted.forEach(({ line }, offset) => { lines[i + offset] = line; });
      }
    }
    i = end;
  }
  const intent = lines.findIndex((line) => /^\s*(?:求职意向|目标岗位|应聘职位)\s*[:：]/.test(line));
  const heading = `求职意向：${role.trim()}`;
  if (intent === -1) lines.splice(1, 0, heading);
  else lines[intent] = lines[intent].replace(/^[^|｜;；，,\t]*/, () => heading);
  return lines.join("\n");
}

export function compareJob(resumeText: string, job: Job, index: number) {
  const { requirements, score, scope_note } = analyzeResume(resumeText, job.description, "draft");
  const required = requirements.filter((item) => item.importance !== "preferred");
  return {
    filename: jobFileName(job.name, index),
    content: tailor(resumeText, job.name, requirements),
    selected: true,
    requirements,
    required,
    missing: required.filter((item) => item.status === "missing"),
    preferred: requirements.filter((item) => item.importance === "preferred"),
    score,
    note: scope_note,
  };
}
