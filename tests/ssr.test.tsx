// The first frame: what the server sends before the page's JavaScript runs.
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FlowDiagram, type FlowSpec } from "../src";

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

const html = (el: JSX.Element) => {
  const div = document.createElement("div");
  div.innerHTML = renderToString(el);
  return div;
};
const wide = (d: HTMLElement) => d.querySelector<SVGSVGElement>("svg.fd-pre-wide")!;
const narrow = (d: HTMLElement) => d.querySelector<SVGSVGElement>("svg.fd-pre-narrow")!;
const nodeText = (svg: Element) =>
  [...svg.querySelectorAll(".fd-node > text")].map((t) => ({ name: t.textContent, x: +t.getAttribute("x")!, y: +t.getAttribute("y")! }));

describe("first frame", () => {
  it("draws a wide and a narrow picture, with no moving dots", () => {
    const d = html(<FlowDiagram spec={spec} />);
    expect(wide(d).getAttribute("viewBox")).toBe("0 0 960 100");
    expect(narrow(d).getAttribute("viewBox")).toBe("0 0 360 520");
    expect(d.querySelectorAll(".fd-dot")).toHaveLength(0);
  });

  it("puts nodes on the grid: side by side when wide, stacked when narrow", () => {
    const d = html(<FlowDiagram spec={spec} />);
    expect(nodeText(wide(d)).map((t) => [t.name, t.x])).toEqual([["Alpha", 160], ["Beta", 480], ["Gamma", 800]]);
    const n = nodeText(narrow(d));
    expect(new Set(n.map((t) => t.x))).toEqual(new Set([180]));
    expect(n[0].y).toBeLessThan(n[1].y);
    expect(n[1].y).toBeLessThan(n[2].y);
  });

  it("shows step 1: its nodes and line lit, caption and counter", () => {
    const d = html(<FlowDiagram spec={spec} />);
    const lit = [...wide(d).querySelectorAll(".fd-node.on > text")].map((t) => t.textContent);
    expect(lit).toEqual(["Alpha", "Beta"]);
    expect(wide(d).querySelectorAll(".fd-edge.on")).toHaveLength(1);
    expect(wide(d).querySelectorAll(".fd-edge")).toHaveLength(2);
    expect(d.querySelector(".fd-n")!.textContent).toBe("1 / 3");
    expect(d.querySelector(".fd-cap p")!.textContent).toBe("First");
    // Before JavaScript nothing is playing, so the caption is read out when it changes
    expect(d.querySelector(".fd-cap")!.getAttribute("aria-live")).toBe("polite");
  });

  it("has one dot button per step, the first marked current", () => {
    const d = html(<FlowDiagram spec={spec} />);
    const dots = [...d.querySelectorAll(".fd-dots button")];
    expect(dots.map((b) => b.getAttribute("aria-current"))).toEqual(["true", "false", "false"]);
    expect(dots[1].getAttribute("aria-label")).toBe("Step 2");
  });

  it("uses the labels prop for the controls", () => {
    const d = html(
      <FlowDiagram spec={spec} labels={{ play: "Play", pause: "Pause", prev: "Back", next: "On", step: (i) => `No. ${i}` }} />,
    );
    const buttons = [...d.querySelectorAll(".fd-ctl button")];
    expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Back", "Play", "On"]);
    expect(d.querySelector(".fd-dots button")!.getAttribute("aria-label")).toBe("No. 1");
  });

  it("names the picture for screen readers", () => {
    const d = html(<FlowDiagram spec={spec} ariaLabel="How orders flow" />);
    expect(wide(d).getAttribute("role")).toBe("img");
    expect(wide(d).getAttribute("aria-label")).toBe("How orders flow");
  });
});

