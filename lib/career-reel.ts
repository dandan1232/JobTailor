import { statedSkills } from "./analysis";
import { drawProjectModel } from "./project-geometry";
import { paintProjectFrame, type ProjectShot } from "./project-scene";
import { paintOrbit, type Planet } from "./skill-orbit";

export type Reel = {
  shots: ProjectShot[];
  name: string;
  role: string;
  summary: string;
  contact: string;
  portrait: boolean;
};

export function reelChapters(shots: ProjectShot[]) {
  const chapter = shots.length === 1 ? 8 : 6;
  const recap = 11 + shots.length*chapter;
  return [
    { title: "片头", at: 0 }, { title: "技术与实践", at: 5 },
    ...shots.map((s,i) => ({ title: s.title, at: 11 + i*chapter })),
    { title: "项目回顾", at: recap }, { title: "片尾", at: recap+5 },
  ];
}

export function reelPainter({ shots, name, role, summary, contact, portrait }: Reel) {
  const chapters = reelChapters(shots);
  const end = chapters.at(-1)!.at + 6;
  const metrics = shots.flatMap(s => s.metric ? [s.metric] : []).slice(0, 2);
  const skills = statedSkills(shots.map(s => s.caption).join("\n"));
  const planets: Planet[] = (skills.length ? skills : [...new Set(shots.map(s => s.title))])
    .slice(0,8).map(skill => ({ name: skill, state: "简历提及", lines: [] }));
  let frame: HTMLCanvasElement;
  return function paint(canvas: HTMLCanvasElement, seconds: number) {
    const g = canvas.getContext("2d")!;
    const w = canvas.width, h = canvas.height;
    const time = Math.min(seconds, end-.01);
    const n = chapters.filter(c => c.at <= time).length-1;
    const chapter = chapters[n], t = time - chapter.at;
    const d = (chapters[n+1]?.at ?? end) - chapter.at;
    const enter = 1 - Math.pow(1-Math.min(1, t/.75), 3);
    const blue = "#92caff", mint = "#93e1cb", paper = "#ecf5ff";
    const line = (text: string, x: number, y: number, size: number, color: string, width = w-120) => {
      g.font = "600 "+size+'px "Microsoft YaHei","PingFang SC",sans-serif';
      g.fillStyle = color; g.fillText(text,x,y,width);
    };
    const model = (x: number, y: number, size: number) => {
      g.save();
      g.translate(x, y);
      g.lineCap = g.lineJoin = "round";
      g.scale(size, size);
      drawProjectModel(g, shots[0].kind, t, .6+t*.16, .52, blue, 12*(1-enter));
      g.restore();
    };

    g.save();
    g.fillStyle = "#0b1727"; g.fillRect(0,0,w,h);
    g.textBaseline = "middle";
    g.textAlign = "center";
    if (n === 0 || n === chapters.length-1) {
      const first = n === 0;
      const x = portrait ? w/2 : 74, y = portrait ? 796 : 312;
      model(portrait ? w/2 : 915, portrait ? 515 : 445, portrait ? 1.15 : 1.23);
      g.textAlign = portrait ? "center" : "left";
      const width = portrait ? w-76 : 558;
      line(first ? "个人作品  /  PROJECTS" : name || role || "项目讲解", x, y-96, 27, mint, width);
      line((first ? name || role : summary) || (first ? "项目集" : "感谢观看"), x, y+24*(1-enter),
        first ? 82 : 58, paper, width);
      line(first ? (name ? role : "") : contact, x, y+103, 33, blue, width);
    } else if (n === 1) {
      frame ??= document.createElement("canvas");
      if (frame.width !== 1280) { frame.width = 1280; frame.height = 720; }
      paintOrbit(frame, planets, 0, .28 + t*.35, .95);
      g.drawImage(frame,0,(h-w*9/16)/2,w,w*9/16);
      line("技术与实践", w/2, portrait ? 315 : 49, portrait ? 44 : 30, paper);
      if (portrait) {
        line(planets.slice(0,4).map(s => s.name).join("  ·  "), w/2, 935, 30, mint);
        line(planets.slice(4).map(s => s.name).join("  ·  "), w/2, 994, 30, mint);
      }
    } else if (n === chapters.length-2) {
      line(metrics.length ? "项目成果" : "项目回顾", w/2, h*.22, 38, mint);
      if (metrics.length) metrics.forEach(({ label, before, after }, i) => {
        const x = metrics.length === 1 || portrait ? w/2 : w*(.26+.48*i);
        const y = portrait && metrics.length > 1 ? h*(.42+.25*i) : h*.54;
        line(label,x,y-72,30,blue,portrait ? 600 : 460);
        line(before ? before+" → "+after : after,x,y+18*(1-enter),72,paper,portrait ? 610 : 532);
      });
      else shots.forEach((s,i) => line(s.title,w/2,h*.36+i*h*.086,34,paper));
    } else {
      const local = (n-2)*8 + t*8/d;
      if (!portrait) paintProjectFrame(canvas,shots,local);
      else {
        frame ??= document.createElement("canvas");
        if (frame.width !== 720) { frame.width = 720; frame.height = 900; }
        paintProjectFrame(frame,shots,local);
        g.drawImage(frame,0,190);
        line(chapter.title,w/2,113,36,paper);
        line(name || role || "项目集",w/2,1160,28,blue);
      }
    }
    g.textAlign = "left";
    if (n === 0 || n >= chapters.length-2 || portrait) {
      line("JobTailor",44,44,22,blue);
      g.textAlign = "right";
      line("0"+(n+1)+" / "+chapters.length,w-44,44,22,blue);
    }
    g.fillStyle = "#0b1727";
    g.globalAlpha = Math.max(0, 1-Math.min(t,d-t)*4) * .68;
    g.fillRect(0,0,w,h);
    g.globalAlpha = 1; g.fillStyle = mint; g.fillRect(0,h-5,w*time/end,5);
    g.restore();
  };
}
