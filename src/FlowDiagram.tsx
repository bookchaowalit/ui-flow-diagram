"use client";

import { createElement, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

/** One SVG child as [tag, attributes, children?] on a 24×24 grid (Lucide's icon node format). */
export type FlowIconShape = readonly [tag: string, attrs: object, children?: readonly FlowIconShape[]];
/**
 * An icon drawn at the left of a node, on a 24×24 grid.
 * - a string: one filled path, such as `path` from Simple Icons (brand logos)
 * - `{ node }`: stroked shapes, such as an icon from `@lucide/icons`, passed as it is
 */
export type FlowIcon = string | { readonly node: readonly FlowIconShape[] };
export type FlowNode = {
  id: string;
  name: string;
  col: number;
  row: number;
  icon?: FlowIcon;
  /** Fixed icon colour, such as a brand colour. By default the icon follows the theme. */
  iconColor?: string;
};

const camel = (k: string) => k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** Draws [tag, attrs, children?] shapes as React elements. Only string and number attributes are kept. */
const shapes = (list: readonly FlowIconShape[]): ReactNode[] =>
  list.map(([tag, attrs, children], i) => {
    const props: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(attrs))
      if (k !== "key" && (typeof v === "string" || typeof v === "number")) props[camel(k)] = v;
    return createElement(tag, { key: i, ...props }, ...(children ? shapes(children) : []));
  });

function Icon({ icon, x, y, size, color }: { icon: FlowIcon; x: number; y: number; size: number; color?: string }) {
  const stroke = typeof icon !== "string";
  return (
    <svg
      x={x}
      y={y}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={stroke ? "fd-icon fd-icon-stroke" : "fd-icon"}
      style={color ? { color } : undefined}
      aria-hidden="true"
    >
      {stroke ? shapes(icon.node) : <path d={icon} />}
    </svg>
  );
}
export type FlowStep = {
  /** Edges that carry a moving dot in this step: [fromId, toId] */
  edges: [string, string][];
  /** Extra nodes to highlight (e.g. a summary step with no edges) */
  nodes?: string[];
  text: string;
};
export type FlowSpec = { nodes: FlowNode[]; steps: FlowStep[] };

type Props = {
  spec: FlowSpec;
  /** Start playing on load. Ignored when the user prefers reduced motion. */
  autoPlay?: boolean;
  /** ms for the dot to travel one edge */
  travelMs?: number;
  /** ms to pause at the end of each step */
  holdMs?: number;
  /** Below this width the diagram flips to a vertical layout */
  narrowAt?: number;
  ariaLabel?: string;
  className?: string;
};

const NODE_H = 40;
const ICON = 18;
/** Room the icon takes at the left of a node: padding + icon + gap */
const ICON_ROOM = 12 + ICON + 6;

