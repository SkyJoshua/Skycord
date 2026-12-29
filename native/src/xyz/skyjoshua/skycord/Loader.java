package xyz.skyjoshua.skycord;

import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.res.Resources;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

import de.robv.android.xposed.IXposedHookLoadPackage;
import de.robv.android.xposed.IXposedHookZygoteInit;
import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import de.robv.android.xposed.XposedHelpers;
import de.robv.android.xposed.callbacks.XC_LoadPackage;

/** Runs core.js before Discord's own JavaScript and answers its native calls. */
public class Loader implements IXposedHookLoadPackage, IXposedHookZygoteInit {
    static final String TAG = "Skycord", DISCORD = "com.discord";
    static final int MAX_FAILED_STARTS = 3;
    static final JSONArray problems = new JSONArray();
    static String modulePath;
    static WeakReference<Activity> activity = new WeakReference<>(null);

    @Override public void initZygote(StartupParam param) { modulePath = param.modulePath; }

    @Override public void handleLoadPackage(XC_LoadPackage.LoadPackageParam lp) {
        Class<?> react = XposedHelpers.findClassIfExists("com.facebook.react.runtime.ReactInstance", lp.classLoader);
        if (react == null) return;
        part("bundle", () -> hookBundle(react));
        part("bridge", () -> hookBridge(lp.classLoader));
        part("activity", Loader::hookActivity);
        part("resources", () -> hookResources(lp.appInfo.packageName));
    }

    // One part failing on a new Android or Discord version must not stop the others.
    static void part(String name, Runnable run) {
        try { run.run(); } catch (Throwable t) {
            Log.e(TAG, "Could not set up " + name, t);
            problems.put(name + ": " + t);
        }
    }

    static void hookBundle(Class<?> react) {
        Method fromFile = XposedHelpers.findMethodExact(react, "loadJSBundleFromFile", String.class, String.class);
        Method fromAssets = XposedHelpers.findMethodExact(react, "loadJSBundleFromAssets", android.content.res.AssetManager.class, String.class);
        XC_MethodHook hook = new XC_MethodHook() {
            @Override protected void beforeHookedMethod(MethodHookParam p) {
                try {
                    Context ctx = app();
                    File script = writeBootScript(ctx, bundleId(ctx, p.args));
                    XposedBridge.invokeOriginalMethod(fromFile, p.thisObject, new Object[]{script.getPath(), "skycord"});
                } catch (Throwable t) {
                    Log.e(TAG, "Could not load core.js, starting plain Discord", t);
                }
            }
        };
        XposedBridge.hookMethod(fromFile, hook);
        XposedBridge.hookMethod(fromAssets, hook);
    }

    // JS calls reach us as FileReaderModule.readAsDataURL({ skycord: "<json>" }).
    static void hookBridge(ClassLoader cl) {
        Class<?> map = XposedHelpers.findClass("com.facebook.react.bridge.ReadableMap", cl);
        Class<?> promise = XposedHelpers.findClass("com.facebook.react.bridge.Promise", cl);
        XposedHelpers.findAndHookMethod("com.facebook.react.modules.blob.FileReaderModule", cl, "readAsDataURL", map, promise, new XC_MethodHook() {
            @Override protected void beforeHookedMethod(MethodHookParam p) {
                if (!(boolean) XposedHelpers.callMethod(p.args[0], "hasKey", "skycord")) return;
                p.setResult(null);
                Object target = p.args[1];
                Calls.Reply reply = (value, error) -> {
                    JSONObject out = new JSONObject();
                    try {
                        if (error != null) out.put("error", error); else out.put("result", value == null ? JSONObject.NULL : value);
                    } catch (org.json.JSONException ignored) { }
                    XposedHelpers.callMethod(target, "resolve", out.toString());
                };
                try {
                    JSONObject call = new JSONObject((String) XposedHelpers.callMethod(p.args[0], "getString", "skycord"));
                    Calls.run(app(), call.getString("method"), call.getJSONArray("args"), reply);
                } catch (Throwable t) {
                    reply.send(null, String.valueOf(t.getMessage()));
                }
            }
        });
    }

