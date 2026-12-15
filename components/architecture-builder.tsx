"use client";

import { ArrowLeft, ArrowRight, Pause, Play, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { components, describeNode, maxNodes, nodeIssue, type BuilderNode } from "../lib/architecture-builder";
import { drawProjectModel, type ModelKind } from "../lib/project-geometry";
import type { ProjectShot } from "../lib/project-scene";
import styles from "./architecture-builder.module.css";
import { ArchitectureSimulation } from "./architecture-simulation";

type Props = { shots: ProjectShot[]; onPresent: (nodes: ProjectShot[]) => void; onInvalidate: () => void };
type Drag = { from: number } | { source: BuilderNode["source"] };
const colors = { api: "#92caff", cache: "#ffad86", database: "#71e0ca", general: "#cbb5ff" };

function Model({ kind, yaw = 0 }: { kind: ModelKind; yaw?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 480, 390);
    ctx.save();
    ctx.translate(240, 251);
    ctx.lineJoin = ctx.lineCap = "round";
    drawProjectModel(ctx, kind, 2, (45 + yaw) * Math.PI / 180, 0.54, colors[kind], 0);
    ctx.restore();
  }, [kind, yaw]);
  return <canvas ref={ref} width={480} height={390} aria-hidden="true" />;
}

function Builder({ shots, onPresent, onInvalidate }: Props) {
  const [nodes, setNodes] = useState<BuilderNode[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [simulate, setSimulate] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [yaw, setYaw] = useState(0);
  const [target, setTarget] = useState<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const current = nodes[index];
  const count = nodes.length;
  const full = count >= maxNodes;
  const invalid = nodes.findIndex(node => nodeIssue(node));
  const ready = count > 0 && invalid === -1;
  const columns = count === 4 ? 2 : Math.min(count || 1, 3);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setIndex(index + 1);
      if (index + 1 >= count - 1) setPlaying(false);
    }, 2300);
    return () => window.clearTimeout(timer);
  }, [playing, index, count]);

  function select(position: number) {
    setPlaying(false);
    setIndex(position);
  }

  function update(next: BuilderNode[], position: number) {
    onInvalidate();
    setConfirmed(false);
    setNodes(next);
    select(Math.max(0, Math.min(position, next.length - 1)));
  }

  function insert(source: BuilderNode["source"], position = count) {
    if (full) return;
    const title = "title" in source ? source.title : source.tech;
    const next = [...nodes];
    const id = Math.max(0, ...nodes.map(node => node.id)) + 1;
    next.splice(position, 0, { source, title, id });
    update(next, position);
  }

  function move(from: number, to: number) {
    const next = [...nodes];
    const [node] = next.splice(from, 1);
    next.splice(to, 0, node);
    update(next, to);
  }

  function draggable(item: Drag) {
    return {
      draggable: true,
      onDragStart(event: DragEvent) {
        setPlaying(false);
        setDrag(item);
        event.dataTransfer.effectAllowed = "from" in item ? "move" : "copy";
        // Carry no resume data outside this dialog.
        event.dataTransfer.setData("application/x-jobtailor-node", "node");
      },
      onDragEnd() { setDrag(null); setTarget(null); },
    };
  }

  function destination(position: number) {
    return {
      onDragOver(event: DragEvent) {
        if (!drag) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "from" in drag ? "move" : "copy";
        setTarget(position);
      },
      onDrop(event: DragEvent) {
        event.preventDefault();
        event.stopPropagation();
        if (!drag) return;
        setDrag(null);
        setTarget(null);
        if ("from" in drag) move(drag.from, position);
        else insert(drag.source, position);
      },
    };
  }

  function libraryItem(source: BuilderNode["source"], key: number) {
    const title = "title" in source ? source.title : source.tech;
    return <button type="button" key={key} disabled={full} onClick={() => insert(source)}
      aria-label={`添加 ${title}`} {...(!full && draggable({ source }))}>
      <Model kind={source.kind} />
      <span>{title}{"caption" in source && <small>{source.tech}</small>}</span>
      <Plus size={15} aria-hidden="true" />
    </button>;
  }

  return <section className={styles.builder} aria-label="3D 架构搭建器">
    <div className={styles.switcher}>
      <button type="button" aria-pressed={!simulate} onClick={() => setSimulate(false)}>搭建路径</button>
      <button type="button" aria-pressed={simulate} onClick={() => { setPlaying(false); setSimulate(true); }}>故障模拟</button>
    </div>
    {simulate ? <>
      {invalid >= 0 && <p role="alert">路径中有未通过检查的节点，请返回搭建路径修改。当前仅使用示例。</p>}
      <ArchitectureSimulation nodes={ready ? nodes.map(describeNode) : []} yaw={yaw} />
    </> : <div className={styles.layout}>
      <aside className={styles.library} aria-label="组件库">
        <h3>组件库</h3>
        <p>{full ? "已满 6 个节点，移除后可继续添加。" : "点击添加，或拖到画布上的指定位置。"}</p>
        <div>{components.map(libraryItem)}</div>
        {shots.length > 0 && <>
          <h4>讲解片段</h4>
          <div>{shots.map(libraryItem)}</div>
        </>}
      </aside>
      <div className={styles.workspace}>
        <div className={styles.stage} aria-label="请求路径画布" role="group" {...destination(count)} data-target={target === count}>
          <div className={styles.bar}>
            <strong>请求路径 · {count} / {maxNodes}</strong>
            <label>视角<input type="range" aria-label="旋转视角" min="-40" max="40" value={yaw}
              onChange={event => setYaw(event.target.valueAsNumber)} /></label>
          </div>
          {current ? <div className={styles.path} style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`, maxWidth: `${columns * 15}rem`,
          }}>
            {nodes.map((node, i) => {
              const second = i >= columns;
              const name = node.title.trim() || "未命名";
              return <button type="button" key={node.id} className={styles.node}
                style={{ gridColumn: second ? columns * 2 - i : i + 1, gridRow: second ? 2 : 1 }}
                aria-label={`节点 ${i + 1}，${name}`} aria-pressed={i === index}
                onClick={() => select(i)} {...draggable({ from: i })} {...destination(i)}
                data-target={target === i} data-moving={playing && index === i}>
                <Model kind={node.source.kind} yaw={yaw} />
                <span>{i + 1} · {name}</span>
                {i < count - 1 && <svg aria-hidden="true" className={i === columns - 1 ? styles.turn : styles.edge}
                  data-back={second} viewBox="0 0 100 100" preserveAspectRatio="none">
                  {i === columns - 1 ? <>
                    <path d="M0 1 H67 Q92 1 92 12 V88 Q92 99 67 99 H0" />
                    <path d="M76 45 L92 51 L108 45" />
                  </> : <><path d="M0 50 H100" /><path d="M43 18 L65 50 L43 82" /></>}
                </svg>}
              </button>;
            })}
          </div> : <div className={styles.empty}>
            <Model kind="api" yaw={yaw} />
            <strong>从第一个节点开始</strong>
            <p>把组件或讲解片段拖到这里，也可以直接点选。</p>
          </div>}
          <div className={styles.transport}>
            <button type="button" disabled={!ready || count < 2} onClick={() => {
              if (index === count - 1) setIndex(0);
              setPlaying(!playing);
            }}>
              {playing ? <Pause size={15} /> : <Play size={15} />}
              {playing ? "暂停演示" : "播放路径"}
            </button>
            <span role="status">{count < 2 ? "添加至少两个节点可播放" : playing
              ? `${current.title} → ${nodes[index + 1].title}` : "拖动节点换序，点击节点编辑"}</span>
          </div>
        </div>
        {current && <div className={styles.editor}>
          <div className={styles.actions}>
            <label>节点名称
              <input type="text" maxLength={14} autoComplete="off" value={current.title}
                aria-invalid={!!nodeIssue(current)} onChange={event => update(nodes.map((node, i) =>
                  i === index ? { ...node, title: event.target.value } : node), index)} />
            </label>
            <button type="button" disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowLeft size={16} />前移</button>
            <button type="button" disabled={index === count - 1} onClick={() => move(index, index + 1)}>后移<ArrowRight size={16} /></button>
            <button type="button" onClick={() => update(nodes.filter((_, i) => i !== index), index)}>
              <Trash2 size={15} />移除
            </button>
          </div>
          <p>{"caption" in current.source ? "片段原文 · " + current.source.caption : "库中组件 · " + current.source.tech}</p>
          {invalid >= 0 && <p role="alert">节点 {invalid + 1} · {nodeIssue(nodes[invalid])}</p>}
        </div>}
        <div className={styles.footer}>
          <label><input type="checkbox" checked={confirmed} disabled={!ready}
            onChange={event => { setConfirmed(event.target.checked); onInvalidate(); }} />我已核对节点、顺序及敏感信息</label>
          <button type="button" disabled={!ready || !confirmed} onClick={() => { setPlaying(false); onPresent(nodes.map(describeNode)); }}>带入项目答辩</button>
        </div>
        <p>路径仅作架构示意，不会写入简历。请勿填写客户名称、内部地址或密钥。</p>
      </div>
    </div>}
  </section>;
}

export function ArchitectureBuilder(props: Props) {
  return <Builder key={JSON.stringify(props.shots)} {...props} />;
}
