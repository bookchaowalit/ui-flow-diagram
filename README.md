# ui-flow-diagram

A minimal animated flow diagram for React 18+. Boxes, lines, and a dot that travels along the active line one step at a time, drawn from a JSON `spec`. No runtime dependencies besides React.

## Install

Install it from GitHub by tag:

```bash
npm i github:bookchaowalit/ui-flow-diagram#v0.6.0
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

Fuller examples are in [examples/requestFlow.ts](examples/requestFlow.ts) and, with icons, [examples/iconFlow.ts](examples/iconFlow.ts).

## Props

| prop | default | meaning |
|---|---|---|
| `spec` | required | `{ nodes, steps }` |
| `animated` | `true` | play the steps, with the caption and controls under the picture. `false`: a still map, such as for a monitor (also when `steps` is empty) |
| `autoPlay` | `true` | play when the diagram comes into view (off when the viewer prefers reduced motion) |
| `travelMs` | `2000` | time for the dot to cross one line |
| `holdMs` | `1200` | pause before the next step |
| `narrowAt` | `600` | below this width the diagram turns vertical (the first frame, drawn before JavaScript runs, always turns at 600) |
| `arrows` | `true` | arrowhead at the end of each line |
| `state` | | live state by node id: `{ status?, note?, detail? }`, see [Monitor map](#monitor-map) |
| `zoom` | `false` | zoom and pan: buttons, Ctrl/⌘ + wheel or trackpad pinch, two-finger pinch, `+` `-` `0` keys, and dragging when zoomed in |
| `download` | | file name (no extension); shows SVG and PNG download buttons |
| `ariaLabel` | `"Animated flow diagram"` | label for screen readers |
| `labels` | Thai visible words, English screen-reader labels | text of the controls: `{ play, pause, prev, next, step: (n) => string, zoomIn, zoomOut, fit, saveSvg, savePng, status: { ok, warn, down, unknown } }` |
| `className` | | extra class on the root |

A thin bar under the picture shows how far through the steps the diagram is. A click on a node goes to the first step that lights it.

The animation runs only while it is playing and on screen. The page's HTML already holds the first step as a still picture, so the diagram shows before JavaScript loads and search engines can read the node names. Screen readers read the caption only when the viewer changes the step, not on every step of autoplay.

## Writing a spec

- `nodes`: `{ id, name, col, row, icon?, iconColor?, shape?, note?, href?, detail? }`, placed on a grid; positions are computed from the container size.
  - `shape`: `"pill"` (default, rounded ends), `"box"` (small corners, for a thing or a person), `"decision"` (pointed ends, for a choice) or `"database"` (a cylinder, for stored data).
  - `note`: a short second line under the name, such as "2 min" or "LINE OA". When any node has a note, all nodes get taller so they stay one size.
  - `href`: opens in a new tab when the node is clicked, such as the app's dashboard. It takes the place of going to the node's step.
  - `detail`: shown in a tooltip when the pointer is on the node (or, for a node with `href`, keyboard focus); new lines are kept.
- `edges`: `[[from, to], ...]`, lines drawn always, besides the ones steps move along, such as which app calls which.
- `steps`: `{ edges: [[from, to], ...], text, nodes? }`. Each step names the lines that carry a dot, and the caption. `nodes` highlights extra boxes (useful for a summary step with no lines).
- `steps[].carry`: `{ icon?, text?, iconColor? }`, what moves along that step's lines instead of the plain dot: an icon in a bubble, a word or two above it, or both. All lines of the step move the same thing.
- `edgeLabels`: `[{ from, to, text }]`, a word or two on a line, such as "order" or "reply". It is drawn near the arrowhead, above a left-right line and beside an up-down one (on the side away from where the line comes in), and left out where it does not fit, such as on a short straight line between two close boxes. Only lines that are drawn (in `edges` or a step) get a label.
- `groups`: `[{ label, nodes }]`, a dashed box around some nodes with a name at its top left, such as "Automated". The box turns darker while a step lights one of its nodes. Leave a free row or some space around grouped nodes so the box does not cross other nodes.

```ts
const spec: FlowSpec = {
  nodes: [/* ... */],
  steps: [
    { edges: [["customer", "line"]], text: "A customer sends a message", carry: { icon: MessageCircle, text: "ask" } },
    { edges: [["bot", "order"]], text: "The bot takes the order", carry: { icon: Receipt } },
  ],
  edgeLabels: [{ from: "bot", to: "order", text: "order" }],
  groups: [{ label: "Automated", nodes: ["bot", "order"] }],
};
```

Keep words short: they are not wrapped or measured, and on a phone the lines are shorter.

## Monitor map

With `animated={false}`, the diagram is a still map: no caption, controls or lit nodes. Pass the live state of each node in `state`, by id, and update it as often as you like; it does not restart anything.

```tsx
const spec: FlowSpec = {
  nodes: [
    { id: "web", name: "Web", col: 0, row: 0, href: "https://dash.example.com/web" },
    { id: "api", name: "API", col: 1, row: 0, detail: "Railway · tasks-api" },
    { id: "db", name: "Postgres", col: 2, row: 0, shape: "database" },
  ],
  steps: [],
  edges: [["web", "api"], ["api", "db"]],
};

