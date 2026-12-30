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
/** One thing another app shared to WAKA, waiting in the app's own folder. */
export interface SharedShare {
  id: string; title: string; text: string; url?: string; left?: string; missed?: string;
  pictures: Array<{ path: string; name: string; type: string }>;
}
/** WAKA in the phone's share menu (`android/…/SharedInPlugin.java`, `ios/App/ShareToWaka`). */
export interface SharedInbox {
  /** The first first. Each stays until `done`. */
  take(): Promise<SharedShare[]>;
  read(picture: SharedShare['pictures'][number]): Promise<File>;
  done(id: string): Promise<void>;
  /** Signed out: nothing waits here for anybody. */
  forget(): Promise<void>;
  /** Who is signed in: what waited for somebody else goes. */
  belongTo(account: string): Promise<void>;
  /** Nobody is signed in: no picture is kept on the phone, and an iPhone keeps nothing. What was shared
      while somebody was goes, words too; true when something did. */
  nobody(): Promise<boolean>;
  /** Android: choosing WAKA opens it. An iPhone leaves it closed. */
  opens: boolean;
  /** Android opens WAKA with it, already open or not. */
  onCame(listener: () => void): Promise<() => void>;
}
export interface PlatformServices {
  shared: SharedInbox;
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
