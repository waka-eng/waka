package android.net;
public class Uri { private final String whole; private Uri(String whole) { this.whole = whole; } public static Uri parse(String whole) { return new Uri(whole); } @Override public String toString() { return whole; }
  public String getScheme() { return whole.substring(0, whole.indexOf(':')); } public String getAuthority() { String rest = whole.substring(whole.indexOf("//") + 2); String name = rest.substring(0, rest.indexOf('/')); return name.isEmpty() ? null : name; } }
