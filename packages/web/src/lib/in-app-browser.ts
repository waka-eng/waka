/**
 * A LINK OPENED INSIDE ANOTHER APP. KakaoTalk, Instagram, Threads and their
 * like show a page in a browser of their own, and Google refuses to sign in
 * there (its "disallowed_useragent" rule for embedded browsers). So a door
 * standing in one offers the way out to a real browser
 * (`components/OpenElsewhere.tsx`): lit where the app is known to open one
 * (`opensABrowser`), and quiet beside email where it is not.
 *
 * Read in this page to choose what it shows, and told to nobody: which app
 * somebody came from is not sent, counted or kept.
 */
import { isMobileBuild } from "./platform";

export type InApp = "kakao" | "other" | null;
/* `Barcelona` is Threads. An app that names itself in none of these is still
   told by the shape of its agent: a bare web view has no `Safari/` on an
   iPhone, and says `; wv)` on Android. */
const OTHERS = /\b(?:Instagram|Barcelona|FBAN|FBAV|FB_IAB|NAVER\(inapp|DaumApps|everytimeApp|Line\/|BytedanceWebview|musical_ly|Snapchat|Twitter for iPhone|LinkedInApp)/i;

export function inAppBrowser(agent: string | undefined = typeof navigator === "undefined" ? undefined : navigator.userAgent): InApp {
  const says = agent ?? "";
  if (/\bKAKAOTALK\b/i.test(says)) return "kakao";
  if (OTHERS.test(says) || /; wv\)/.test(says)) return "other";
  return /\b(?:iPhone|iPad|iPod)\b.*AppleWebKit/.test(says) && !/Safari\//.test(says) ? "other" : null;
}

/** Where this page stands now. WAKA's own app and a page put on the home
    screen are web views too, and Google signs in from both. */
export function insideAnApp(): InApp {
  if (isMobileBuild) return null;
  if (typeof navigator !== "undefined" && (navigator as { standalone?: boolean }).standalone) return null;
  return inAppBrowser();
}

/** IS THE WAY OUT THE LIT ONE (2026-12-30; nearly all of 150 students arrive in
    KakaoTalk). Its own address for "open outside" is the one known way that
    holds on both kinds of phone. On Android the rest are asked by an intent,
    which some of them drop without a word, and on an iPhone they have none:
    there the lit press would be one that may do nothing, so email leads. */
export const opensABrowser = (inside: InApp = insideAnApp()): boolean => inside === "kakao";

/** An address that opens `url` in the phone's own browser, or null where the
    app gives no such way (every one but KakaoTalk, on an iPhone). */
export function wayToARealBrowser(url: string, inside: InApp = insideAnApp(), agent: string = navigator.userAgent): string | null {
  if (!inside) return null;
  if (inside === "kakao") return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  if (/Android/i.test(agent)) {
    const at = new URL(url);
    /* No browser is named, so it is the one the person chose. What is after a `#` goes along: the
       phone reads the intent from the last one (`Intent.parseUri`). */
    return `intent://${at.host}${at.pathname}${at.search}${at.hash}#Intent;scheme=${at.protocol.slice(0, -1)};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
  }
  return null;
}
