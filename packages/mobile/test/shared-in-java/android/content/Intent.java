package android.content;
import java.util.*;
public class Intent {
  public static final String ACTION_MAIN = "android.intent.action.MAIN", ACTION_VIEW = "android.intent.action.VIEW", ACTION_SEND = "android.intent.action.SEND", ACTION_SEND_MULTIPLE = "android.intent.action.SEND_MULTIPLE",
    EXTRA_TEXT = "text", EXTRA_SUBJECT = "subject", EXTRA_TITLE = "title", EXTRA_STREAM = "stream";
  private final Map<String, Object> extras = new HashMap<>(); private String action, type;
  public Intent(String action) { this.action = action; }
  public String getAction() { return action; } public Intent setAction(String to) { action = to; return this; }
  public String getType() { return type; } public Intent setType(String to) { type = to; return this; }
  public Intent putExtra(String name, Object value) { extras.put(name, value); return this; }
  public CharSequence getCharSequenceExtra(String name) { return (CharSequence) extras.get(name); }
  @SuppressWarnings("unchecked") public <T> T getParcelableExtra(String name) { return (T) extras.get(name); }
  @SuppressWarnings("unchecked") public <T> ArrayList<T> getParcelableArrayListExtra(String name) { return (ArrayList<T>) extras.get(name); }
  public ClipData getClipData() { return null; }
}
