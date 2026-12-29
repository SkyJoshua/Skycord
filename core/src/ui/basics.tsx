import { ui, React, RN, color } from "../common";
import { findByPath, findByProps, loadEverything, assetModules, rememberAsset } from "../find";
import { logger } from "../log";
import { requireModule } from "../modules";
import { before } from "../patcher";

const missing = new Set<string>();
const byName = new Map<string, number>();
let checked = 0;

/** Discord image by name. */
export function assetId(name: string): number | undefined {
    const known = byName.get(name);
    if (known !== undefined) return known;
    if (missing.has(name) || assetModules()[name] === -1) return;
    const registry = findByProps("registerAsset", "getAssetByID");
    const scan = () => {
        for (let a: any; (a = registry.getAssetByID(checked + 1)); ) { checked++; if (!byName.has(a.name)) byName.set(a.name, checked); }
        return byName.get(name);
    };
    let id = scan();
    if (id === undefined && name in assetModules()) {
        requireModule(assetModules()[name]);
        id = scan();
    }
    if (id === undefined) { loadEverything(); id = scan(); }
    if (id === undefined) missing.add(name);
    rememberAsset(name, id);
    return id;
}

const toasts = () => findByPath("modules/toast/native/ToastActionCreators.tsx").default;
const toastIcons = new Map<number, any>();
function toastIcon(icon: any) {
    if (typeof icon !== "number") return typeof icon === "function" ? icon : undefined;
    if (!toastIcons.has(icon)) toastIcons.set(icon, ({ color: tintColor, style }: any) =>
        <RN.Image source={icon} style={[{ width: 18, height: 18 }, typeof tintColor === "string" && { tintColor }, style]} />);
    return toastIcons.get(icon);
}

/** Plugins written for older versions call open({ content, source }), which crashes this one. */
export function fixOldToasts() {
    before("open", toasts(), ([first, options]) => {
        if (options || !first || typeof first !== "object") return;
        const text = String(first.text ?? first.content ?? "");
        return ["skycord-" + (first.key ?? text), { text, icon: toastIcon(first.icon ?? first.source) }];
    });
}

export function toast(content: string, icon?: number) {
    try { toasts().open("skycord-" + content, { text: String(content), icon: toastIcon(icon) }); } catch (e) { logger.error("Toast failed:", content, e); }
}

export interface Confirm {
    title?: string; content?: any; confirmText?: string; cancelText?: string; confirmColor?: string;
    secondaryConfirmText?: string; onConfirm?: () => void; onCancel?: () => void; onConfirmSecondary?: () => void; children?: any;
}
let alerts = 0;
const alertStore = () => findByProps("openAlert", "dismissAlert");

export function confirm(o: Confirm) {
    const key = "skycord-alert-" + alerts++;
    const { AlertModal, AlertActionButton } = findByPath("design/components/AlertModal/native/AlertModal.native.tsx");
    const action = (text: string, variant: string, run?: () => void) => <AlertActionButton key={text} text={text} variant={variant}
        onPress={() => { alertStore().dismissAlert(key); try { run?.(); } catch (e) { logger.error("Dialog action failed:", e); } }} />;
    const plain = typeof o.content === "string" || Array.isArray(o.content) && o.content.every((c: any) => typeof c === "string");
    alertStore().openAlert(key, <AlertModal title={o.title} content={plain ? ([] as string[]).concat(o.content).join("") : undefined}
        extraContent={plain ? o.children : <>{o.content}{o.children}</>}
        actions={<>
            {action(o.confirmText ?? "Okay", /red|danger|destructive/i.test(o.confirmColor ?? "") ? "destructive" : "primary", o.onConfirm)}
            {o.secondaryConfirmText && action(o.secondaryConfirmText, "secondary", o.onConfirmSecondary)}
            {o.cancelText !== "" && action(o.cancelText ?? "Cancel", "secondary", o.onCancel)}
        </>} />);
}

export function ask(o: { title: string; placeholder?: string; initialValue?: string; confirmText?: string; cancelText?: string; onConfirm: (text: string) => any; }) {
    let value = o.initialValue ?? "";
    confirm({ ...o, content: "", children: <Input initial={value} placeholder={o.placeholder} onChange={t => { value = t; }} />, onConfirm: () => o.onConfirm(value) });
}

export function Input({ initial, placeholder, onChange, ...rest }: { initial?: string; placeholder?: string; onChange: (t: string) => void; [k: string]: any; }) {
    return <RN.TextInput defaultValue={initial} placeholder={placeholder} placeholderTextColor="#80848E" onChangeText={onChange}
        autoCapitalize="none" autoCorrect={false} {...rest}
        style={{ color: color("TEXT_DEFAULT"), backgroundColor: "rgba(128,132,142,0.2)", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 }} />;
}

let Boundary: any;
/** Shows a message in place of anything inside that crashes. */
export function Safe({ children }: { children?: any; }) {
    Boundary ??= class extends React.Component {
        state: any = {};
        props: any;
        static getDerivedStateFromError(error: any) { return { error }; }
        componentDidCatch(e: any) { logger.error("Drawing failed:", e); }
        render() {
            if (!this.state.error) return this.props.children ?? null;
            const { Text } = ui();
            return <RN.View style={{ padding: 16, gap: 8 }}>
                <Text variant="heading-md/semibold">Something here crashed</Text>
                <Text variant="body-sm/medium" color="text-muted">{String(this.state.error?.message ?? this.state.error)}</Text>
            </RN.View>;
        }
    };
    return <Boundary>{children}</Boundary>;
}
