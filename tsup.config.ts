import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  external: ["react"],
  // keep the component usable from Next.js server components
  banner: { js: '"use client";' },
});
