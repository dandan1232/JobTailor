import { recognizedSkills, type AnalysisPurpose } from "./analysis";
import type { AnalysisEvent } from "./analysis-validation";
import { findAddedResumeFacts } from "./resume-review";

const withoutWhitespace = (text: string) => text.replace(/\s/g, "");
const unverifiedQuote = "简历中未找到模型引用的原文，请核对这项要求。";

export function createAnalysisGrounding(resume: string, purpose: AnalysisPurpose = "initial") {
  const source = withoutWhitespace(resume);
  let originalSkills: Set<string> | undefined;

  return (event: AnalysisEvent): AnalysisEvent => {
    if (event.type === "summary") {
      const { data } = event;
      const matched = data.matched.filter(({ evidence }) => source.includes(withoutWhitespace(evidence)));
      const unverified = data.requirements.filter(({ status, evidence }) => status === "pass" && !source.includes(withoutWhitespace(evidence)));
      if (!unverified.length && matched.length === data.matched.length) return event;

      const gaps = [...data.gaps];
      for (const requirement of unverified) {
        if (requirement.importance !== "preferred" && !gaps.some(({ skill }) => skill === requirement.label)) {
          gaps.push({ skill: requirement.label, suggestion: unverifiedQuote });
        }
      }

      return {
        type: "summary",
        data: {
          ...data,
          score: null,
          verdict: purpose === "draft" ? "有些匹配证据未能在当前草稿中核对，请检查正文。" : "有些匹配证据未能在原简历中核对，请检查原文。",
          scope_note: purpose === "draft" ? "本次 AI 评分暂不展示。请核对目标岗位要求和草稿正文。" : "本次 AI 评分暂不展示。请核对岗位要求、简历原文和剩余建议。",
          dimensions: data.dimensions.map(({ name }) => ({ name, score: null, note: "部分证据待核对，暂不评分。" })),
          requirements: data.requirements.map((requirement) => unverified.includes(requirement)
            ? { ...requirement, status: "missing", evidence: unverifiedQuote }
            : requirement),
          matched,
          gaps: gaps.slice(0, 12),
        },
      };
    }

    if (event.type !== "revision" || event.data.kind === "reminder") return event;
    const target = withoutWhitespace(event.data.original);
    const start = source.indexOf(target);
    if (start < 0 || source.indexOf(target, start + 1) !== -1) {
      return { type: "revision", data: { ...event.data, kind: "reminder", reason: "待核实：这条建议的原文无法唯一定位，请在编辑区对照简历手动处理。" } };
    }

    const { addedNumbers, addedTerms } = findAddedResumeFacts(resume, event.data.revised);
    const skills = originalSkills ??= new Set(recognizedSkills(resume));
    const addsSkill = recognizedSkills(event.data.revised).some((skill) => !skills.has(skill));
    const addsTechnicalTerm = addedTerms.some((term) => /[a-z][A-Z]|^[A-Z]{2,}$|[.+#]|\d/.test(term));
    if (!addedNumbers.length && !addsSkill && !addsTechnicalTerm) return event;

    return { type: "revision", data: { ...event.data, kind: "reminder", reason: "待核实：建议加入了原简历没有的数字或技术术语。请先核对经历，再在编辑区手动补充。" } };
  };
}
