# ui-flow-diagram

A minimal animated flow diagram for React 18+. Boxes, lines, and a dot that travels along the active line one step at a time, drawn from a JSON `spec`. No runtime dependencies besides React.

## Install

Install it from GitHub by tag:

```bash
npm i github:bookchaowalit/ui-flow-diagram#v0.1.0
```

npm runs `prepare`, which builds `dist/` during install. The repository is public, so this works on Vercel and in CI with no token.

## Use

```tsx
// app/layout.tsx (once)
import "@bookchaowalit/ui-flow-diagram/styles.css";

// any page
import { FlowDiagram, type FlowSpec } from "@bookchaowalit/ui-flow-diagram";

const spec: FlowSpec = {
  nodes: [
    { id: "user", name: "User", col: 0, row: 0 },
    { id: "api", name: "API", col: 1, row: 0 },
    { id: "db", name: "Database", col: 2, row: 0 },
  ],
  steps: [
    { edges: [["user", "api"]], text: "ส่ง request" },
    { edges: [["api", "db"]], text: "query ข้อมูล" },
  ],
};

export default function Page() {
  return <FlowDiagram spec={spec} ariaLabel="Request flow" />;
}
```

The built file starts with `"use client"`, so it can be used from Next.js App Router server components.

A fuller example is in [examples/requestFlow.ts](examples/requestFlow.ts).

## Props

| prop | default | meaning |
|---|---|---|
| `spec` | required | `{ nodes, steps }` |
| `autoPlay` | `true` | play on load (off when the viewer prefers reduced motion) |
| `travelMs` | `2000` | time for the dot to cross one line |
| `holdMs` | `1200` | pause before the next step |
| `narrowAt` | `600` | below this width the diagram turns vertical |
| `ariaLabel` | `"Animated flow diagram"` | label for screen readers |
| `className` | | extra class on the root |

## Writing a spec

- `nodes`: `{ id, name, col, row }`, placed on a grid; positions are computed from the container size.
- `steps`: `{ edges: [[from, to], ...], text, nodes? }`. Each step names the lines that carry a dot, and the caption. `nodes` highlights extra boxes (useful for a summary step with no lines).

## Colours

Override the CSS variables on `.fd` or any parent:

```css
.fd { --fd-acc: #e8452c; }
```

Variables: `--fd-ink`, `--fd-mute`, `--fd-line`, `--fd-acc`, `--fd-box`. Dark values follow `prefers-color-scheme`. If a site switches theme with a class instead, set the variables under that class.

## Develop

```bash
npm install
npm run check   # typecheck + build
```

Release: bump `version` in `package.json`, commit, tag `vX.Y.Z`, push the tag, then update the `#vX.Y.Z` in each site.
