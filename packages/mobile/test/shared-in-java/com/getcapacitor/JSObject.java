package com.getcapacitor;
public class JSObject extends org.json.JSONObject { @Override public JSObject put(String name, Object value) { try { super.put(name, value); } catch (org.json.JSONException never) { } return this; } }
