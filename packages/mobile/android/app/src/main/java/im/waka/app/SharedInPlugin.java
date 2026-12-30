package im.waka.app;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * WHAT ANOTHER APP SHARED TO WAKA, UNTIL THE PAGE TAKES IT. It is copied into the
 * app's own folder at once, because the other app's leave to read it ends. It is
 * asked about on the same page as a share to the website ({@code /share}) and
 * nothing of it leaves the phone before Save ({@code lib/shared-in.ts}).
 *
 * ANY APP CAN SEND THIS, with anything in it. So only pictures are copied, bounded
 * as the website's are (public/share-worker.js), and never from a file address or
 * from WAKA's own provider: that would be WAKA handing over its own private files.
 *
 * WITH NOBODY SIGNED IN NO PICTURE IS COPIED, not for a moment: the page says to sign
 * in and share it once more, as the website does. The page writes down who is here
 * ({@code belongTo}), and that nobody is ({@code nobody}).
 */
@CapacitorPlugin(name = "SharedIn")
public class SharedInPlugin extends Plugin {
    static final int MOST_PICTURES = 6;
    static final long LARGEST_PICTURE = 25L * 1024 * 1024;
    static final int MOST_WAITING = 20;
    /** Words shared with nobody signed in, as on the website; and what waits for somebody's first questions to end. */
    static final long NOBODYS_WAIT = 10L * 60 * 1000, LONGEST_WAIT = 60L * 60 * 1000;
    private static final String WORDS = "share.json";
    /** One at a time and in order: the page's question waits for a copy under way. */
    private final ExecutorService inOrder = Executors.newSingleThreadExecutor();

    static boolean isShare(Intent intent) {
        return intent != null && (Intent.ACTION_SEND.equals(intent.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction()));
    }
    private File root() { return new File(getContext().getNoBackupFilesDir(), "waka-shared"); }
    private File waiting() { return new File(root(), "waiting"); }
    private File owner() { return new File(root(), "owner"); }
    /** Whose the shares are now, or nothing: nobody is signed in. */
    private String account() { try { return new String(bytes(owner()), StandardCharsets.UTF_8); } catch (IOException nobody) { return ""; } }

