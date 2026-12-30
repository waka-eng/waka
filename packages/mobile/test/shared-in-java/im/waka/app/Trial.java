package im.waka.app;
import android.content.*; import android.net.Uri; import com.getcapacitor.*; import java.io.File; import java.nio.file.*; import java.util.*; import java.util.stream.*; import org.json.*;
/** `SharedInPlugin` itself, with stand-ins for the phone around it. Its folder and its files are real. */
public class Trial {
  static SharedInPlugin phone = new SharedInPlugin(); static Path folder;
  interface Ask { void to(PluginCall call); }
  static JSObject ask(Ask what, String... in) throws Exception { PluginCall call = new PluginCall(in.length == 0 ? Map.of() : Map.of(in[0], in[1])); what.to(call); return call.out.get(); }
  static JSONArray take() throws Exception { return ask(phone::take).getJSONArray("shares"); }
  static JSONObject only() throws Exception { JSONArray waits = take(); is(waits.length(), 1); return waits.getJSONObject(0); }
  static void done(JSONObject share) throws Exception { ask(phone::done, "id", share.getString("id")); }
  static JSONObject one(Intent intent) throws Exception { phone.hand(intent); JSONObject share = only(); done(share); is(take().length(), 0); return share; }
  static void is(Object is, Object was) { if (!Objects.equals(is, was)) throw new AssertionError(is + " is not " + was); }
  static List<Path> disk() throws Exception { /* after what is under way */ ask(phone::done, "id", "none"); try (Stream<Path> all = Files.walk(folder)) { return all.filter(Files::isRegularFile).collect(Collectors.toList()); } }
  static Intent send(String type, String text, String... from) {
    Intent intent = new Intent(from.length > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND).setType(type); if (text != null) intent.putExtra(Intent.EXTRA_TEXT, text);
    if (from.length == 1) intent.putExtra(Intent.EXTRA_STREAM, Uri.parse(from[0])); if (from.length > 1) intent.putExtra(Intent.EXTRA_STREAM, new ArrayList<>(Arrays.stream(from).map(Uri::parse).collect(Collectors.toList()))); return intent; }
  static void has(String uri, int size, String type) { ContentResolver.data.put(uri, new byte[size]); ContentResolver.types.put(uri, type); }
  /** A sender that never finishes: what to do about it is answered at once, not after the time a copy may take. */
  static JSObject whileStuck(Ask what, String... in) throws Exception { int before = ContentResolver.stuck.get(), closed = ContentResolver.closed.get();
    phone.hand(send("image/*", "her words", "content://photos/1", "content://slow/1")); for (int n = 0; ContentResolver.stuck.get() == before; n++) { if (n > 500) throw new AssertionError("never read"); Thread.sleep(10); }
    long at = System.nanoTime(); JSObject said = ask(what, in); if (System.nanoTime() - at > 2_000_000_000L) throw new AssertionError("it waited"); is(ContentResolver.closed.get() > closed, true); return said; }
  static void age(long minutes) throws Exception { for (Path file : disk()) if (file.endsWith("share.json")) { JSONObject said = new JSONObject(Files.readString(file)); Files.writeString(file, said.put("at", said.getLong("at") - minutes * 60_000).toString()); } }

