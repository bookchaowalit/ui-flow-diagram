// The live diagram in a browser: measuring, playing, pausing off screen, controls.
import { act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowDiagram, type FlowSpec } from "../src";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const spec: FlowSpec = {
  nodes: [
    { id: "a", name: "Alpha", col: 0, row: 0 },
    { id: "b", name: "Beta", col: 1, row: 0 },
    { id: "c", name: "Gamma", col: 2, row: 0 },
  ],
  steps: [
    { edges: [["a", "b"]], text: "First" },
    { edges: [["b", "c"]], text: "Second" },
    { edges: [], nodes: ["a", "c"], text: "Done" },
  ],
};

// Browser pieces jsdom lacks: box size, size and visibility observers, reduced-motion query, SVG path length.
let box = { w: 960, h: 300 };
let reduced = false;
let onScreen: ((entries: { isIntersecting: boolean }[]) => void) | null = null;

beforeEach(() => {
  box = { w: 960, h: 300 };
  reduced = false;
  onScreen = null;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => box.w });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => box.h });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private cb: () => void) {}
      observe() { this.cb(); }
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: typeof onScreen) { onScreen = cb; }
      observe() {}
      disconnect() {}
    },
  );
  window.matchMedia = ((q: string) => ({ matches: reduced && q.includes("reduce") })) as unknown as typeof window.matchMedia;
  const proto = SVGElement.prototype as unknown as Record<string, unknown>;
  proto.getTotalLength = () => 100;
  proto.getPointAtLength = (l: number) => ({ x: l, y: 7 });
});

let root: Root | null = null;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(el: JSX.Element) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(el));
}
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const see = (v: boolean) => act(() => onScreen!([{ isIntersecting: v }]));
const counter = () => host.querySelector(".fd-n")!.textContent;
const caption = () => host.querySelector(".fd-cap p")!.textContent;
const play = () => host.querySelector<HTMLButtonElement>(".fd-play")!;
const click = (el: Element) => act(() => { (el as HTMLElement).click(); });
// One step: 2000 ms travel + 1200 ms hold
const STEP = 3200;

describe("measured picture", () => {
  it("replaces the two first frames with one picture the size of the box", () => {
    mount(<FlowDiagram spec={spec} />);
    const svgs = host.querySelectorAll(".fd-fig > svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0].getAttribute("viewBox")).toBe("0 0 960 300");
    expect(host.querySelector(".fd-pre")).toBeNull();
  });

  it("stacks the nodes below narrowAt", () => {
    box = { w: 400, h: 520 };
    mount(<FlowDiagram spec={spec} />);
    const xs = [...host.querySelectorAll(".fd-node > text")].map((t) => t.getAttribute("x"));
    expect(new Set(xs)).toEqual(new Set(["200"]));
  });

  it("hydrates the server HTML without errors", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    host = document.createElement("div");
    host.innerHTML = renderToString(<FlowDiagram spec={spec} />);
    document.body.appendChild(host);
    act(() => { root = hydrateRoot(host, <FlowDiagram spec={spec} />); });
    expect(error).not.toHaveBeenCalled();
    expect(host.querySelectorAll(".fd-fig > svg")).toHaveLength(1);
    error.mockRestore();
  });
});

describe("autoplay", () => {
  it("waits until the diagram is on screen, then moves a step at a time", () => {
    mount(<FlowDiagram spec={spec} />);
    expect(play().textContent).toBe("หยุด");
    wait(STEP * 3);
    expect(counter()).toBe("1 / 3");
    see(true);
    wait(STEP + 100);
    expect(counter()).toBe("2 / 3");
    expect(caption()).toBe("Second");
    wait(STEP * 2 + 200);
    expect(counter()).toBe("1 / 3");
  });

  it("moves the dot along the line while it travels, and hides it in the hold", () => {
    mount(<FlowDiagram spec={spec} />);
    see(true);
    wait(1000);
    const dot = host.querySelector<SVGGElement>(".fd-dot")!;
    expect(dot.style.opacity).toBe("1");
    expect(dot.getAttribute("transform")).toMatch(/^translate\([\d.]+,7\)$/);
    wait(1500);
    expect(dot.style.opacity).toBe("0");
  });

  it("stops when it goes off screen, and schedules no frames", () => {
    mount(<FlowDiagram spec={spec} />);
    see(true);
    wait(STEP + 100);
    see(false);
    wait(50);
    expect(vi.getTimerCount()).toBe(0);
    wait(STEP * 3);
    expect(counter()).toBe("2 / 3");
  });

  it("does not start with autoPlay={false}", () => {
    mount(<FlowDiagram spec={spec} autoPlay={false} />);
    see(true);
    wait(STEP * 2);
    expect(counter()).toBe("1 / 3");
    expect(play().textContent).toBe("เล่น");
  });

  it("does not start when the viewer prefers reduced motion, and shows the dot part way", () => {
    reduced = true;
    mount(<FlowDiagram spec={spec} />);
    see(true);
    wait(STEP * 2);
    expect(counter()).toBe("1 / 3");
    expect(play().textContent).toBe("เล่น");
    expect(host.querySelector<SVGGElement>(".fd-dot")!.style.opacity).toBe("1");
  });
});