<FlowDiagram
  spec={spec}
  animated={false}
  zoom
  download="apps-map"
  ariaLabel="All apps"
  state={{
    web: { status: "ok", note: "120 ms" },
    api: { status: "warn", note: "1.4 s" },
    db: { status: "down", detail: "502 since 20:58" },
  }}
/>
```

- `status`: `"ok"`, `"warn"`, `"down"` or `"unknown"`, drawn as a coloured badge on the node's top border. `warn` and `down` also colour the node's border and its lines (a line takes the worse of its two ends; `down` lines are dashed).
- `note` replaces the node's second line, such as a response time. `detail` replaces its tooltip text, such as the last check.
- Screen readers cannot see the colours, so the picture's label names the nodes that are down or warn, such as "All apps. ล่ม: Postgres. เตือน: API". Set the words with `labels.status`.
- With `zoom`, cells are at least 170×90px. A map with many columns is drawn small to fit, and zoom shows the detail. On touch screens one finger still scrolls the page until the map is zoomed in.
- The download is the whole map, not only the zoomed part, with the colours of the page written in. The PNG is twice the size, for sharp screens and documents.

The badge, border and line colours come from `--fd-ok`, `--fd-warn` and `--fd-down`.

## Icons

A node can show an icon at its left, which makes a flow easier to scan. The component has no icon library of its own: pass icon data from any of these.

**Generic icons, from [Lucide](https://lucide.dev)** (ISC license, free for commercial use). Pass the icon object from `@lucide/icons` as it is:

```tsx
import { Database, Server } from "@lucide/icons";

{ id: "api", name: "API", col: 1, row: 0, icon: Server },
{ id: "db", name: "Database", col: 2, row: 0, icon: Database },
```

**Brand logos, from [Simple Icons](https://simpleicons.org)**. Pass the icon's `path`, and its brand colour if you want it:

```tsx
import { siLine } from "simple-icons";

{ id: "line", name: "LINE OA", col: 1, row: 0, icon: siLine.path, iconColor: `#${siLine.hex}` },
```

Brand logos are trademarks of their owners, even though the Simple Icons project is CC0. Check the brand's guidelines (`siLine.guidelines`, when present), use a logo only to name the product a step uses, and do not suggest a partnership or endorsement.

Any other icon works too: a string is one filled path on a 24×24 grid, and `{ node: [[tag, attrs], ...] }` is stroked shapes on a 24×24 grid.

| field | meaning |
|---|---|
| `icon` | a path string (filled), or `{ node }` (stroked) |
| `iconColor` | fixed colour, such as a brand colour. Without it the icon is muted and turns the accent colour when its node is active |

When any node has an icon, all nodes get 24px wider so the text keeps its room. If the cells are too narrow for that (under 120px a node, such as several columns on a phone), the icons are left out and only the text shows.

## Colours

Override the CSS variables on `.fd` or any parent:

```css
.fd { --fd-acc: #e8452c; }
```

Variables: `--fd-ink`, `--fd-mute`, `--fd-line`, `--fd-acc`, `--fd-box`, and for status `--fd-ok`, `--fd-warn`, `--fd-down`. `--fd-box` is also the halo behind words on lines, so set it to the page background. Dark values follow `prefers-color-scheme`. If a site switches theme with a class instead, set the variables under that class.

## Develop

```bash
npm install
npm test        # tests (Vitest, jsdom)
npm run check   # typecheck + tests + build
```

Release: bump `version` in `package.json`, commit, tag `vX.Y.Z`, push the tag, then update the `#vX.Y.Z` in each site.