    static void hookActivity() {
        XposedHelpers.findAndHookMethod(Activity.class, "onResume", new XC_MethodHook() {
            @Override protected void afterHookedMethod(MethodHookParam p) { activity = new WeakReference<>((Activity) p.thisObject); }
        });
        // Its parameters differ between Android versions, so find the ones we need by type.
        int hooked = XposedBridge.hookAllMethods(Activity.class, "dispatchActivityResult", new XC_MethodHook() {
            @Override protected void beforeHookedMethod(MethodHookParam p) {
                if ((int) p.args[1] != Calls.PICK_FILE) return;
                p.setResult(null);
                android.content.Intent data = null;
                for (Object arg : p.args) if (arg instanceof android.content.Intent) data = (android.content.Intent) arg;
                Calls.picked(app(), (int) p.args[2] == Activity.RESULT_OK ? data : null);
            }
        }).size();
        if (hooked == 0) throw new IllegalStateException("dispatchActivityResult not found");
    }

    // The app was renamed but its resource table still says com.discord.
    static void hookResources(String pkg) {
        if (pkg.equals(DISCORD)) return;
        XposedHelpers.findAndHookMethod(Resources.class, "getIdentifier", String.class, String.class, String.class, new XC_MethodHook() {
            @Override protected void beforeHookedMethod(MethodHookParam p) { if (pkg.equals(p.args[2])) p.args[2] = DISCORD; }
        });
    }

    static Context app() {
        return (Application) XposedHelpers.callStaticMethod(XposedHelpers.findClass("android.app.ActivityThread", null), "currentApplication");
    }

    static File dir(Context ctx) { File d = new File(ctx.getFilesDir(), "skycord"); d.mkdirs(); return d; }

    // Changes whenever Discord's JavaScript changes, so remembered module ids are dropped.
    static String bundleId(Context ctx, Object[] args) throws Exception {
        String id = String.valueOf(ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).getLongVersionCode());
        if (args[0] instanceof String) { File f = new File((String) args[0]); id += ":" + f.length() + ":" + f.lastModified(); }
        return id;
    }

    static File writeBootScript(Context ctx, String bundle) throws Exception {
        boolean dev = (ctx.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        File dir = dir(ctx), starts = new File(ctx.getFilesDir(), "skycord-starts");
        int failed = starts.exists() ? (int) starts.length() : 0;
        boolean safe = failed >= MAX_FAILED_STARTS;
        write(starts, new byte[safe ? 0 : failed + 1]);

        JSONObject files = new JSONObject();
        collect(dir, "", files);
        // After a failed start, look everything up again instead of trusting saved answers.
        if (failed > 0) files.remove("cache/modules.json");
        JSONObject data = new JSONObject().put("bundle", bundle).put("safeMode", safe).put("dev", dev).put("files", files).put("problems", problems)
            .put("discordVersion", ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionName)
            .put("device", Build.MANUFACTURER + " " + Build.MODEL).put("android", Build.VERSION.RELEASE)
            .put("starters", new JSONArray(asset("starters.json")));

        File devCore = new File(ctx.getFilesDir(), "dev-core.js");
        String core = dev && devCore.exists() ? new String(read(new FileInputStream(devCore)), StandardCharsets.UTF_8) : asset("core.js");
        File script = new File(ctx.getCacheDir(), "skycord-boot.js");
        write(script, ("globalThis.__skycordData=JSON.parse(" + JSONObject.quote(data.toString()) + ");\n" + core).getBytes(StandardCharsets.UTF_8));
        return script;
    }

    static void startSucceeded(Context ctx) { new File(ctx.getFilesDir(), "skycord-starts").delete(); }

    static void collect(File dir, String prefix, JSONObject out) throws Exception {
        File[] list = dir.listFiles();
        if (list != null) for (File f : list) {
            if (f.isDirectory()) collect(f, prefix + f.getName() + "/", out);
            else if (!f.getName().endsWith(".tmp")) out.put(prefix + f.getName(), new String(read(new FileInputStream(f)), StandardCharsets.UTF_8));
        }
    }

    static String asset(String name) throws IOException {
        try (ZipFile zip = new ZipFile(modulePath)) {
            ZipEntry e = zip.getEntry("assets/" + name);
            if (e == null) throw new IOException("Missing " + name);
            return new String(read(zip.getInputStream(e)), StandardCharsets.UTF_8);
        }
    }

    static byte[] read(InputStream in) throws IOException {
        try (InputStream s = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[65536];
            for (int n; (n = s.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    // Through a temporary file, so a crash can't leave half a file behind.
    static void write(File f, byte[] data) throws IOException {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(data); }
        if (!tmp.renameTo(f)) throw new IOException("Could not write " + f.getName());
    }
}
