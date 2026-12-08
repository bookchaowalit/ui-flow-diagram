"use client";

import {
  createElement,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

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
/** Health of a node, from a monitor: drawn as a coloured badge, and on its border and lines */
export type FlowStatus = "ok" | "warn" | "down" | "unknown";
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
  /** Opens in a new tab when the node is clicked, such as the app's dashboard */
  href?: string;
  /** Shown in a tooltip when the pointer is on the node; new lines are kept */
  detail?: string;
};
/** What a monitor knows about a node now. It changes often, so it is a prop of its own and not part of the spec. */
export type FlowNodeState = {
  status?: FlowStatus;
  /** Replaces the node's note, such as "120 ms" */
  note?: string;
  /** Replaces the node's detail in the tooltip, such as the last check time */
  detail?: string;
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
export type FlowSpec = {
  nodes: FlowNode[];
  steps: FlowStep[];
  /** Lines drawn always, besides the ones steps move along, such as which app calls which */
  edges?: [string, string][];
  edgeLabels?: FlowEdgeLabel[];
  groups?: FlowGroup[];
};

/** Text of the controls. Defaults: Thai visible words, English screen-reader labels. */
export type FlowLabels = {
  play?: string;
  pause?: string;
  /** Screen-reader label of the ← button */
  prev?: string;
  /** Screen-reader label of the → button */
  next?: string;
  /** Screen-reader label of each step dot; gets the step number from 1 */
  step?: (n: number) => string;
  /** Screen-reader labels of the zoom buttons */
  zoomIn?: string;
  zoomOut?: string;
  fit?: string;
  /** Screen-reader labels of the download buttons */
  saveSvg?: string;
  savePng?: string;
  /** Words for each status, in the tooltip and the screen-reader summary */
  status?: Partial<Record<FlowStatus, string>>;
};

type Props = {
  spec: FlowSpec;
  /**
   * Play the steps, with the caption and controls under the picture (default).
   * false: a still map with no steps, such as for a monitor.
   */
  animated?: boolean;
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
  /** Live state of nodes by id, such as from a monitor's status endpoint */
  state?: Record<string, FlowNodeState>;
  /**
   * Zoom and pan: buttons, Ctrl/⌘ + wheel or a trackpad pinch, two-finger pinch, and dragging when zoomed in.
   * Cells also get a minimum size, so a large map is drawn small and zoomed into rather than squeezed.
   */
  zoom?: boolean;
  /** Show SVG and PNG download buttons; the value is the file name, without extension */
  download?: string;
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
/** With zoom: smallest cell, and the most it zooms in */
const MIN_CELL = { w: 170, h: 90 };
const MAX_ZOOM = 6;
/** Pointer movement (px) that makes a press a drag, not a click */
const DRAG_PX = 4;
const STATUS_WORDS: Record<FlowStatus, string> = { ok: "ปกติ", warn: "เตือน", down: "ล่ม", unknown: "ไม่ทราบ" };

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

/**
 * Grid cells -> pixels for a box of w×h, transposed when narrow.
 * With `min`, cells are at least that big, so the picture may be larger than the box (zoom shows it).
 */
function computeLayout(spec: FlowSpec, w: number, h: number, narrow: boolean, notes: boolean, min?: { w: number; h: number }): Layout | null {
  if (!w || !h || !spec.nodes.length) return null;
  const nc = Math.max(...spec.nodes.map((x) => x.col)) + 1;
  const nr = Math.max(...spec.nodes.map((x) => x.row)) + 1;
  const C = narrow ? nr : nc, R = narrow ? nc : nr;
  if (min) {
    w = Math.max(w, C * min.w);
    h = Math.max(h, R * min.h);
  }
  const cw = w / C, rh = h / R;
  // Nodes get wider when any of them has an icon, so the text keeps the same room.
  // When cells are too narrow for icon and text, drop the icons and keep the text.
  const room = cw - 20;
  const icons = spec.nodes.some((x) => x.icon) && Math.min(132 + ICON_ROOM - 12, room) >= 120;
  const nw = Math.min(icons ? 132 + ICON_ROOM - 12 : 132, room);
  const nh = notes ? NODE_H_NOTE : NODE_H;
  const pos: Record<string, { x: number; y: number }> = {};
  for (const node of spec.nodes) {
    const c = narrow ? node.row : node.col, r = narrow ? node.col : node.row;
    pos[node.id] = { x: cw * (c + 0.5), y: rh * (r + 0.5) };
  }
  const edges: Edge[] = [];
  const seen = new Set<string>();
  for (const [a, b] of [...(spec.edges ?? []), ...spec.steps.flatMap((s) => s.edges)]) {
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

/** Health of a line: down or warn when either end is */
function edgeStatus(key: string, state?: Record<string, FlowNodeState>): "down" | "warn" | undefined {
  if (!state) return undefined;
  const ends = key.split(">").map((id) => state[id]?.status);
  return ends.includes("down") ? "down" : ends.includes("warn") ? "warn" : undefined;
}

type FigureProps = {
  spec: FlowSpec;
  layout: Layout;
  ariaLabel: string;
  arrows: boolean;
  onNodes: Set<string>;
  onEdges: Set<string>;
  state?: Record<string, FlowNodeState>;
  className?: string;
  /** Part of the picture to show (zoom); default the whole picture */
  viewBox?: string;
  svgRef?: Ref<SVGSVGElement>;
  /** Moving dots, only on the measured (live) figure */
  dots?: ReactNode;
  pathRef?: (key: string) => Ref<SVGPathElement>;
  /** Live figure only: a click on a node goes to the first step that lights it */
  onNodeClick?: (id: string) => void;
  /** Nodes that some step lights, so a click on them goes somewhere */
  linked?: Set<string>;
  /** Live figure only: the pointer or focus came onto a node (id) or left it (null) */
  onNodeHover?: (id: string | null) => void;
};

function Figure({
  spec,
  layout,
  ariaLabel,
  arrows,
  onNodes,
  onEdges,
  state,
  className,
  viewBox,
  svgRef,
  dots,
  pathRef,
  onNodeClick,
  linked,
  onNodeHover,
}: FigureProps) {
  // Marker ids must be unique on the page; useId's own characters are not all safe inside url(#...).
  const id = `fd${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // Labels name lines that are drawn; a label for any other pair is not drawn.
  const edgeLabel = new Map((spec.edgeLabels ?? []).map((l) => [`${l.from}>${l.to}`, l.text]));
  const health = new Map(layout.edges.map((e) => [e.key, edgeStatus(e.key, state)]));
  // One arrowhead per line colour; warn and down only when some line has them
  const kinds = ["", "-on", ...(["warn", "down"] as const).filter((s) => [...health.values()].includes(s)).map((s) => `-${s}`)];
  return (
    <svg ref={svgRef} viewBox={viewBox ?? `0 0 ${layout.w} ${layout.h}`} role="img" aria-label={ariaLabel} className={className}>
      {arrows && (
        <defs>
          {kinds.map((s) => (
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
              <path d="M0,1 L10,5 L0,9 z" className={s ? `fd-arrow ${s.slice(1)}` : "fd-arrow"} />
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
          const st = health.get(key);
          // A line to a broken node shows it even while a step lights the line
          const marker = st ? `-${st}` : on ? "-on" : "";
          return (
            <path
              key={key}
              ref={pathRef?.(key)}
              d={d}
              className={`fd-edge${on ? " on" : ""}${st ? ` ${st}` : ""}`}
              markerEnd={arrows ? `url(#${id}${marker})` : undefined}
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
          const live = state?.[node.id];
          const note = live?.note ?? node.note;
          // A link opens the node's page; otherwise a click goes to the node's first step
          const step = !node.href && onNodeClick && linked?.has(node.id);
          // With an icon, centre the text in the space to its right
          const tx = layout.icons && node.icon ? p.x + (ICON_ROOM - 12) / 2 : p.x;
          let cls = onNodes.has(node.id) ? "fd-node on" : "fd-node";
          if (step || node.href) cls += " fd-link";
          if (live?.status) cls += ` fd-st-${live.status}`;
          const hover = onNodeHover
            ? {
                onPointerEnter: () => onNodeHover(node.id),
                onPointerLeave: () => onNodeHover(null),
                onFocus: () => onNodeHover(node.id),
                onBlur: () => onNodeHover(null),
              }
            : {};
          const body = (
            <g key={node.id} className={cls} onClick={step ? () => onNodeClick?.(node.id) : undefined} {...hover}>
              <Shape shape={node.shape} x={p.x} y={p.y} w={layout.nw} h={layout.nh} />
              {layout.icons && node.icon && (
                <Icon icon={node.icon} x={p.x - layout.nw / 2 + 12} y={p.y - ICON / 2} size={ICON} color={node.iconColor} />
              )}
              <text className="fd-name" x={tx} y={note ? p.y - 1 : p.y + 5} textAnchor="middle">
                {node.name}
              </text>
              {note && (
                <text className="fd-note" x={tx} y={p.y + 15} textAnchor="middle">
                  {note}
                </text>
              )}
              {/* A badge on the top border, so the status shows whatever the shape */}
              {live?.status && <circle className="fd-badge" cx={p.x + layout.nw / 2 - 16} cy={p.y - layout.nh / 2} r={5} />}
            </g>
          );
          return node.href ? (
            <a key={node.id} href={node.href} target="_blank" rel="noopener noreferrer" aria-label={node.name}>
              {body}
            </a>
          ) : (
            body
          );
        })}
      </g>
      {/* Moving things go on top, so a bubble passing a node stays readable */}
      {dots && <g>{dots}</g>}
    </svg>
  );
}

/** Style properties copied into a downloaded picture, which has no stylesheet */
const SNAPSHOT_STYLES = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "paint-order",
  "opacity",
  "color",
  "font-family",
  "font-size",
  "font-weight",
];