export default function FlowDiagram({
  spec,
  autoPlay = true,
  travelMs = 2000,
  holdMs = 1200,
  narrowAt = 600,
  ariaLabel = "Animated flow diagram",
  className,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduce = useRef(false);

  // refs used by the animation loop (no re-render per frame)
  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});
  const dotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const t = useRef(0);
  const stepRef = useRef(0);
  const playingRef = useRef(false);

  const n = spec.steps.length;
  const current = spec.steps[step] ?? { edges: [], text: "" };

  // reduced-motion + autoplay
  useEffect(() => {
    reduce.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPlaying(autoPlay && !reduce.current);
  }, [autoPlay]);

  // track container size
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // reset step if the spec changes
  useEffect(() => setStep(0), [spec]);

  const go = (i: number) => setStep(((i % n) + n) % n);

  useEffect(() => {
    stepRef.current = step;
    t.current = reduce.current && !playingRef.current ? travelMs * 0.6 : 0;
  }, [step, travelMs]);
  useEffect(() => { playingRef.current = playing; }, [playing]);

  // layout: grid cells -> pixels, transposed on narrow screens
  const layout = useMemo(() => {
    const { w, h } = size;
    if (!w || !h || !spec.nodes.length) return null;
    const narrow = w < narrowAt;
    const nc = Math.max(...spec.nodes.map((x) => x.col)) + 1;
    const nr = Math.max(...spec.nodes.map((x) => x.row)) + 1;
    const C = narrow ? nr : nc, R = narrow ? nc : nr;
    const cw = w / C, rh = h / R;
    // Nodes get wider when any of them has an icon, so the text keeps the same room.
    // When cells are too narrow for icon and text, drop the icons and keep the text.
    const room = cw - 20;
    const icons = spec.nodes.some((x) => x.icon) && Math.min(132 + ICON_ROOM - 12, room) >= 120;
    const nw = Math.min(icons ? 132 + ICON_ROOM - 12 : 132, room);
    const pos: Record<string, { x: number; y: number }> = {};
    for (const node of spec.nodes) {
      const c = narrow ? node.row : node.col, r = narrow ? node.col : node.row;
      pos[node.id] = { x: cw * (c + 0.5), y: rh * (r + 0.5) };
    }
    const edges: { key: string; d: string }[] = [];
    const seen = new Set<string>();
    for (const s of spec.steps)
      for (const [a, b] of s.edges) {
        const key = `${a}>${b}`;
        if (seen.has(key) || !pos[a] || !pos[b]) continue;
        seen.add(key);
        const A = pos[a], B = pos[b], dx = B.x - A.x, dy = B.y - A.y;
        let d: string;
        if (Math.abs(dx) >= Math.abs(dy)) {
          const g = Math.sign(dx) || 1, sx = A.x + (g * nw) / 2, ex = B.x - (g * nw) / 2, m = (sx + ex) / 2;
          d = `M${sx},${A.y} C${m},${A.y} ${m},${B.y} ${ex},${B.y}`;
        } else {
          const g = Math.sign(dy) || 1, sy = A.y + (g * NODE_H) / 2, ey = B.y - (g * NODE_H) / 2, m = (sy + ey) / 2;
          d = `M${A.x},${sy} C${A.x},${m} ${B.x},${m} ${B.x},${ey}`;
        }
        edges.push({ key, d });
      }
    return { pos, nw, edges, icons };
  }, [size, spec, narrowAt]);

  // animation loop
  useEffect(() => {
    let raf = 0, last = 0;
    const tick = (now: number) => {
      const dt = last ? Math.min(now - last, 64) : 0;
      last = now;
      if (playingRef.current) {
        t.current += dt;
        if (t.current > travelMs + holdMs) {
          setStep((s) => (s + 1) % n);
          t.current = 0;
        }
      }
      const p = Math.min(t.current / travelMs, 1);
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      const edges = spec.steps[stepRef.current]?.edges ?? [];
      edges.forEach(([a, b], i) => {
        const dot = dotRefs.current[i], path = pathRefs.current[`${a}>${b}`];
        if (!dot || !path) return;
        if (t.current <= 0 || p >= 1) { dot.style.opacity = "0"; return; }
        const pt = path.getPointAtLength(e * path.getTotalLength());
        dot.setAttribute("cx", String(pt.x));
        dot.setAttribute("cy", String(pt.y));
        dot.style.opacity = "1";
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [spec, n, travelMs, holdMs]);

  const onNodes = new Set(current.nodes ?? []);
  for (const [a, b] of current.edges) { onNodes.add(a); onNodes.add(b); }
  const onEdges = new Set(current.edges.map(([a, b]) => `${a}>${b}`));

  return (
    <div
      className={`fd ${className ?? ""}`}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(step + 1);
        else if (e.key === "ArrowLeft") go(step - 1);
      }}
    >
      <div className="fd-fig" ref={boxRef}>
        {layout && (
          <svg viewBox={`0 0 ${size.w} ${size.h}`} role="img" aria-label={ariaLabel}>
            <g>
              {layout.edges.map(({ key, d }) => (
                <path
                  key={key}
                  ref={(el) => { pathRefs.current[key] = el; }}
                  d={d}
                  className={onEdges.has(key) ? "fd-edge on" : "fd-edge"}
                />
              ))}
            </g>
            <g>
              {current.edges.map((_, i) => (
                <circle key={`${step}-${i}`} ref={(el) => { dotRefs.current[i] = el; }} r={5} className="fd-dot" />
              ))}
            </g>
            <g>
              {spec.nodes.map((node) => {
                const p = layout.pos[node.id];
                const on = onNodes.has(node.id);
                return (
                  <g key={node.id} className={on ? "fd-node on" : "fd-node"}>
                    <rect x={p.x - layout.nw / 2} y={p.y - NODE_H / 2} width={layout.nw} height={NODE_H} rx={NODE_H / 2} />
                    {layout.icons && node.icon && (
                      <Icon icon={node.icon} x={p.x - layout.nw / 2 + 12} y={p.y - ICON / 2} size={ICON} color={node.iconColor} />
                    )}
                    {/* With an icon, centre the text in the space to its right */}
                    <text x={layout.icons && node.icon ? p.x + (ICON_ROOM - 12) / 2 : p.x} y={p.y + 5} textAnchor="middle">{node.name}</text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}
      </div>

      <div className="fd-foot">
        <div className="fd-cap" aria-live="polite">
          <div className="fd-n">{step + 1} / {n}</div>
          <p>{current.text}</p>
        </div>
        <div className="fd-ctl">
          <button type="button" onClick={() => go(step - 1)} aria-label="Previous step">←</button>
          <button type="button" className="fd-play" onClick={() => setPlaying((v) => !v)}>
            {playing ? "หยุด" : "เล่น"}
          </button>
          <button type="button" onClick={() => go(step + 1)} aria-label="Next step">→</button>
        </div>
      </div>

      <div className="fd-dots">
        {spec.steps.map((_, i) => (
          <button key={i} type="button" aria-label={`Step ${i + 1}`} aria-current={i === step} onClick={() => go(i)} />
        ))}
      </div>
    </div>
  );
}
