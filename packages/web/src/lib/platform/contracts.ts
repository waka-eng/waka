/** Device services used by the shared app. Native session/capture integration
 * follows in M2/M3; this foundation proves the underlying native contracts. */
export interface CredentialStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}
export interface LocalFileStore {
  write(path: string, text: string): Promise<void>;
  read(path: string): Promise<string>;
  remove(path: string): Promise<void>;
}
export interface AppIdentity {
  id: string;
  name: string;
  version: string;
  platform: 'ios' | 'android';
}
/** What the phone says about being told things. "ask": it will ask them itself. */
export type NoticePermission = 'ask' | 'yes' | 'no';
export interface PhoneNotices {
  platform: 'ios' | 'android';
  permission(): Promise<NoticePermission>;
  /** The phone's own question. Only from a press of theirs. */
  ask(): Promise<NoticePermission>;
  /** Where this phone is reached (Apple's token, or Google's on Android), now
      and again whenever it changes. `name` heads them in Android's settings. */
  register(name: string, onToken: (token: string) => void): Promise<void>;
  /** This phone is reached no more, whatever the server still holds. */
  unregister(): Promise<void>;
  /** What a pressed notice carried; the one that opened the app comes too. */
  onPress(listener: (data: unknown) => void): Promise<() => void>;
}
export interface PlatformServices {
  /** Absent in a build that nobody can tell anything (`VITE_PUSH_PLATFORMS`). */
  notices?: PhoneNotices;
  identity(): Promise<AppIdentity>;
  credentials: CredentialStore;
  files: LocalFileStore;
  health(): Promise<{ connected: boolean; origin: string }>;
  openBrowser(url: string): Promise<void>;
  /** Open a file the person asked for (a saved picture's original, through
      its presigned https read) in the in-app browser, where they save it. */
  openFile?(url: string): Promise<void>;
  /** Hand a file to the phone's own share sheet, where saving it is too. A web
      view has no download, and on Android no share of its own. "closed": they
      put the sheet away without choosing. */
  handFile(blob: Blob, name: string): Promise<'handed' | 'closed'>;
  listenForLinks(listener: (url: string) => void): Promise<() => void>;
}