/** The whole picture as a standalone SVG file: styles written on each element, no moving dots, the page background behind. */
function snapshot(svg: SVGSVGElement, w: number, h: number): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...svg.querySelectorAll("*")];
  const to = [copy, ...copy.querySelectorAll("*")];
  from.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const out = to[i] as SVGElement;
    for (const p of SNAPSHOT_STYLES) {
      const v = cs.getPropertyValue(p);
      if (v) out.style.setProperty(p, v);
    }
    out.style.removeProperty("transition");
  });
  copy.querySelectorAll(".fd-dot").forEach((el) => el.remove());
  copy.setAttribute("viewBox", `0 0 ${w} ${h}`);
  copy.setAttribute("width", String(w));
  copy.setAttribute("height", String(h));
  copy.removeAttribute("class");
  const bg = getComputedStyle(svg.closest(".fd") ?? svg).getPropertyValue("--fd-box").trim() || "#ffffff";
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  rect.setAttribute("width", "100%");
  rect.setAttribute("height", "100%");
  rect.setAttribute("fill", bg);
  copy.insertBefore(rect, copy.firstChild);
  return new XMLSerializer().serializeToString(copy);
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function download(svg: SVGSVGElement, w: number, h: number, name: string, format: "svg" | "png") {
  const text = snapshot(svg, w, h);
  if (format === "svg") return saveBlob(new Blob([text], { type: "image/svg+xml" }), `${name}.svg`);
  // PNG at twice the size, so it stays sharp on high-density screens and in documents
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(2, 2);
    ctx.drawImage(img, 0, 0, w, h);
    canvas.toBlob((b) => b && saveBlob(b, `${name}.png`), "image/png");
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
}