    /** What an earlier opening left behind goes, taken or not. */
    @Override public void load() {
        inOrder.execute(() -> {
            File[] all = waiting().listFiles();
            if (all != null) for (File one : all) if (one.getName().endsWith(".part") || old(one)) remove(one);
        });
    }
    private static boolean old(File share) {
        try { JSONObject said = read(share); return System.currentTimeMillis() - said.getLong("at") > (said.getString("account").isEmpty() ? NOBODYS_WAIT : LONGEST_WAIT); }
        catch (IOException | JSONException unreadable) { return true; }
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (!isShare(intent)) return;
        String title = "", text = "", type = intent.getType();
        List<Uri> streams = new ArrayList<>();
        try {
            title = words(intent, Intent.EXTRA_SUBJECT, 2000);
            if (title.isEmpty()) title = words(intent, Intent.EXTRA_TITLE, 2000);
            text = words(intent, Intent.EXTRA_TEXT, 20000);
            streams = streams(intent);
        } catch (RuntimeException broken) { /* what was read stays; the rest is said not to have come */ }
        intent.setAction(Intent.ACTION_MAIN);
        final String saidTitle = title, saidText = text;
        final List<Uri> sent = streams;
        inOrder.execute(() -> {
            try { keep(saidTitle, saidText, type, sent); } catch (IOException | JSONException | RuntimeException error) { return; }
            getBridge().executeOnMainThread(() -> notifyListeners("came", new JSObject(), true));
        });
    }
    private static String words(Intent intent, String name, int most) {
        CharSequence said = intent.getCharSequenceExtra(name);
        return said == null ? "" : said.length() > most ? said.subSequence(0, most).toString() : said.toString();
    }
    @SuppressWarnings("deprecation")
    private static List<Uri> streams(Intent intent) {
        List<Uri> found = new ArrayList<>();
        if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            ArrayList<Uri> several = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (several != null) for (Uri one : several) if (one != null) found.add(one);
        } else {
            Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one != null) found.add(one);
        }
        ClipData clip = intent.getClipData();
        if (found.isEmpty() && clip != null) for (int at = 0; at < clip.getItemCount(); at++) if (clip.getItemAt(at).getUri() != null) found.add(clip.getItemAt(at).getUri());
        return found;
    }

    private void keep(String title, String text, String type, List<Uri> sent) throws IOException, JSONException {
        File[] here = shares();
        /* Past what may wait, one line says that something did not come. */
        boolean over = here.length >= MOST_WAITING;
        String account = account();
        String id = over ? "over" : UUID.randomUUID().toString();
        File part = new File(waiting(), id + ".part"), whole = new File(waiting(), id);
        remove(part);
        if (!part.mkdirs()) throw new IOException("No place to keep a share.");
        JSONArray pictures = new JSONArray();
        String left = "", missed = over || (account.isEmpty() && !sent.isEmpty()) ? "1" : "";
        if (!over && !account.isEmpty()) for (int at = 0; at < sent.size(); at++) {
            if (pictures.length() == MOST_PICTURES) { if (left.isEmpty()) left = "many"; break; }
            Uri from = sent.get(at);
            String kind = pictureType(from, type);
            if (kind == null) continue;
            File to = new File(part, String.valueOf(at));
            try {
                if (!copy(from, to)) { left = "large"; continue; }
                pictures.put(new JSONObject().put("file", to.getName()).put("name", name(from)).put("type", kind));
            } catch (IOException | RuntimeException error) {
                to.delete();
                missed = part.getUsableSpace() < LARGEST_PICTURE ? "full" : "1";
            }
        }
        if (title.isEmpty() && text.isEmpty() && pictures.length() == 0 && left.isEmpty() && missed.isEmpty()) missed = "1";
        JSONObject share = new JSONObject().put("at", System.currentTimeMillis()).put("account", account).put("title", over ? "" : title).put("text", over ? "" : text)
            .put("left", left).put("missed", missed).put("pictures", pictures);
        try (OutputStream out = new FileOutputStream(new File(part, WORDS))) { out.write(share.toString().getBytes(StandardCharsets.UTF_8)); }
        remove(whole);
        if (!part.renameTo(whole)) { remove(part); throw new IOException("A share could not be kept."); }
    }
    /** What kind of picture, or null: not one, or nothing another app may hand over. */
    private String pictureType(Uri from, String said) {
        if (!ContentResolver.SCHEME_CONTENT.equals(from.getScheme()) || from.getAuthority() == null) return null;
        /* "10@name" is the same provider as "name", asked for as another user. */
        String authority = from.getAuthority().substring(from.getAuthority().lastIndexOf('@') + 1);
        ProviderInfo provider = getContext().getPackageManager().resolveContentProvider(authority, 0);
        if (provider != null && getContext().getPackageName().equals(provider.packageName)) return null;
        String kind = null;
        try { kind = getContext().getContentResolver().getType(from); } catch (RuntimeException unsaid) { /* as the sender said */ }
        if (kind == null) kind = said;
        return kind != null && kind.startsWith("image/") ? kind : null;
    }
    private String name(Uri from) {
        try (Cursor row = getContext().getContentResolver().query(from, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (row != null && row.moveToFirst() && row.getString(0) != null) { String name = row.getString(0); return name.length() > 255 ? name.substring(0, 255) : name; }
        } catch (RuntimeException unnamed) { /* it is kept without its name */ }
        return "";
    }
    /** False: over the size one picture may have. It is counted as it comes, never as it is said to be. */
    private boolean copy(Uri from, File to) throws IOException {
        long size = 0;
        try (InputStream in = getContext().getContentResolver().openInputStream(from); OutputStream out = new FileOutputStream(to)) {
            if (in == null) throw new IOException("Nothing to read.");
            byte[] some = new byte[64 * 1024];
            for (int read = in.read(some); read != -1; read = in.read(some)) {
                size += read;
                if (size > LARGEST_PICTURE) break;
                out.write(some, 0, read);
            }
        }
        if (size == 0) throw new IOException("Nothing in it.");
        if (size > LARGEST_PICTURE) { to.delete(); return false; }
        return true;
    }

    /** What waits, the first first. It stays until the page says {@code done}. */
    @PluginMethod public void take(PluginCall call) {
        inOrder.execute(() -> {
            JSArray waits = new JSArray();
            for (File share : shares()) {
                if (old(share)) { remove(share); continue; }
                try {
                    JSONObject said = read(share);
                    JSONArray pictures = said.getJSONArray("pictures");
                    for (int at = 0; at < pictures.length(); at++) {
                        JSONObject one = pictures.getJSONObject(at);
                        one.put("path", new File(share, one.getString("file")).getAbsolutePath()).remove("file");
                    }
                    waits.put(said.put("id", share.getName()));
                } catch (IOException | JSONException unreadable) { remove(share); }
            }
            call.resolve(new JSObject().put("shares", waits));
        });
    }
    @PluginMethod public void done(PluginCall call) {
        String id = call.getString("id");
        if (id == null || !id.matches("[A-Za-z0-9-]{1,64}")) { call.reject("Invalid share."); return; }
        inOrder.execute(() -> { remove(new File(waiting(), id)); call.resolve(); });
    }
    /** Signed out: nothing that waits here is anybody's. */
    @PluginMethod public void forget(PluginCall call) { inOrder.execute(() -> { remove(root()); call.resolve(); }); }
    /** Who is signed in. What waits for somebody else goes; words of nobody's yet are theirs, as on the website. */
    @PluginMethod public void belongTo(PluginCall call) {
        String account = call.getString("account");
        if (account == null || !account.matches("[A-Za-z0-9-]{1,64}")) { call.reject("Invalid account."); return; }
        inOrder.execute(() -> {
            for (File share : shares()) {
                try { String whose = read(share).getString("account"); if (!whose.isEmpty() && !whose.equals(account)) remove(share); } catch (IOException | JSONException unreadable) { remove(share); }
            }
            root().mkdirs();
            try (OutputStream out = new FileOutputStream(owner())) { out.write(account.getBytes(StandardCharsets.UTF_8)); } catch (IOException unwritten) { owner().delete(); call.reject("A share cannot be kept here."); return; }
            call.resolve();
        });
    }
    /** The session had ended by itself: a picture that came since then goes, and is said not to have come. */
    @PluginMethod public void nobody(PluginCall call) {
        inOrder.execute(() -> {
            owner().delete();
            for (File share : shares()) {
                try {
                    JSONObject said = read(share);
                    if (said.getJSONArray("pictures").length() > 0) said.put("pictures", new JSONArray()).put("missed", "1");
                    File[] inside = share.listFiles();
                    if (inside != null) for (File one : inside) if (!one.getName().equals(WORDS)) one.delete();
                    try (OutputStream out = new FileOutputStream(new File(share, WORDS))) { out.write(said.put("account", "").toString().getBytes(StandardCharsets.UTF_8)); }
                } catch (IOException | JSONException unreadable) { remove(share); }
            }
            call.resolve();
        });
    }

    private File[] shares() {
        File[] all = waiting().listFiles((folder, name) -> !name.endsWith(".part"));
        if (all == null) return new File[0];
        long[] at = new long[all.length];
        Integer[] order = new Integer[all.length];
        for (int one = 0; one < all.length; one++) { order[one] = one; try { at[one] = read(all[one]).getLong("at"); } catch (IOException | JSONException unreadable) { at[one] = 0; } }
        Arrays.sort(order, (a, b) -> Long.compare(at[a], at[b]));
        File[] sorted = new File[all.length];
        for (int one = 0; one < all.length; one++) sorted[one] = all[order[one]];
        return sorted;
    }
    private static JSONObject read(File share) throws IOException, JSONException {
        return new JSONObject(new String(bytes(new File(share, WORDS)), StandardCharsets.UTF_8));
    }
    private static byte[] bytes(File file) throws IOException {
        byte[] bytes = new byte[(int) file.length()];
        try (InputStream in = new FileInputStream(file)) {
            for (int at = 0, read; at < bytes.length; at += read) { read = in.read(bytes, at, bytes.length - at); if (read < 0) throw new IOException("Cut short."); }
        }
        return bytes;
    }
    private static void remove(File file) {
        File[] inside = file.listFiles();
        if (inside != null) for (File one : inside) remove(one);
        file.delete();
    }
}
