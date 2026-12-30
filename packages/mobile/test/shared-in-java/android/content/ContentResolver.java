package android.content;
import android.database.Cursor; import android.net.Uri; import java.io.*; import java.util.*;
/** The other app's files: a list here. */
public class ContentResolver {
  public static final String SCHEME_CONTENT = "content";
  public static final Map<String, byte[]> data = new HashMap<>(); public static final Map<String, String> types = new HashMap<>(); public static int opened;
  public String getType(Uri uri) { return types.get(uri.toString()); }
  public Cursor query(Uri uri, String[] columns, String where, String[] with, String order) { throw new SecurityException("no names"); }
  public InputStream openInputStream(Uri uri) throws FileNotFoundException { opened++; byte[] bytes = data.get(uri.toString()); if (bytes == null) throw new FileNotFoundException(); return new ByteArrayInputStream(bytes); }
}
