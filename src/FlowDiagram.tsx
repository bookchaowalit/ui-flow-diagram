"use client";

import { createElement, type ReactNode, type Ref, useEffect, useId, useMemo, useRef, useState } from "react";

/** One SVG child as [tag, attributes, children?] on a 24×24 grid (Lucide's icon node format). */
export type FlowIconShape = readonly [tag: string, attrs: object, children?: readonly FlowIconShape[]];
/**
 * An icon drawn at the left of a node, on a 24×24 grid.
 * - a string: one filled path, such as `path` from Simple Icons (brand logos)
 * - `{ node }`: stroked shapes, such as an icon from `@lucide/icons`, passed as it is
 */
export type FlowIcon = string | { readonly node: readonly FlowIconShape[] };
/**
 * How a node is drawn:
 * - `pill` (default): rounded ends
 * - `box`: small corners, for a thing or a person
 * - `decision`: pointed ends, for a choice
 * - `database`: a cylinder, for stored data
 */
export type FlowShape = "pill" | "box" | "decision" | "database";
export type FlowNode = {
  id: string;
  name: string;
  col: number;
  row: number;
  icon?: FlowIcon;
  /** Fixed icon colour, such as a brand colour. By default the icon follows the theme. */
  iconColor?: string;
  shape?: FlowShape;
  /** A short second line under the name, such as "2 min" or "LINE OA" */
  note?: string;
};
/** What travels along the lines in a step, in place of the plain dot: an icon in a bubble, a short word, or both. */
export type FlowCarry = {
  icon?: FlowIcon;
  /** One or two words, drawn above the moving icon or dot */
  text?: string;
  /** Fixed icon colour. By default the accent colour. */
  iconColor?: string;
};
export type FlowStep = {
  /** Edges that carry a moving dot in this step: [fromId, toId] */
  edges: [string, string][];
  /** Extra nodes to highlight (e.g. a summary step with no edges) */
  nodes?: string[];
  text: string;
  /** What moves along this step's edges. Default: a plain dot. */
  carry?: FlowCarry;
};
/** A short word on a line, such as "order" or "reply" */
export type FlowEdgeLabel = { from: string; to: string; text: string };
/** A dashed box around some nodes, with a name at its top left, such as "Automated" */
export type FlowGroup = { label: string; nodes: string[] };
export type FlowSpec = { nodes: FlowNode[]; steps: FlowStep[]; edgeLabels?: FlowEdgeLabel[]; groups?: FlowGroup[] };

/** Text of the controls. Defaults: Thai play/pause, English screen-reader labels. */
export type FlowLabels = {
  play?: string;
  pause?: string;
  /** Screen-reader label of the ← button */
  prev?: string;
  /** Screen-reader label of the → button */
  next?: string;
  /** Screen-reader label of each step dot; gets the step number from 1 */
  step?: (n: number) => string;
};

type Props = {
  spec: FlowSpec;
  /** Play when the diagram comes into view. Ignored when the user prefers reduced motion. */
  autoPlay?: boolean;
  /** ms for the dot to travel one edge */
  travelMs?: number;
  /** ms to pause at the end of each step */
  holdMs?: number;
  /**
   * Below this width the diagram flips to a vertical layout.
   * The first frame (drawn before the page's JavaScript runs) flips at 600px whatever this is.
   */
  narrowAt?: number;
  /** Draw an arrowhead at the end of each line */
  arrows?: boolean;
  ariaLabel?: string;
  labels?: FlowLabels;
  className?: string;
};

const NODE_H = 40;
/** Node height when any node has a note (two lines) */
const NODE_H_NOTE = 52;
/** Groups: space between the box and its nodes, and room above for the name */
const GROUP_PAD = 10;
const GROUP_LABEL = 18;
const ICON = 18;
/** Room the icon takes at the left of a node: padding + icon + gap */
const ICON_ROOM = 12 + ICON + 6;
/** Moving bubble: radius and icon size */
const CARRY_R = 13;
const CARRY_ICON = 16;
/** Edge labels: rough width per character at 12px, and the shortest line that gets one */
const LABEL_CHAR_W = 6.5;
const LABEL_MIN_GAP = 24;
/** Sizes of the first frame, before the box is measured: wide and narrow (vertical) */
const PRE_WIDE_W = 960;
const PRE_ROW_H = 100;
const PRE_NARROW = { w: 360, h: 520 };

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