describe("controls", () => {
  it("pause stops the loop; play starts it again", () => {
    mount(<FlowDiagram spec={spec} />);
    see(true);
    click(play());
    expect(play().textContent).toBe("เล่น");
    wait(50);
    expect(vi.getTimerCount()).toBe(0);
    wait(STEP * 2);
    expect(counter()).toBe("1 / 3");
    click(play());
    wait(STEP + 100);
    expect(counter()).toBe("2 / 3");
  });

  it("arrows step forward and back, wrapping round", () => {
    mount(<FlowDiagram spec={spec} autoPlay={false} />);
    const [prev, , next] = host.querySelectorAll(".fd-ctl button");
    click(next);
    expect(counter()).toBe("2 / 3");
    click(prev);
    click(prev);
    expect(counter()).toBe("3 / 3");
    expect(caption()).toBe("Done");
  });

  it("dot buttons jump to a step and mark it current", () => {
    mount(<FlowDiagram spec={spec} autoPlay={false} />);
    click(host.querySelectorAll(".fd-dots button")[2]);
    expect(counter()).toBe("3 / 3");
    expect([...host.querySelectorAll(".fd-dots button")].map((b) => b.getAttribute("aria-current"))).toEqual(["false", "false", "true"]);
    const lit = [...host.querySelectorAll(".fd-node.on > text")].map((t) => t.textContent);
    expect(lit).toEqual(["Alpha", "Gamma"]);
  });

  it("left and right arrow keys change the step", () => {
    mount(<FlowDiagram spec={spec} autoPlay={false} />);
    const fd = host.querySelector(".fd")!;
    const key = (k: string) => act(() => { fd.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });
    key("ArrowRight");
    expect(counter()).toBe("2 / 3");
    key("ArrowLeft");
    key("ArrowLeft");
    expect(counter()).toBe("3 / 3");
  });

  it("reads the caption out only when not playing", () => {
    mount(<FlowDiagram spec={spec} />);
    const live = () => host.querySelector(".fd-cap")!.getAttribute("aria-live");
    expect(live()).toBe("off");
    click(play());
    expect(live()).toBe("polite");
  });
});

describe("what moves along the line", () => {
  it("is a plain dot by default", () => {
    mount(<FlowDiagram spec={spec} autoPlay={false} />);
    const dot = host.querySelector(".fd-dot")!;
    expect(dot.querySelector("circle")!.getAttribute("r")).toBe("5");
    expect(dot.querySelector(".fd-carry-bg")).toBeNull();
  });

  it("is an icon in a bubble with a word above when the step has carry", () => {
    const s: FlowSpec = { ...spec, steps: [{ ...spec.steps[0], carry: { icon: "M0 0h24", text: "order", iconColor: "red" } }, ...spec.steps.slice(1)] };
    mount(<FlowDiagram spec={s} autoPlay={false} />);
    const dot = host.querySelector(".fd-dot")!;
    expect(dot.querySelector("circle.fd-carry-bg")).not.toBeNull();
    expect(dot.querySelector("svg.fd-icon path")!.getAttribute("d")).toBe("M0 0h24");
    expect(dot.querySelector("svg.fd-icon")!.getAttribute("style")).toMatch(/color:\s*red/);
    expect(dot.querySelector(".fd-carry-text")!.textContent).toBe("order");
  });

  it("draws one per line of the step", () => {
    const s: FlowSpec = { ...spec, steps: [{ edges: [["a", "b"], ["a", "c"]], text: "fan out" }] };
    mount(<FlowDiagram spec={s} autoPlay={false} />);
    expect(host.querySelectorAll(".fd-dot")).toHaveLength(2);
  });
});
