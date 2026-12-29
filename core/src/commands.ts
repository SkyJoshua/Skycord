import { findByProps } from "./find";
import { after } from "./patcher";

const added = new Set<any>();
let hooked = false;

/** Adds a slash command. Returns a function that removes it. */
export function registerCommand(command: any) {
    if (!hooked) {
        hooked = true;
        after("getBuiltInCommands", findByProps("getBuiltInCommands"), ([types], list) => {
            const wanted = (c: any) => types == null || [].concat(types).includes(c.type as never);
            return Array.isArray(list) ? [...list, ...[...added].filter(wanted)] : undefined;
        });
    }
    const builtIn = findByProps("getBuiltInCommands").BUILT_IN_COMMANDS ?? [];
    const lowest = Math.min(-2000, ...builtIn.map((c: any) => Number(c.id) || 0), ...[...added].map(c => Number(c.id)));
    const full = {
        applicationId: "-1", type: 1, inputType: 1, options: [],
        ...command, id: String(lowest - 1),
        displayName: command.displayName ?? command.name, untranslatedName: command.name,
        displayDescription: command.displayDescription ?? command.description, untranslatedDescription: command.description,
    };
    full.options = (full.options ?? []).map((o: any) => ({ ...o, displayName: o.displayName ?? o.name, displayDescription: o.displayDescription ?? o.description }));
    added.add(full);
    return () => { added.delete(full); };
}
