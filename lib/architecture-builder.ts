import type { ProjectShot } from "./project-scene";
import { excerptError } from "./project-script";

export const maxNodes = 6;
export const components = [
  { tech: "Nginx", kind: "api" },
  { tech: "应用服务", kind: "api" },
  { tech: "Redis", kind: "cache" },
  { tech: "MySQL", kind: "database" },
  { tech: "MQ", kind: "general" },
  { tech: "客户端", kind: "general" },
] as const;

export type BuilderNode = {
  id: number;
  title: string;
  source: Pick<ProjectShot, "kind" | "tech"> | ProjectShot;
};

export function describeNode({ title, source }: BuilderNode): ProjectShot {
  const name = title.trim();
  if ("caption" in source) return { ...source, title: name };
  return {
    ...source,
    title: name,
    caption: `架构示意 · ${name}${name === source.tech ? "" : "（" + source.tech + "）"}`,
  };
}

// The studio's contact check also applies to custom names. Network addresses
// and credentials sometimes appear in architecture notes even without URLs.
const privateData = /(?:\d{1,3}\.){3}\d{1,3}|(?:[a-z\d-]+\.)+(?:com|cn|net|org|io|dev|local|internal)\b|密码|口令|密钥|令牌|(?:password|token|secret|api[-_ ]?key)\s*[:=]|sk-[a-z\d]{5,}/i;

export function nodeIssue({ title, source }: BuilderNode) {
  if (!title.trim() || title.trim().length > 14) return "请填写 1 到 14 个字的节点名称。";
  const fields = [title, source.tech];
  if ("caption" in source) fields.push(source.caption);
  for (const text of fields) {
    const normalized = text.normalize("NFKC");
    if (privateData.test(normalized) || excerptError(normalized, normalized)) {
      return "请移除联系方式、地址或密钥等敏感信息。";
    }
  }
  return "";
}
