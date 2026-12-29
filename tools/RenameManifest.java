import java.nio.file.*;
import pxb.android.axml.*;

/** Usage: RenameManifest in.xml out.xml package label */
public class RenameManifest {
    static final String NS = "http://schemas.android.com/apk/res/android", OLD = "com.discord";
    static final int LABEL = 0x01010001, DEBUGGABLE = 0x0101000f, CLEARTEXT = 0x010104ec;
    static String pkg, label;

    static class Node extends NodeVisitor {
        final String tag;
        Node(NodeVisitor nv, String tag) { super(nv); this.tag = tag; }

        @Override public void attr(String ns, String name, int id, int type, Object value) {
            if (tag.equals("application") && (id == DEBUGGABLE || id == CLEARTEXT)) return;
            if (tag.equals("manifest") && name.equals("package")) value = pkg;
            else if (id == LABEL && (tag.equals("application") || tag.equals("activity") || tag.equals("activity-alias"))) {
                type = TYPE_STRING; value = label;
            } else if (value instanceof String s) {
                if (name.equals("authorities")) value = s.replace(OLD, pkg);
                else if (name.equals("taskAffinity") && s.startsWith(OLD)) value = pkg + s.substring(OLD.length());
                else if (name.equals("name") && tag.endsWith("permission") && s.startsWith(OLD + ".")) value = pkg + s.substring(OLD.length());
            }
            super.attr(ns, name, id, type, value);
        }

        @Override public NodeVisitor child(String ns, String name) {
            if (tag.equals("manifest") && name.equals("application")) {
                NodeVisitor nv = super.child(ns, name);
                // Debuggable lets run-as reach the app's files while developing.
                nv.attr(NS, "debuggable", DEBUGGABLE, TYPE_INT_BOOLEAN, 1);
                nv.attr(NS, "usesCleartextTraffic", CLEARTEXT, TYPE_INT_BOOLEAN, 1);
                return new Node(nv, name);
            }
            return new Node(super.child(ns, name), name);
        }
    }

    public static void main(String[] a) throws Exception {
        pkg = a[2]; label = a[3];
        AxmlWriter w = new AxmlWriter();
        new AxmlReader(Files.readAllBytes(Path.of(a[0]))).accept(new AxmlVisitor(w) {
            @Override public NodeVisitor child(String ns, String name) { return new Node(super.child(ns, name), name); }
        });
        Files.write(Path.of(a[1]), w.toByteArray());
    }
}
