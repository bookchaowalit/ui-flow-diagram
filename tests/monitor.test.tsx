// v0.6.0: live status, still maps, links and tooltips, zoom and pan, downloads.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowDiagram, type FlowNodeState, type FlowSpec } from "../src";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A monitor map: no steps, lines drawn always
const map: FlowSpec = {
  nodes: [
    { id: "web", name: "Web", col: 0, row: 0, href: "https://example.com/web" },
    { id: "api", name: "API", col: 1, row: 0, detail: "Railway\nport 8080" },
    { id: "db", name: "DB", col: 2, row: 0, shape: "database" },
  ],
  steps: [],
  edges: [["web", "api"], ["api", "db"]],
};
const state: Record<string, FlowNodeState> = {
  web: { status: "ok" },
  api: { status: "warn", note: "900 ms" },
  db: { status: "down", detail: "last seen 20:58" },
};

const html = (el: JSX.Element) => {
  const div = document.createElement("div");
  div.innerHTML = renderToString(el);
  return div;
};
const wide = (d: Element) => d.querySelector<SVGSVGElement>("svg.fd-pre-wide")!;
const node = (root: Element, name: string) =>
  [...root.querySelectorAll(".fd-node")].find((g) => g.querySelector(".fd-name")!.textContent === name)!;

describe("live status", () => {
  it("puts a coloured badge on each node with a status", () => {
    const svg = wide(html(<FlowDiagram spec={map} state={state} animated={false} />));
    expect(node(svg, "Web").classList.contains("fd-st-ok")).toBe(true);
    expect(node(svg, "API").classList.contains("fd-st-warn")).toBe(true);
    expect(node(svg, "DB").classList.contains("fd-st-down")).toBe(true);
    expect(svg.querySelectorAll(".fd-badge")).toHaveLength(3);
    // on the top border, near the right end: DB is centred at x 800, 132 wide; y 50, 52 high (a note makes nodes taller)
    const b = node(svg, "DB").querySelector(".fd-badge")!;
    expect([+b.getAttribute("cx")!, +b.getAttribute("cy")!]).toEqual([800 + 66 - 16, 50 - 26]);
  });

  it("draws no badge without state", () => {
    expect(wide(html(<FlowDiagram spec={map} animated={false} />)).querySelectorAll(".fd-badge")).toHaveLength(0);
  });

  it("colours lines by their worse end, with a matching arrowhead", () => {
    const svg = wide(html(<FlowDiagram spec={map} state={state} animated={false} />));
    const [toApi, toDb] = [...svg.querySelectorAll(".fd-edge")];
    expect(toApi.getAttribute("class")).toBe("fd-edge warn");
    expect(toDb.getAttribute("class")).toBe("fd-edge down");
    expect(toDb.getAttribute("marker-end")).toMatch(/-down\)$/);
    expect([...svg.querySelectorAll("marker")].map((m) => m.id.replace(/^fd[\w-]*?(-|$)/, "$1"))).toHaveLength(4);
  });

  it("shows a live note in place of the spec's", () => {
    const svg = wide(html(<FlowDiagram spec={map} state={state} animated={false} />));
    expect(node(svg, "API").querySelector(".fd-note")!.textContent).toBe("900 ms");
  });

  it("names the broken nodes for screen readers", () => {
    const svg = wide(html(<FlowDiagram spec={map} state={state} animated={false} ariaLabel="Apps" />));
    expect(svg.getAttribute("aria-label")).toBe("Apps. ล่ม: DB. เตือน: API");
    const en = wide(html(<FlowDiagram spec={map} state={state} animated={false} ariaLabel="Apps" labels={{ status: { down: "Down", warn: "Slow" } }} />));
    expect(en.getAttribute("aria-label")).toBe("Apps. Down: DB. Slow: API");
  });
});

describe("still map", () => {
  it("has no caption, controls, progress bar or lit nodes", () => {
    const d = html(<FlowDiagram spec={map} animated={false} />);
    for (const sel of [".fd-foot", ".fd-dots", ".fd-progress", ".fd-node.on", ".fd-edge.on"]) expect(d.querySelector(sel)).toBeNull();
    expect(d.querySelector(".fd")!.classList.contains("fd-still")).toBe(true);
  });

  it("draws the spec's lines with no steps", () => {
    expect(wide(html(<FlowDiagram spec={map} animated={false} />)).querySelectorAll(".fd-edge")).toHaveLength(2);
  });

  it("is still when a spec has no steps, even if animated", () => {
    expect(html(<FlowDiagram spec={map} />).querySelector(".fd-foot")).toBeNull();
  });
});

describe("toolbar", () => {
  it("is drawn in the first frame, above the picture, with its buttons off until the page's JavaScript runs", () => {
    const d = html(<FlowDiagram spec={map} animated={false} zoom download="apps" />);
    const tools = d.querySelector(".fd-tools")!;
    expect(tools.nextElementSibling!.classList.contains("fd-fig")).toBe(true);
    expect([...tools.querySelectorAll("button")].map((b) => b.hasAttribute("disabled"))).toEqual([true, true, true, true, true]);
  });
});

