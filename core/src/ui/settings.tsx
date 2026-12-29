import { React, ui } from "../common";
import { logger } from "../log";
import { onModule } from "../modules";
import { before } from "../patcher";
import { assetId, Safe } from "./basics";
import { Home, Logs } from "./home";
import { PluginPage, PluginsPage } from "./pluginPages";

const icon = (name: string) => () => {
    const { TableRow } = ui();
    return <TableRow.Icon source={assetId(name)} />;
};
const page = (title: string, iconName: string, route: string, Page: any, parent: string | null = null) => {
    const Screen = () => <Safe><Page /></Safe>;
    return { type: "route", useTitle: () => title, parent, unsearchable: parent !== null, IconComponent: icon(iconName), screen: { route, getComponent: () => Screen } };
};

const pages: Record<string, any> = {
    SKYCORD: page("Skycord", "SparklesIcon", "Skycord", Home),
    SKYCORD_PLUGINS: page("Plugins", "PuzzlePieceIcon", "SkycordPlugins", PluginsPage),
    SKYCORD_PLUGIN: page("Plugin", "PuzzlePieceIcon", "SkycordPlugin", PluginPage, "SKYCORD_PLUGINS"),
    SKYCORD_LOGS: page("Logs", "WrenchIcon", "SkycordLogs", Logs, "SKYCORD"),
};

/** Adds our section to Discord's own settings screen. */
export function addSettings() {
    onModule(m => m.SETTING_RENDERER_CONFIG, m => { m.SETTING_RENDERER_CONFIG = { ...m.SETTING_RENDERER_CONFIG, ...pages }; });
    onModule(m => typeof m.createList === "function" && typeof m.createRoute === "function", m => {
        before("createList", m, ([config]) => {
            const at = config?.sections?.findIndex((s: any) => s.settings?.includes("ACCOUNT"));
            if (!(at >= 0)) return;
            const sections = [...config.sections];
            sections.splice(at, 0, { label: "Skycord", settings: ["SKYCORD", "SKYCORD_PLUGINS"] });
            return [{ ...config, sections }];
        });
    });
    logger.log("Settings ready");
}
