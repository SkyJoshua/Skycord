type Match = (node: any) => boolean;

export function findInTree(tree: any, match: Match, { walkable = [], ignore = [], maxDepth = 100 }: { walkable?: string[]; ignore?: string[]; maxDepth?: number; } = {}): any {
    const seen = new Set<any>();
    const walk = (node: any, depth: number): any => {
        if (node == null || depth > maxDepth) return;
        try { if (match(node)) return node; } catch { }
        if (typeof node !== "object" || seen.has(node)) return;
        seen.add(node);
        const keys = Array.isArray(node) ? node.keys() : Object.keys(node);
        for (const key of keys) {
            if (typeof key === "string" && (ignore.includes(key) || (walkable.length && !walkable.includes(key)))) continue;
            let child: any;
            try { child = node[key]; } catch { continue; }
            const hit = walk(child, depth + 1);
            if (hit !== undefined) return hit;
        }
    };
    return walk(tree, 0);
}

export const findInReactTree = (tree: any, match: Match) => findInTree(tree, match, { walkable: ["props", "children", "child", "sibling"] });
