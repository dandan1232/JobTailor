import { drawProjectModel } from "./project-geometry";
import { simulationAt, type SimulationMode, type simulationRoute } from "./architecture-simulation";

type Route = ReturnType<typeof simulationRoute>;
const colors = { api: "#92caff", cache: "#ffad86", database: "#71e0ca", general: "#cbb5ff" };
const heat = "#ffad80";
const mint = "#77e6c9";

// The same scene is used on screen and in the downloaded recording. Cache
// the projected models so only the queue and moving traffic need redrawing.
export function makeSimulationPainter(canvas: HTMLCanvasElement, mode: SimulationMode, route: Route, yaw: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器无法显示模拟画面。");
  const { path, focus, cache } = route;
  const distance = Math.min(409, 1210 / path.length);
  const center = (index: number) => 640 + (index - (path.length - 1) / 2) * distance;
  const size = Math.min(338, distance * 0.91);
  const models = path.map(node => {
    const image = document.createElement("canvas");
    image.width = 480;
    image.height = 390;
    const layer = image.getContext("2d")!;
    layer.translate(240, 251);
    layer.lineJoin = layer.lineCap = "round";
    drawProjectModel(layer, node.kind, 2, (45 + yaw) * Math.PI / 180, 0.54, colors[node.kind], 0);
    return image;
  });
  const background = ctx.createLinearGradient(0, 0, 1280, 720);
  background.addColorStop(0, "#10213a");
  background.addColorStop(1, "#09121f");
  const label = (value: string, x: number, y: number, size: number, color: string, width: number, align: CanvasTextAlign = "center") => {
    ctx.font = `600 ${size}px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, width);
  };
  return (time: number, still = false) => {
    const state = simulationAt(mode, time);
    const warning = state.period === 1;
    const accent = warning ? heat : state.period === 2 ? mint : "#9accff";
    const scaled = mode === "横向扩容" && state.period === 2;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 1280, 720);
    label("JobTailor   /   架构模拟", 52, 56, 31, "#dbeeff", 340, "left");
    label(mode, 640, 56, 37, "#f0f7ff", 400);
    label("示例数据  ·  " + state.phase, 1228, 56, 30, accent, 340, "right");

    // Pulses illustrate relative rates, without implying a packet-for-packet trace.
    for (let i = -1; i < path.length; i++) {
      const left = i < 0 ? 24 : center(i);
      const right = i === path.length - 1 ? 1256 : center(i + 1);
      const rate = cache >= 0 && i < cache ? 100 : i < focus ? state.incoming : state.completed;
      const pulses = Math.max(2, Math.round((right - left) * rate / 4100));
      ctx.fillStyle = "#344963";
      ctx.fillRect(left, 285, right - left, 3);
      ctx.fillStyle = i < focus ? accent : mint;
      for (let j = 0; j < pulses; j++) {
        const fraction = (j + (still ? 0.5 : (time * 2.4) % 1)) / pulses;
        ctx.beginPath();
        ctx.arc(left + fraction * (right - left), 286, 5.5, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    path.forEach((node, i) => {
      const x = center(i);
      const highlighted = i === focus || (i === cache && warning);
      const color = highlighted ? accent : "#ccddf1";
      const twin = scaled && i === focus;
      const width = twin ? size * 0.66 : size;
      for (const offset of twin ? [-size * 0.203, size * 0.203] : [0]) {
        ctx.drawImage(models[i], x + offset - width / 2, 286 - width * 251 / 480, width, width * 390 / 480);
      }
      if (highlighted) {
        const status = i === cache ? "失效" : twin ? "2 个实例" : mode === "MQ 削峰" ? "消息队列" : "观察节点";
        label(status, x, 118, 26, color, distance * 0.9);
      }
      if (i === cache && warning) {
        ctx.strokeStyle = heat;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(x - 26, 234); ctx.lineTo(x + 26, 286);
        ctx.moveTo(x + 26, 234); ctx.lineTo(x - 26, 286);
        ctx.stroke();
      }
      label(node.title, x, 420, 30, color, distance * 0.92);
    });

    ctx.fillStyle = "#243953";
    ctx.fillRect(52, 470, 1176, 1);
    const stats = [["流入 / 秒", state.incoming], ["处理上限 / 秒", state.capacity], ["完成 / 秒", state.completed],
      [mode === "MQ 削峰" ? "积压消息" : "积压请求", state.backlog]] as const;
    stats.forEach(([title, value], i) => {
      label(title, 196 + 296 * i, 509, 26, "#b0c7de", 270);
      label(String(value), 196 + 296 * i, 557, 46, i === 3 ? accent : "#e5f4ff", 270);
    });
    const slots = 56;
    for (let i = 0; i < slots; i++) {
      ctx.fillStyle = i < slots * state.backlog / state.peak ? accent : "#314966";
      ctx.fillRect(52 + i * 21, 603, 17, 16);
    }
    label(state.explanation, 640, 668, 30, "#e1eeff", 1176);
  };
}
