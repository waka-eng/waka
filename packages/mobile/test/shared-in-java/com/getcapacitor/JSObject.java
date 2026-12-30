package com.getcapacitor;
public class JSObject extends org.json.JSONObject { public boolean getBoolean(String name) { return Boolean.TRUE.equals(opt(name)); } @Override public JSObject put(String name, Object value) { try { super.put(name, value); } catch (org.json.JSONException never) { } return this; } }
