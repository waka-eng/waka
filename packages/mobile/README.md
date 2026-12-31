# WAKA mobile workspace

The apps package the shared React source in `packages/web`. This workspace owns
Capacitor configuration, native projects, OS bridges and build commands. M1
acceptance is tracked in [the goal](../../docs/goals/capacitor-foundation.md)
and [the parity inventory](../../docs/plans/2026-10-06-mobile-feature-parity.md).

## Commands

Use Node 22+, Xcode 26+ with an available simulator runtime, Android SDK 36 and
a compatible JDK (21 recommended). `pnpm mobile:doctor` checks the installed
tool locations. `JAVA_HOME` and `ANDROID_SDK_ROOT` can select another toolchain.
Native targets use iOS 17+ and Android API 24+, matching the selected native
dependencies; the installed simulator versions are recorded separately.

```sh
pnpm install --frozen-lockfile
pnpm mobile:doctor
pnpm --filter @waka/mobile build:ios:dev
pnpm --filter @waka/mobile build:android:dev
```

**iPhone build stops in `ShareToWaka`, `SharedStore` or `SharedInPlugin`?** Run `node scripts/without-share-extension.mjs`
in `packages/mobile` and build again ([why](#building-for-an-iphone)).

Run builds sequentially: both native projects consume the selected `www` bundle.
Each build first compiles/syncs the shared app. Receipts are under `.build/`;
Android APKs are in `android/app/build/outputs/apk/`. Install the App.app/APK
with the simulator SDK, or open the native project in Xcode/Android Studio.

| Target | Identity | API | Native variant |
| --- | --- | --- | --- |
| Development | `im.waka.app.dev`, WAKA Dev | `https://dev.waka.im` | iOS Debug / Android debug |
| Production | `im.waka.app`, WAKA | `https://waka.im` | iOS Release / Android release |

`build:ios:prod` produces an ad-hoc-signed simulator app with app-scoped Keychain
entitlements (not a device/store signature); `build:android:prod`
produces an unsigned release APK. The signed builds the stores take, and the
registrations they need, are `docs/operations/phone-app.md`: two workflows started by
hand. Neither has been run yet.
Different IDs allow side-by-side installation and separate protected storage.

Launcher icons use the shared vector `packages/web/public/waka-icon.svg`.
After editing it, run `node tools/app-icons.mjs` from the repository root
to regenerate the iOS, Android and web touch icons. First install the committed
lockfile dependencies with `pnpm install --frozen-lockfile` and install Google
Chrome (`channel: "chrome"`). The generator uses the PNG codec bundled with the
locked Playwright version; check regeneration after upgrading that dependency.
iOS and web touch outputs are opaque RGB; Android adaptive foreground and round
outputs keep transparency. This asset change does not resume native capture or
store/signing work.

## Assets and configuration

The app loads packaged assets. Mobile Vite builds disable dotenv loading and
expose only explicit public settings; inherited sensitive values are checked
against emitted source without printing them. Production output excludes the
development diagnostics module. Sync refuses a different bundle target, and
Android checks the selected native variant against its packaged metadata.

WAKA's one typeface (Pretendard Variable) is packaged locally, Korean glyphs included.
License texts are included in `www/licenses`. Native source/project files are
tracked. Compiled assets, dependency paths, caches and local signing state are
generated/ignored. Web deployment and installed mobile UI releases have separate
build artifacts while retaining the same source.

## M1 integration checks

Dev builds expose `/mobile-check` for synthetic credential/file write, read,
cleanup, font and API-health checks. Reports live in private `waka/m1` storage.
Dev links use `im.waka.app.dev://diagnostics/check?phase=write`, `phase=read`
and `phase=cleanup`. A pending callback attempt is encrypted; its URL carries
only a short-lived code and state. iOS can require an Open confirmation for an
external scheme handoff. M2 adds the actual server exchange/provider sign-in.

Protected storage uses an owned iOS Keychain bridge with a bundle-specific,
device-only service and Android Keystore AES/GCM with private ciphertext and
authenticated key names. Failure never falls back to plaintext. Files use
Capacitor's Data directory. Owner-scoped draft integration and retention remain
M3; native session transport remains M2; native capture/sharing and full consumer
journey acceptance remain visible in the parity inventory.

## Isolated native account fixture

M2 journeys use `im.waka.app.test`, separate from both normal app identities.
The explicit fixture build targets only port 8787 on the simulator's host
loopback; it cannot produce a production/release target. No remote frontend is
loaded. The fixture server refuses non-loopback/non-test databases, disables
model workers, uses synthetic accounts, and removes its owned schema on exit.
Its simulated Google page proves browser/code delivery, not live provider login.

```sh
DB_CONNECTION_URL=postgresql://agi@127.0.0.1:5432/waka_mobile_m2_test_20261007 \
  WAKA_MOBILE_FIXTURE_RUN=1 pnpm --filter @waka/api exec tsx test/mobile-fixture.mts
WAKA_MOBILE_FIXTURE_PLATFORM=ios pnpm --filter @waka/mobile build:ios:dev
WAKA_MOBILE_FIXTURE_PLATFORM=android pnpm --filter @waka/mobile build:android:dev
```

Create your own empty local test database first; the example names this
machine's disposable database, not dev data. Install the generated fixture
binary and use its ordinary login/capture UI. Normal dev/prod commands keep
their HTTPS API origins and do not enable fixture cleartext policy.

For the iOS `AccountsUITests` feature journeys, also set
`WAKA_MOBILE_FIXTURE_JOURNEYS=1` on the fixture server. This adds a searchable
archive, a reading, a principle and a conversation with an explicitly synthetic
reply. These exercise display and persistence without model calls. Start a fresh
fixture for each suite run; tests edit and delete their own synthetic data.
Use `-parallel-testing-enabled NO -collect-test-diagnostics never` with
`xcodebuild test` and the `FoundationChecks` scheme. XCTest still retains failure
screenshots; disabling verbose simulator diagnostics avoids long sysdiagnose
collection after an assertion fails.

Media journeys additionally need the local object-store stub. Start it on a
free loopback port (for example `pnpm tsx tools/e2e/s3-stub.ts --port 8794`),
then pass `ATTACHMENTS_BUCKET=waka-mobile-media-test` and
`ATTACHMENTS_ENDPOINT=http://127.0.0.1:8794` to the fixture server. Use a dedicated
simulator with synthetic/sample photos only. The photo test selects the first
two images; one should be several megabytes to cover restored file uploads.
The file test downloads `/api/mobile-fixture/sample.txt` through Safari into
On My iPhone/Downloads. The fixture's `/network` control returns a temporary 503
for writes; it tests failed-save recovery, not the OS's airplane-mode behavior.
The simulator does not reliably enforce microphone denial for WKWebView, so
permission prompts and denial recovery still require a physical iPhone.

The official Keyboard 8.0.6 plugin (MIT) resizes the native WebView when typing;
Android uses `adjustResize`. This keeps sign-in controls above the keyboard.

## Being told things on the phone

`@capacitor/push-notifications` 8.1.4 (MIT, 123 kB unpacked) asks the phone and
gives its token: Apple's own on an iPhone, Google's (FCM) on Android. So the
server needs both senders. `packages/web/src/lib/notices.ts` holds the rules:
asked once, from a press, and only when there is somebody to hear from.

A build asks nobody by default. Set `WAKA_PUSH_READY=ios,android` (or one of
them) when building, once the server can really send. Android also needs its
Firebase project's `android/app/google-services.json`; without it registering
closes the app, so the build refuses. An iPhone build needs Push Notifications
switched on for the app's identifier; `aps-environment` is in the entitlements.

What the sender must send: `chatId` (a UUID) as custom data at the top level of
Apple's payload, or in FCM's `data`, beside a visible notification. Nothing else
is read. Android's channel is `people`, which the manifest names as the default.

## Handing files over

`@capacitor/share` 8.0.4 (MIT, 41 kB) opens the phone's own sheet for a picture
of home, a drawn card and the export. A web view has no download.

## WAKA in the phone's own share menu

Words, a link and pictures from any app. The phone's half only puts them down in
the app's own folder; `packages/web/src/lib/shared-in.ts` carries them to `/share`,
the page the website's share menu uses, so there is one set of rules: private,
offered on home, nothing sent before Save, a chat with somebody else's words
refused, a picture kept for nobody.

- **Android** (`SharedInPlugin.java`): pressing WAKA opens it, and home asks.
  Another app may send anything, so only pictures are copied, six at most, 25 MB
  each, never from a file address or WAKA's own provider. With nobody signed in no
  picture is copied: the sign-in page says to sign in and share it once more, and
  words wait ten minutes, as on the website. What comes while somebody signed in
  answers the first questions waits an hour at most. The other app is read on a
  thread of its own: signing out, an ended session and another account stop it and
  wait for nothing, and one share has a minute to be handed over.
- **iPhone** (`ios/App/ShareToWaka`, with `SharedStore.swift` in both targets): an
  extension may not open its app. It says that nothing is saved yet and that home
  will ask, and home does when WAKA is next opened with nothing in front of it. It
  keeps nothing unless somebody is signed in, and signing out empties it. While that
  person is signed in, theirs waits with no limit in time. A chat
  with somebody else's words lies in that folder until WAKA is opened, and is then
  refused and removed: the reader that knows a chat is in the page, not here.
- **A session that ended by itself**, on both: when WAKA opens and learns that nobody
  is signed in, what was shared under an account goes, pictures and words, and the
  sign-in page says to share it once more. Only words shared with nobody signed in
  (Android) wait on.
- **300 MB in all** may wait in that folder, on both. Past it the newest is refused in
  words, and nothing that waited is dropped.

Xcode's own setting names given on the command line reach every target. Use
`WAKA_APP_ID`, `WAKA_APP_NAME`, `WAKA_APP_INFOPLIST`, `WAKA_APP_ENTITLEMENTS` and
`WAKA_SHARE_ENTITLEMENTS`, as `scripts/native-build.mjs` does.

### Building for an iPhone

**IF THE SHARE EXTENSION DOES NOT COMPILE OR SIGN, TAKE IT OUT AND GO ON.** Its Swift
has never been compiled. From `packages/mobile`:

```sh
node scripts/without-share-extension.mjs
```

The app then builds as it did before, and only WAKA in the share sheet is missing.
`git checkout ios` puts it back. By hand it is these lines:

- `project.pbxproj`, the App target: `Embed Foundation Extensions` in `buildPhases`,
  `PBXTargetDependency` in `dependencies`, and `SharedInPlugin.swift` and
  `SharedStore.swift` in its Sources
- `App/WakaViewController.swift`: the line with `SharedInPlugin()`
- `App/App.entitlements`: the application-groups key and its array
- `App/Info.plist`: `WakaShareGroup` and its line

Before a build with it is signed, at developer.apple.com/account, Identifiers: an
App Group `group.im.waka.app`; an App ID `im.waka.app.share`; App Groups turned on for both `im.waka.app` and
`im.waka.app.share`, each with that group chosen. For the dev app the same with
`im.waka.app.dev`.

### What has not been seen

The Java was compiled against Android 15's classes, and `test/shared-in-java` runs
it with stand-ins for the phone around it. The Swift has never been compiled: only
its grammar and the project file's references were checked. No share has been made
on a phone.

Only a Mac can show: that the extension and the app compile and are signed with one
group; that the archive is accepted. Only an iPhone: that WAKA is in the sheet for
Safari, Photos, Notes and a chat app; the extension's look, its languages, large
text and VoiceOver; HEIC and a 25 MB picture within an extension's memory; that home
asks after WAKA is opened, both already running and not. Only an Android phone: the
same apps with WAKA open, closed and removed from the recent apps; pictures from a
cloud album; that reopening from the recent apps does not ask twice; Samsung's menu.

## Public link associations

Native configurations declare stage-specific consumer HTTPS paths; API/OAuth
callback paths are excluded. Website verification still requires registered
Apple identifiers and the actual Android signing certificate, not simulator
identities or a temporary test key.

```sh
WAKA_APPLE_TEAM_ID=YOUR_TEAM_ID WAKA_ANDROID_CERT_SHA256=YOUR_CERTIFICATE_SHA256 \
  node packages/mobile/scripts/link-associations.mjs development
```

This validates public signing identifiers and emits stage-specific documents in
`.build/links-development/.well-known/`. It does not publish or modify the shared
web public directory. Serve both files as JSON at the same stage domain without
SPA fallback. The native code/association document is preparation, not evidence
that the OS has verified the link; complete OS verification after registration
and an approved deployment.