/** The thing that moves along a line, drawn around (0, 0) */
function Carry({ carry }: { carry?: FlowCarry }) {
  const icon = carry?.icon;
  return (
    <>
      {icon ? (
        <>
          <circle r={CARRY_R} className="fd-carry-bg" />
          <Icon icon={icon} x={-CARRY_ICON / 2} y={-CARRY_ICON / 2} size={CARRY_ICON} color={carry?.iconColor} />
        </>
      ) : (
        <circle r={5} />
      )}
      {carry?.text && (
        <text y={icon ? -CARRY_R - 6 : -10} textAnchor="middle" className="fd-carry-text">
          {carry.text}
        </text>
      )}
    </>
  );
}

/** The outline of a node, centred on (x, y) */
function Shape({ shape, x, y, w, h }: { shape?: FlowShape; x: number; y: number; w: number; h: number }) {
  const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2;
  if (shape === "box") return <rect className="fd-shape" x={x0} y={y0} width={w} height={h} rx={6} />;
  if (shape === "decision") {
    // Shallower points on narrow nodes, so the name keeps its room
    const k = Math.min(h / 2, w * 0.15);
    return <path className="fd-shape" d={`M${x0},${y} L${x0 + k},${y0} L${x1 - k},${y0} L${x1},${y} L${x1 - k},${y1} L${x0 + k},${y1} Z`} />;
  }
  if (shape === "database") {
    const e = 6, r = w / 2;
    return (
      <>
        <path className="fd-shape" d={`M${x0},${y0 + e} A${r},${e} 0 0 1 ${x1},${y0 + e} V${y1 - e} A${r},${e} 0 0 1 ${x0},${y1 - e} Z`} />
        <path className="fd-shape-line" d={`M${x0},${y0 + e} A${r},${e} 0 0 0 ${x1},${y0 + e}`} />
      </>
    );
  }
  return <rect className="fd-shape" x={x0} y={y0} width={w} height={h} rx={h / 2} />;
}

type Edge = {
  key: string;
  d: string;
  /** Where the line meets its target node; its label sits just before it, where the curve runs straight */
  end: { x: number; y: number };
  /** true when the line runs mostly left-right */
  across: boolean;
  /** Length of the line between the two nodes, along its main direction */
  gap: number;
  /** true when both nodes are on one row (left-right) or one column (up-down), so the line is straight */
  straight: boolean;
};
type Layout = {
  w: number;
  h: number;
  pos: Record<string, { x: number; y: number }>;
  nw: number;
  /** Node height: taller when any node has a note */
  nh: number;
  edges: Edge[];
  icons: boolean;
};

/** Grid cells -> pixels for a box of w×h, transposed when narrow. */
function computeLayout(spec: FlowSpec, w: number, h: number, narrow: boolean): Layout | null {
  if (!w || !h || !spec.nodes.length) return null;
  const nc = Math.max(...spec.nodes.map((x) => x.col)) + 1;
  const nr = Math.max(...spec.nodes.map((x) => x.row)) + 1;
  const C = narrow ? nr : nc, R = narrow ? nc : nr;
  const cw = w / C, rh = h / R;
  // Nodes get wider when any of them has an icon, so the text keeps the same room.
  // When cells are too narrow for icon and text, drop the icons and keep the text.
  const room = cw - 20;
  const icons = spec.nodes.some((x) => x.icon) && Math.min(132 + ICON_ROOM - 12, room) >= 120;
  const nw = Math.min(icons ? 132 + ICON_ROOM - 12 : 132, room);
  const nh = spec.nodes.some((x) => x.note) ? NODE_H_NOTE : NODE_H;
  const pos: Record<string, { x: number; y: number }> = {};
  for (const node of spec.nodes) {
    const c = narrow ? node.row : node.col, r = narrow ? node.col : node.row;
    pos[node.id] = { x: cw * (c + 0.5), y: rh * (r + 0.5) };
  }
  const edges: Edge[] = [];
  const seen = new Set<string>();
  for (const [a, b] of spec.steps.flatMap((s) => s.edges)) {
    const key = `${a}>${b}`;
    if (seen.has(key) || !pos[a] || !pos[b]) continue;
    seen.add(key);
    const A = pos[a], B = pos[b], dx = B.x - A.x, dy = B.y - A.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      const g = Math.sign(dx) || 1, sx = A.x + (g * nw) / 2, ex = B.x - (g * nw) / 2, m = (sx + ex) / 2;
      edges.push({
        key,
        d: `M${sx},${A.y} C${m},${A.y} ${m},${B.y} ${ex},${B.y}`,
        end: { x: ex, y: B.y },
        across: true,
        gap: Math.abs(ex - sx),
        straight: A.y === B.y,
      });
    } else {
      const g = Math.sign(dy) || 1, sy = A.y + (g * nh) / 2, ey = B.y - (g * nh) / 2, m = (sy + ey) / 2;
      edges.push({
        key,
        d: `M${A.x},${sy} C${A.x},${m} ${B.x},${m} ${B.x},${ey}`,
        end: { x: B.x, y: ey },
        across: false,
        gap: Math.abs(ey - sy),
        straight: A.x === B.x,
      });
    }
  }
  return { w, h, pos, nw, nh, edges, icons };
}

