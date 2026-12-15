import { findAddedResumeFacts } from "./resume-review";

export type InterviewFeedback = { feedback: string; followUp: string };
export const maxAnswerLength = 2000;
export const maxRounds = 5;
export type InterviewTurn = InterviewFeedback & { question: string; answer: string; source: "AI" | "本机" };
const generalFeedback = "对照问题再读一遍。开头直接回答，接着用一个具体操作和一个能核对的结果支撑判断。";

export function isInterviewFeedback(value: unknown): value is InterviewFeedback {
  if (!value || typeof value !== "object") return false;
  const { feedback, followUp } = value as Partial<InterviewFeedback>;
  return typeof feedback === "string" && Boolean(feedback.trim()) && feedback.length <= 600
    && typeof followUp === "string" && Boolean(followUp.trim()) && followUp.length <= 200;
}

/** Local cues for rehearsal only. Words and figures are never treated as verified claims. */
export function reviewAnswer(caption: string, question: string, answer: string): InterviewFeedback {
  const { addedNumbers, addedTerms } = findAddedResumeFacts(caption, answer);
  const additions = [...addedNumbers, ...addedTerms].slice(0, 3).map(value => value.slice(0, 60)).join("、");
  if (additions) return {
    feedback: `回答里有原文未提到的「${additions}」，请先核对来源，记不清的细节可以直接说明。`,
    followUp: `你提到的「${(addedNumbers[0] ?? addedTerms[0]).slice(0, 60)}」和你负责的工作有什么关系？有什么记录能支持？`,
  };
  const metric = caption.match(/\d+(?:\.\d+)?\s*(?:[%％]|毫秒|秒|分钟|小时|ms|s|倍)/i)?.[0];
  if (/指标|统计|耗时|怎么测|测量|对比/.test(question) && !/统计|监控|日志|采样|压测|测试|对照|基线|口径|平均|分位|样本|测量/.test(answer)) {
    return {
      feedback: "可以补一句结果是怎么测出来的。先说明比较条件，再讲变化。",
      followUp: `${metric ? `原文里的 ${metric}` : "这个结果"}是怎样统计出来的？前后比较时，哪些条件保持一致？`,
    };
  }
  if (/读到旧内容/.test(question) && !/删除|失效|过期|清理|刷新|重建|同步|一致|版本/.test(answer)) {
    return {
      feedback: "这道题关注数据更新时的读取结果。选一次具体更新，按顺序讲清写入和读取时发生了什么。",
      followUp: "如果下一次请求仍读到旧值，你会从哪里开始查？",
    };
  }
  if (/定位数据库/.test(question) && !/日志|执行计划|排查|复现|跟踪|监控|慢查询|分析/.test(answer)) {
    return {
      feedback: "先从最早发现的异常讲起，再解释哪条证据让你把问题定位到了数据库。",
      followUp: "你是怎样排除应用代码和网络耗时的影响的？",
    };
  }
  if (/为什么|选型|取舍|方案|代价/.test(question) && !/因为|考虑|相比|代价|成本|权衡|取舍|风险|限制/.test(answer)) {
    return {
      feedback: "这道题关注你做决定的原因。可以说明当时有哪些限制，以及它们如何影响你的选择。",
      followUp: "如果当时的限制变了，你还会选同样的做法吗？",
    };
  }
  if (!/我(?!们)|本人|亲自|\bI\b/i.test(answer)) return {
    feedback: "试着把团队成果和个人贡献分开，讲清你负责的具体步骤。",
    followUp: "这件事里，哪一步由你亲自完成？你怎样检查它是否生效？",
  };
  return {
    feedback: generalFeedback,
    followUp: /缓存|Redis/i.test(caption) ? "如果缓存数据不再准确，你会怎么发现和处理？"
      : /数据库|查询|SQL/i.test(caption) ? "你会怎样判断查询变快的原因，并确认结果仍然正确？"
      : "如果要向接手项目的同事验证这一步的效果，你会给他看什么？",
  };
}

const cues = [
  { name: "个人分工", pattern: /我(?!们)|本人|亲自|\bI\b/i, prompt: "其中哪一步是你亲自完成的，哪些由同事负责？" },
  { name: "验证过程", pattern: /监控|日志|测试|对照|压测|回归|采样|记录|基线|复现|验证/, prompt: "你用什么记录验证效果，如何排除其他因素？" },
  { name: "方案取舍", pattern: /因为|代价|风险|相比|成本|权衡|限制|取舍/, prompt: "你还考虑过什么做法，最后为什么放弃它？" },
];

/** Keep the conversation moving if a rule or the model asks the same question again. */
export function nextQuestion(history: InterviewTurn[], turn: InterviewTurn) {
  const normalized = (text: string) => text.replace(/[\s?？。]+/g, "");
  const asked = [...history, turn].map(item => normalized(item.question));
  const fresh = (text: string) => !asked.includes(normalized(text));
  const generic = turn.source === "本机" && turn.feedback === generalFeedback;
  if (!generic && fresh(turn.followUp)) return { text: turn.followUp, source: turn.source };

  const quote = turn.answer.trim().replace(/\s+/g, " ").slice(0, 32);
  const prompts = [
    ...cues.filter(cue => !cue.pattern.test(turn.answer)).map(cue => cue.prompt),
    "如果再次遇到这个问题，你会先检查哪一步？",
    "如果这一步失败，怎样恢复并确认没有影响其他功能？",
    "举一个例外情况，你当时怎样处理？",
    "当时哪条证据改变了你的判断？",
    "换一位同事接手，你会交给他哪些验证材料？",
  ];
  const text = prompts.map(prompt => `你提到「${quote}」，${prompt}`).find(fresh)!;
  return { text, source: "本机" as const };
}

/** Summarize the actual transcript locally. No additional call or inferred scores. */
export function interviewReport(caption: string, turns: InterviewTurn[]) {
  const answers = turns.map(turn => turn.answer).join("\n");
  const { addedNumbers, addedTerms } = findAddedResumeFacts(caption, answers);
  const check = [...addedNumbers, ...addedTerms].slice(0, 8).map(value => value.slice(0, 60));
  const highlights: string[] = [];
  const practice: string[] = [];
  for (const cue of cues) {
    const index = turns.findIndex(turn => cue.pattern.test(turn.answer));
    if (index >= 0) highlights.push(`${cue.name}（第 ${index + 1} 轮）`);
    else practice.push(cue.prompt);
  }
  const last = turns.at(-1);
  return [
    `共回答 ${turns.length} 轮，其中 ${turns.filter(item => item.source === "AI").length} 轮使用 AI 点评。`,
    `经历原文\n${caption}`,
    `回答中的线索\n${highlights.length ? highlights.join("、") : "尚未识别出个人分工、验证过程或方案取舍的具体表述。"}`,
    `需要核对\n${check.length ? `原文未出现的数字或术语有「${check.join("、")}」。请找出对应记录，无法确认的细节先不引用。` : "没有检测到新增数字或英文术语，请自行确认事实和个人分工。"}`,
    `下一次练习\n${practice.slice(0, 2).join("\n") || last?.followUp || "选一段经历，说明由你完成的改动和验证方式。"}`,
    ...turns.map((turn, index) => `第 ${index + 1} 轮 · ${turn.question}\n回答　${turn.answer}\n${turn.source}点评　${turn.feedback}`),
  ].join("\n\n");
}
