// Usage: node build.mjs [dev]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build, transform } from "esbuild";
import { fixLoops } from "./compile.mjs";
const dev = process.argv[2] === "dev", target = "es2020";
// On GitHub the app watches the repo it was built in.
const config = JSON.parse(readFileSync("config.json", "utf8"));
config.repo ||= process.env.GITHUB_REPOSITORY ?? "";
const { outputFiles } = await build({
  entryPoints: ["src/index.ts"], bundle: true, write: false, format: "iife", target,
  legalComments: "none", define: { __DEV_BUILD__: String(dev), __CONFIG__: JSON.stringify(config) }, minifySyntax: true,
});
const code = fixLoops(outputFiles[0].text);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/core.js", dev ? code : (await transform(code, { minify: true, target })).code);
