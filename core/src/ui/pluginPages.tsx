import { metroCommon, React, RN, ui } from "../common";
import { logger } from "../log";
import { callNative } from "../native";
import * as store from "../plugins";
import type { Kind, Plugin, Source } from "../plugins";
import { useStorage } from "../storage";
import { ask, assetId, confirm, Safe, toast } from "./basics";
import { Page } from "./home";

const authors = (m: store.Manifest) => (m.authors ?? []).map(a => a?.name ?? a).filter(Boolean).join(", ");

function offer(s: Source) {
    const old = store.plugins.get(store.slug(s.manifest.name)), by = authors(s.manifest);
    confirm({
        title: old ? `Replace ${old.manifest.name}?` : `Add ${s.manifest.name}?`,
        content: [
            s.manifest.description ? s.manifest.description + "\n\n" : "", by ? `By ${by}\n\n` : "",
            "Plugins can read and do anything on your Discord account. Only add ones you trust.", old ? "\n\nIts settings are kept." : "",
        ],
        confirmText: old ? "Replace" : "Add",
        onConfirm: () => {
            store.install(s).then(p => toast(p.error ? `${p.manifest.name} was added but failed to start` : `${p.manifest.name} ${old ? "replaced" : "added"}`,
                assetId(p.error ? "WarningIcon" : "CheckmarkLargeIcon")), failed);
        },
    });
}
const failed = (e: any) => {
    logger.error("Could not add the plugin:", e);
    confirm({ title: "That didn't work", content: String(e?.message ?? e), cancelText: "" });
};

export const upload = async () => {
    try {
        const picked = await callNative<any>("pickFile");
        if (picked) offer(store.readPicked(picked));
    } catch (e) { failed(e); }
};
const addLink = () => ask({
    title: "Add from link", placeholder: "https://example.com/my-plugin/", confirmText: "Next",
    onConfirm: link => { store.fromLink(link).then(offer, failed); },
});

const pluginIcon = (p: Plugin) => {
    const { TableRow } = ui();
    return <TableRow.Icon source={(p.manifest.vendetta?.icon && assetId(p.manifest.vendetta.icon)) || assetId("PuzzlePieceIcon")} />;
};

export function PluginsPage() {
    useStorage(store.changes);
    const { TableRow, TableRowGroup, Button, FormSwitch, Text } = ui();
    const navigation = metroCommon.NavigationNative.useNavigation();
    const all = [...store.plugins.values()].sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
    const group = (title: string, kind: Kind) => {
        const list = all.filter(p => p.kind === kind);
        return list.length > 0 && <TableRowGroup title={title}>
            {list.map(p => <TableRow key={p.id} label={p.manifest.name} icon={pluginIcon(p)}
                subLabel={p.error ? "Failed to start: " + p.error : p.manifest.description} subLabelLineClamp={2}
                trailing={<FormSwitch value={p.enabled} onValueChange={(on: boolean) => store.setEnabled(p, on)} />}
                onPress={() => navigation.push("SkycordPlugin", { id: p.id })} />)}
        </TableRowGroup>;
    };
    return <Page>
        <RN.View style={{ flexDirection: "row", gap: 12 }}>
            <RN.View style={{ flex: 1 }}><Button text="Upload" icon={assetId("UploadIcon")} onPress={upload} /></RN.View>
            <RN.View style={{ flex: 1 }}><Button text="From link" variant="secondary" icon={assetId("LinkIcon")} onPress={addLink} /></RN.View>
        </RN.View>
        {!all.length && <Text variant="body-md/medium" color="text-muted">No plugins yet. Upload a .js or .zip file, or add one from a link.</Text>}
        {group("Fixes", "fix")}
        {group("Features", "feature")}
    </Page>;
}

export function PluginPage() {
    useStorage(store.changes);
    const { NavigationNative } = metroCommon;
    const navigation = NavigationNative.useNavigation(), { params } = NavigationNative.useRoute();
    const p = store.plugins.get(params?.id);
    React.useEffect(() => { if (p) navigation.setOptions({ title: p.manifest.name }); }, [p]);
    const { TableRow, TableRowGroup, TableSwitchRow, TableRadioGroup, TableRadioRow, Text } = ui();
    if (!p) return null;

    const update = () => store.update(p).then(isNew => toast(isNew ? "Updated" : "Already up to date"), failed);
    const remove = () => confirm({
        title: `Remove ${p.manifest.name}?`, content: "Its settings are deleted too.", confirmText: "Remove", confirmColor: "red",
        onConfirm: () => { navigation.goBack(); store.remove(p).catch(failed); },
    });
    const by = authors(p.manifest), Settings = p.running?.settings;
    return <RN.ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 64 }}>
        <RN.View style={{ padding: 16, gap: 24 }}>
            {(p.manifest.description || by) && <RN.View style={{ gap: 4 }}>
                {p.manifest.description && <Text variant="body-md/medium">{p.manifest.description}</Text>}
                {!!by && <Text variant="body-sm/medium" color="text-muted">By {by}</Text>}
            </RN.View>}
            {p.error && <TableRowGroup title="Failed to start"><TableRow label={p.error} icon={<TableRow.Icon source={assetId("WarningIcon")} />} /></TableRowGroup>}
            {p.missing.length > 0 && <TableRowGroup title="Partly working">
                <TableRow label="Discord changed something this plugin uses" subLabel={"Missing: " + [...new Set(p.missing)].join(", ")} icon={<TableRow.Icon source={assetId("WarningIcon")} />} />
            </TableRowGroup>}
            <TableRowGroup><TableSwitchRow label="On" value={p.enabled} onValueChange={(on: boolean) => store.setEnabled(p, on)} /></TableRowGroup>
        </RN.View>
        {Settings && <Safe><Settings /></Safe>}
        <RN.View style={{ padding: 16, gap: 24 }}>
            <TableRadioGroup title="Show under" value={p.kind} onChange={(k: Kind) => store.setKind(p, k)}>
                <TableRadioRow label="Fixes" value="fix" />
                <TableRadioRow label="Features" value="feature" />
            </TableRadioGroup>
            <TableRowGroup>
                {p.link && <TableRow label="Check for update" icon={<TableRow.Icon source={assetId("RetryIcon")} />} onPress={update} />}
                <TableRow label="Remove" variant="danger" icon={<TableRow.Icon variant="danger" source={assetId("TrashIcon")} />} onPress={remove} />
            </TableRowGroup>
        </RN.View>
    </RN.ScrollView>;
}
