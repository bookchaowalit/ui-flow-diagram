# Product

## Platform

library (React component, npm package installed from GitHub)

## Users

- Developers of the owner's own websites who need a small animated diagram of how something
  flows (a request, an order, a message) or a still map of apps with their live state. Today
  `bookchaowalit-agency/agency-main-web` depends on it.
- The people who visit those sites, who see the diagram.

## Product Purpose

Draw a minimal animated flow diagram from a JSON `spec`: boxes on a grid, lines between them, and
a dot (or an icon or a word) that travels along the active line one step at a time, with a caption
for each step. The same component draws a still "monitor map" where each node shows a live status.

Success: a site adds a clear diagram with a few lines of JSON, it reads well on a phone and a
desktop, it shows before JavaScript loads, and it works with a screen reader.

## What it does

- `FlowDiagram` component for React 18+, with `"use client"` in the built file so Next.js App
  Router server components can use it. No runtime dependencies besides React.
- Spec: `nodes` (grid position, shape, note, icon, link, tooltip), `edges`, `steps` (lines, caption,
  what is carried), `edgeLabels`, `groups`.
- Animated mode: play, pause, step controls, progress bar, autoplay only while on screen and off
  when the viewer prefers reduced motion; turns vertical below a set width.
- Monitor map (`animated={false}`): per-node `status` (`ok`, `warn`, `down`, `unknown`), notes and
  details, coloured lines, optional zoom and pan, SVG and PNG download.
- The first step is in the server HTML, so the picture shows before JavaScript and search engines
  can read node names. Screen readers get a label that names nodes that are down or warn.
- Icons from any source (Lucide, Simple Icons or a raw path); colours via CSS variables, with dark
  values from `prefers-color-scheme`.

## What it does not do

- No layout engine: nodes are placed on a grid by the caller.
- Words are not wrapped or measured; long text can overflow on a phone.
- It fetches nothing: live state for the monitor map comes from the page that uses it.
- Not published to the npm registry; installed from GitHub by tag (`#vX.Y.Z`).

## Operating Context

- Public repository. Sites install it with `npm i github:bookchaowalit/ui-flow-diagram#vX.Y.Z`;
  npm's `prepare` builds `dist/` on install, so no token is needed.
- Release: bump `version`, tag `vX.Y.Z`, push the tag, then update the tag in each site.
- No server runtime of its own, so no Sentry; errors surface in the site that uses it.

## Quality

- Tests: Vitest with jsdom in `tests/` (client behaviour, features, monitor map, server render).
- CI (`.github/workflows/ci.yml`): the shared `platform-ci-workflows` Node workflow runs typecheck,
  tests and the build, plus the shared security scans, on GitHub-hosted runners.

## Status

In use (current version in `package.json`); changed when a site needs a new feature.
