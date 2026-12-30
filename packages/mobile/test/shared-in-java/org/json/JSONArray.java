package org.json;
import java.util.*;
public class JSONArray implements java.io.Serializable { private final List<Object> all = new ArrayList<>(); public JSONArray put(Object one) { all.add(one); return this; } public int length() { return all.size(); } public JSONObject getJSONObject(int at) throws JSONException { return (JSONObject) all.get(at); } }
