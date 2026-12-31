/* What the stores and the phones ask of the shell, read from its own files: there is no Mac or Android SDK here to build it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { capacitorConfiguration, pushPlatforms, targetFor } from '../lib/targets.mjs';
import { linkPaths } from '../lib/link-associations.mjs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const manifest = read('../android/app/src/main/AndroidManifest.xml');

test('the ground is WAKA\'s from the first frame, and the clock is light on it whatever the phone is set to', () => {
  const config = capacitorConfiguration(targetFor('production'));
  assert.equal(config.backgroundColor, '#06080dff'); assert.equal(config.plugins.SystemBars.style, 'DARK');
  const styles = read('../android/app/src/main/res/values/styles.xml'), launch = read('../ios/App/App/Base.lproj/LaunchScreen.storyboard');
  assert.match(styles, /windowSplashScreenBackground">#06080d/); assert.doesNotMatch(styles, /@drawable\/splash/);
  assert.doesNotMatch(launch, /image="Splash"|systemBackgroundColor/); assert.match(launch, /red="0\.0235/);
  assert.ok(!existsSync(new URL('../ios/App/App/Assets.xcassets/Splash.imageset', import.meta.url)));
});
test('Android may ask which app takes a photo', () => assert.match(manifest, /<queries>\s*<intent><action android:name="android\.media\.action\.IMAGE_CAPTURE"/));
test('the privacy file Apple asks for is in the app and in its build', () => {
  assert.match(read('../ios/App/App/PrivacyInfo.xcprivacy'), /NSPrivacyAccessedAPICategoryFileTimestamp[\s\S]*C617\.1/);
  const project = read('../ios/App/App.xcodeproj/project.pbxproj');
  assert.match(project, /isa = PBXResourcesBuildPhase;[\s\S]*?PrivacyInfo\.xcprivacy in Resources \*\/,/);
});
test('an iPhone and Android are given the same addresses', () => {
  const android = [...manifest.matchAll(/android:host="\$\{wakaLinkHost\}" android:(path|pathPrefix)="([^"]+)"/g)].map(([, kind, path]) => kind === 'path' ? path : `${path}*`);
  assert.deepEqual(android.sort(), [...linkPaths].sort());
});
test('a build asks nobody to be told things until it can tell them', () => {
  assert.equal(pushPlatforms('', false), ''); assert.equal(pushPlatforms(undefined, true), '');
  assert.equal(pushPlatforms('ios', false), 'ios'); assert.equal(pushPlatforms('ios, android', true), 'ios,android');
  assert.throws(() => pushPlatforms('android', false), /google-services/); assert.throws(() => pushPlatforms('web', true));
});
test('Apple hands the app its address, Android registers nothing by itself, and a notice wears WAKA\'s mark', () => {
  const app = read('../ios/App/App/AppDelegate.swift'), project = read('../ios/App/App.xcodeproj/project.pbxproj');
  assert.match(app, /post\(name: \.capacitorDidRegisterForRemoteNotifications, object: deviceToken\)/); assert.match(app, /\.capacitorDidFailToRegisterForRemoteNotifications/);
  assert.match(read('../ios/App/App/App.entitlements'), /aps-environment<\/key>\s*<string>\$\(WAKA_APS_ENVIRONMENT\)/);
  assert.match(project, /WAKA_LINK_HOST = dev\.waka\.im;\s*WAKA_APS_ENVIRONMENT = development;/); assert.match(project, /WAKA_LINK_HOST = waka\.im;\s*WAKA_APS_ENVIRONMENT = production;/);
  assert.match(manifest, /firebase_messaging_auto_init_enabled" android:value="false"/); assert.match(manifest, /default_notification_channel_id" android:value="people"/);
  assert.match(manifest, /@drawable\/ic_notice/); assert.ok(existsSync(new URL('../android/app/src/main/res/drawable/ic_notice.xml', import.meta.url)));
  assert.match(read('../../web/src/lib/platform/native.ts'), /const CHANNEL = 'people'/);
  assert.match(app, /EarlyNotificationProxy\.shared\.installIfNeeded\(\)/);
  assert.match(read('../ios/App/App/SceneDelegate.swift'), /EarlyNotificationProxy\.shared\.flushIfReady\(\)/);
  assert.match(read('../android/app/src/main/java/im/waka/app/MainActivity.java'), /google\.message_id/);
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  assert.match(read('../android/app/src/main/res/xml/data_extraction_rules.xml'), /<device-transfer>[\s\S]*?<exclude domain="database"/);
  const filePaths = read('../android/app/src/main/res/xml/file_paths.xml');
  assert.doesNotMatch(filePaths, /path="\."/); assert.match(filePaths, /path="waka-handed\/"/);
});