type FigureProps = {
  spec: FlowSpec;
  layout: Layout;
  ariaLabel: string;
  arrows: boolean;
  onNodes: Set<string>;
  onEdges: Set<string>;
  className?: string;
  /** Moving dots, only on the measured (live) figure */
  dots?: ReactNode;
  pathRef?: (key: string) => Ref<SVGPathElement>;
  /** Live figure only: a click on a node goes to the first step that lights it */
  onNodeClick?: (id: string) => void;
  /** Nodes that some step lights, so a click on them goes somewhere */
  linked?: Set<string>;
};

function Figure({ spec, layout, ariaLabel, arrows, onNodes, onEdges, className, dots, pathRef, onNodeClick, linked }: FigureProps) {
  // Marker ids must be unique on the page; useId's own characters are not all safe inside url(#...).
  const id = `fd${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // Labels name lines that a step moves along; a label for any other pair is not drawn.
  const edgeLabel = new Map((spec.edgeLabels ?? []).map((l) => [`${l.from}>${l.to}`, l.text]));
  return (
    <svg viewBox={`0 0 ${layout.w} ${layout.h}`} role="img" aria-label={ariaLabel} className={className}>
      {arrows && (
        <defs>
          {["", "-on"].map((s) => (
            <marker
              key={s}
              id={`${id}${s}`}
              viewBox="0 0 10 10"
              refX={10}
              refY={5}
              markerWidth={8}
              markerHeight={8}
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M0,1 L10,5 L0,9 z" className={s ? "fd-arrow on" : "fd-arrow"} />
            </marker>
          ))}
        </defs>
      )}
      {spec.groups && spec.groups.length > 0 && (
        <g>
          {spec.groups.map((group, i) => {
            const ps = group.nodes.map((id) => layout.pos[id]).filter(Boolean);
            if (!ps.length) return null;
            const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
            // Keep the box inside the picture, even when its nodes sit at the edge
            const x0 = Math.max(1, Math.min(...xs) - layout.nw / 2 - GROUP_PAD);
            const x1 = Math.min(layout.w - 1, Math.max(...xs) + layout.nw / 2 + GROUP_PAD);
            const y0 = Math.max(1, Math.min(...ys) - layout.nh / 2 - GROUP_PAD - GROUP_LABEL);
            const y1 = Math.min(layout.h - 1, Math.max(...ys) + layout.nh / 2 + GROUP_PAD);
            const on = group.nodes.some((id) => onNodes.has(id));
            return (
              <g key={i} className={on ? "fd-group on" : "fd-group"}>
                <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={12} />
                <text x={x0 + 12} y={y0 + 16}>{group.label}</text>
              </g>
            );
          })}
        </g>
      )}
      <g>
        {layout.edges.map(({ key, d }) => {
          const on = onEdges.has(key);
          return (
            <path
              key={key}
              ref={pathRef?.(key)}
              d={d}
              className={on ? "fd-edge on" : "fd-edge"}
              markerEnd={arrows ? `url(#${id}${on ? "-on" : ""})` : undefined}
            />
          );
        })}
      </g>
      <g>
        {layout.edges.map(({ key, end, across, gap, straight }) => {
          const text = edgeLabel.get(key);
          // A straight left-right line holds its label between the two nodes, so the label must fit there.
          // Curved and up-down lines have their label off to the side, over empty grid space.
          const need = across && straight ? text ? text.length * LABEL_CHAR_W + 24 : 0 : LABEL_MIN_GAP;
          if (!text || gap < need) return null;
          // Near the arrowhead, where lines that fan out from one node are apart, so their labels do not overlap.
          // Above a left-right line; beside an up-down one, on the side away from where the line comes in.
          const from = layout.pos[key.split(">")[0]] ?? end;
          const back = across ? (end.x > from.x ? -12 : 12) : from.x > end.x + 1 ? -8 : 8;
          // Keep the word inside the picture: near the left or right edge, move it in
          const tw = text.length * LABEL_CHAR_W;
          let x = end.x + back;
          if (back < 0) x = Math.max(x, tw + 2);
          else x = Math.min(x, layout.w - tw - 2);
          return (
            <text
              key={key}
              x={x}
              y={across ? end.y - 8 : end.y - 10}
              textAnchor={back < 0 ? "end" : "start"}
              className={onEdges.has(key) ? "fd-elabel on" : "fd-elabel"}
            >
              {text}
            </text>
          );
        })}
      </g>
      <g>
        {spec.nodes.map((node) => {
          const p = layout.pos[node.id];
          const link = onNodeClick && linked?.has(node.id);
          // With an icon, centre the text in the space to its right
          const tx = layout.icons && node.icon ? p.x + (ICON_ROOM - 12) / 2 : p.x;
          let cls = onNodes.has(node.id) ? "fd-node on" : "fd-node";
          if (link) cls += " fd-link";
          return (
            <g key={node.id} className={cls} onClick={link ? () => onNodeClick?.(node.id) : undefined}>
              <Shape shape={node.shape} x={p.x} y={p.y} w={layout.nw} h={layout.nh} />
              {layout.icons && node.icon && (
                <Icon icon={node.icon} x={p.x - layout.nw / 2 + 12} y={p.y - ICON / 2} size={ICON} color={node.iconColor} />
              )}
              <text className="fd-name" x={tx} y={node.note ? p.y - 1 : p.y + 5} textAnchor="middle">
                {node.name}
              </text>
              {node.note && (
                <text className="fd-note" x={tx} y={p.y + 15} textAnchor="middle">
                  {node.note}
                </text>
              )}
            </g>
          );
        })}
      </g>
      {/* Moving things go on top, so a bubble passing a node stays readable */}
      {dots && <g>{dots}</g>}
    </svg>
  );
}

