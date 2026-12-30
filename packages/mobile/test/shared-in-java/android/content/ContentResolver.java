package android.content;
import android.database.Cursor; import android.net.Uri; import java.io.*; import java.util.*;
/** The other app's files: a list here. */
public class ContentResolver {
  public static final String SCHEME_CONTENT = "content";
  public static final Map<String, byte[]> data = new HashMap<>(); public static final Map<String, String> types = new HashMap<>(); public static int opened;
  /** An app that opens its picture and never sends a byte more; `stuck` counts the ones being waited for, `closed` the ones let go. Closing does not wake the reader, as on a phone. */
  public static final Set<String> never = new HashSet<>(); public static final java.util.concurrent.atomic.AtomicInteger stuck = new java.util.concurrent.atomic.AtomicInteger(), closed = new java.util.concurrent.atomic.AtomicInteger();
  private static final class Never extends InputStream { private int sent; @Override public int read() { return -1; }
    @Override public int read(byte[] some) { if (sent++ == 0) { some[0] = 1; return 1; } stuck.incrementAndGet(); while (true) try { Thread.sleep(60_000); } catch (InterruptedException deaf) { } }
    @Override public void close() { closed.incrementAndGet(); } }
  public String getType(Uri uri) { return types.get(uri.toString()); }
  public Cursor query(Uri uri, String[] columns, String where, String[] with, String order) { throw new SecurityException("no names"); }
  public InputStream openInputStream(Uri uri) throws FileNotFoundException { opened++; if (never.contains(uri.toString())) return new Never(); byte[] bytes = data.get(uri.toString()); if (bytes == null) throw new FileNotFoundException(); return new ByteArrayInputStream(bytes); }
}