type View = { x: number; y: number; z: number };
const FIT: View = { x: 0, y: 0, z: 1 };

/** Keep the zoom in range and the visible part inside the picture */
function clampView(v: View, w: number, h: number): View {
  const z = Math.min(MAX_ZOOM, Math.max(1, v.z));
  const vw = w / z, vh = h / z;
  return { z, x: Math.min(Math.max(0, v.x), w - vw), y: Math.min(Math.max(0, v.y), h - vh) };
}

export default function FlowDiagram({
  spec,
  animated: animatedProp = true,
  autoPlay = true,
  travelMs = 2000,
  holdMs = 1200,
  narrowAt = 600,
  arrows = true,
  state,
  zoom = false,
  download: fileName,
  ariaLabel = "Animated flow diagram",
  labels,
  className,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const [view, setView] = useState<View>(FIT);
  const [panning, setPanning] = useState(false);
  const [tip, setTip] = useState<string | null>(null);
  const reduce = useRef(false);
  const playingRef = useRef(false);
  playingRef.current = playing;

  // refs used by the animation loop (no re-render per frame)
  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});
  const dotRefs = useRef<(SVGGElement | null)[]>([]);
  const barRef = useRef<HTMLDivElement>(null);
  const t = useRef(0);

  const n = spec.steps.length;
  // A spec with no steps has nothing to play
  const animated = animatedProp && n > 0;
  const current = (animated && spec.steps[step]) || { edges: [], text: "" };
  const words = { ...STATUS_WORDS, ...labels?.status };
  const L = {
    play: labels?.play ?? "เล่น",
    pause: labels?.pause ?? "หยุด",
    prev: labels?.prev ?? "Previous step",
    next: labels?.next ?? "Next step",
    step: labels?.step ?? ((i: number) => `Step ${i}`),
    zoomIn: labels?.zoomIn ?? "Zoom in",
    zoomOut: labels?.zoomOut ?? "Zoom out",
    fit: labels?.fit ?? "Show all",
    saveSvg: labels?.saveSvg ?? "Download as SVG",
    savePng: labels?.savePng ?? "Download as PNG",
  };

  // reduced-motion + autoplay
  useEffect(() => {
    reduce.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPlaying(animated && autoPlay && !reduce.current);
  }, [autoPlay, animated]);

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

  const go = (i: number) => n && setStep(((i % n) + n) % n);

  // a new step starts its dots from the beginning; when stopped with reduced motion, show them part way
  useEffect(() => {
    t.current = reduce.current && !playingRef.current ? travelMs * 0.6 : 0;
  }, [step, travelMs]);

  // Live notes can add a second line; then every node gets taller
  const notes = spec.nodes.some((x) => x.note || state?.[x.id]?.note);
  const layout = useMemo(
    () => computeLayout(spec, size.w, size.h, size.w < narrowAt, notes, zoom ? MIN_CELL : undefined),
    [size, spec, narrowAt, notes, zoom],
  );
  // The first frame, drawn on the server and before the box is measured: still, at step 1.
  const pre = useMemo(
    () =>
      layout
        ? null
        : {
            wide: computeLayout(spec, PRE_WIDE_W, (Math.max(0, ...spec.nodes.map((x) => x.row)) + 1) * PRE_ROW_H, false, notes),
            narrow: computeLayout(spec, PRE_NARROW.w, PRE_NARROW.h, true, notes),
          },
    [layout, spec, notes],
  );

  // A new picture size shows the whole picture again
  useEffect(() => setView(FIT), [layout?.w, layout?.h]);

  // Animation loop. It runs only while playing and on screen; otherwise it draws one frame and stops.
  const run = animated && playing && visible;
  useEffect(() => {
    if (!animated) return;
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
  }, [animated, run, step, layout, spec, n, travelMs, holdMs]);

  // --- zoom and pan ---
  // How the picture sits in the box: scale at zoom 1, and the empty margin around it
  const fit = layout && size.w ? Math.min(size.w / layout.w, size.h / layout.h) : 1;
  const ox = layout ? (size.w - layout.w * fit) / 2 : 0;
  const oy = layout ? (size.h - layout.h * fit) / 2 : 0;
  /** Zoom by `k` around a point of the box (px from its top left), which stays where it is */
  const zoomAt = (k: number, px = size.w / 2, py = size.h / 2) => {
    if (!layout) return;
    setView((v) => {
      const wx = v.x + (px - ox) / (fit * v.z), wy = v.y + (py - oy) / (fit * v.z);
      const z = Math.min(MAX_ZOOM, Math.max(1, v.z * k));
      return clampView({ z, x: wx - (px - ox) / (fit * z), y: wy - (py - oy) / (fit * z) }, layout.w, layout.h);
    });
  };
  const zoomRef = useRef(zoomAt);
  zoomRef.current = zoomAt;

  // Ctrl/⌘ + wheel and trackpad pinch zoom; a plain wheel still scrolls the page.
  // React's wheel listener cannot stop the page zooming, so this one is added by hand.
  useEffect(() => {
    const el = boxRef.current;
    if (!zoom || !el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom]);

  // Pointers held on the picture: one drags (when zoomed in), two pinch
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const dragged = useRef(false);
  const local = (e: ReactPointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pan = zoom
    ? {
        onPointerDown: (e: ReactPointerEvent) => {
          pointers.current.set(e.pointerId, local(e));
          moved.current = 0;
          dragged.current = false;
        },
        onPointerMove: (e: ReactPointerEvent) => {
          const prev = pointers.current.get(e.pointerId);
          if (!prev || !layout) return;
          const p = local(e);
          if (pointers.current.size === 2) {
            const [other] = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, q]) => q);
            const before = Math.hypot(prev.x - other.x, prev.y - other.y);
            const after = Math.hypot(p.x - other.x, p.y - other.y);
            if (before > 0) zoomAt(after / before, (p.x + other.x) / 2, (p.y + other.y) / 2);
            dragged.current = true;
          } else if (view.z > 1) {
            moved.current += Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y);
            if (moved.current > DRAG_PX) {
              if (!dragged.current) {
                dragged.current = true;
                setPanning(true);
                setTip(null);
                // Keep the drag going when the pointer leaves the box
                try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* not all pointers can be captured */ }
              }
              const s = fit * view.z;
              setView((v) => clampView({ ...v, x: v.x - (p.x - prev.x) / s, y: v.y - (p.y - prev.y) / s }, layout.w, layout.h));
            }
          }
          pointers.current.set(e.pointerId, p);
        },
        onPointerUp: (e: ReactPointerEvent) => {
          pointers.current.delete(e.pointerId);
          setPanning(false);
        },
        onPointerCancel: (e: ReactPointerEvent) => {
          pointers.current.delete(e.pointerId);
          setPanning(false);
        },
        // A drag ends with a click on whatever is under the pointer; that click is not meant
        onClickCapture: (e: ReactMouseEvent) => {
          if (!dragged.current) return;
          dragged.current = false;
          e.preventDefault();
          e.stopPropagation();
        },
      }
    : {};
  const viewBox = zoom && layout ? `${view.x} ${view.y} ${layout.w / view.z} ${layout.h / view.z}` : undefined;

  const onNodes = new Set(current.nodes ?? []);
  for (const [a, b] of current.edges) { onNodes.add(a); onNodes.add(b); }
  const onEdges = new Set(current.edges.map(([a, b]) => `${a}>${b}`));

  // Screen readers cannot see colours: name the nodes that are down or warn in the picture's label
  let label = ariaLabel;
  if (state) {
    for (const s of ["down", "warn"] as const) {
      const names = spec.nodes.filter((x) => state[x.id]?.status === s).map((x) => x.name);
      if (names.length) label += `. ${words[s]}: ${names.join(", ")}`;
    }
  }
  const common = { spec, ariaLabel: label, arrows, onNodes, onEdges, state };
  // First step that lights each node, for clicks on nodes
  const firstStep = useMemo(() => {
    const m = new Map<string, number>();
    spec.steps.forEach((s, i) => {
      for (const id of [...s.edges.flat(), ...(s.nodes ?? [])]) if (!m.has(id)) m.set(id, i);
    });
    return m;
  }, [spec]);
  const linked = useMemo(() => new Set(firstStep.keys()), [firstStep]);

  // Tooltip: over the node, in box pixels
  const tipNode = tip ? spec.nodes.find((x) => x.id === tip) : undefined;
  const tipLive = tipNode ? state?.[tipNode.id] : undefined;
  const tipDetail = tipLive?.detail ?? tipNode?.detail;
  const tipPos = tipNode && layout ? layout.pos[tipNode.id] : undefined;
  const showTip = tipNode && tipPos && (tipDetail || tipLive?.status);

  const keys = (e: ReactKeyboardEvent) => {
    if (animated && e.key === "ArrowRight") go(step + 1);
    else if (animated && e.key === "ArrowLeft") go(step - 1);
    else if (zoom && (e.key === "+" || e.key === "=")) zoomAt(1.5);
    else if (zoom && e.key === "-") zoomAt(1 / 1.5);
    else if (zoom && e.key === "0") setView(FIT);
  };

  let rootCls = "fd";
  if (!animated) rootCls += " fd-still";
  if (zoom) rootCls += " fd-zoom";
  if (zoom && view.z > 1) rootCls += " fd-zoomed";
  if (panning) rootCls += " fd-panning";
  if (className) rootCls += ` ${className}`;

  return (
    <div className={rootCls} onKeyDown={keys}>
      {/* Above the picture, so they never cover a node. Drawn from the first frame so the picture does not move
          down when the page's JavaScript runs; they work once it has. */}
      {(zoom || fileName) && (
        <div className="fd-tools">
          {zoom && (
            <>
              <button type="button" onClick={() => zoomAt(1.5)} aria-label={L.zoomIn} disabled={!layout || view.z >= MAX_ZOOM}>+</button>
              <button type="button" onClick={() => zoomAt(1 / 1.5)} aria-label={L.zoomOut} disabled={view.z <= 1}>−</button>
              <button type="button" onClick={() => setView(FIT)} aria-label={L.fit} disabled={view.z <= 1}>⤢</button>
            </>
          )}
          {fileName && (
            <>
              <button type="button" aria-label={L.saveSvg} disabled={!layout} onClick={() => layout && svgRef.current && download(svgRef.current, layout.w, layout.h, fileName, "svg")}>SVG</button>
              <button type="button" aria-label={L.savePng} disabled={!layout} onClick={() => layout && svgRef.current && download(svgRef.current, layout.w, layout.h, fileName, "png")}>PNG</button>
            </>
          )}
        </div>
      )}

      <div className="fd-fig" ref={boxRef} {...pan}>
        {layout ? (
          <Figure
            {...common}
            layout={layout}
            viewBox={viewBox}
            svgRef={svgRef}
            linked={animated ? linked : undefined}
            onNodeClick={animated ? (id) => go(firstStep.get(id) ?? step) : undefined}
            onNodeHover={setTip}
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

        {showTip && layout && (
          <div
            className="fd-tip"
            role="tooltip"
            style={{
              left: ox + (tipPos.x - view.x) * fit * view.z,
              top: oy + (tipPos.y - layout.nh / 2 - view.y) * fit * view.z,
            }}
          >
            <b>{tipNode.name}</b>
            {tipLive?.status && <span className={`fd-tip-st fd-st-${tipLive.status}`}>{words[tipLive.status]}</span>}
            {tipDetail && <div className="fd-tip-detail">{tipDetail}</div>}
          </div>
        )}
      </div>

      {animated && (
        <>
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
        </>
      )}
    </div>
  );
}
