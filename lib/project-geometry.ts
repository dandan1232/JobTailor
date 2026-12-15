type Point = [number, number];
type Paint = string | CanvasGradient;
export type ModelKind = "api" | "cache" | "database" | "general";

const { sin, cos, PI: pi } = Math;
const tau = 2 * pi;
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export function smooth(value: number) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}
const stone = ["#26374e", "#415974", "#18263b", "#233652", "#101d32", "#364f6b"];
const steel = ["#9aafc4", "#ecf7ff", "#617a96", "#a5bdd5", "#526784", "#c4d6e8"];
const glass = ["#172338", "#355375", "#101d34", "#1e3048", "#0b1320", "#31455f"];
const blue = ["#4182db", "#aedbff", "#235cae", "#5c9eef", "#194498", "#7ebcff"];
const peach = ["#e55738", "#ffad74", "#ae2e26", "#e85733", "#a52920", "#ff8353"];
const teal = ["#139584", "#b6fced", "#136259", "#32b59e", "#174748", "#61e9c9"];

const violet = ["#8355be", "#d3c4ff", "#5d40a1", "#a97feb", "#4b337b", "#bea6ff"];

// Orthographic camera. A positive z projects upwards on the canvas.
export function drawProjectModel(
  ctx: CanvasRenderingContext2D,
  kind: ModelKind,
  t: number,
  yaw: number,
  pitch: number,
  color: string,
  lift: number,
) {
  const C = cos(yaw),
    S = sin(yaw),
    P = pitch,
    H = Math.sqrt(1 - P * P);
  const flat = (x: number, y: number, z: number): Point => [C * x - S * y, (S * x + C * y) * P - z * H];
  function curve(points: Point[], fill: Paint | null, stroke?: Paint, w = 1, closed = true) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    if (closed) ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.lineWidth = w;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  function line(a: Point, b: Point, c: Paint, w = 1) {
    curve([a, b], null, c, w, false);
  }
  function rect(x: number, y: number, w: number, h: number, r: number, c: Paint) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = c;
    ctx.fill();
  }
  function disc(x: number, y: number, r: number, c: Paint) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fillStyle = c;
    ctx.fill();
  }
  function ramp(x: number, y: number, xx: number, yy: number, ...colors: string[]) {
    const g = ctx.createLinearGradient(x, y, xx, yy);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }
  function glow(x: number, y: number, w: number, h: number, c: string) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, c);
    g.addColorStop(1, c.slice(0, 7) + "00");
    disc(0, 0, 1, g);
    ctx.restore();
  }

  function plane(x: number, y: number, z: number, draw: () => void) {
    const [dx, dy] = flat(x, y, z);
    ctx.save();
    ctx.transform(C, S * P, -S, C * P, dx, dy);
    draw();
    ctx.restore();
  }

  // Extrude a rounded footprint, shading the front rim separately from the top.
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    r: number,
    mat: string[],
    tip?: Paint | null,
    edge = true,
  ) {
    const loop: Point[] = [],
      a = w / 2,
      b = d / 2,
      k = Math.min(r, a, b),
      round = k === a && k === b;
    for (let j = 0; j < 4; j++) {
      const dx = (j === 0 || j === 3 ? a - k : k - a) + x,
        dy = (j < 2 ? b - k : k - b) + y,
        n = round ? 20 : 5;
      for (let i = 0; i <= n; i++) {
        const t = ((j + i / n) * pi) / 2;
        loop.push([dx + k * cos(t), dy + k * sin(t)]);
      }
    }
    const upper = loop.map((v) => flat(...v, z + h)),
      lower = loop.map((v) => flat(...v, z));
    let l = 0,
      u = 0;
    for (let i = 1; i < upper.length; i++) {
      if (upper[i][0] < upper[l][0]) l = i;
      if (upper[i][0] > upper[u][0]) u = i;
    }
    const face = [];
    let i = u;
    while (true) {
      face.push(i);
      if (i === l) break;
      i = (i + 1) % loop.length;
    }
    const left = upper[l][0],
      right = upper[u][0],
      mid = flat(x, y, z + h)[1];
    const shade = ctx.createLinearGradient(left, 0, right, 0);
    const stops = round
      ? [0, 0.17, 0.38, 0.64, 0.88, 1]
      : [
          0,
          0.045,
          0.22,
          clamp((a * C - b * S) / (right - left) + 0.49, 0.26, 0.76),
          clamp((a * C - b * S) / (right - left) + 0.55, 0.325, 0.82),
          1,
        ];
    mat.forEach((c, j) => shade.addColorStop(stops[j], c));
    const rim = face.map((n) => upper[n]),
      base = face.map((n) => lower[n]);
    curve([...rim, ...base.slice().reverse()], shade);
    const top = tip || ramp(left, mid - 45, right, mid + 55, mat[1], mat[3], mat[0]);
    curve(upper, top);
    if (edge) {
      curve(upper, null, "#e1f4ff55", 0.85);
      curve(
        rim.map((p) => [p[0], p[1] + 0.9]),
        null,
        "#effbff75",
        1.1,
        false,
      );
      if (h > 3) curve(base, null, "#040d2155", 1.2, false);
    }
  }
  function shadow(x: number, y: number, z: number, w: number, d: number) {
    plane(x, y, z, () => {
      glow(3, 6, w * 0.87, d * 0.84, "#020917fc");
      glow(4, 7, w * 0.68, d * 0.68, "#020916b0");
    });
  }
  function board() {
    glow(9, 14, 229, 117, "#010715ef");
    glow(-2, 22, 188, 94, "#020815fb");
    box(0, 0, 0, 258, 258, 13, 25, glass);
    box(0, 0, 13, 260, 260, 3, 25, steel, null, false);
    box(0, 0, 16, 268, 268, 17, 26, stone);
    box(0, 0, 33, 267, 267, 4, 26, steel, ramp(-125, -98, 142, 100, "#8babc5", "#40587a", "#7395ae"));
    box(0, 0, 37, 256, 256, 4, 21, stone, ramp(-140, -100, 145, 90, "#233b5a", "#304864", "#112239"));
    plane(0, 0, 41, () => {
      for (let j = 0; j < 4; j++) {
        ctx.rotate(pi / 2);
        disc(111, 111, 6, "#071022");
        disc(111, 111, 4.1, "#b7c8de");
        disc(111, 111, 2.2, "#536a80");
        line([109, 111], [113, 111], "#233952", 1.4);
        for (let i = -8; i <= 8; i++) {
          rect(i * 10, 112, 5, 11, 1.1, "#122038");
          rect(i * 10, 112, 4, 9, 1, "#526983");
        }
        for (let i = -4; i <= 4; i++) {
          const x = i * 20;
          curve(
            [
              [x, 111],
              [x, 101],
              [x - 7, 93],
              [x - 7, 60],
            ],
            null,
            "#98badc65",
            1.4,
            false,
          );
          if ((i + j + 8) % 4 === 0) disc(x, 105, 2.1, color);
        }
      }
    });
    for (let i = 0; i < 4; i++) {
      const [x, y] = flat(-91 + i * 10, 134, 24);
      disc(x, y, 2, "#111a26");
      if (i === 0 || i <= 1 + sin(t * 4) * 1.9) {
        glow(x, y, 9, 8, color + "77");
        disc(x, y, 1.7, color);
      }
    }
    for (let i = 0; i < 10; i++) {
      const x = 39 + i * 6;
      line(flat(x, 134, 20), flat(x, 134, 28), "#0a1425", 2.5);
    }
  }

  // One symbolic chip, independent of how many modules the project really used.
  function chip() {
    shadow(0, 0, 41, 220, 220);
    const isApi = kind === "api";
    const z = 88 + 18 * smooth(t / 1.5) + 6 * sin(t * 1.6);
    box(0, 0, 45, 190, 190, 16, 25, glass);
    box(0, 0, 61, 190, 190, 4, 25, steel);
    box(0, 0, 65, 178, 178, 10, 20, stone);
    plane(0, 0, 76, () => glow(0, 0, 144, 144, color + "b0"));
    for (let i = -3; i <= 3; i++) {
      line(flat(i * 22, -60, 76), flat(i * 22, -60, z), color + "80", 1.6);
      line(flat(i * 22, 60, 76), flat(i * 22, 60, z), color + "80", 1.6);
    }
    box(0, 0, z, 168, 168, 10, 20, glass);
    box(0, 0, z + 10, 168, 168, 30, 20, isApi ? blue : violet);
    box(0, 0, z + 40, 156, 156, 4, 16, glass, ramp(-80, -z - 80, 70, -z + 50, isApi ? "#0e4287" : "#472773", "#122139"));
    plane(0, 0, z + 44, () => {
      for (let k = 0; k < 4; k++) {
        ctx.rotate(pi / 2);
        line([-57, -68], [57, -68], color + "85", 1.6);
        const x = ((t * 0.45) % 1) * 114 - 57;
        glow(x, -68, 18, 14, color + "77");
        disc(x, -68, 3, color);
      }
      const path = (points: Point[]) => curve(points, null, "#eaf5ff", 9, false);
      if (isApi) {
        path([
          [-25, -25],
          [-49, 0],
          [-25, 25],
        ]);
        path([
          [25, -25],
          [49, 0],
          [25, 25],
        ]);
        path([
          [10, -39],
          [-10, 39],
        ]);
      } else {
        path([
          [-44, 7],
          [-44, -32],
          [-10, -32],
          [1, -20],
          [44, -20],
        ]);
        path([
          [-44, 7],
          [44, -5],
          [44, 34],
          [-44, 34],
          [-44, 7],
        ]);
      }
    });
  }

  function cache() {
    shadow(0, 0, 41, 222, 215);
    const split = smooth((t - 0.2) / 1.5) - smooth((t - 4.1) / 1.6) * 0.85;
    for (let i = 0; i < 3; i++) {
      const z = 49 + i * (33 + split * 21) + 3 * sin(t * 2 - i * 0.85),
        size = 177;
      if (i > 0)
        for (let k = -2; k <= 2; k++) {
          const p = flat(k * 32, 0, z);
          line(p, flat(k * 32, 0, z - 36), "#ffaf7666", 1.6);
        }
      box(0, 0, z, size, size, 8, 20, glass);
      box(0, 0, z + 8, size, size, 20, 20, peach, ramp(-100, -z, 70, 40 - z, "#ffdf9e", "#ff8054", "#ed573a"));
      for (let k = 0; k < 7; k++) {
        const [x, y] = flat(-56 + k * 18, 88.5, z + 18);
        const on = (((t * 2 + i - k / 7) % 1) + 1) % 1 < 0.52;
        line([x, y], [x + C * 6, y + S * P * 6], on ? "#ffe7be" : "#982b27", 3.5);
        if (on) glow(x, y, 11, 6, "#ffba8270");
      }
      plane(0, 0, z + 28, () => {
        if (i < 2) {
          for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) rect(x * 20 - 6, y * 20 - 6, 12, 12, 3, "#ad3223a0");
        } else {
          curve(
            [
              [-11, -54],
              [30, -54],
              [6, -9],
              [43, -9],
              [-25, 59],
              [-10, 12],
              [-43, 12],
            ],
            "#fff3d8",
          );
          for (let j = 0; j < 4; j++) {
            ctx.rotate(pi / 2);
            line([-59, -72], [59, -72], "#ffddbb80", 1.7);
          }
        }
      });
    }
  }
  function database() {
    shadow(0, 0, 41, 219, 215);
    for (let i = 0; i < 3; i++) {
      const z = 44 + i * (39 + 16 * (1 - smooth((t - 0.8) / 2.7))) + 2 * sin(t * 1.55 + i);
      box(0, 0, z, 171, 171, 10, 86, glass);
      box(
        0,
        0,
        z + 10,
        188,
        188,
        29,
        94,
        ["#255175", "#698bb2", "#204669", "#19375d", "#112541", "#376589"],
        ramp(-100, -z - 50, 75, -z + 40, "#9acbec", "#4e85b4", "#254667"),
      );
      box(0, 0, z + 38, 188, 188, 2.6, 94, teal, null, false);
      for (let k = -1; k <= 1; k++) {
        const ang = pi / 2 - Math.atan2(S, C) + 0.34 + k * 0.125,
          pt = flat(cos(ang) * 94, sin(ang) * 94, z + 24);
        const on = k !== -1 || sin(4 * t - i) > 0;
        disc(...pt, 3.6, "#0a1833");
        if (on) {
          glow(...pt, 10, 10, "#4affe744");
          disc(...pt, 2.4, "#88ffde");
        }
      }
      if (i === 2)
        plane(0, 0, z + 41, () => {
          disc(0, 0, 82, "#265270");
          disc(0, 0, 80, "#163451");
          for (let j = 0; j < 60; j++) {
            const a = (tau * j) / 60;
            line([70 * cos(a), 70 * sin(a)], [74 * cos(a), 74 * sin(a)], cos(a - t * 2) > 0.45 ? "#83ffda" : "#466688", 2.4);
          }
          for (let k = -1; k <= 1; k++) {
            line([-37, k * 20], [37, k * 20], "#527ba0", 9);
            line([-37, k * 20], [37, k * 20], "#a3fbe5", 3);
          }
        });
    }
  }

  glow(0, -80, 390, 275, "#366baf40");
  glow(0, -46, 290, 256, color + "1c");
  const z0 = ctx.globalAlpha;
  plane(0, 0, 0, () => {
    for (let j = -11; j <= 11; j++) {
      const alpha = 0.15 * (1 - Math.abs(j) / 12);
      ctx.globalAlpha = alpha * z0;
      const L = 375;
      const v = 32 * j;
      line([-L, v], [L, v], ramp(-L, 0, L, 0, "#6f94ba00", "#759cc7", "#739ac400"), 1);
      line([v, -L], [v, L], ramp(0, -L, 0, L, "#6f94ba00", "#759cc7", "#739ac400"), 1);
    }
    ctx.globalAlpha = z0;
    for (let k = 0; k < 4; k++) {
      ctx.rotate(pi / 2);
      for (let j = -2; j <= 2; j++) {
        const x = j * 35,
          x2 = x + Math.sign(j) * 26;
        curve(
          [
            [x, 125],
            [x, 172],
            [x2, 198],
            [x2, 237],
          ],
          null,
          "#8ab5e239",
          1.1,
          false,
        );
        disc(x2, 237, 2.3, "#6d89a5");
        let d = (t * 0.4 + Math.abs(j) * 0.16 + k * 0.3) % 1;
        if (kind === "cache") d = 1 - d;
        const r = d * 112 + 125,
          dx = x + Math.sign(j) * clamp(r - 172, 0, 26);
        ctx.globalAlpha = 0.85 * z0 * sin(pi * d);
        glow(dx, r, 12, 12, color + "8f");
        disc(dx, r, 2.5, color);
        ctx.globalAlpha = z0;
      }
    }
  });

  ctx.translate(0, lift);
  board();
  if (kind === "cache") cache();
  else if (kind === "database") database();
  else chip();
}
