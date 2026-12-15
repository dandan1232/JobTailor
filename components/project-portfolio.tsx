"use client";

import { useState } from "react";
import { portfolioHtml } from "../lib/project-portfolio";
import { paintProjectFrame, type ProjectShot } from "../lib/project-scene";
import styles from "./project-portfolio.module.css";

function renderModels(shots: ProjectShot[]) {
  const scene = document.createElement("canvas");
  scene.width = 1200;
  scene.height = 675;
  const image = document.createElement("canvas");
  image.width = 564;
  image.height = 432;
  const context = image.getContext("2d");
  if (!context || !scene.getContext("2d")) throw new Error("无法绘制模型。");
  return shots.map((shot) => {
    paintProjectFrame(scene, [shot], 4);
    // Crop just the model from the landscape scene. The portfolio uses real text beside it.
    context.drawImage(scene, 588, 108, image.width, image.height, 0, 0, image.width, image.height);
    return image.toDataURL("image/webp", 0.86);
  });
}

function PortfolioPreview({ shots, author, bio }: { shots: ProjectShot[]; author: string; bio: string }) {
  const [html, setHtml] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState(false);

  function preview() {
    try {
      setHtml(portfolioHtml(shots, renderModels(shots), author, bio));
      setError(false);
    } catch {
      setError(true);
    }
  }

  function download() {
    if (!html || !confirmed) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    link.download = "portfolio.html";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  if (!html) return <>
    <button type="button" className="action-button" disabled={!shots.length} onClick={preview}>预览作品集</button>
    {error && <p role="alert">生成预览失败，请检查浏览器能否绘制图片，或减少片段后重试。</p>}
  </>;
  return <>
    <iframe title="作品集预览" sandbox="" referrerPolicy="no-referrer" srcDoc={html} />
    <label className={styles.confirm}>
      <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      我已核对作品集内容，确认可以对外展示
    </label>
    <div className="draft-controls">
      <button type="button" className="action-button accept-button" disabled={!confirmed} onClick={download}>下载作品集 HTML</button>
      <span>单个文件，可离线打开或自行部署。</span>
    </div>
  </>;
}

export function ProjectPortfolio({ shots }: { shots: ProjectShot[] }) {
  const [author, setAuthor] = useState("");
  const [bio, setBio] = useState("");
  return <section className={styles.portfolio} aria-label="个人作品集">
    <h3>个人作品集</h3>
    <p>{shots.length ? `仅导出选中的 ${shots.length} 个片段、技术与成果、模型示意图，以及你填写的署名和简介。` : "请至少选择一个项目片段。"}
      在本机生成，不上传。请检查所选文字里是否有联系方式或保密信息。</p>
    <div className={styles.fields}>
      <label>署名（选填）<input maxLength={48} placeholder="姓名或昵称" value={author} onChange={(event) => setAuthor(event.target.value)} /></label>
      <label>个人简介（选填）<textarea maxLength={280} rows={2} placeholder="你擅长解决哪些问题？" value={bio} onChange={(event) => setBio(event.target.value)} /></label>
    </div>
    <PortfolioPreview key={JSON.stringify([shots, author, bio])} shots={shots} author={author} bio={bio} />
  </section>;
}
