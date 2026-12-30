/* WAKA in the phone's own share menu: what both phones' files say, held to each other and to the website's. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const manifest = read('../android/app/src/main/AndroidManifest.xml'), java = read('../android/app/src/main/java/im/waka/app/SharedInPlugin.java');
const project = read('../ios/App/App.xcodeproj/project.pbxproj'), store = read('../ios/App/App/SharedStore.swift'), sheet = read('../ios/App/ShareToWaka/ShareViewController.swift');
const plist = read('../ios/App/ShareToWaka/Info.plist'), worker = read('../../web/public/share-worker.js');

test('Android offers WAKA for words, a link, a picture and several pictures, and for nothing else', () => {
  const filters = [...manifest.matchAll(/<intent-filter>([\s\S]*?)<\/intent-filter>/g)].map(([, inside]) => inside).filter(inside => inside.includes('action.SEND'));
  const said = filters.map(inside => [inside.match(/action\.(SEND\w*)"/)[1], [...inside.matchAll(/mimeType="([^"]+)"/g)].map(one => one[1])]);
  assert.deepEqual(said, [['SEND', ['text/plain', 'image/*']], ['SEND_MULTIPLE', ['image/*']]]);
  for (const inside of filters) assert.match(inside, /category\.DEFAULT/);
});
test('an old share is not taken again when Android brings the app back', () => {
  const main = read('../android/app/src/main/java/im/waka/app/MainActivity.java');
  assert.match(main, /registerPlugin\(SharedInPlugin\.class\)/);
  assert.ok(main.indexOf('setIntent(new Intent(Intent.ACTION_MAIN))') < main.indexOf('super.onCreate'), 'the bridge reads the intent inside onCreate');
  assert.match(main, /savedInstanceState != null/); assert.match(main, /FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY/); assert.match(java, /intent\.setAction\(Intent\.ACTION_MAIN\)/);
});
test('another app cannot have WAKA hand over its own files', () => {
  assert.match(java, /SCHEME_CONTENT\.equals\(from\.getScheme\(\)\)/); assert.match(java, /lastIndexOf\('@'\)/); assert.match(java, /getPackageName\(\)\.equals\(provider\.packageName\)\) return null/);
});
test('the website, Android and the iPhone take the same number of pictures, of the same size, and hold as many', () => {
  const most = Number(worker.match(/MOST_PICTURES = (\d+)/)[1]); assert.match(worker, /LARGEST_PICTURE = 25 \* 1024 \* 1024/);
  assert.match(java, new RegExp(`MOST_PICTURES = ${most};`)); assert.match(java, /LARGEST_PICTURE = 25L \* 1024 \* 1024/);
  assert.match(store, new RegExp(`mostPictures = ${most}\\n`)); assert.match(store, /largestPicture = 25 \* 1024 \* 1024/);
  const all = Number(java.match(/MOST_BYTES = (\d+)L \* 1024 \* 1024;/)[1]); assert.match(store, new RegExp(`mostBytes = ${all} \\* 1024 \\* 1024\\n`)); assert.ok(all >= 2 * most * 25, 'one whole share always fits beside another');
  const waits = Number(read('../../web/src/lib/shares-waiting.ts').match(/SHARES_MOST = (\d+)/)[1]);
  assert.match(java, new RegExp(`MOST_WAITING = ${waits};`)); assert.match(store, new RegExp(`mostWaiting = ${waits}\\n`));
});
test('the iPhone, told that nobody is signed in, keeps nothing shared before, and refuses what is over the limit in words', () => {
  const nobody = store.match(/func nobody\(\) -> Bool \{([\s\S]*?)\n    \}/)[1]; for (const goes of ['owner', 'waiting']) assert.match(nobody, new RegExp(`removeItem\\(at: ${goes}\\)`));
  assert.match(read('../ios/App/App/SharedInPlugin.swift'), /\["removed": store\?\.nobody\(\) \?\? false\]/); assert.match(store, /guard account\(\) == share\.account else \{ throw Refused\.nobody \}/);
  assert.match(sheet, /guard size <= room else/); assert.match(sheet, /case \.full: store\.drop\(folder: place\.folder\); return "full"/);
});
test('neither phone\'s half reaches the network', () => { for (const source of [java, store, sheet]) assert.doesNotMatch(source, /URLSession|HttpURLConnection|https?:\/\/\w/); });
test('the iPhone\'s extension is built, put inside the app, and shares one folder with it', () => {
  assert.match(project, /productType = "com\.apple\.product-type\.app-extension"/); assert.match(project, /dstSubfolderSpec = 13; files = \(\w+ \/\* ShareToWaka\.appex/);
  assert.match(project, /dependencies = \(\s*\w+ \/\* PBXTargetDependency \*\/,/); assert.equal(project.match(/SharedStore\.swift in Sources \*\/,/g).length, 2);
  assert.equal(project.match(/PRODUCT_BUNDLE_IDENTIFIER = "\$\(WAKA_APP_ID\)\.share"/g).length, 2); assert.equal(project.match(/WAKA_SHARE_GROUP = "group\.\$\(WAKA_APP_ID\)"/g).length, 2);
  for (const entitlements of ['../ios/App/App/App.entitlements', '../ios/App/ShareToWaka/ShareToWaka.entitlements']) assert.match(read(entitlements), /application-groups<\/key>\s*<array><string>\$\(WAKA_SHARE_GROUP\)/);
  for (const info of [plist, read('../ios/App/App/Info.plist')]) assert.match(info, /WakaShareGroup<\/key>\s*<string>\$\(WAKA_SHARE_GROUP\)/);
  assert.match(read('../ios/App/App/WakaViewController.swift'), /registerPluginInstance\(SharedInPlugin\(\)\)/); assert.match(plist, /NSExtensionPrincipalClass<\/key>\s*<string>ShareViewController</); assert.match(sheet, /@objc\(ShareViewController\)/);
  assert.match(project, /WAKA_APP_ID = im\.waka\.app\.dev;/); assert.match(project, /WAKA_APP_ID = im\.waka\.app;/);
});
test('a build names its settings for the target they belong to: Xcode\'s own names would reach the extension too', () => {
  const build = read('../scripts/native-build.mjs'); for (const own of ['CODE_SIGN_ENTITLEMENTS', 'PRODUCT_BUNDLE_IDENTIFIER', 'INFOPLIST_FILE']) assert.doesNotMatch(build, new RegExp('`' + own + '='));
  for (const name of [...build.matchAll(/`(WAKA_\w+)=/g)].map(one => one[1])) assert.match(project, new RegExp(`\\b${name} = `), name);
});
test('the extension says one line in both languages, and never that it was saved', () => {
  const lines = path => Object.fromEntries([...read(path).matchAll(/^"(\w+)" = "(.+)";$/gm)].map(([, key, line]) => [key, line]));
  const ko = lines('../ios/App/ShareToWaka/ko.lproj/Localizable.strings'), en = lines('../ios/App/ShareToWaka/en.lproj/Localizable.strings');
  assert.deepEqual(Object.keys(ko), Object.keys(en));
  for (const key of new Set([...sheet.matchAll(/return "(\w+)"|NSLocalizedString\("(\w+)"/g)].map(one => one[1] ?? one[2]))) assert.ok(ko[key], key);
  for (const line of Object.values(ko)) { assert.match(line, /[가-힣]/); assert.doesNotMatch(line, /영감|노트|당신|드려요|[—–]/); } for (const line of Object.values(en)) assert.doesNotMatch(line, /[—–]/);
  assert.match(ko.waits, /아직 저장한 건 아니에요/); assert.match(en.waits, /^Not saved yet/);
});

test('one command takes the extension out of the app, and leaves the rest of the project as it was', () => {
  const copy = mkdtempSync(join(tmpdir(), 'waka-ios-'));
  try {
    cpSync(new URL('../ios/App', import.meta.url), copy, { recursive: true, filter: from => !/node_modules|DerivedData|public$/.test(from) });
    const files = ['App.xcodeproj/project.pbxproj', 'App/App.entitlements', 'App/Info.plist', 'App/WakaViewController.swift'], before = files.map(file => readFileSync(join(copy, file), 'utf8'));
    assert.equal(spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/without-share-extension.mjs', import.meta.url)), copy]).status, 0);
    const after = files.map(file => readFileSync(join(copy, file), 'utf8')), gone = before.map((text, at) => text.split('\n').filter(line => !after[at].split('\n').includes(line)).map(line => line.trim()));
    assert.equal(gone[0].length, 4); assert.deepEqual(gone[0].slice(2).map(line => line.match(/\* (.+?) in Sources \*\/,$/)[1]), ['SharedInPlugin.swift', 'SharedStore.swift']); assert.deepEqual(gone[3], ['bridge?.registerPluginInstance(SharedInPlugin())']); assert.match(gone[0][0], /Embed Foundation Extensions \*\/,$/); assert.match(gone[0][1], /PBXTargetDependency \*\/,$/);
    assert.deepEqual(gone[1], ['<key>com.apple.security.application-groups</key>', '<array><string>$(WAKA_SHARE_GROUP)</string></array>']); assert.deepEqual(gone[2], ['<key>WakaShareGroup</key>', '<string>$(WAKA_SHARE_GROUP)</string>']);
    assert.match(after[1], /applesignin[\s\S]*<\/dict><\/plist>/);
  } finally { rmSync(copy, { recursive: true, force: true }); }
});

/* `SharedInPlugin.java` itself, compiled and run with stand-ins for Android and Capacitor
   (`test/shared-in-java`): there is no Android SDK here. */
const javaHere = spawnSync('javac', ['-version']).status === 0;
test('Android\'s half, run: signed out no picture is opened or on the phone afterwards, nor what was shared before; a sender that never finishes holds up nobody; signed in, six at most, none of WAKA\'s own', { skip: javaHere || process.env.CI ? false : 'no Java here' }, () => {
  const stands = fileURLToPath(new URL('./shared-in-java/', import.meta.url)), out = mkdtempSync(join(tmpdir(), 'waka-java-'));
  try {
    const sources = readdirSync(stands, { recursive: true }).filter(name => name.endsWith('.java')).map(name => join(stands, name));
    const made = spawnSync('javac', ['-encoding', 'UTF-8', '-nowarn', '-d', out, ...sources, fileURLToPath(new URL('../android/app/src/main/java/im/waka/app/SharedInPlugin.java', import.meta.url))], { encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    const ran = spawnSync('java', ['-Dfile.encoding=UTF-8', '-cp', out, 'im.waka.app.Trial'], { encoding: 'utf8', timeout: 60_000 });
    assert.match(ran.stdout, /ALL GOOD/, ran.stderr);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
