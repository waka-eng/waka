package org.json;
import java.io.*; import java.util.*;
/** Written and read back; not JSON itself, which only the phone's own class writes. */
public class JSONObject implements Serializable {
  private Map<String, Object> all = new LinkedHashMap<>();
  public JSONObject() { }
  @SuppressWarnings("unchecked") public JSONObject(String said) throws JSONException { try (ObjectInputStream in = new ObjectInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(said)))) { all = (Map<String, Object>) in.readObject(); } catch (Exception unreadable) { throw new JSONException("unreadable"); } }
  @Override public String toString() { try { ByteArrayOutputStream out = new ByteArrayOutputStream(); new ObjectOutputStream(out).writeObject(all); return Base64.getEncoder().encodeToString(out.toByteArray()); } catch (IOException never) { throw new UncheckedIOException(never); } }
  public JSONObject put(String name, Object value) throws JSONException { all.put(name, value); return this; } public Object remove(String name) { return all.remove(name); } public Object opt(String name) { return all.get(name); } public boolean has(String name) { return all.containsKey(name); }
  private Object any(String name) throws JSONException { if (!all.containsKey(name)) throw new JSONException(name); return all.get(name); }
  public String getString(String name) throws JSONException { return (String) any(name); } public long getLong(String name) throws JSONException { return ((Number) any(name)).longValue(); } public JSONArray getJSONArray(String name) throws JSONException { return (JSONArray) any(name); }
}
