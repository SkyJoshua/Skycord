import { React, RN, ui } from "../common";
import { findByPath, findByStoreName } from "../find";
import { onDraw } from "../jsx";
import { logger } from "../log";
import { callNative } from "../native";
import { after } from "../patcher";
import { assetId, Safe, toast } from "./basics";

// Discord's RemoteAuthStep: the code is ready and nobody has scanned it yet.
const WAITING_FOR_SCAN = 1;

let link: string | undefined;
const listeners = new Set<() => void>();

function setLink(value: string | undefined) {
    if (link === value) return;
    link = value;
    // Called while Discord's screen renders, so update ours afterwards.
    setTimeout(() => listeners.forEach(l => l()), 0);
}

type Mode = "scan" | "phone";

// Opens the approval in the Discord app installed on this phone.
const askDiscord = () => callNative("askDiscord", link).catch(() => toast("Couldn't open Discord", assetId("XSmallIcon")));

function LoginPage({ mode, close }: { mode: Mode; close: () => void; }) {
    const { Text, Button } = ui();
    const [, update] = React.useReducer((x: number) => x + 1, 0);
    React.useEffect(() => {
        listeners.add(update);
        return () => {
            listeners.delete(update);
            link = undefined;
        };
    }, []);

    // Only jump to Discord once; a renewed code waits for a tap.
    const asked = React.useRef(false);
    React.useEffect(() => {
        if (mode !== "phone" || !link || asked.current) return;
        asked.current = true;
        askDiscord();
    }, [link]);

    // Discord ships this screen for companion devices. It does the connecting and logging in, but never draws the code.
    const Screen = findByPath("modules/remote_auth/components/native/CompanionRemoteAuth.tsx")?.CompanionRemoteAuth;
    const QRCode = findByPath("components_native/QRCode.tsx")?.default;

    return <RN.View style={{ flex: 1, backgroundColor: "#1E1F22" }}>
        <RN.View style={link ? { height: 0, overflow: "hidden" } : { flex: 1 }}>
            <Safe>
                {Screen ? <Screen /> : <Text style={{ padding: 24 }}>This Discord version has no QR login.</Text>}
            </Safe>
        </RN.View>
        {link && <RN.View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 24, padding: 24 }}>
            <Text variant="heading-xl/semibold" style={{ color: "#FFFFFF", fontSize: 24, lineHeight: 30, fontWeight: "bold" }}>
                {mode === "scan" ? "Log in with QR Code" : "Approve in Discord"}
            </Text>
            {mode === "scan" && <RN.View style={{ backgroundColor: "#FFFFFF", padding: 16, borderRadius: 16 }}>
                <Safe><QRCode text={link} value={link} size={240} /></Safe>
            </RN.View>}
            <Text variant="body-md/medium" style={{ color: "#B5BAC1", textAlign: "center", fontWeight: "500" }}>
                {mode === "scan"
                    ? "On a device where you're logged in, open Discord, go to Settings, then Scan QR Code."
                    : "Confirm the login in the Discord app, then come back here."}
            </Text>
        </RN.View>}
        <RN.View style={{ gap: 12, padding: 16, paddingBottom: 32 }}>
            {link && mode === "phone" && <Button size="lg" text="Open Discord again" onPress={askDiscord} />}
            <Button size="lg" variant="secondary" text="Back" onPress={close} />
        </RN.View>
    </RN.View>;
}

function LoginButtons() {
    const { Button } = ui();
    const [mode, setMode] = React.useState(null as Mode | null);
    const [hasDiscord, setHasDiscord] = React.useState(false);
    React.useEffect(() => {
        callNative<boolean>("canAskDiscord").then(setHasDiscord, e => logger.error("QR login: native check failed", e));
    }, []);
    const close = () => setMode(null);
    const start = (next: Mode) => () => { RN.Keyboard.dismiss(); setMode(next); };
    return <RN.View style={{ gap: 12 }}>
        <Button size="lg" variant="secondary" text="QR Code" icon={assetId("QrCodeIcon")} onPress={start("scan")} />
        {hasDiscord && <Button size="lg" variant="secondary" text="Use Discord on this phone" icon={assetId("MobilePhoneIcon")} onPress={start("phone")} />}
        {mode && <RN.Modal visible animationType="slide" onRequestClose={close}><LoginPage mode={mode} close={close} /></RN.Modal>}
    </RN.View>;
}

export function addLoginButtons() {
    // The "or" line is also used when joining a server, so only touch the logged-out one.
    onDraw("OrSeparator", separator => findByStoreName("AuthenticationStore")?.isAuthenticated?.() ? separator : <RN.View style={{ alignSelf: "stretch" }}>
        {separator}
        <RN.View style={{ marginHorizontal: -16, marginBottom: 8 }}><LoginButtons /></RN.View>
    </RN.View>);
    after("useAuthWebsocket", findByPath("modules/remote_auth/useAuthWebsocket.tsx"), (_, { state }: any) => {
        setLink(state?.step === WAITING_FOR_SCAN && state.fingerprint ? `https://discord.com/ra/${state.fingerprint}` : undefined);
    });
}
