import type { ModelKind } from "./project-geometry";

export type SimulationNode = { kind: ModelKind; tech: string; title: string };
export const modes = ["Redis 失效", "数据库慢", "突发流量", "横向扩容", "MQ 削峰"] as const;
export type SimulationMode = typeof modes[number];
export const duration = 12;
const start = 3;
const resolve = 7;

const app: SimulationNode = { kind: "api", title: "应用服务", tech: "应用服务" };
const client: SimulationNode = { kind: "general", title: "客户端", tech: "客户端" };
const database: SimulationNode = { kind: "database", title: "MySQL", tech: "MySQL" };
const redis: SimulationNode = { kind: "cache", title: "Redis", tech: "Redis" };
const mq: SimulationNode = { kind: "general", title: "MQ", tech: "MQ" };

// The route is a view over the builder. Examples never change the user's nodes.
export function simulationRoute(mode: SimulationMode, nodes: SimulationNode[]) {
  let example = [client, app, database];
  let focus = nodes.findIndex(node => node.kind === "api" && node.tech !== "Nginx");
  let need = "应用服务";
  let fallback = 1;
  let cache = -1;
  if (mode === "Redis 失效") {
    example = [app, redis, database];
    cache = nodes.findIndex(node => node.tech.toLowerCase() === "redis");
    focus = cache < 0 ? -1 : nodes.findIndex((node, index) => index > cache && node.kind === "database");
    need = "Redis 和后续数据库";
    fallback = 2;
  } else if (mode === "数据库慢") {
    focus = nodes.findIndex(node => node.kind === "database");
    need = "数据库";
    fallback = 2;
  } else if (mode === "MQ 削峰") {
    example = [app, mq, database];
    focus = nodes.findIndex(node => node.tech === "MQ");
    need = "MQ";
  } else if (mode === "突发流量" && focus < 0) {
    // For a generic spike, measure the last hop when there is no application.
    focus = nodes.length - 1;
  }
  return focus >= 0 ? { path: nodes, focus, cache, need: "" }
    : { path: example, focus: fallback, cache: mode === "Redis 失效" ? 1 : -1, need };
}

type Stage = [incoming: number, capacity: number, explanation: string];
const loads: Record<SimulationMode, [Stage, Stage, Stage]> = {
  "Redis 失效": [
    [20, 60, "每秒 100 次请求，缓存命中 80 次，20 次访问数据库。"],
    [100, 60, "缓存失效，所有请求转到数据库，每秒多出 40 个待处理请求。"],
    [20, 60, "缓存恢复命中，数据库用空余能力处理积压。"],
  ],
  "数据库慢": [
    [60, 100, "数据库每秒接收 60 次请求，处理能力充足。"],
    [60, 20, "查询变慢，每秒只能完成 20 次，等待的请求开始增加。"],
    [60, 100, "查询恢复正常，每秒可额外处理 40 个等待中的请求。"],
  ],
  "突发流量": [
    [60, 110, "当前节点每秒能处理 110 次请求，平时只收到 60 次。"],
    [160, 110, "流量突然上升，每秒有 50 个请求排队。"],
    [60, 110, "高峰过去，处理能力超过新流量，队列逐渐缩短。"],
  ],
  "横向扩容": [
    [60, 120, "单个实例每秒可处理 120 次请求。"],
    [180, 120, "流量升至每秒 180 次，单个实例来不及处理。"],
    [180, 240, "增加一个相同实例。假设均匀分流，总处理能力翻倍。"],
  ],
  "MQ 削峰": [
    [40, 100, "每个请求产生一条消息，消费者每秒最多处理 100 条。"],
    [160, 100, "消息队列暂存超出处理能力的请求，消费者仍按上限处理。"],
    [40, 100, "新消息减少，消费者继续处理队列中积压的消息。"],
  ],
};

// A deterministic fluid queue with no loss or retries. Integrate each interval
// from zero, so jumping in time gives the same result as playing continuously.
export function simulationAt(mode: SimulationMode, seconds: number) {
  const time = Math.max(0, Math.min(duration, seconds));
  const stages = loads[mode];
  const period = time < start ? 0 : time < resolve ? 1 : 2;
  const [incoming, capacity, explanation] = stages[period];
  const peak = (stages[1][0] - stages[1][1]) * (resolve - start);
  const waiting = period < 2 ? peak * Math.max(0, time - start) / (resolve - start)
    : Math.max(0, peak - (time - resolve) * (capacity - incoming));
  const backlog = Math.ceil(waiting);
  const completed = waiting > 0 ? capacity : Math.min(incoming, capacity);
  const phase = period === 0 ? "正常" : period === 1 ? "积压" : waiting > 0 ? "恢复中" : "已恢复";
  return { time, period, incoming, capacity, completed, backlog, peak, phase,
    explanation: phase === "已恢复" ? "积压已清空，当前处理速度跟得上新请求。" : explanation };
}
