package android.content.pm;
public class PackageManager { public ProviderInfo resolveContentProvider(String authority, int flags) { if (!authority.startsWith("im.waka.app")) return null; ProviderInfo own = new ProviderInfo(); own.packageName = "im.waka.app"; return own; } }