describe("arrowheads", () => {
  it("defines two markers per picture and points each line at one; the lit line at the lit marker", () => {
    const d = html(<FlowDiagram spec={spec} />);
    for (const svg of [wide(d), narrow(d)]) {
      const ids = [...svg.querySelectorAll("marker")].map((m) => m.id);
      expect(ids).toHaveLength(2);
      for (const e of svg.querySelectorAll(".fd-edge")) {
        const ref = e.getAttribute("marker-end")!.match(/^url\(#(.+)\)$/)![1];
        expect(ids).toContain(ref);
        expect(ref.endsWith("-on")).toBe(e.classList.contains("on"));
      }
    }
  });

  it("keeps marker ids unique across pictures and diagrams, and safe inside url(#...)", () => {
    const d = html(
      <>
        <FlowDiagram spec={spec} />
        <FlowDiagram spec={spec} />
      </>,
    );
    const ids = [...d.querySelectorAll("marker")].map((m) => m.id);
    expect(ids).toHaveLength(8);
    expect(new Set(ids).size).toBe(8);
    for (const id of ids) expect(id).toMatch(/^[a-zA-Z][a-zA-Z0-9_-]*$/);
  });

  it("draws none with arrows={false}", () => {
    const d = html(<FlowDiagram spec={spec} arrows={false} />);
    expect(d.querySelectorAll("marker")).toHaveLength(0);
    expect(d.querySelector(".fd-edge")!.hasAttribute("marker-end")).toBe(false);
  });
});

describe("icons", () => {
  const lucide = {
    node: [
      ["path", { d: "M1 1h4", key: "k1", "stroke-width": 2 }],
      ["g", { key: "k2" }, [["circle", { cx: 12, cy: 12, r: 3, key: "k3" }]]],
    ],
  } as const;
  const withIcons: FlowSpec = {
    ...spec,
    nodes: [
      { ...spec.nodes[0], icon: lucide },
      { ...spec.nodes[1], icon: "M0 0h24v24H0z", iconColor: "#06C755" },
      spec.nodes[2],
    ],
  };

  it("draws stroked (Lucide) shapes, nested, without key attributes", () => {
    const d = html(<FlowDiagram spec={withIcons} />);
    const icon = wide(d).querySelector(".fd-node svg.fd-icon-stroke")!;
    const path = icon.querySelector("path")!;
    expect(path.getAttribute("d")).toBe("M1 1h4");
    expect(path.getAttribute("stroke-width")).toBe("2");
    expect(path.hasAttribute("key")).toBe(false);
    expect(icon.querySelector("g > circle")!.getAttribute("r")).toBe("3");
  });

  it("draws a string as one filled path, in its fixed colour", () => {
    const d = html(<FlowDiagram spec={withIcons} />);
    const icons = wide(d).querySelectorAll(".fd-node svg.fd-icon");
    expect(icons).toHaveLength(2);
    const filled = icons[1] as SVGElement;
    expect(filled.classList.contains("fd-icon-stroke")).toBe(false);
    expect(filled.querySelector("path")!.getAttribute("d")).toBe("M0 0h24v24H0z");
    expect(filled.getAttribute("style")).toMatch(/color:\s*#06C755/i);
  });

  it("makes nodes wider when there are icons", () => {
    const width = (s: FlowSpec) => html(<FlowDiagram spec={s} />).querySelector("svg.fd-pre-wide .fd-node rect")!.getAttribute("width");
    expect(width(spec)).toBe("132");
    expect(width(withIcons)).toBe("156");
  });

  it("drops icons, not names, when the cells are too narrow", () => {
    // Three rows: side by side in the narrow picture, 120px each
    const tall: FlowSpec = {
      nodes: withIcons.nodes.map((x, i) => ({ ...x, col: 0, row: i })),
      steps: [{ edges: [["a", "b"]], text: "x" }],
    };
    const d = html(<FlowDiagram spec={tall} />);
    expect(wide(d).querySelectorAll(".fd-icon")).toHaveLength(2);
    expect(narrow(d).querySelectorAll(".fd-icon")).toHaveLength(0);
    expect(nodeText(narrow(d)).map((t) => t.name)).toEqual(["Alpha", "Beta", "Gamma"]);
  });
});

describe("words on lines", () => {
  const labelled = (edgeLabels: FlowSpec["edgeLabels"], s: FlowSpec = spec) => html(<FlowDiagram spec={{ ...s, edgeLabels }} />);
  const words = (svg: Element) => [...svg.querySelectorAll(".fd-elabel")].map((t) => [t.textContent, t.classList.contains("on")]);

  it("draws a word on a line that a step moves along, lit with its step", () => {
    const d = labelled([{ from: "a", to: "b", text: "ask" }, { from: "b", to: "c", text: "pay" }]);
    expect(words(wide(d))).toEqual([["ask", true], ["pay", false]]);
  });

  it("ignores a word for a pair no step moves along", () => {
    const d = labelled([{ from: "a", to: "c", text: "skip" }]);
    expect(d.querySelectorAll(".fd-elabel")).toHaveLength(0);
  });

  it("leaves a word out of a straight line too short to hold it, but keeps it on a curve", () => {
    const long = "x".repeat(30);
    const d = labelled([{ from: "a", to: "b", text: long }]);
    expect(wide(d).querySelectorAll(".fd-elabel")).toHaveLength(0);
    const bent: FlowSpec = { ...spec, nodes: spec.nodes.map((x) => (x.id === "b" ? { ...x, row: 1 } : x)) };
    const d2 = labelled([{ from: "a", to: "b", text: long }], bent);
    expect(wide(d2).querySelectorAll(".fd-elabel")).toHaveLength(1);
  });

  it("moves a word in from the edge of the picture", () => {
    // Narrow picture: three nodes side by side in 120px cells; the line a>b fans out to the right edge
    const tall: FlowSpec = {
      nodes: [
        { id: "a", name: "A", col: 0, row: 1 },
        { id: "b", name: "B", col: 1, row: 0 },
        { id: "c", name: "C", col: 1, row: 2 },
      ],
      steps: [{ edges: [["a", "b"], ["a", "c"]], text: "x" }],
    };
    const d = labelled([{ from: "a", to: "b", text: "questions!" }, { from: "a", to: "c", text: "handover!!" }], tall);
    for (const t of narrow(d).querySelectorAll(".fd-elabel")) {
      const x = +t.getAttribute("x")!, w = t.textContent!.length * 6.5;
      const [left, right] = t.getAttribute("text-anchor") === "end" ? [x - w, x] : [x, x + w];
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(360);
    }
    expect(narrow(d).querySelectorAll(".fd-elabel")).toHaveLength(2);
  });

  it("puts a word near the arrowhead, above the line", () => {
    const d = labelled([{ from: "a", to: "b", text: "ask" }]);
    const t = wide(d).querySelector(".fd-elabel")!;
    // line a>b ends at the left side of Beta: 480 - 132/2 = 414, at y 50
    expect(+t.getAttribute("x")!).toBe(414 - 12);
    expect(+t.getAttribute("y")!).toBe(50 - 8);
    expect(t.getAttribute("text-anchor")).toBe("end");
  });
});
