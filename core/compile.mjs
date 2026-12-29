// Discord's JS engine shares one let/const between all passes of a loop. Babel rewrites those loops to behave normally.
import { createRequire } from "node:module";
const Babel = createRequire(import.meta.url)("@babel/standalone");
export const fixLoops = code => Babel.transform(code, { plugins: ["transform-block-scoping"], sourceType: "script", configFile: false, babelrc: false, comments: false }).code;
