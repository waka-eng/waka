/* What the stores and the phones ask of the shell, read from its own files: there is no Mac or Android SDK here to build it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { capacitorConfiguration, targetFor } from '../lib/targets.mjs';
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
