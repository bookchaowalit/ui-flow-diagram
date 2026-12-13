import { describe, expect, it } from "vitest";

// The repo has no Node types, so load fs untyped. Vitest runs from the package root.
const fsModule = "node:fs";
const { readFileSync } = await import(fsModule);
const css: string = readFileSync("src/styles.css", "utf8");
const rule = (sel: string) => {
  const i = css.indexOf(sel + " {");
  expect(i, `rule ${sel}`).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf("}", i));
};
const px = (body: string, prop: string) => {
  const m = body.match(new RegExp(`(?:^|[;{\\s])${prop}:\\s*(-?\\d+)px`));
  expect(m, `${prop} in ${body}`).not.toBeNull();
  return Number(m![1]);
};

describe("step dots", () => {
  it("are 44px touch targets that still draw a 6px dot, 10px when current", () => {
    const button = rule(".fd .fd-dots button");
    const size = px(button, "width");
    expect(size).toBeGreaterThanOrEqual(44);
    expect(px(button, "height")).toBeGreaterThanOrEqual(44);
    // Flex items shrink by default; a narrow row must wrap rather than squeeze the targets.
    expect(button).toMatch(/(?:^|[;{\s])flex:\s*none\b/);
    expect(rule(".fd-dots")).toMatch(/flex-wrap:\s*wrap\b/);
    expect(size - 2 * px(rule(".fd .fd-dots button::after"), "inset")).toBe(6);
    expect(size - 2 * px(rule('.fd .fd-dots button[aria-current="true"]::after'), "inset")).toBe(10);
  });
});
