// v0.5.0: node shapes, notes, groups, progress bar, clicking a node.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowDiagram, type FlowSpec } from "../src";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const spec: FlowSpec = {
  nodes: [
    { id: "a", name: "Alpha", col: 0, row: 0 },
    { id: "b", name: "Beta", col: 1, row: 0, shape: "decision" },
    { id: "c", name: "Gamma", col: 2, row: 0, shape: "database" },
    { id: "d", name: "Delta", col: 2, row: 1, shape: "box" },
    { id: "z", name: "Unused", col: 0, row: 1 },
  ],
  steps: [
    { edges: [["a", "b"]], text: "First" },
    { edges: [["b", "c"]], text: "Second" },
    { edges: [["b", "d"]], text: "Third" },
  ],
};

const html = (s: FlowSpec) => {
  const div = document.createElement("div");
  div.innerHTML = renderToString(<FlowDiagram spec={s} />);
  return div.querySelector<SVGSVGElement>("svg.fd-pre-wide")!;
};
const node = (svg: Element, name: string) =>
  [...svg.querySelectorAll(".fd-node")].find((g) => g.querySelector(".fd-name")!.textContent === name)!;

describe("node shapes", () => {
  it("draws a pill by default, and box, decision and database when asked", () => {
    const svg = html(spec);
    const pill = node(svg, "Alpha").querySelector(".fd-shape")!;
    expect(pill.tagName).toBe("rect");
    expect(pill.getAttribute("rx")).toBe("20");
    expect(node(svg, "Delta").querySelector(".fd-shape")!.getAttribute("rx")).toBe("6");
    // Decision: six corners, pointed at the left and right middle
    const hex = node(svg, "Beta").querySelector("path.fd-shape")!.getAttribute("d")!;
    expect(hex.match(/[ML]/g)).toHaveLength(6);
    // Database: an outline with curved top and bottom, plus the front edge of the lid
    const db = node(svg, "Gamma");
    expect(db.querySelector("path.fd-shape")!.getAttribute("d")).toMatch(/A.*V.*A/);
    expect(db.querySelector("path.fd-shape-line")).not.toBeNull();
  });

  it("draws a decision as wide as the other nodes", () => {
    const d = node(html(spec), "Beta").querySelector("path.fd-shape")!.getAttribute("d")!;
    const xs = [...d.matchAll(/[ML](-?[\d.]+),/g)].map((m) => +m[1]);
    // Beta is centred at x 480; nodes are 132 wide
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([480 - 66, 480 + 66]);
  });
});

describe("notes", () => {
  it("draws a second line under the name and makes every node taller", () => {
    const s: FlowSpec = { ...spec, nodes: spec.nodes.map((x) => (x.id === "a" ? { ...x, note: "LINE OA" } : x)) };
    const svg = html(s);
    const a = node(svg, "Alpha");
    const name = a.querySelector(".fd-name")!, note = a.querySelector(".fd-note")!;
    expect(note.textContent).toBe("LINE OA");
    expect(+note.getAttribute("y")!).toBeGreaterThan(+name.getAttribute("y")!);
    for (const g of svg.querySelectorAll(".fd-node rect")) expect(g.getAttribute("height")).toBe("52");
    expect(node(svg, "Beta").querySelector(".fd-note")).toBeNull();
  });

  it("keeps nodes 40 high with no notes", () => {
    for (const g of html(spec).querySelectorAll(".fd-node rect")) expect(g.getAttribute("height")).toBe("40");
  });
});

describe("groups", () => {
  const grouped: FlowSpec = { ...spec, groups: [{ label: "Automated", nodes: ["b", "c", "d"] }, { label: "Empty", nodes: ["nope"] }] };

  it("draws a named box around its nodes, behind them", () => {
    const svg = html(grouped);
    const groups = svg.querySelectorAll(".fd-group");
    expect(groups).toHaveLength(1);
    const g = groups[0];
    expect(g.querySelector("text")!.textContent).toBe("Automated");
    const r = g.querySelector("rect")!;
    const [x, y, w, h] = ["x", "y", "width", "height"].map((k) => +r.getAttribute(k)!);
    // Beta (x 480) to Gamma/Delta (x 800), rows 0 and 1 (y 50 and 150), nodes 132×40
    expect(x).toBeLessThanOrEqual(480 - 66);
    expect(x + w).toBeGreaterThanOrEqual(800 + 66);
    expect(y).toBeLessThan(50 - 20);
    expect(y + h).toBeGreaterThanOrEqual(150 + 20);
    // stays inside the picture
    expect(x + w).toBeLessThanOrEqual(960);
    expect(y).toBeGreaterThanOrEqual(0);
    // behind the nodes: earlier in the document
    const first = svg.querySelector(".fd-node")!;
    expect(g.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("lights up while a step lights one of its nodes", () => {
    expect(html(grouped).querySelector(".fd-group")!.classList.contains("on")).toBe(true);
    const later: FlowSpec = { ...grouped, groups: [{ label: "Later", nodes: ["c"] }] };
    expect(html(later).querySelector(".fd-group")!.classList.contains("on")).toBe(false);
  });
});

describe("in the browser", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 960 });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 300 });
    vi.stubGlobal("ResizeObserver", class { constructor(private cb: () => void) {} observe() { this.cb(); } disconnect() {} });
    vi.stubGlobal("IntersectionObserver", undefined);
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    const proto = SVGElement.prototype as unknown as Record<string, unknown>;
    proto.getTotalLength = () => 100;
    proto.getPointAtLength = (l: number) => ({ x: l, y: 0 });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const counter = () => host.querySelector(".fd-n")!.textContent;
  const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

  it("goes to the first step that lights a clicked node", () => {
    act(() => root.render(<FlowDiagram spec={spec} autoPlay={false} />));
    click(node(host, "Delta"));
    expect(counter()).toBe("3 / 3");
    click(node(host, "Gamma"));
    expect(counter()).toBe("2 / 3");
    click(node(host, "Alpha"));
    expect(counter()).toBe("1 / 3");
  });

  it("marks only nodes that some step lights as clickable", () => {
    act(() => root.render(<FlowDiagram spec={spec} autoPlay={false} />));
    expect(node(host, "Alpha").classList.contains("fd-link")).toBe(true);
    const unused = node(host, "Unused");
    expect(unused.classList.contains("fd-link")).toBe(false);
    click(unused);
    expect(counter()).toBe("1 / 3");
  });

  it("fills the progress bar through the steps", () => {
    act(() => root.render(<FlowDiagram spec={spec} />));
    const bar = () => host.querySelector<HTMLDivElement>(".fd-bar")!.style.transform;
    const scale = () => +bar().match(/scaleX\(([\d.]+)\)/)![1];
    act(() => { vi.advanceTimersByTime(1600); });
    // half way through step 1 of 3
    expect(scale()).toBeGreaterThan(0.1);
    expect(scale()).toBeLessThan(1 / 3);
    act(() => { vi.advanceTimersByTime(1700); });
    expect(scale()).toBeGreaterThan(1 / 3 - 0.001);
    expect(scale()).toBeLessThan(2 / 3);
  });

  it("shows a full step on the bar when paused", () => {
    act(() => root.render(<FlowDiagram spec={spec} autoPlay={false} />));
    act(() => { vi.advanceTimersByTime(50); });
    const t = host.querySelector<HTMLDivElement>(".fd-bar")!.style.transform;
    expect(+t.match(/scaleX\(([\d.]+)\)/)![1]).toBeCloseTo(1 / 3, 4);
  });
});
