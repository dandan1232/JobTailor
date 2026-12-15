"use client";

import dynamic from "next/dynamic";
import { Box, X } from "lucide-react";
import { useRef, useState } from "react";
import styles from "./project-studio.module.css";

const ProjectStudio = dynamic(() => import("./project-studio"), {
  loading: () => <p role="status">正在准备项目讲解…</p>,
});

export function ProjectLauncher({ content, demo = false, job = "" }: { content: string; demo?: boolean; job?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={demo ? "hero-secondary " + styles.demo : "action-button"}
      disabled={!content.trim()} aria-haspopup="dialog" onClick={() => {
        dialog.current?.showModal();
        setOpen(true);
      }}>
      <Box size={17} />{demo ? "体验 3D 讲解" : "3D 项目讲解室"}
    </button>
    <dialog className={styles.modal} ref={dialog} aria-label="3D 项目讲解室" onClose={() => setOpen(false)}>
      <header className={styles.header}>
        <div><h2>3D 项目讲解室</h2><small>{demo ? "示例简历" : "当前草稿"} · 结构为示意</small></div>
        <button type="button" aria-label="关闭讲解室" onClick={() => dialog.current?.close()}><X size={19} /></button>
      </header>
      {open && <ProjectStudio key={content} content={content} demo={demo} job={job} />}
    </dialog>
  </>;
}
