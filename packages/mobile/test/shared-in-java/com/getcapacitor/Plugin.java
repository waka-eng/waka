package com.getcapacitor;
import android.content.*;
public class Plugin { public static Context context; public volatile int came; public Context getContext() { return context; } public Bridge getBridge() { return new Bridge(); } public void load() { }
  protected void handleOnNewIntent(Intent intent) { } public void hand(Intent intent) { handleOnNewIntent(intent); } protected void notifyListeners(String event, JSObject said, boolean kept) { came++; } }
