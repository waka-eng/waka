/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The workflows and the project are read as
 * files, and each step's script is read by bash without being run. That Xcode builds and
 * Apple signs is not shown by this: no Mac was here. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const read = path => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const iphone = read('.github/workflows/iphone-app.yml'), android = read('.github/workflows/android-app.yml'), doc = read('docs/operations/phone-app.md');
/** Each `run: |` as bash is given it. */
const scripts = text => [...text.matchAll(/^( *)run: \|\n((?:\1  .*\n|\n)+)/gm)].map(([, margin, body]) => body.replaceAll(new RegExp(`^${margin}  `, 'gm'), ''));

test('the iPhone app is stopped before it goes when it and its share menu are not in one group', () => {
  assert.match(iphone, /App\.app\/PlugIns\/ShareToWaka\.appex/); assert.match(iphone, /grep -q group\.im\.waka\.app/);
  assert.match(read('packages/mobile/ios/App/App.xcodeproj/project.pbxproj'), /WAKA_SHARE_GROUP = "group\.\$\(WAKA_APP_ID\)"/);
  assert.match(iphone, /inputs\.share == 'without'[^\n]*\n\s*run: node scripts\/without-share-extension\.mjs/);
});
test('every script in both is one bash can read, and no value is written into one', () => {
  for (const text of [iphone, android]) { const all = scripts(text); assert.ok(all.length >= 3);
    for (const one of all) { assert.ok(!one.includes('${{')); assert.equal(spawnSync('bash', ['-n'], { input: one }).status, 0); } }
});
test('each build has a number of its own, and the version people read is given', () => {
  assert.match(iphone, /MARKETING_VERSION="\$VERSION" CURRENT_PROJECT_VERSION="\$GITHUB_RUN_NUMBER\.\$GITHUB_RUN_ATTEMPT"/);
  assert.match(android, /-PwakaBuild="\$\(\( GITHUB_RUN_NUMBER \* 10 \+ GITHUB_RUN_ATTEMPT \)\)" -PwakaVersion="\$VERSION"/);
  const gradle = read('packages/mobile/android/app/build.gradle'); assert.match(gradle, /versionCode\(\(project\.findProperty\('wakaBuild'\)/); assert.match(gradle, /versionName\(\(project\.findProperty\('wakaVersion'\)/);
});
test('the clicks for the share menu and for Apple\'s own messages are in both languages', () => {
  for (const one of ['group.im.waka.app', 'im.waka.app.share', 'https://waka.im/api/auth/apple/notifications']) assert.ok(doc.split(`\`${one}\``).length > 2, one);
});