  public static void main(String[] args) throws Exception {
    folder = Files.createTempDirectory("waka-shared"); Plugin.context = new Context(folder.toFile());
    for (int n = 0; n < 8; n++) has("content://photos/" + n, 10 + n, "image/jpeg");
    has("content://photos/big", 26 * 1024 * 1024, "image/png"); has("content://im.waka.app.fileprovider/x", 9, "image/png"); has("content://10@im.waka.app.fileprovider/x", 9, "image/png"); has("content://docs/t", 9, "text/plain");

    /* NOBODY SIGNED IN: the picture is not so much as opened, and nothing is on the phone afterwards. */
    JSONArray all; phone.hand(send("image/*", "at the river", "content://photos/1")); JSONObject share = only();
    is(share.getJSONArray("pictures").length(), 0); is(share.getString("missed"), "1"); is(share.getString("text"), "at the river"); is(ContentResolver.opened, 0);
    is(disk().size(), 1); is(disk().get(0).endsWith("share.json"), true); done(share); is(disk().size(), 0);
    is(one(send("image/*", null, "content://photos/1", "content://photos/2")).getString("missed"), "1"); is(ContentResolver.opened, 0); is(disk().size(), 0);
    is(one(send("text/plain", "a line")).getString("missed"), "");
    phone.hand(send("text/plain", "ten minutes")); age(11); is(take().length(), 0); is(disk().size(), 0);

    /* THE SESSION HAD ENDED and only the page finds out: pictures and words go then, and only what was nobody's waits on. */
    is(ask(phone::nobody).getBoolean("removed"), false);
    ask(phone::belongTo, "account", "account-1"); phone.hand(send("image/*", null, "content://photos/1")); phone.hand(send("text/plain", "her words")); is(take().length(), 2);
    is(ask(phone::nobody).getBoolean("removed"), true); is(disk().size(), 0);
    phone.hand(send("text/plain", "nobody's words")); is(ask(phone::nobody).getBoolean("removed"), false); ask(phone::belongTo, "account", "account-2"); is(only().getString("text"), "nobody's words"); done(only()); ask(phone::forget); is(disk().size(), 0);
    /* The app was closed in between: the first thing asked of a new one. */
    ask(phone::belongTo, "account", "account-1"); phone.hand(send("text/plain", "her words")); is(take().length(), 1); phone = new SharedInPlugin(); phone.load(); is(ask(phone::nobody).getBoolean("removed"), true); is(disk().size(), 0);

    /* A SENDER THAT NEVER FINISHES holds up no sign-out, no ended session and no other account. */
    ContentResolver.never.add("content://slow/1"); ContentResolver.types.put("content://slow/1", "image/jpeg"); int told = phone.came;
    ask(phone::belongTo, "account", "account-1"); whileStuck(phone::forget); is(disk().size(), 0);
    ask(phone::belongTo, "account", "account-1"); is(whileStuck(phone::nobody).getBoolean("removed"), true); is(disk().size(), 0);
    ask(phone::belongTo, "account", "account-1"); whileStuck(phone::belongTo, "account", "account-2"); is(take().length(), 0); is(disk().size(), 1); is(phone.came, told);
    /* With the same person still here it is given up after its time; what came is kept, and the rest is said not to have come. */
    phone.longestCopy = 200; phone.hand(send("image/*", "at the river", "content://photos/1", "content://slow/1")); share = only(); is(share.getJSONArray("pictures").length(), 1); is(share.getString("missed"), "1"); is(share.getString("text"), "at the river"); is(Files.exists(Paths.get(share.getJSONArray("pictures").getJSONObject(0).getString("path"))), true); done(share);
    phone.longestCopy = SharedInPlugin.LONGEST_COPY; ask(phone::forget); is(disk().size(), 0);

    /* SIGNED IN. */
    phone.hand(send("text/plain", "from before")); ask(phone::belongTo, "account", "account-1"); is(only().getString("text"), "from before"); done(only());
    phone.hand(send("image/*", null, "content://photos/1")); share = only(); JSONObject picture = share.getJSONArray("pictures").getJSONObject(0);
    is(Files.size(Paths.get(picture.getString("path"))), 11L); is(picture.getString("type"), "image/jpeg"); is(picture.has("file"), false); done(share); is(disk().size(), 1);
    phone.hand(send("image/*", null, "content://photos/1")); age(30); is(take().length(), 1); age(31); new File(folder.toFile(), "waka-shared/waiting/half.part").mkdirs(); phone.load(); is(take().length(), 0); is(disk().size(), 1);
    phone.hand(send("image/*", null, "content://photos/1")); ask(phone::belongTo, "account", "account-2"); is(take().length(), 0);
    share = one(send("image/*", null, IntStream.range(0, 8).mapToObj(n -> "content://photos/" + n).toArray(String[]::new))); is(share.getJSONArray("pictures").length(), 6); is(share.getString("left"), "many");
    /* ALL THAT WAITS HAS A LIMIT: the newest is refused, whole, and what waited stays. */
    phone.mostBytes = 2000; has("content://photos/half", 900, "image/jpeg"); has("content://photos/most", 1500, "image/jpeg"); phone.hand(send("image/*", "first", "content://photos/half")); Thread.sleep(3); phone.hand(send("image/*", "second", "content://photos/1", "content://photos/most", "content://photos/2"));
    all = take(); is(all.length(), 2); is(all.getJSONObject(0).getJSONArray("pictures").length(), 1); is(all.getJSONObject(0).getString("missed"), ""); is(all.getJSONObject(1).getJSONArray("pictures").length(), 0); is(all.getJSONObject(1).getString("missed"), "1"); is(all.getJSONObject(1).getString("text"), "second"); is(disk().size(), 4);
    done(all.getJSONObject(0)); done(all.getJSONObject(1)); phone.mostBytes = SharedInPlugin.MOST_BYTES;
    share = one(send("image/*", null, "content://photos/big")); is(share.getString("left"), "large"); is(share.getJSONArray("pictures").length(), 0); is(share.getString("missed"), "");
    for (String bad : new String[] { "content://im.waka.app.fileprovider/x", "content://10@im.waka.app.fileprovider/x", "file:///data/data/im.waka.app/x.png", "content://docs/t", "content://photos/gone" }) { share = one(send("image/*", null, bad)); is(share.getJSONArray("pictures").length(), 0); is(share.getString("missed"), "1"); }
    is(one(send("text/plain", null)).getString("missed"), "1"); is(one(send("text/plain", "가".repeat(30000))).getString("text").length(), 20000);
    Intent again = send("text/plain", "once"); phone.hand(again); phone.hand(again); done(only()); int came = phone.came; phone.hand(new Intent(Intent.ACTION_VIEW)); is(take().length(), 0); is(phone.came, came);
    for (int n = 0; n < 23; n++) { phone.hand(send("text/plain", "n" + n)); Thread.sleep(3); } all = take(); is(all.length(), 21); is(all.getJSONObject(0).getString("text"), "n0"); is(all.getJSONObject(20).getString("missed"), "1"); is(all.getJSONObject(20).getString("text"), "");
    try { ask(phone::done, "id", "../.."); throw new AssertionError("took a path"); } catch (java.util.concurrent.ExecutionException refused) { }
    ask(phone::forget); is(take().length(), 0); is(disk().size(), 0); System.out.println("ALL GOOD"); System.exit(0);
  }
}
