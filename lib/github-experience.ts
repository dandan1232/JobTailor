export type Contribution = {
  sha: string;
  date: string;
  subject: string;
  files: string[];
};

const account = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
const commitId = /^[a-f0-9]{40}$/i;
const date = /^\d{4}-\d{2}-\d{2}$/;

export function repositoryPath(input: string) {
  const path = input.trim().replace(/^https:\/\/github\.com\//i, "").replace(/\/$/, "").replace(/\.git$/i, "");
  const [owner, repo, extra] = path.split("/");
  if (extra !== undefined || !account.test(owner) || !repo || !/^[\w.-]{1,100}$/.test(repo) || /^\.{1,2}$/.test(repo)) return "";
  return path;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function contribution(value: unknown, login: string): Contribution | null {
  const { sha, author, commit, parents, files } = object(value);
  const { message, author: identity } = object(commit);
  const user = object(author).login;
  if (typeof sha !== "string" || !commitId.test(sha) || typeof user !== "string" || user.toLowerCase() !== login.toLowerCase()
      || typeof message !== "string" || !message.trim() || !Array.isArray(parents) || parents.length > 1) return null;
  const day = String(object(identity).date).slice(0, 10);
  return {
    sha, date: date.test(day) ? day : "",
    subject: message.trim().split(/\r?\n/, 1)[0].slice(0, 240),
    files: Array.isArray(files) ? files.slice(0, 300).flatMap(file => {
      const path = object(file).filename;
      return typeof path === "string" ? [path.slice(0, 500)] : [];
    }) : [],
  };
}

export async function publicCommits(repository: string, login: string, signal: AbortSignal, sha?: string) {
  const path = repositoryPath(repository);
  if (!path || !account.test(login) || (sha !== undefined && !commitId.test(sha))) {
    throw new Error("请检查仓库或用户名，例如 octocat/Hello-World 和 octocat。");
  }
  const endpoint = "https://api.github.com/repos/" + path + "/commits";
  const url = sha ? endpoint + "/" + sha : endpoint + "?author=" + encodeURIComponent(login) + "&per_page=30";
  const response = await fetch(url, {
    headers: { Accept: "application/vnd.github+json" },
    credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });
  if (response.status === 403 || response.status === 429) throw new Error("GitHub 暂时限制访问，请稍后重试或导入本地记录。");
  if (response.status === 404) throw new Error("未找到公开仓库或提交。请检查地址，私有仓库请改用本地记录。");
  if (response.status === 409) throw new Error("该仓库还没有可读取的提交。");
  if (!response.ok) throw new Error("GitHub 读取失败，请核对仓库和用户名后重试。");
  const data: unknown = await response.json();
  const rows = sha ? [data] : Array.isArray(data) ? data.slice(0, 30) : [];
  const records = rows.map(row => contribution(row, login))
    .filter((item): item is Contribution => !!item && (!sha || sha === item.sha));
  if (!records.length) throw new Error("未找到与此账号匹配的非合并提交。可检查用户名或导入本地记录。");
  return records;
}

// Only accept the displayed Git log format. No commands or repository credentials are executed or stored.
export function parseLocalLog(log: string) {
  const rows: Contribution[] = [];
  for (const raw of log.slice(0, 100_000).split(/\r?\n/)) {
    const line = raw.trim();
    const header = line.match(/^([a-f0-9]{40})\t(\d{4}-\d{2}-\d{2})\t(.+)$/i);
    if (header) {
      if (rows.length === 30) break;
      rows.push({ sha: header[1], date: header[2], subject: header[3].slice(0, 240), files: [] });
    } else {
      const current = rows.at(-1);
      if (current && line && current.files.length < 300 && !line.includes("\t")) current.files.push(line.slice(0, 500));
    }
  }
  return rows;
}

const languageByExtension = new Map(Object.entries({
  ts: "TypeScript", tsx: "TypeScript", js: "JavaScript", jsx: "JavaScript", vue: "Vue",
  py: "Python", java: "Java", go: "Go", rs: "Rust", sql: "SQL", sh: "Shell", kt: "Kotlin",
  cs: "C#", cpp: "C++", rb: "Ruby", php: "PHP", swift: "Swift", css: "CSS", html: "HTML", dart: "Dart",
}));

export function analyzeContribution({ subject, files }: Contribution) {
  const tech = new Set<string>();
  for (const file of files) {
    const language = /(^|\/)Dockerfile$/i.test(file) ? "Docker" : languageByExtension.get(file.split(".").at(-1)!.toLowerCase());
    if (language) tech.add(language);
  }
  const kind = /^(fix|bugfix|hotfix)\b|修复|修正|修补/i.test(subject) ? "问题修复"
    : /^perf\b|性能|优化/i.test(subject) ? "性能优化"
    : /^(refactor|rework)\b|重构/i.test(subject) ? "重构"
    : /^test\b|测试/i.test(subject) ? "测试"
    : /^feat\b|新增|支持/i.test(subject) ? "功能开发" : "项目改动";
  const question = {
    问题修复: "如何复现原问题？你加了什么检查来避免再次出现？",
    性能优化: "原来的瓶颈在哪里？你如何在相同条件下比较前后差异？",
    重构: "这次调整了什么边界？你如何保证原有功能不受影响？",
    测试: "这次覆盖了什么异常路径，为什么以前容易遗漏？",
    功能开发: "你负责了哪一部分？怎样验证新功能符合需求？",
    项目改动: "这个改动解决了什么问题，你负责的部分如何验证？",
  }[kind];
  const action = subject.replace(/^[a-z]+(?:\([^)]*\))?!?\s*[:：]\s*/i, "").replace(/\s*\(#\d+\)$/, "").trim();
  return { tech: [...tech], kind, question, action };
}