describe("links", () => {
  it("opens a node's href in a new tab", () => {
    const svg = wide(html(<FlowDiagram spec={map} animated={false} />));
    const a = svg.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://example.com/web");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a.querySelector(".fd-node")!.classList.contains("fd-link")).toBe(true);
    expect(svg.querySelectorAll("a")).toHaveLength(1);
  });
});

describe("in the browser", () => {
  let root: Root;
  let host: HTMLDivElement;
  let box = { w: 960, h: 300 };
  beforeEach(() => {
    box = { w: 960, h: 300 };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => box.w });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => box.h });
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
    vi.restoreAllMocks();
  });
  const mount = (el: JSX.Element) => act(() => root.render(el));
  const svg = () => host.querySelector<SVGSVGElement>(".fd-fig > svg")!;
  const vb = () => svg().getAttribute("viewBox")!.split(" ").map((v) => Math.round(+v));
  const button = (label: string) => host.querySelector<HTMLButtonElement>(`.fd-tools button[aria-label="${label}"]`)!;
  const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
  const Ptr = (window.PointerEvent ?? MouseEvent) as typeof MouseEvent;
  const pointer = (el: Element, type: string, x: number, y: number, id = 1) =>
    act(() => { el.dispatchEvent(new Ptr(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: id } as MouseEventInit)); });

  it("zooms in and out around the middle with the buttons", () => {
    mount(<FlowDiagram spec={map} animated={false} zoom />);
    expect(vb()).toEqual([0, 0, 960, 300]);
    expect(button("Zoom out").disabled).toBe(true);
    click(button("Zoom in"));
    expect(vb()).toEqual([160, 50, 640, 200]);
    click(button("Zoom out"));
    expect(vb()).toEqual([0, 0, 960, 300]);
    click(button("Zoom in"));
    click(button("Zoom in"));
    click(button("Show all"));
    expect(vb()).toEqual([0, 0, 960, 300]);
  });

  it("has no zoom buttons without zoom", () => {
    mount(<FlowDiagram spec={map} animated={false} />);
    expect(host.querySelector(".fd-tools")).toBeNull();
    expect(svg().getAttribute("viewBox")).toBe("0 0 960 300");
  });

  it("draws a big map at least 170px a cell, smaller in the box, and zoom shows it", () => {
    const big: FlowSpec = { nodes: Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, name: `N${i}`, col: i, row: 0 })), steps: [] };
    mount(<FlowDiagram spec={big} animated={false} zoom />);
    expect(vb()).toEqual([0, 0, 1700, 300]);
    expect(+host.querySelector(".fd-node rect")!.getAttribute("width")!).toBe(132);
  });

  it("zooms with Ctrl + wheel at the pointer, but lets a plain wheel scroll the page", () => {
    mount(<FlowDiagram spec={map} animated={false} zoom />);
    const fig = host.querySelector(".fd-fig")!;
    const plain = new WheelEvent("wheel", { deltaY: -100, clientX: 0, clientY: 0, bubbles: true, cancelable: true });
    act(() => { fig.dispatchEvent(plain); });
    expect(plain.defaultPrevented).toBe(false);
    expect(vb()).toEqual([0, 0, 960, 300]);
    const pinch = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, clientX: 0, clientY: 0, bubbles: true, cancelable: true });
    act(() => { fig.dispatchEvent(pinch); });
    expect(pinch.defaultPrevented).toBe(true);
    // the top left corner stays put
    const [x, y, w] = vb();
    expect([x, y]).toEqual([0, 0]);
    expect(w).toBeLessThan(960);
  });

  it("zooms with + and - keys and shows all with 0", () => {
    mount(<FlowDiagram spec={map} animated={false} zoom />);
    const key = (k: string) => act(() => { host.querySelector(".fd")!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });
    key("+");
    expect(vb()[2]).toBe(640);
    key("0");
    expect(vb()[2]).toBe(960);
  });

  it("drags the picture when zoomed in, and the drag is not a click on a node", () => {
    const story: FlowSpec = { ...map, nodes: map.nodes.map((x) => ({ ...x, href: undefined })), steps: [{ edges: [["web", "api"]], text: "a" }, { edges: [["api", "db"]], text: "b" }] };
    mount(<FlowDiagram spec={story} autoPlay={false} zoom />);
    click(button("Zoom in"));
    const db = node(host, "DB").querySelector(".fd-shape")!;
    pointer(db, "pointerdown", 500, 150);
    pointer(db, "pointermove", 460, 130);
    pointer(db, "pointerup", 460, 130);
    click(db);
    // moved 40px right-to-left at zoom 1.5: the view goes 40/1.5 to the right
    expect(vb()).toEqual([187, 63, 640, 200]);
    expect(host.querySelector(".fd-n")!.textContent).toBe("1 / 2");
    // a plain click still goes to the node's step
    click(db);
    expect(host.querySelector(".fd-n")!.textContent).toBe("2 / 2");
  });

  it("does not drag at zoom 1", () => {
    mount(<FlowDiagram spec={map} animated={false} zoom />);
    pointer(svg(), "pointerdown", 500, 150);
    pointer(svg(), "pointermove", 400, 100);
    expect(vb()).toEqual([0, 0, 960, 300]);
  });

  it("pinches with two fingers", () => {
    mount(<FlowDiagram spec={map} animated={false} zoom />);
    pointer(svg(), "pointerdown", 400, 150, 1);
    pointer(svg(), "pointerdown", 560, 150, 2);
    pointer(svg(), "pointermove", 640, 150, 2);
    // fingers 160px apart, then 240: 1.5 times
    expect(vb()[2]).toBe(640);
  });

  it("shows a tooltip over a node: name, status word and detail", () => {
    mount(<FlowDiagram spec={map} state={state} animated={false} />);
    act(() => { node(host, "DB").querySelector(".fd-shape")!.dispatchEvent(new Ptr("pointerover", { bubbles: true })); });
    const tip = host.querySelector<HTMLDivElement>(".fd-tip")!;
    expect(tip.querySelector("b")!.textContent).toBe("DB");
    expect(tip.querySelector(".fd-tip-st")!.textContent).toBe("ล่ม");
    expect(tip.querySelector(".fd-tip-detail")!.textContent).toBe("last seen 20:58");
    // above the node: x 800, top of a 52-high node at y 150 in a 300-high box
    expect([tip.style.left, tip.style.top]).toEqual(["800px", "124px"]);
    act(() => { node(host, "DB").querySelector(".fd-shape")!.dispatchEvent(new Ptr("pointerout", { bubbles: true })); });
    expect(host.querySelector(".fd-tip")).toBeNull();
  });

  it("uses the spec's detail when the state has none, and shows nothing for a node with neither", () => {
    mount(<FlowDiagram spec={map} animated={false} />);
    const over = (name: string) => act(() => { node(host, name).querySelector(".fd-shape")!.dispatchEvent(new Ptr("pointerover", { bubbles: true })); });
    over("API");
    expect(host.querySelector(".fd-tip-detail")!.textContent).toBe("Railway\nport 8080");
    over("DB");
    expect(host.querySelector(".fd-tip")).toBeNull();
  });

  it("downloads the whole picture as a standalone SVG", async () => {
    let saved: Blob | null = null;
    let name = "";
    URL.createObjectURL = vi.fn((b: Blob) => { saved = b; return "blob:x"; });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { name = this.download; });
    // jsdom loads no stylesheet; one rule is enough to see styles copied onto the elements
    const css = document.head.appendChild(document.createElement("style"));
    css.textContent = ".fd-edge { stroke: #e3e4e8; }";
    const story: FlowSpec = { ...map, steps: [{ edges: [["web", "api"]], text: "a" }] };
    mount(<FlowDiagram spec={story} state={state} zoom download="apps" />);
    click(button("Zoom in"));
    click(button("Download as SVG"));
    expect(name).toBe("apps.svg");
    const text = await saved!.text();
    const doc = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
    expect(doc.getAttribute("xmlns")).toBe("http://www.w3.org/2000/svg");
    // the whole picture, not the zoomed part
    expect(doc.getAttribute("viewBox")).toBe("0 0 960 300");
    expect(doc.firstElementChild!.tagName).toBe("rect");
    expect(doc.querySelectorAll("[class~='fd-dot']")).toHaveLength(0);
    expect(doc.querySelectorAll("[class~='fd-node']")).toHaveLength(3);
    // styles are written on the elements, since the file has no stylesheet
    expect(doc.querySelector("[class~='fd-edge']")!.getAttribute("style")).toMatch(/stroke/);
    css.remove();
  });

  it("has no download buttons without download", () => {
    mount(<FlowDiagram spec={map} animated={false} zoom />);
    expect(host.querySelector('.fd-tools button[aria-label="Download as SVG"]')).toBeNull();
  });

  it("schedules no frames for a still map", () => {
    mount(<FlowDiagram spec={map} animated={false} />);
    act(() => { vi.advanceTimersByTime(50); });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the step when the state changes", () => {
    const story: FlowSpec = { ...map, steps: [{ edges: [["web", "api"]], text: "a" }, { edges: [["api", "db"]], text: "b" }] };
    mount(<FlowDiagram spec={story} autoPlay={false} state={{}} />);
    act(() => { host.querySelectorAll<HTMLButtonElement>(".fd-dots button")[1].click(); });
    mount(<FlowDiagram spec={story} autoPlay={false} state={state} />);
    expect(host.querySelector(".fd-n")!.textContent).toBe("2 / 2");
  });
});
