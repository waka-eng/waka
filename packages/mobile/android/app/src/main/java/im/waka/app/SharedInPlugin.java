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
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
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
 * ({@code belongTo}), and that nobody is ({@code nobody}): what was shared while
 * somebody was signed in then goes, and is not offered to the next one.
 */
@CapacitorPlugin(name = "SharedIn")
public class SharedInPlugin extends Plugin {
    static final int MOST_PICTURES = 6;
    static final long LARGEST_PICTURE = 25L * 1024 * 1024;
    static final int MOST_WAITING = 20;
    /** Words shared with nobody signed in, as on the website; and what waits for somebody's first questions to end. */
    static final long NOBODYS_WAIT = 10L * 60 * 1000, LONGEST_WAIT = 60L * 60 * 1000;
    /** All that may wait together: another app can send again and again. */
    static final long MOST_BYTES = 300L * 1024 * 1024;
    /** One share's pictures may take this long to be handed over. */
    static final long LONGEST_COPY = 60L * 1000;
    /** Shorter and smaller in the test. */
    long mostBytes = MOST_BYTES, longestCopy = LONGEST_COPY;
    private static final String WORDS = "share.json";
    /** One at a time and in order: the page's question waits for a copy under way. */
    private final ExecutorService inOrder = Executors.newSingleThreadExecutor();
    /**
     * What touches the other app, which may never answer. A sign-out does not wait for
     * it: it stops what is coming ({@code Arrival}), and only then takes its turn.
     */
    private final ExecutorService readers = Executors.newCachedThreadPool(work -> { Thread one = new Thread(work, "waka-shared"); one.setDaemon(true); return one; });
    /** Its lock also keeps a stop and its turn in the queue together. */
    private final Set<Arrival> arriving = new HashSet<>();
    private String said;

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
        final Arrival arrival = new Arrival();
        synchronized (arriving) { arriving.add(arrival); inOrder.execute(() -> {
            try { keep(arrival, saidTitle, saidText, type, sent); } catch (IOException | JSONException | RuntimeException error) { return; }
            finally { synchronized (arriving) { arriving.remove(arrival); } }
            if (arrival.dropped()) return;
            getBridge().executeOnMainThread(() -> notifyListeners("came", new JSObject(), true));
        }); }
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

    private void keep(Arrival arrival, String title, String text, String type, List<Uri> sent) throws IOException, JSONException {
        File[] here = shares();
        /* Past what may wait, one line says that something did not come. */
        boolean over = here.length >= MOST_WAITING;
        String account = account();
        String id = over ? "over" : UUID.randomUUID().toString();
        File part = new File(waiting(), id + ".part"), whole = new File(waiting(), id);
        remove(part);
        if (!part.mkdirs()) throw new IOException("No place to keep a share.");
        if (!over && !account.isEmpty() && !sent.isEmpty()) read(arrival, sent, type, part);
        if (arrival.dropped()) { remove(part); return; }
        String missed = over || (account.isEmpty() && !sent.isEmpty()) ? "1" : arrival.missed;
        JSONArray pictures = new JSONArray();
        for (JSONObject one : arrival.pictures) pictures.put(one);
        if (title.isEmpty() && text.isEmpty() && pictures.length() == 0 && arrival.left.isEmpty() && missed.isEmpty()) missed = "1";
        JSONObject share = new JSONObject().put("at", System.currentTimeMillis()).put("account", account).put("title", over ? "" : title).put("text", over ? "" : text)
            .put("left", arrival.left).put("missed", missed).put("pictures", pictures);
        try (OutputStream out = new FileOutputStream(new File(part, WORDS))) { out.write(share.toString().getBytes(StandardCharsets.UTF_8)); }
        remove(whole);
        if (!part.renameTo(whole)) { remove(part); throw new IOException("A share could not be kept."); }
    }
    /** The pictures, on a thread that may be left behind. Past the time the rest is said not to have come. */
    private void read(Arrival arrival, List<Uri> sent, String type, File part) {
        long room = mostBytes - size(waiting());
        Future<?> reading = arrival.start(readers, () -> pictures(arrival, sent, type, part, room));
        if (reading == null) return;
        try { reading.get(longestCopy, TimeUnit.MILLISECONDS); }
        catch (TimeoutException slow) { arrival.stop(false); }
        catch (CancellationException stopped) { /* whoever stopped it is next in the queue */ }
        catch (ExecutionException error) { arrival.miss("1"); }
        catch (InterruptedException closing) { arrival.stop(false); }
    }
    private void pictures(Arrival arrival, List<Uri> sent, String type, File part, long room) {
        long took = 0;
        int came = 0;
        for (int at = 0; at < sent.size() && !arrival.gone(); at++) {
            if (came == MOST_PICTURES) { arrival.leave("many"); return; }
            Uri from = sent.get(at);
            String kind = pictureType(from, type);
            if (kind == null) continue;
            File to = new File(part, String.valueOf(at));
            try {
                long size = copy(arrival, from, to, room - took);
                if (size < 0) { arrival.leave("large"); continue; }
                took += size;
                arrival.took(new JSONObject().put("file", to.getName()).put("name", name(from)).put("type", kind));
                came++;
            } catch (NoRoom full) {
                /* The newest is refused, whole. What waited before it stays. */
                if (arrival.refuse()) for (int one = 0; one <= at; one++) new File(part, String.valueOf(one)).delete();
                return;
            } catch (IOException | JSONException | RuntimeException error) {
                to.delete();
                arrival.miss(part.getUsableSpace() < LARGEST_PICTURE ? "full" : "1");
            }
        }
    }
    private static final class NoRoom extends IOException { }

