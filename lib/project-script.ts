import type { ProjectShot } from "./project-scene";

// Skip contact lines, even when they also mention a project. This is a review
// aid, not anonymization. Every exported caption still requires human review.
const personal = /[@＠]|https?:\/\/|www\.|电话|手机|邮箱|联系|微信|身份证|住址|家庭地址|出生|性别|求职意向|(?:\d[ ()+-]*){10,}/i;
const action = /开发|维护|负责|重构|改造|上线|实现|使用|设计|优化|交付|搭建|部署|引入|缓存|支持|协助|推动|解决|迁移|提升|完成|降低|减少|落地|研发|编写|构建|集成|改进|修正|修复|新增|增加|完善|修补|排查|接入|\b(?:built|developed|implemented|deployed|designed|led|improved|reduced|fixed|added|integrated)\b/i;
const denied = /没有|尚未|从未|不熟悉|未使用|不具备|未接触|未参与|未负责|计划|目标是|预计|期望|\b(?:never|not|no experience)\b/i;

export function excerptError(content: string, excerpt: string) {
  if (!excerpt || excerpt.length > 72 || /[\n\r]/.test(excerpt)) return "请选择同一行内 1 到 72 个字。";
  if (!content.includes(excerpt)) return "请从当前草稿中原样摘取，不要改写或拼接。";
  if (personal.test(excerpt)) return "这段可能含联系方式或个人信息，请重新摘取。";
  return "";
}

export function projectExcerpts(content: string) {
  const excerpts = new Set<string>();
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[•·*▪-]|\d+[、.])?\s*/, "").trim();
    if (personal.test(line) || denied.test(line)) continue;
    const pieces = line.length > 72 ? line.split(/[。；;]+/) : [line];
    for (const piece of pieces) {
      const text = piece.trim();
      if (text.length >= 8 && text.length <= 72 && action.test(text)) excerpts.add(text);
      if (excerpts.size === 24) return [...excerpts];
    }
  }
  return [...excerpts];
}

// Keep measurements within a single clause. Never infer a baseline from a
// percentage, or reuse a number from a different line of the resume.
function measurement(text: string): ProjectShot["metric"] {
  if (denied.test(text) || /约|左右|超过|不到|至少|至多|预计|有望|不超过|[<>≤≥~]/.test(text)) return;
  const metrics = [...text.matchAll(/(接口响应时间|响应时间|报表生成时间|生成时间|加载时间|延迟|耗时|错误率|成功率|命中率|覆盖率|吞吐量|成本)\s*(?:从|由)?\s*((?:\d+(?:\.\d+)?\s*(?:毫秒|秒|分钟|小时|ms|s|[%％]))?)\s*(降至|降低至|缩短至|提升至|提高至|增长至|降到|提高到|提升到|减少到|缩短到|降低|缩短|减少|提升|提高|增长)\s*(\d+(?:\.\d+)?\s*(?:毫秒|秒|分钟|小时|ms|s|[%％]))(?![a-zA-Z\d]|左右|以上|以下|以内|多|至|到|[-~～])/gi)];
  if (metrics.length !== 1) return;
  const [, label, before, verb, after] = metrics[0];
  if (before.length > 10 || after.length > 10) return;
  if (before && /[至到]$/.test(verb)) return { label, before, after };
  if (!before) return { label: label + verb, after };
}

export function projectShot(caption: string): ProjectShot {
  const base: ProjectShot = { caption, tech: "项目经历", title: "项目实践", kind: "general" };
  if (denied.test(caption)) return base;
  const metric = measurement(caption);
  const tech = caption.match(/\b(?:Redis|Memcached|PostgreSQL|MySQL|MongoDB|SQLite|FastAPI|Django|Spring Boot|Docker|Kubernetes|React|Vue|Python|Java|TypeScript|Node\.js|Go|AWS)\b/i)?.[0];
  const kind = /缓存|\b(?:Redis|Memcached)\b/i.test(caption) ? "cache"
    : /数据库|慢查询|\b(?:PostgreSQL|MySQL|MongoDB|SQLite|SQL)\b/i.test(caption) ? "database"
    : /接口|\b(?:API|FastAPI|Django|Spring Boot)\b/i.test(caption) ? "api" : "general";
  const title = /重构订单服务/.test(caption) ? "重构订单服务"
    : /缓存热点商品/.test(caption) ? "缓存热点商品"
    : /优化慢查询/.test(caption) ? "优化慢查询"
    : caption.match(/自动化测试|版本交付|性能优化|系统重构|数据迁移|服务部署|数据分析|前端开发|团队协作/)?.[0]
      ?? { cache: "缓存实践", database: "数据库实践", api: "接口开发", general: base.title }[kind];
  return { caption, tech: tech ?? base.tech, title, kind, metric };
}

export function practiceQuestions(shot: ProjectShot) {
  const questions = {
    api: ["你负责了接口的哪一部分？", "选一个具体请求，说清输入、处理逻辑和异常情况。"],
    database: ["你怎样定位数据库里的性能问题？", "说清当时看到的现象、排查步骤和复测条件。"],
    cache: ["数据更新后，怎样避免用户读到旧内容？", "用实际发生的一次更新来讲，区分已做的处理和后续设想。"],
    general: ["这个项目里，你亲自解决了什么问题？", "讲一件你能详细复盘的事，分清个人工作和团队成果。"],
  };
  const metric = shot.metric;
  return [
    ...(metric ? [[metric.label + (metric.before ? "从" + metric.before + "变为" : "") + metric.after + "，你是怎么测的？",
      "讲清统计口径、数据量和前后两次的测量条件。原文没写的细节需要先核实。"]] : []),
    questions[shot.kind],
    ["当时还考虑过什么方案？为什么选了现在的做法？", "比较一个真实的取舍，例如交付时间、维护成本或性能。"],
  ];
}
