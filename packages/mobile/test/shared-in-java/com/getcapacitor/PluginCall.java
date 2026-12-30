package com.getcapacitor;
import java.util.*; import java.util.concurrent.*;
public class PluginCall { private final Map<String, String> in; public final CompletableFuture<JSObject> out = new CompletableFuture<>(); public PluginCall(Map<String, String> in) { this.in = in; }
  public String getString(String name) { return in.get(name); } public void resolve() { out.complete(null); } public void resolve(JSObject said) { out.complete(said); } public void reject(String why) { out.completeExceptionally(new Exception(why)); } }
