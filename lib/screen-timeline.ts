import type { ProjectShot } from "./project-scene";

export type Point = { x: number; y: number };
export type Mask = Point & { w: number; h: number };
export type ScreenClip = {
  kind: "clip"; from: number; to: number; label: string;
  focus: Point; zoom: number; highlight: boolean;
};
export type Part = ScreenClip | { kind: "scene"; shot: ProjectShot };
export type ScreenFilm = { title: string; parts: Part[]; masks: Mask[] };

export const bookend = 1.5;
export const maxParts = 8;
export const width = 1280;
export const height = 720;
export const pictureHeight = 648;

export function screenClip(duration: number, start = 0): ScreenClip {
  const from = duration - start >= 0.2 ? start : 0;
  return {
    kind: "clip", from, to: Math.min(duration, from + 8), label: "",
    focus: { x: 50, y: 50 }, zoom: 1, highlight: false,
  };
}

export function filmLength(parts: Part[]) {
  return parts.reduce((length, part) => length + (part.kind === "scene" ? 8 : part.to - part.from), bookend * 2);
}

export function filmError(film: ScreenFilm, duration: number, content: string) {
  if (!film.title.trim()) return "请填写片名。";
  if (!film.parts.some(part => part.kind === "clip")) return "请保留至少一段录屏。";
  for (const [i, part] of film.parts.entries()) {
    if (part.kind === "scene") {
      if (!content.includes(part.shot.caption)) return `第 ${i + 1} 段原文已不在草稿中，请移除该章节后重新选择。`;
    } else if (!Number.isFinite(part.from + part.to) || part.from < 0 || part.to > duration || part.to - part.from < 0.0999) {
      return `第 ${i + 1} 段时间有误。请选择录屏范围内至少 0.1 秒的片段。`;
    }
  }
  return filmLength(film.parts) > 180 ? "含片头片尾的成片最多 180 秒，请缩短片段。" : "";
}

// Zoom and mask coordinates are percentages of the original frame. The same
// region therefore stays covered even when the next clip has a different crop.
export function screenLayout(vw: number, vh: number, clip: ScreenClip) {
  const scale = Math.min(width / vw, pictureHeight / vh) * clip.zoom;
  function origin(size: number, frame: number, focus: number) {
    return size <= frame ? (frame - size) / 2 : Math.max(frame - size, Math.min(0, frame / 2 - size * focus / 100));
  }
  const w = vw * scale, h = vh * scale;
  const left = origin(w, width, clip.focus.x), top = origin(h, pictureHeight, clip.focus.y);
  const project = (point: Point) => ({ x: left + w * point.x / 100, y: top + h * point.y / 100 });
  function unproject(x: number, y: number): Point | null {
    if (x < left || y < top || y >= pictureHeight || x > left + w || y > top + h) return null;
    return { x: Math.round((x - left) * 100 / w), y: Math.round((y - top) * 100 / h) };
  }
  function cover(mask: Mask) {
    const p = project(mask);
    const end = project({ x: mask.x + mask.w, y: mask.y + mask.h });
    return { x: Math.floor(p.x) - 3, y: Math.floor(p.y) - 3, w: Math.ceil(end.x - p.x) + 7, h: Math.ceil(end.y - p.y) + 7 };
  }
  return { left, top, w, h, project, unproject, cover };
}
