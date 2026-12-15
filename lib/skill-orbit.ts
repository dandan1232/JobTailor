import { analyzeResume, statedSkills } from "./analysis";
import { excerptError } from "./project-script";

export type Planet = { name: string; state: "岗位匹配" | "简历提及" | "缺少依据" | "加分待核"; lines: string[] };

export function skillPlanets(content: string, job: string) {
  const { requirements } = analyzeResume(content, job, "draft");
  const sources = new Map<string, string[]>();
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[•*-]\s*/, "");
    if (/^(?:求职意向|目标岗位|期望职位|计划|希望|准备学习|预计)/.test(line)) continue;
    for (const skill of statedSkills(line)) {
      const entries = sources.get(skill) ?? [];
      if (!excerptError(line, line) && !entries.includes(line) && entries.length < 4) entries.push(line);
      sources.set(skill, entries);
    }
  }
  const planets: Planet[] = Array.from(sources, ([name, lines]) => ({
    name, lines, state: requirements.some(r => r.label.split(" 或 ").includes(name)) ? "岗位匹配" : "简历提及",
  }));
  for (const r of requirements) {
    if (!r.label.split(" 或 ").some(name => sources.has(name))) {
      planets.push({ name: r.label, lines: [], state: r.importance === "preferred" ? "加分待核" : "缺少依据" });
    }
  }
  return planets;
}

// Embedded in the offline page too. This function must not capture module constants or user input.
export function paintOrbit(canvas: HTMLCanvasElement, planets: Planet[], focus: number, angle: number, scale: number) {
  const g = canvas.getContext("2d")!;
  function circle(x: number, y: number, r: number) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  }
  g.save();
  g.setTransform(canvas.width / 1280, 0, 0, canvas.height / 720, 0, 0);
  const bg = g.createRadialGradient(630, 320, 0, 680, 360, 710);
  bg.addColorStop(0, "#203e54"); bg.addColorStop(1, "#091524");
  g.fillStyle = bg; g.fillRect(0, 0, 1280, 720);
  for (let i = 0; i < 460; i++) {
    g.fillStyle = i % 5 ? "#9ebcce54" : "#cee6ff95";
    const r = i % 11 ? 1.2 : 2.2;
    g.fillRect((i*609.1 + Math.sin(i*7)*43) % 1280, (i*191.8 + Math.cos(i*3)*90) % 720, r, r);
  }
  g.translate(640, 336);
  g.scale(scale, scale);
  const others = planets.map((_, i) => i).filter(i => i !== focus);
  const ax = 444, ay = 206;
  for (const f of [.52, 1, 1.31]) {
    g.beginPath(); g.ellipse(0, 0, ax*f, ay*f, -.13, 0, 2*Math.PI);
    g.lineWidth = f === 1 ? 2 : 1;
    g.strokeStyle = f === 1 ? "#90adbf82" : "#779aaf40"; g.stroke();
  }
  const points = others.map((i, n) => {
    const a = angle + Math.PI*2*n/others.length;
    const z = Math.sin(a);
    const x = ax * Math.cos(a), y = ay * z;
    return { i, x: x*Math.cos(.13) + y*Math.sin(.13), y: y*Math.cos(.13) - x*Math.sin(.13), z, r: 33 + z*10 };
  });
  points.push({ i: focus, x: 0, y: 0, z: 0, r: 78 });
  for (const {i, x, y, r} of points.sort((a, b) => a.z - b.z)) {
    const { name, state } = planets[i];
    const missing = state === "缺少依据" || state === "加分待核";
    const color = missing ? "#ffbd7e" : state === "岗位匹配" ? "#6fd7c0" : "#8bbcea";
    g.save(); g.translate(x, y);
    if (i === focus || missing) {
      if (missing) g.setLineDash([5,6]);
      circle(0, 0, r+7); g.strokeStyle = color; g.lineWidth = 2; g.stroke();
      g.setLineDash([]);
    }
    circle(0, 0, r);
    const sphere = g.createRadialGradient(-r*.45, -r*.56, r*.02, 0, 0, r*1.04);
    sphere.addColorStop(0, missing ? "#9a785f" : "#e6f3f3"); sphere.addColorStop(.38, missing ? "#675144" : color);
    sphere.addColorStop(.92, "#162938"); sphere.addColorStop(1, color);
    g.fillStyle = sphere; g.fill();
    g.save(); g.clip(); g.rotate(-.32);
    for (let band = -5; band <= 5; band++) {
      const v = band/6;
      g.beginPath(); g.ellipse(0, v*r, Math.sqrt(1-v*v)*r, .11*r, 0, 0, Math.PI);
      g.strokeStyle = band % 2 ? "#0b27342e" : "#d2efef33"; g.lineWidth = r*.07; g.stroke();
    }
    g.restore();
    if (i === focus) {
      g.beginPath(); g.ellipse(0, 0, r*1.53, r*.31, -.32, -.22, Math.PI+.24);
      g.strokeStyle = "#e2edefbc"; g.lineWidth = 5; g.stroke();
    }
    const width = Math.min(245, Math.max(96, 28 + name.length*17));
    g.fillStyle = "#0c1b2ee6"; g.beginPath(); g.roundRect(-width/2, r+11, width, 38, 10); g.fill();
    g.font = "600 " + (i === focus ? 29 : 24) + 'px "Microsoft YaHei",sans-serif';
    g.textAlign = "center"; g.fillStyle = "#f1f7ff"; g.fillText(name, 0, r+38, width-10);
    g.restore();
  }
  g.restore();
  return points.map(p => ({ i: p.i, x: 640+p.x*scale, y: 336+p.y*scale, r: p.r*scale }));
}

export function orbitPage(planets: Planet[], initial: number) {
  const payload = JSON.stringify(planets).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline';base-uri 'none';form-action 'none'">
<title>JobTailor · 技能星球</title><style>body{background:#0b1928;color:#ebf4f7;max-width:1024px;margin:auto;padding:1rem;font:16px/1.7 sans-serif}
canvas{width:100%;cursor:pointer}button{font:inherit;color:inherit;background:#1b3449;padding:.35em .7em;border:0;margin:.2em}
button[aria-pressed=true]{background:#235f58}p{white-space:pre-wrap;overflow-wrap:anywhere}</style>
<h1>技能星球</h1><canvas width="1280" height="720" aria-label="技能分布"></canvas>
<label>旋转 <input id="turn" type="range" min="-3.14" max="3.14" step=".02" value=".28"></label>
<label>缩放 <input id="zoom" type="range" min=".75" max="1.15" step=".01" value="1"></label>
<nav></nav><p></p><script>
const paint=(${paintOrbit.toString()}), items=${payload}, canvas=document.querySelector("canvas");
let focus=${initial}, points;
const buttons=items.map((item,i)=>{const b=document.createElement("button"); b.textContent=item.name; b.onclick=()=>select(i); document.querySelector("nav").append(b); return b});
function select(i){focus=i; buttons.forEach((b,n)=>b.setAttribute("aria-pressed",n===i)); const item=items[i];
document.querySelector("p").textContent=[item.name+" · "+item.state,...item.lines].join("\\n");
points=paint(canvas,items,focus,+document.querySelector("#turn").value,+document.querySelector("#zoom").value)}
document.querySelectorAll("input").forEach(input=>input.oninput=()=>select(focus));
canvas.onclick=e=>{const p=points.find(p=>Math.hypot(p.x-e.offsetX*1280/canvas.clientWidth,p.y-e.offsetY*720/canvas.clientHeight)<p.r+10);if(p)select(p.i)};
select(focus);</script></html>`;
}
