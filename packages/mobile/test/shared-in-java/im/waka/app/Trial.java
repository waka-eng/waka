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
  static void age(long minutes) throws Exception { for (Path file : disk()) if (file.endsWith("share.json")) { JSONObject said = new JSONObject(Files.readString(file)); Files.writeString(file, said.put("at", said.getLong("at") - minutes * 60_000).toString()); } }

  public static void main(String[] args) throws Exception {
    folder = Files.createTempDirectory("waka-shared"); Plugin.context = new Context(folder.toFile());
    for (int n = 0; n < 8; n++) has("content://photos/" + n, 10 + n, "image/jpeg");
    has("content://photos/big", 26 * 1024 * 1024, "image/png"); has("content://im.waka.app.fileprovider/x", 9, "image/png"); has("content://10@im.waka.app.fileprovider/x", 9, "image/png"); has("content://docs/t", 9, "text/plain");

    /* NOBODY SIGNED IN: the picture is not so much as opened, and nothing is on the phone afterwards. */
    phone.hand(send("image/*", "at the river", "content://photos/1")); JSONObject share = only();
    is(share.getJSONArray("pictures").length(), 0); is(share.getString("missed"), "1"); is(share.getString("text"), "at the river"); is(ContentResolver.opened, 0);
    is(disk().size(), 1); is(disk().get(0).endsWith("share.json"), true); done(share); is(disk().size(), 0);
    is(one(send("image/*", null, "content://photos/1", "content://photos/2")).getString("missed"), "1"); is(ContentResolver.opened, 0); is(disk().size(), 0);
    is(one(send("text/plain", "a line")).getString("missed"), "");
    phone.hand(send("text/plain", "ten minutes")); age(11); is(take().length(), 0); is(disk().size(), 0);

    /* THE SESSION HAD ENDED and only the page finds out: the picture goes then, at once. */
    ask(phone::belongTo, "account", "account-1"); phone.hand(send("image/*", null, "content://photos/1")); is(only().getJSONArray("pictures").length(), 1);
    ask(phone::nobody); share = only(); is(share.getJSONArray("pictures").length(), 0); is(share.getString("missed"), "1"); is(disk().size(), 1); done(share); is(disk().size(), 0);

    /* SIGNED IN. */
    phone.hand(send("text/plain", "from before")); ask(phone::belongTo, "account", "account-1"); is(only().getString("text"), "from before"); done(only());
    phone.hand(send("image/*", null, "content://photos/1")); share = only(); JSONObject picture = share.getJSONArray("pictures").getJSONObject(0);
    is(Files.size(Paths.get(picture.getString("path"))), 11L); is(picture.getString("type"), "image/jpeg"); is(picture.has("file"), false); done(share); is(disk().size(), 1);
    phone.hand(send("image/*", null, "content://photos/1")); age(30); is(take().length(), 1); age(31); new File(folder.toFile(), "waka-shared/waiting/half.part").mkdirs(); phone.load(); is(take().length(), 0); is(disk().size(), 1);
    phone.hand(send("image/*", null, "content://photos/1")); ask(phone::belongTo, "account", "account-2"); is(take().length(), 0);
    share = one(send("image/*", null, IntStream.range(0, 8).mapToObj(n -> "content://photos/" + n).toArray(String[]::new))); is(share.getJSONArray("pictures").length(), 6); is(share.getString("left"), "many");
    share = one(send("image/*", null, "content://photos/big")); is(share.getString("left"), "large"); is(share.getJSONArray("pictures").length(), 0); is(share.getString("missed"), "");
    for (String bad : new String[] { "content://im.waka.app.fileprovider/x", "content://10@im.waka.app.fileprovider/x", "file:///data/data/im.waka.app/x.png", "content://docs/t", "content://photos/gone" }) { share = one(send("image/*", null, bad)); is(share.getJSONArray("pictures").length(), 0); is(share.getString("missed"), "1"); }
    is(one(send("text/plain", null)).getString("missed"), "1"); is(one(send("text/plain", "가".repeat(30000))).getString("text").length(), 20000);
    Intent again = send("text/plain", "once"); phone.hand(again); phone.hand(again); done(only()); int came = phone.came; phone.hand(new Intent(Intent.ACTION_VIEW)); is(take().length(), 0); is(phone.came, came);
    for (int n = 0; n < 23; n++) { phone.hand(send("text/plain", "n" + n)); Thread.sleep(3); } JSONArray all = take(); is(all.length(), 21); is(all.getJSONObject(0).getString("text"), "n0"); is(all.getJSONObject(20).getString("missed"), "1"); is(all.getJSONObject(20).getString("text"), "");
    try { ask(phone::done, "id", "../.."); throw new AssertionError("took a path"); } catch (java.util.concurrent.ExecutionException refused) { }
    ask(phone::forget); is(take().length(), 0); is(disk().size(), 0); System.out.println("ALL GOOD"); System.exit(0);
  }
}
