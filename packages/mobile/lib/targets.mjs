import { existsSync } from 'node:fs';

export const targets = Object.freeze({
  development: Object.freeze({ environment: 'development', appId: 'im.waka.app.dev', appName: 'WAKA Dev', apiOrigin: 'https://dev.waka.im', webOrigin: 'https://dev.waka.im', diagnostics: true }),
  production: Object.freeze({ environment: 'production', appId: 'im.waka.app', appName: 'WAKA', apiOrigin: 'https://waka.im', webOrigin: 'https://waka.im', diagnostics: false }),
});

export function targetFor(environment, fixturePlatform = process.env.WAKA_MOBILE_FIXTURE_PLATFORM) {
  if (!Object.hasOwn(targets, environment)) throw new Error('Choose development or production explicitly.');
  if (fixturePlatform) {
    if (environment !== 'development' || !['ios', 'android'].includes(fixturePlatform)) throw new Error('Local fixtures are restricted to explicit development simulator builds.');
    return { ...targets.development, appId: 'im.waka.app.test', appName: 'WAKA Test', fixturePlatform,
      apiOrigin: fixturePlatform === 'ios' ? 'http://127.0.0.1:8787' : 'http://10.0.2.2:8787' };
  }
  return targets[environment];
}

export function capacitorConfiguration(target) {
  return {
    appId: target.appId, appName: target.appName, webDir: 'www',
    // Bridge request/response logging can include future session/file values.
    // Inspectable dev WebViews are sufficient; do not persist bridge payloads.
    loggingBehavior: 'none',
    // WAKA's own ground, under the page until it draws. The phone's own light
    // or dark setting must not choose the clock's colour: the ground is always dark.
    backgroundColor: '#06080dff',
    server: { hostname: 'localhost', androidScheme: target.fixturePlatform ? 'http' : 'https', iosScheme: 'capacitor' },
    android: { webContentsDebuggingEnabled: target.diagnostics, allowMixedContent: false },
    ios: { webContentsDebuggingEnabled: target.diagnostics },
    plugins: { CapacitorHttp: { enabled: false }, CapacitorCookies: { enabled: false }, Keyboard: { resize: 'native', resizeOnFullScreen: true }, SystemBars: { style: 'DARK' },
      // With WAKA open the page says it; the phone stays quiet.
      PushNotifications: { presentationOptions: [] } },
  };
}

/** Which phones this build may ask to be told things: `WAKA_PUSH_READY=ios,android`,
 * set once the server can really send to them. Android also needs its Google
 * project's file, without which registering closes the app. */
export function pushPlatforms(ready = process.env.WAKA_PUSH_READY, googleProject = existsSync(new URL('../android/app/google-services.json', import.meta.url))) {
  const asked = (ready ?? '').split(',').map(one => one.trim()).filter(Boolean);
  if (asked.some(one => one !== 'ios' && one !== 'android')) throw new Error('WAKA_PUSH_READY names ios, android or both.');
  if (asked.includes('android') && !googleProject) throw new Error('Android cannot be told anything without android/app/google-services.json.');
  return [...new Set(asked)].join(',');
}

export function publicBuildEnvironment(target) {
  return {
    WAKA_BUILD_TARGET: 'mobile', VITE_BUILD_TARGET: 'mobile',
    VITE_API_URL: target.apiOrigin, VITE_PUBLIC_WEB_URL: target.webOrigin,
    VITE_APP_ENVIRONMENT: target.environment, VITE_APP_ID: target.appId,
    VITE_MOBILE_DIAGNOSTICS: target.diagnostics ? '1' : '0', VITE_PUSH_PLATFORMS: pushPlatforms(),
    // The question before anything goes to an AI company (App Review 5.1.2). Off until its words are decided.
    VITE_ASK_AI: process.env.WAKA_ASK_AI === '1' ? '1' : '',
  };
}
