import { metroCommon, React, RN, ui } from "../common";
import { data } from "../data";
import { flush } from "../files";
import { entries, logger } from "../log";
import { callNative } from "../native";
import { changes, plugins } from "../plugins";
import { useStorage } from "../storage";
import { canCheck, checkForUpdate, VERSION } from "../updates";
import { assetId, toast } from "./basics";

export const Page = ({ children }: any) => <RN.ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 24 }}>{children}</RN.ScrollView>;

export async function restart() {
    flush();
    // Lets the last save finish first.
    await new Promise(r => setTimeout(r, 400));
    await callNative("restart");
}

export function Home() {
    useStorage(changes);
    const { TableRow, TableRowGroup } = ui();
    const all = [...plugins.values()], broken = all.filter(p => p.error).length;
    const navigation = metroCommon.NavigationNative.useNavigation();
    const value = (label: string, text: string) => <TableRow label={label} trailing={<TableRow.TrailingText text={text} />} />;
    return <Page>
        {data.safeMode && <TableRowGroup title="Safe mode">
            <TableRow label="Plugins are off" subLabel="Skycord crashed several times while starting. Turn off or remove the plugin you added last, then restart." icon={<TableRow.Icon source={assetId("WarningIcon")} />} />
        </TableRowGroup>}
        <TableRowGroup title="About">
            {value("Skycord", VERSION)}
            {value("Discord", data.discordVersion.replace(" - Stable", ""))}
            {value("Plugins on", `${all.filter(p => p.enabled).length} of ${all.length}`)}
            {broken > 0 && value("Plugins with errors", String(broken))}
        </TableRowGroup>
        <TableRowGroup title="Tools">
            <TableRow arrow label="Logs" subLabel="Errors and messages from Skycord and plugins" icon={<TableRow.Icon source={assetId("WrenchIcon")} />} onPress={() => navigation.push("SkycordLogs")} />
            {canCheck() && <TableRow label="Check for updates" icon={<TableRow.Icon source={assetId("DownloadIcon")} />} onPress={() => checkForUpdate(true)} />}
            <TableRow label="Restart Skycord" icon={<TableRow.Icon source={assetId("RetryIcon")} />} onPress={() => restart().catch(e => logger.error("Restart failed:", e))} />
        </TableRowGroup>
    </Page>;
}

export function Logs() {
    const { Text, Button } = ui();
    const list = [...entries].reverse();
    const copy = () => { metroCommon.clipboard.setString(entries.map(e => `${new Date(e.time).toISOString()} ${e.level} ${e.text}`).join("\n")); toast("Copied logs"); };
    return <Page>
        <Button text="Copy all" variant="secondary" onPress={copy} />
        <RN.View style={{ gap: 12 }}>
            {list.map((e, i) => <RN.View key={i}>
                <Text variant="body-xs/medium" color={e.level === "error" ? "text-feedback-critical" : "text-muted"}>{new Date(e.time).toLocaleTimeString()} {e.level}</Text>
                <Text variant="body-sm/medium" selectable>{e.text.slice(0, 1500)}</Text>
            </RN.View>)}
        </RN.View>
    </Page>;
}
