import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Share } from '@capacitor/share';
import { PushNotifications } from '@capacitor/push-notifications';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { NoticePermission, PhoneNotices, PlatformServices, SharedInbox, SharedShare } from './contracts';
import { checkedNativeApiOrigin } from './api-origin';
import { Keyboard, KeyboardResize } from '@capacitor/keyboard';

const SecureStorage = registerPlugin<{
  get(input: { key: string }): Promise<{ value: string | null }>;
  set(input: { key: string; value: string }): Promise<void>;
  remove(input: { key: string }): Promise<void>;
}>('SecureStorage');
const SharedIn = registerPlugin<{
  take(): Promise<{ shares: SharedShare[] }>;
  done(input: { id: string }): Promise<void>;
  forget(): Promise<void>;
  belongTo(input: { account: string }): Promise<void>;
  nobody(): Promise<{ removed: boolean }>;
  addListener(event: 'came', listener: () => void): Promise<{ remove(): Promise<void> }>;
}>('SharedIn');
const sharedInbox = (platform: 'ios' | 'android'): SharedInbox => ({
  async take() { return (await SharedIn.take()).shares; },
  async read({ path, name, type }) {
    /* The app's own file, read by its own page. */
    const response = await fetch(Capacitor.convertFileSrc(path));
    const bytes = response.ok ? await response.blob() : null;
    if (!bytes?.size) throw new Error('A shared picture could not be read.');
    return new File([bytes], name, { type });
  },
  async done(id) { await SharedIn.done({ id }); },
  async forget() { await SharedIn.forget(); },
  async belongTo(account) { await SharedIn.belongTo({ account }); },
  async nobody() { return (await SharedIn.nobody()).removed; },
  opens: platform === 'android',
  async onCame(listener) { const handle = await SharedIn.addListener('came', listener); return () => { void handle.remove(); }; },
});
function localPath(path: string) {
  if (!/^[A-Za-z0-9_./-]{1,240}$/.test(path) || path.startsWith('/') || path.split('/').some(part => !part || part === '..' || part === '.')) throw new Error('Invalid local file path.');
  return `waka/${path}`;
}
/* A file on its way out waits in the phone's cache, under this folder alone. */
const HANDED = 'waka-handed';
const forgetHanded = () => Filesystem.rmdir({ path: HANDED, directory: Directory.Cache, recursive: true }).catch(() => undefined);
function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('The file is unreadable.'));
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
    reader.readAsDataURL(blob);
  });
}
const permission = ({ receive }: { receive: string }): NoticePermission => receive === 'granted' ? 'yes' : receive === 'denied' ? 'no' : 'ask';
/** The channel every notice comes in on; the manifest names the same one. */
const CHANNEL = 'people';
function phoneNotices(platform: 'ios' | 'android'): PhoneNotices {
  let hears: (token: string) => void = () => undefined;
  let listening: Promise<unknown> | undefined;
  return {
    platform,
    async permission() { return permission(await PushNotifications.checkPermissions()); },
    async ask() { return permission(await PushNotifications.requestPermissions()); },
    async register(name, onToken) {
      hears = onToken;
      await (listening ??= PushNotifications.addListener('registration', token => hears(token.value)));
      /* Private: on a locked phone Android says that WAKA has something, not what. */
      if (platform === 'android') await PushNotifications.createChannel({ id: CHANNEL, name, importance: 4, visibility: 0 });
      await PushNotifications.register();
    },
    async unregister() { hears = () => undefined; await PushNotifications.unregister(); },
    async onPress(listener) {
      const handle = await PushNotifications.addListener('pushNotificationActionPerformed', press => { if (press.actionId === 'tap') listener(press.notification.data); });
      return () => { void handle.remove(); };
    },
  };
}
export async function nativePlatform(): Promise<PlatformServices> {
  const platform = Capacitor.getPlatform();
  if (!Capacitor.isNativePlatform() || (platform !== 'ios' && platform !== 'android')) throw new Error('Native bridge is unavailable.');
  const origin = checkedNativeApiOrigin();
  /* What an earlier opening handed over: on Android the app it went to may still
     have been reading it when the sheet closed, so it is let go of here. */
  void forgetHanded();
  if (platform === 'ios') await Keyboard.setResizeMode({ mode: KeyboardResize.Native });
  /* On Android, registering with no Google project in the build closes the app,
     so a build says for itself which phones it can reach. */
  const told = String(import.meta.env.VITE_PUSH_PLATFORMS ?? '').split(',').includes(platform);
  return {
    ...(told ? { notices: phoneNotices(platform) } : {}),
    shared: sharedInbox(platform),
    async identity() {
      const info = await App.getInfo();
      if (info.id !== import.meta.env.VITE_APP_ID) throw new Error('The binary and bundled app identities differ.');
      return { id: info.id, name: info.name, version: info.version, platform };
    },
    credentials: {
      async get(key) { return (await SecureStorage.get({ key })).value; },
      async set(key, value) { await SecureStorage.set({ key, value }); },
      async remove(key) { await SecureStorage.remove({ key }); },
    },
    files: {
      async write(path, text) { await Filesystem.writeFile({ path: localPath(path), data: text, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true }); },
      async read(path) {
        const file = await Filesystem.readFile({ path: localPath(path), directory: Directory.Data, encoding: Encoding.UTF8 });
        if (typeof file.data !== 'string') throw new Error('Expected text metadata.');
        return file.data;
      },
      async remove(path) { await Filesystem.deleteFile({ path: localPath(path), directory: Directory.Data }); },
    },
    async health() {
      try {
        // Explicit native request for a public handshake only. Do not patch
        // fetch globally: signed uploads must keep their browser/file contract.
        const response = await CapacitorHttp.get({ url: `${origin}/api/health`, connectTimeout: 5000, readTimeout: 5000 });
        return { connected: response.status === 200 && response.data?.ok === true && response.data?.service === 'waka', origin };
      } catch { return { connected: false, origin }; }
    },
    async openBrowser(url) {
      const parsed = new URL(url);
      if (parsed.origin !== origin || parsed.username || parsed.password) throw new Error('Unexpected authorization origin.');
      await Browser.open({ url });
    },
    async openFile(url) {
      /* Only an https read with no credentials in it: a presigned original. */
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Unexpected file address.');
      await Browser.open({ url });
    },
    async handFile(blob, name) {
      if (!/^[A-Za-z0-9_-]{1,80}\.[a-z0-9]{2,5}$/.test(name)) throw new Error('Unexpected file name.');
      await forgetHanded();
      const { uri } = await Filesystem.writeFile({ path: `${HANDED}/${name}`, data: await base64(blob), directory: Directory.Cache, recursive: true });
      try {
        await Share.share({ files: [uri] });
        return 'handed';
      } catch (error) {
        if (/cancell?ed/i.test(String((error as { message?: unknown } | null)?.message ?? ''))) return 'closed';
        throw error;
      } finally { if (platform === 'ios') await forgetHanded(); }
    },
    async listenForLinks(listener) {
      const emit = (url: string, source: string) => {
        if (import.meta.env.VITE_MOBILE_DIAGNOSTICS === '1') {
          try {
            const parsed = new URL(url);
            void Filesystem.writeFile({ path: 'waka/m1/link.json', data: JSON.stringify({ source, scheme: parsed.protocol, host: parsed.hostname, path: parsed.pathname, prefix: url.split('?')[0] }), directory: Directory.Data, encoding: Encoding.UTF8, recursive: true });
          } catch { /* No raw URLs, query values or credentials in the report. */ }
        }
        listener(url);
      };
      const handle = await App.addListener('appUrlOpen', event => emit(event.url, 'event'));
      const launch = await App.getLaunchUrl();
      if (launch?.url) emit(launch.url, 'launch');
      return () => { void handle.remove(); };
    },
  };
}
