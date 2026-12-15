import type { ProjectShot } from "./project-scene";

const escapeText = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const serial = (index: number) => String(index + 1).padStart(2, "0");

// Only static markup and locally encoded raster images leave the editor.
export function portfolioHtml(shots: ProjectShot[], images: string[], author: string, bio: string) {
  if (!shots.length || shots.length !== images.length) throw new Error("请为每个片段生成一张模型预览。");
  const heading = escapeText(author.trim() || "项目精选");
  const links = shots.map(({ tech }, index) =>
    `<a href="#work-${index}"><span>${serial(index)}</span>${escapeText(tech)}</a>`).join("");
  const projects = shots.map(({ title, caption, tech, metric }, index) => {
    const image = images[index];
    if (!/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) throw new Error("模型图片无效，请重新预览。");
    const outcome = metric ? `<dl><dt>${escapeText(metric.label)}</dt><dd>${metric.before ? escapeText(metric.before) + " → " : ""}${escapeText(metric.after)}</dd></dl>` : "";
    return `<article id="work-${index}">
      <figure><img src="${image}" width="564" height="432" alt="${escapeText(tech)} 的 3D 示意图"><figcaption>3D 示意</figcaption></figure>
      <div><strong>${serial(index)} / ${escapeText(tech)}</strong><h2>${escapeText(title)}</h2><p>${escapeText(caption)}</p>${outcome}</div>
    </article>`;
  }).join("\n");

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${heading} · 技术作品集</title>
<style>
*{box-sizing:border-box}
body{margin:0 auto;width:min(90%,1080px);background:#f6f7f5;color:#112337;font:16px/1.7 "Segoe UI","Microsoft YaHei","PingFang SC",sans-serif;overflow-wrap:anywhere}
header,footer{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:1.4rem 0;font-size:.86rem}
header{border-bottom:1px solid #c6d3d7}
header b:before{content:"";display:inline-block;background:#00736a;width:.6rem;height:.6rem;margin-right:.65rem;transform:rotate(45deg)}
header span,footer,dt{color:#526571}
h1,h2,p,figure,dd{margin:0}
h1,h2{line-height:1.24;letter-spacing:-.025em;text-wrap:balance}
h1{font-size:clamp(2.5rem,7vw,5rem);margin:clamp(2rem,6vw,5rem) 0 1rem}
h2{font-size:clamp(1.5rem,3vw,2.4rem);margin:.55rem 0 1rem}
p{max-width:42rem;color:#354b5c;white-space:pre-line}
main>p{font-size:1.1rem}
nav{display:flex;flex-wrap:wrap;gap:.6rem 1.5rem;margin:2rem 0}
a{display:inline-flex;align-items:center;min-height:44px;max-width:100%;gap:.5rem;color:#00665d;text-underline-offset:.32em}
nav a span{font: .8rem monospace;color:#526571}
article{display:grid;grid-template-columns:42% minmax(0,1fr);align-items:center;gap:6%;padding:clamp(1.6rem,4vw,3rem) 0;border-top:1px solid #c6d3d7}
article:target{border-color:#00736a}
figure{position:relative;overflow:hidden;border-radius:.65rem;background:#0c1728}
img{display:block;width:100%;height:auto}
figcaption{position:absolute;bottom:.55rem;left:.8rem;color:#cfdeed;font-size:.73rem}
strong,dd{color:#00665d}
strong{font-size:.88rem}
dl{margin:1.4rem 0 0}
dt{font-size:.84rem}
dd{font-weight:650;font-size:clamp(1.6rem,3vw,2.25rem);font-variant-numeric:tabular-nums}
footer{border-top:1px solid #c6d3d7}
@media(max-width:660px){article{grid-template-columns:minmax(0,1fr);gap:1.2rem}body{width:89%}}
@media print{article{break-inside:avoid}nav,footer{display:none}}
</style></head>
<body id="top"><header><b>技术作品集</b><span>${shots.length} 个项目片段</span></header>
<main><h1>${heading}</h1>${bio.trim() ? `<p>${escapeText(bio.trim())}</p>` : ""}
<nav aria-label="项目目录">${links}</nav>${projects}</main>
<footer><span>技术作品集</span><a href="#top">回到顶部 ↑</a></footer></body></html>`;
}