export default function FlowDiagram({
  spec,
  autoPlay = true,
  travelMs = 2000,
  holdMs = 1200,
  narrowAt = 600,
  arrows = true,
  ariaLabel = "Animated flow diagram",
  labels,
  className,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const reduce = useRef(false);
  const playingRef = useRef(false);
  playingRef.current = playing;

  // refs used by the animation loop (no re-render per frame)
  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});
  const dotRefs = useRef<(SVGGElement | null)[]>([]);
  const barRef = useRef<HTMLDivElement>(null);
  const t = useRef(0);

  const n = spec.steps.length;
  const current = spec.steps[step] ?? { edges: [], text: "" };
  const L = {
    play: labels?.play ?? "เล่น",
    pause: labels?.pause ?? "หยุด",
    prev: labels?.prev ?? "Previous step",
    next: labels?.next ?? "Next step",
    step: labels?.step ?? ((i: number) => `Step ${i}`),
  };

  // reduced-motion + autoplay
  useEffect(() => {
    reduce.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPlaying(autoPlay && !reduce.current);
  }, [autoPlay]);

  // track container size and whether it is on screen
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return () => ro.disconnect();
    }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  // reset step if the spec changes
  useEffect(() => setStep(0), [spec]);

  const go = (i: number) => setStep(((i % n) + n) % n);

  // a new step starts its dots from the beginning; when stopped with reduced motion, show them part way
  useEffect(() => {
    t.current = reduce.current && !playingRef.current ? travelMs * 0.6 : 0;
  }, [step, travelMs]);

  const layout = useMemo(() => computeLayout(spec, size.w, size.h, size.w < narrowAt), [size, spec, narrowAt]);
  // The first frame, drawn on the server and before the box is measured: still, at step 1.
  const pre = useMemo(
    () =>
      layout
        ? null
        : {
            wide: computeLayout(spec, PRE_WIDE_W, (Math.max(0, ...spec.nodes.map((x) => x.row)) + 1) * PRE_ROW_H, false),
            narrow: computeLayout(spec, PRE_NARROW.w, PRE_NARROW.h, true),
          },
    [layout, spec],
  );

  // Animation loop. It runs only while playing and on screen; otherwise it draws one frame and stops.
  const run = playing && visible;
  useEffect(() => {
    let raf = 0, last = 0;
    const draw = () => {
      // Progress bar: how far through all the steps, moving through the current one while it plays
      const within = run ? Math.min(t.current / (travelMs + holdMs), 1) : 1;
      if (barRef.current) barRef.current.style.transform = `scaleX(${n ? (step + within) / n : 0})`;
      const p = Math.min(t.current / travelMs, 1);
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      (spec.steps[step]?.edges ?? []).forEach(([a, b], i) => {
        const dot = dotRefs.current[i], path = pathRefs.current[`${a}>${b}`];
        if (!dot || !path) return;
        if (t.current <= 0 || p >= 1) { dot.style.opacity = "0"; return; }
        const pt = path.getPointAtLength(e * path.getTotalLength());
        dot.setAttribute("transform", `translate(${pt.x},${pt.y})`);
        dot.style.opacity = "1";
      });
    };
    const tick = (now: number) => {
      const dt = last ? Math.min(now - last, 64) : 0;
      last = now;
      t.current += dt;
      if (t.current > travelMs + holdMs) {
        t.current = 0;
        setStep((s) => (s + 1) % n);
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(run ? tick : draw);
    return () => cancelAnimationFrame(raf);
  }, [run, step, layout, spec, n, travelMs, holdMs]);

  const onNodes = new Set(current.nodes ?? []);
  for (const [a, b] of current.edges) { onNodes.add(a); onNodes.add(b); }
  const onEdges = new Set(current.edges.map(([a, b]) => `${a}>${b}`));
  const common = { spec, ariaLabel, arrows, onNodes, onEdges };
  // First step that lights each node, for clicks on nodes
  const firstStep = useMemo(() => {
    const m = new Map<string, number>();
    spec.steps.forEach((s, i) => {
      for (const id of [...s.edges.flat(), ...(s.nodes ?? [])]) if (!m.has(id)) m.set(id, i);
    });
    return m;
  }, [spec]);
  const linked = useMemo(() => new Set(firstStep.keys()), [firstStep]);

  return (
    <div
      className={`fd ${className ?? ""}`}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(step + 1);
        else if (e.key === "ArrowLeft") go(step - 1);
      }}
    >
      <div className="fd-fig" ref={boxRef}>
        {layout ? (
          <Figure
            {...common}
            layout={layout}
            linked={linked}
            onNodeClick={(id) => go(firstStep.get(id) ?? step)}
            pathRef={(key) => (el) => { pathRefs.current[key] = el; }}
            dots={current.edges.map((_, i) => (
              <g key={`${step}-${i}`} ref={(el) => { dotRefs.current[i] = el; }} className="fd-dot">
                <Carry carry={current.carry} />
              </g>
            ))}
          />
        ) : (
          <>
            {pre?.wide && <Figure {...common} layout={pre.wide} className="fd-pre fd-pre-wide" />}
            {pre?.narrow && <Figure {...common} layout={pre.narrow} className="fd-pre fd-pre-narrow" />}
          </>
        )}
      </div>

      <div className="fd-progress" aria-hidden="true">
        {/* While playing, the loop moves it through the step; stopped, it shows the whole step */}
        <div ref={barRef} className="fd-bar" style={{ transform: `scaleX(${n ? (step + (run ? 0 : 1)) / n : 0})` }} />
      </div>

      <div className="fd-foot">
        {/* Read out only steps the user picks: while playing, a change every few seconds would talk over everything. */}
        <div className="fd-cap" aria-live={playing ? "off" : "polite"}>
          <div className="fd-n">{step + 1} / {n}</div>
          <p>{current.text}</p>
        </div>
        <div className="fd-ctl">
          <button type="button" onClick={() => go(step - 1)} aria-label={L.prev}>←</button>
          <button type="button" className="fd-play" onClick={() => setPlaying((v) => !v)}>
            {playing ? L.pause : L.play}
          </button>
          <button type="button" onClick={() => go(step + 1)} aria-label={L.next}>→</button>
        </div>
      </div>

      <div className="fd-dots">
        {spec.steps.map((_, i) => (
          <button key={i} type="button" aria-label={L.step(i + 1)} aria-current={i === step} onClick={() => go(i)} />
        ))}
      </div>
    </div>
  );
}