    /**
     * ONE SHARE COMING IN. Only the thread that reads the other app waits for it, and
     * that thread can be left where it hangs: once stopped, nothing it reads is written.
     */
    private static final class Arrival {
        final List<JSONObject> pictures = new ArrayList<>();
        String left = "", missed = "";
        private boolean gone, dropped;
        private InputStream open;
        private Future<?> reading;

        synchronized Future<?> start(ExecutorService readers, Runnable work) { return gone ? null : (reading = readers.submit(work)); }
        /** {@code whole}: it was somebody's who is not here any more, so nothing of it is kept. */
        void stop(boolean whole) {
            InputStream was; Future<?> work;
            synchronized (this) {
                dropped |= whole;
                if (!gone && !whole) missed = "1";
                gone = true; was = open; work = reading; open = null;
            }
            if (was != null) try { was.close(); } catch (IOException | RuntimeException closed) { /* closed all the same */ }
            if (work != null) work.cancel(true);
        }
        synchronized boolean gone() { return gone; }
        synchronized boolean dropped() { return dropped; }
        synchronized void took(JSONObject picture) { if (!gone) pictures.add(picture); }
        synchronized void leave(String why) { if (!gone) left = why; }
        synchronized void miss(String why) { if (!gone) missed = why; }
        synchronized boolean refuse() { if (gone) return false; pictures.clear(); left = ""; missed = "1"; return true; }
        /** The stream to close if it is stopped, and the file, made only while it is not. */
        synchronized OutputStream begin(InputStream in, File to) throws IOException {
            if (gone) throw new IOException("Stopped.");
            open = in;
            return new FileOutputStream(to);
        }
        synchronized void write(OutputStream out, byte[] some, int read) throws IOException {
            if (gone) throw new IOException("Stopped.");
            out.write(some, 0, read);
        }
    }
    /** What was shared while somebody was here, and is still coming, is dropped. True when there was any. */
    private boolean stopArriving() {
        boolean any = !arriving.isEmpty();
        for (Arrival one : arriving) one.stop(true);
        return any;
    }
    /** Who the page said is here; before it has said anything, who it said last time. */
    private String said() { return said == null ? account() : said; }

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
    /** Its size, or -1: over the size one picture may have. It is counted as it comes, never as it is said to be. */
    private long copy(Arrival arrival, Uri from, File to, long room) throws IOException {
        long size = 0;
        try (InputStream in = getContext().getContentResolver().openInputStream(from)) {
            if (in == null) throw new IOException("Nothing to read.");
            try (OutputStream out = arrival.begin(in, to)) {
                byte[] some = new byte[64 * 1024];
                for (int read = in.read(some); read != -1; read = in.read(some)) {
                    size += read;
                    if (size > LARGEST_PICTURE) break;
                    if (size > room) throw new NoRoom();
                    arrival.write(out, some, read);
                }
            }
        }
        if (size == 0) throw new IOException("Nothing in it.");
        if (size > LARGEST_PICTURE) { to.delete(); return -1; }
        return size;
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
    @PluginMethod public void forget(PluginCall call) {
        synchronized (arriving) {
            stopArriving();
            said = "";
            inOrder.execute(() -> { remove(root()); call.resolve(); });
        }
    }
    /** Who is signed in. What waits for somebody else goes; words of nobody's yet are theirs, as on the website. */
    @PluginMethod public void belongTo(PluginCall call) {
        String account = call.getString("account");
        if (account == null || !account.matches("[A-Za-z0-9-]{1,64}")) { call.reject("Invalid account."); return; }
        synchronized (arriving) {
            String before = said();
            if (!before.isEmpty() && !before.equals(account)) stopArriving();
            said = account;
            inOrder.execute(() -> {
                for (File share : shares()) {
                    try { String whose = read(share).getString("account"); if (!whose.isEmpty() && !whose.equals(account)) remove(share); } catch (IOException | JSONException unreadable) { remove(share); }
                }
                root().mkdirs();
                try (OutputStream out = new FileOutputStream(owner())) { out.write(account.getBytes(StandardCharsets.UTF_8)); } catch (IOException unwritten) { owner().delete(); call.reject("A share cannot be kept here."); return; }
                call.resolve();
            });
        }
    }
    /**
     * Nobody is signed in. What was shared while somebody was goes, pictures and words:
     * the next one here may be somebody else. Only what was nobody's waits on.
     * {@code removed} says that something went, so that the page can ask for it again.
     */
    @PluginMethod public void nobody(PluginCall call) {
        synchronized (arriving) {
            boolean stopped = !said().isEmpty() && stopArriving();
            said = "";
            inOrder.execute(() -> {
                boolean removed = stopped;
                owner().delete();
                for (File share : shares()) {
                    try { if (read(share).getString("account").isEmpty()) continue; removed = true; } catch (IOException | JSONException unreadable) { /* whose it is cannot be told */ }
                    remove(share);
                }
                call.resolve(new JSObject().put("removed", removed));
            });
        }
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
    private static long size(File file) {
        File[] inside = file.listFiles();
        if (inside == null) return file.length();
        long all = 0;
        for (File one : inside) all += size(one);
        return all;
    }
    private static void remove(File file) {
        File[] inside = file.listFiles();
        if (inside != null) for (File one : inside) remove(one);
        file.delete();
    }
}
