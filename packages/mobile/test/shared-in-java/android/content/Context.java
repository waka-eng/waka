package android.content;
import java.io.File;
public class Context {
  private final File folder; public Context(File folder) { this.folder = folder; }
  public File getNoBackupFilesDir() { return folder; } public String getPackageName() { return "im.waka.app"; }
  public ContentResolver getContentResolver() { return new ContentResolver(); } public android.content.pm.PackageManager getPackageManager() { return new android.content.pm.PackageManager(); }
}
