package im.waka.app;

import com.getcapacitor.BridgeActivity;
import android.content.Intent;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SecureStoragePlugin.class);
        registerPlugin(SharedInPlugin.class);
        /* Android hands the first intent back when it brings the app up again, or
           when it is opened from the recent apps: neither a taken share nor a
           previously tapped push notification should replay on relaunch. */
        Intent intent = getIntent();
        boolean again = savedInstanceState != null || (intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0);
        boolean stalePush = intent != null && (intent.hasExtra("google.message_id") || intent.hasExtra("gcm.message_id"));
        if (again && (SharedInPlugin.isShare(intent) || stalePush)) setIntent(new Intent(Intent.ACTION_MAIN));
        super.onCreate(savedInstanceState);
    }
}
