import { drawProjectModel, smooth, type ModelKind } from "./project-geometry";

export type ProjectShot = {
  kind: ModelKind;
  tech: string;
  title: string;
  caption: string;
  metric?: { before?: string; after: string; label: string };
};

type Context = CanvasRenderingContext2D;
const accents = { api: "#92caff", cache: "#ffad86", database: "#71e0ca", general: "#cbb5ff" };
const font = (size: number, weight: number) =>
  `${weight} ${size}px "Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`;

// Keep words together if they fit. Oversized identifiers still break at character boundaries.
function wrap(ctx: Context, value: string, width: number) {
  const lines: string[] = [];
  let current = "";
  const tokens = value.trim().replace(/\s+/g, " ").match(/[A-Za-z0-9._+#%-]+|./gu) ?? [];
  function append(token: string) {
    if (current && ctx.measureText(current + token).width > width) {
      lines.push(current.trimEnd());
      current = "";
    }
    if (current || token !== " ") current += token;
  }
  for (const token of tokens) {
    if (token.length > 1 && ctx.measureText(token).width > width) {
      for (const char of token) append(char);
    } else append(token);
  }
  if (current) lines.push(current);
  return lines;
}

function drawText(ctx: Context, value: string, x: number, y: number, width: number, size: number,
  color: string, weight = 500, maxLines = 1, align: CanvasTextAlign = "left") {
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.font = font(size, weight);
  let lines = [value];
  if (maxLines === 1) {
    const measured = ctx.measureText(value).width;
    if (measured > width) ctx.font = font(size * width / measured, weight);
  } else {
    lines = wrap(ctx, value, width);
    while (lines.length > maxLines && size > 16) {
      ctx.font = font(--size, weight);
      lines = wrap(ctx, value, width);
    }
  }
  const spacing = size * 1.32;
  lines.forEach((line, i) => ctx.fillText(line, x, y + (i - (lines.length - 1) / 2) * spacing, width));
}

function header(ctx: Context, vertical: boolean, width: number, margin: number, progress: string, color: string) {
  const y = vertical ? 38 : 53;
  const divider = margin + 158;
  ctx.save();
  ctx.translate(margin, y - 11);
  ["#d2efff", "#80c5ff", "#468eea"].forEach((fill, i) => {
    const offset = i * 9;
    ctx.beginPath();
    ctx.moveTo(5 - i * 2, offset + 3);
    ctx.lineTo(28 - i * 2, offset - 6);
    ctx.lineTo(28 - i * 2, offset);
    ctx.lineTo(5 - i * 2, offset + 9);
    ctx.fillStyle = fill;
    ctx.fill();
  });
  ctx.restore();
  drawText(ctx, "JobTailor", margin + 36, y, 112, 26, "#dcefff", 700);
  ctx.fillStyle = "#526480";
  ctx.fillRect(divider, y - 11, 1.2, 22);
  drawText(ctx, "项目讲解", divider + 15, y, 94, 21, "#c3d3e6");
  drawText(ctx, "3D 示意", width - margin - 108, y, 94, 19, "#b2c8e1", 500, 1, "right");
  drawText(ctx, progress, width - margin, y, 92, 21, color, 600, 1, "right");
}

function details(ctx: Context, shot: ProjectShot, vertical: boolean, color: string, t: number) {
  const x = vertical ? 280 : 54;
  const width = vertical ? 500 : 422;
  const align = vertical ? "center" : "left";
  const offset = shot.metric ? 0 : 58;
  drawText(ctx, shot.tech, x, vertical ? 86 : 135 + offset, width, 23, color, 600, 1, align);
  drawText(ctx, shot.title, x, vertical ? 130 : 226 + offset, width, vertical ? 39 : 48,
    "#f2f7ff", 700, vertical ? 1 : 2, align);

  if (shot.metric) {
    const { label, before, after } = shot.metric;
    const value = before ? `${before} → ${after}` : after;
    const reveal = smooth((t - 0.4) / 1.1);
    drawText(ctx, label, x, vertical ? 435 : 327, width, 22, "#c5daee", 500, 1, align);
    ctx.save();
    ctx.globalAlpha *= 0.82 + 0.18 * reveal;
    drawText(ctx, value, x, (vertical ? 475 : 386) + 5 * (1 - reveal), width,
      vertical ? 37 : 54, color, 700, 1, align);
    ctx.restore();
  }
  const y = vertical ? 515 : 459;
  const margin = vertical ? 30 : 54;
  const captionWidth = vertical ? 500 : 892;
  ctx.fillStyle = "#acceed38";
  ctx.fillRect(margin, y, captionWidth, 1);
  drawText(ctx, shot.caption, x, vertical ? 604 : 509, captionWidth, vertical ? 25 : 24,
    "#deeafa", 500, vertical ? 4 : 2, align);
}

/** Stateless eight-second chapters shared by interactive playback and exported frames. */
export function paintProjectFrame(canvas: HTMLCanvasElement, shots: ProjectShot[], seconds: number, yaw = 0): void {
  const ctx = canvas.getContext("2d");
  if (!ctx || !canvas.width || !canvas.height) return;
  const vertical = canvas.width < canvas.height;
  const width = vertical ? 560 : 1000;
  const height = vertical ? 700 : 562.5;
  ctx.save();
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.textBaseline = "middle";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const backdrop = ctx.createLinearGradient(0, 0, width, height);
  backdrop.addColorStop(0, "#0c1728");
  backdrop.addColorStop(1, "#0a1220");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, width, height);
  if (!shots.length) {
    ctx.restore();
    return;
  }

  const time = Math.min(8 * shots.length, Math.max(0, seconds));
  const index = Math.min(shots.length - 1, Math.floor(time / 8));
  const t = time - index * 8;
  const shot = shots[index];
  const color = accents[shot.kind] ?? accents.general;
  // Chapter boundaries remain visible while paused or seeking.
  const enter = index === 0 ? 0 : 1 - smooth(t / 0.55);
  const leave = index === shots.length - 1 ? 0 : smooth((t - 7.55) / 0.45);
  const turn = enter - leave;
  const angle = Math.min(1.5, Math.max(0.06, 0.62 + 0.16 * Math.sin(t * 0.7 + index * 1.3) + yaw - turn * 0.34));
  const pitch = 0.53 + 0.054 * Math.cos(t * 0.89 + index * 0.52) - 0.06 * turn;
  const compact = vertical && shot.metric;
  const scale = (vertical ? compact ? 0.71 : 0.88 : 1.08) * (0.966 + 0.048 * Math.sin(0.5*t + 0.45) + 0.018 * Math.cos(t));
  ctx.save();
  ctx.translate(vertical ? 280 : 709, vertical ? compact ? 329 : 380 : 335);
  ctx.scale(scale, scale);
  ctx.globalAlpha = 1 - 0.21 * (enter + leave);
  drawProjectModel(ctx, shot.kind, t, angle, pitch, color, 14 * (enter + leave));
  ctx.restore();

  const fade = vertical ? ctx.createLinearGradient(0, compact ? 400 : 467, 0, compact ? 435 : 512)
    : ctx.createLinearGradient(525, 0, 180, 0);
  fade.addColorStop(0, "#0c172800");
  fade.addColorStop(1, "#0c1728fa");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, height);
  const progress = [index + 1, shots.length].map(n => String(n).padStart(2, "0")).join(" / ");
  header(ctx, vertical, width, vertical ? 30 : 54, progress, color);
  details(ctx, shot, vertical, color, t);
  ctx.restore();
}
