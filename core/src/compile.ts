import { callNative } from "./native";

const g = globalThis as any;

async function babel() {
    if (!g.Babel) {
        const module = { exports: {} as any };
        // Three megabytes, so it is only loaded when a plugin is added.
        (0, eval)("(function(module,exports){" + await callNative<string>("asset", "babel.js") + "\n})")(module, module.exports);
        g.Babel = module.exports.transform ? module.exports : g.Babel;
    }
    return g.Babel;
}

export const wrappers = (code: string) => {
    const body = code.replace(/^(\s|\/\/[^\n]*(\n|$)|\/\*[\s\S]*?\*\/|["']use strict["'];?)+/, "");
    // Most plugins are a single expression. The rest set module.exports.
    return ["return " + body, body].map(b => `((vendetta,module,exports)=>{${b}\n})`);
};

/** Turns plugin text into code this phone can run. Throws if it isn't valid JavaScript. */
export async function compile(code: string): Promise<string> {
    let error: any;
    // Discord's engine shares one let/const between all passes of a loop, which Babel rewrites.
    const rewrite = /\b(let|const|class)\b/.test(code) && /\b(for|while|do)\b/.test(code) ? await babel() : undefined;
    for (const source of wrappers(code)) {
        try {
            const out: string = rewrite ? rewrite.transform(source, { plugins: ["transform-block-scoping"], sourceType: "script", configFile: false, babelrc: false, comments: false }).code : source;
            (0, eval)(out);
            return out;
        } catch (e) { error = e; }
    }
    throw new Error("The plugin isn't valid JavaScript: " + String(error?.message ?? error).split("\n")[0]);
}
