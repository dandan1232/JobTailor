import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/architecture-simulation.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports });
const { simulationAt, simulationRoute, modes, duration } = exports;

test("all five simulations build and drain a queue with no dropped requests", () => {
  assert.equal(modes.length, 5);
  for (const mode of modes) {
    assert.equal(simulationAt(mode, 0).phase, "正常");
    assert.equal(simulationAt(mode, 4).phase, "积压");
    assert.equal(simulationAt(mode, 7).phase, "恢复中");
    assert.equal(simulationAt(mode, 7).backlog, simulationAt(mode, 7).peak);
    assert.equal(simulationAt(mode, duration).phase, "已恢复");
    let waiting = 0;
    for (let t = 0; t < duration; t++) {
      const { incoming, completed, capacity } = simulationAt(mode, t);
      assert.ok(completed <= capacity);
      waiting += incoming - completed;
      assert.equal(waiting, simulationAt(mode, t + 1).backlog);
    }
    assert.equal(waiting, 0);
  }
});

test("scenarios distinguish reduced capacity, increased demand, scale-out and limited consumption", () => {
  assert.equal(simulationAt("Redis 失效", 4).incoming, 5 * simulationAt("Redis 失效", 0).incoming);
  assert.ok(simulationAt("数据库慢", 4).capacity < simulationAt("数据库慢", 1).capacity);
  assert.ok(simulationAt("突发流量", 4).incoming > simulationAt("突发流量", 1).incoming);
  assert.equal(simulationAt("横向扩容", 8).capacity, 2 * simulationAt("横向扩容", 6).capacity);
  assert.equal(simulationAt("横向扩容", 8).incoming, simulationAt("横向扩容", 6).incoming);
  assert.equal(simulationAt("MQ 削峰", 4).capacity, simulationAt("MQ 削峰", 8).capacity);
});

test("examples preserve the user's route and require a downstream database for Redis failure", () => {
  const app = { title: "支付服务", tech: "应用服务", kind: "api" };
  const db = { title: "订单库", tech: "MySQL", kind: "database" };
  const redis = { title: "热点缓存", tech: "Redis", kind: "cache" };
  const path = [app, redis, db];
  assert.equal(simulationRoute("Redis 失效", path).path, path);
  assert.equal(simulationRoute("Redis 失效", path).focus, 2);
  assert.equal(simulationRoute("Redis 失效", path).cache, 1);
  assert.ok(simulationRoute("Redis 失效", [db, redis]).need);
  assert.ok(simulationRoute("MQ 削峰", path).need);
  assert.deepEqual(path, [app, redis, db]);
  assert.equal(simulationRoute("横向扩容", [app]).focus, 0);
  for (const mode of modes) {
    const { path, need, focus } = simulationRoute(mode, []);
    assert.ok(need);
    assert.ok(path[focus]);
  }
});
