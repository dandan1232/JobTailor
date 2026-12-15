import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../lib/screen-timeline.ts", import.meta.url), "utf8");
const timeline = {};
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: timeline });
const { screenClip, screenLayout, filmLength, filmError } = timeline;
const text = "用 FastAPI 开发订单服务";
const scene = { kind: "scene", shot: { caption: text } };
const clip = screenClip(15, 12);
const film = { title: "演示", parts: [clip, scene, screenClip(15)], masks: [] };

test("clip duration is bounded by source, and the timeline includes 3D, intro and outro", () => {
  assert.equal(clip.to, 15);
  assert.equal(filmLength(film.parts), 3 + 8 + 8 + 3);
  assert.equal(filmError(film, 15, text), "");
  assert.match(filmError(film, 15, "已变更"), /第 2 段原文/);
  assert.match(filmError({ ...film, parts: [scene] }, 15, text), /录屏/);
  assert.match(filmError({ ...film, parts: [{ ...clip, from: 0, to: 179 }] }, 180, text), /180/);
  for (const from of [NaN, -1, 15, 20]) {
    assert.match(filmError({ ...film, parts: [{ ...clip, from }] }, 15, text), /时间/);
  }
});

test("focus and opaque masks project from the original image after zoom and letterboxing", () => {
  for (const [w, h] of [[1920,1080], [720,1280]]) {
    for (const zoom of [1, 1.8, 3]) {
      const focus = { x: 68, y: 42 };
      const view = screenLayout(w, h, { ...clip, focus, zoom });
      const point = view.project(focus);
      const mask = view.cover({ x: 57, y: 38, w: 11, h: 4 });
      assert.deepEqual({ ...view.unproject(point.x, point.y) }, focus);
      assert.ok(point.x > mask.x && point.x < mask.x + mask.w);
      assert.ok(point.y > mask.y && point.y < mask.y + mask.h);
      assert.equal(view.unproject(640, 680), null);
    }
  }
});
