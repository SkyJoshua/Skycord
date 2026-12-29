package xyz.skyjoshua.skycord;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** The native functions core.js can call. */
class Calls {
    interface Reply { void send(Object value, String error); }

    static final int PICK_FILE = 0x5C0D, MAX_SIZE = 8 << 20;
    static final String LOGIN_LINK = "https://discord.com/ra/";
    static Reply picking;

    static synchronized void run(Context ctx, String method, JSONArray args, Reply reply) throws Exception {
        switch (method) {
            case "write": Loader.write(parented(ctx, args.getString(0)), args.getString(1).getBytes(StandardCharsets.UTF_8)); break;
            case "remove": remove(resolve(ctx, args.getString(0))); break;
            case "started": Loader.startSucceeded(ctx); break;
            case "restart": restart(ctx); break;
            case "asset": reply.send(Loader.asset(args.getString(0)), null); return;
            case "pickFile": pick(reply); return;
            case "canAskDiscord": reply.send(login(LOGIN_LINK + "x").resolveActivity(ctx.getPackageManager()) != null, null); return;
            case "askDiscord": {
                String url = args.getString(0);
                if (!url.startsWith(LOGIN_LINK)) throw new IllegalArgumentException("Not a login link");
                ctx.startActivity(login(url));
                break;
            }
            default: throw new IllegalArgumentException("Unknown call " + method);
        }
        reply.send(null, null);
    }

    static Intent login(String url) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(Loader.DISCORD)
            .addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    static File resolve(Context ctx, String path) throws IOException {
        File dir = Loader.dir(ctx).getCanonicalFile(), f = new File(dir, path).getCanonicalFile();
        if (!f.getPath().startsWith(dir.getPath() + "/")) throw new IOException("Path is outside Skycord's folder");
        return f;
    }

    static File parented(Context ctx, String path) throws IOException {
        File f = resolve(ctx, path);
        f.getParentFile().mkdirs();
        return f;
    }

    static void remove(File f) {
        File[] list = f.listFiles();
        if (list != null) for (File c : list) remove(c);
        f.delete();
    }

    static void restart(Context ctx) {
        Loader.startSucceeded(ctx);
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        ctx.startActivity(Intent.makeRestartActivityTask(launch.getComponent()));
        Runtime.getRuntime().exit(0);
    }

    static void pick(Reply reply) {
        Activity a = Loader.activity.get();
        if (a == null) throw new IllegalStateException("No open screen");
        if (picking != null) picking.send(null, null);
        picking = reply;
        a.runOnUiThread(() -> {
            try {
                a.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_FILE);
            } catch (Throwable t) {
                picking = null;
                reply.send(null, "No file picker on this phone");
            }
        });
    }

    /** Sends { name, files: { path: text } }, or null when cancelled. */
    static void picked(Context ctx, Intent data) {
        Reply reply = picking;
        picking = null;
        if (reply == null) return;
        if (data == null || data.getData() == null) { reply.send(null, null); return; }
        new Thread(() -> {
            try {
                Uri uri = data.getData();
                String name = "plugin.js";
                try (Cursor c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
                }
                byte[] bytes = readLimited(ctx.getContentResolver().openInputStream(uri), MAX_SIZE);
                JSONObject files = new JSONObject();
                if (bytes.length > 3 && bytes[0] == 'P' && bytes[1] == 'K') unzip(bytes, files);
                else files.put(name, new String(bytes, StandardCharsets.UTF_8));
                reply.send(new JSONObject().put("name", name).put("files", files), null);
            } catch (Throwable t) {
                reply.send(null, String.valueOf(t.getMessage()));
            }
        }).start();
    }

    static void unzip(byte[] bytes, JSONObject out) throws Exception {
        int left = MAX_SIZE;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                if (e.isDirectory() || !e.getName().matches("(?i).*\\.(js|json)")) continue;
                byte[] text = readLimited(zip, left);
                left -= text.length;
                out.put(e.getName(), new String(text, StandardCharsets.UTF_8));
            }
        }
    }

    static byte[] readLimited(InputStream in, int max) throws IOException {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        for (int n; (n = in.read(buf)) > 0; ) {
            if (out.size() + n > max) throw new IOException("That file is too big for a plugin");
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }
}
