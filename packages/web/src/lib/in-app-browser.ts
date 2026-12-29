/**
 * A LINK OPENED INSIDE ANOTHER APP. KakaoTalk, Instagram, Threads and their
 * like show a page in a browser of their own, and Google refuses to sign in
 * there (its "disallowed_useragent" rule for embedded browsers). So a door
 * that is standing in one asks for email, says why, and says the way out to a
 * real browser (`components/OpenElsewhere.tsx`).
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

/** An address that opens `url` in the phone's own browser, or null where the
    app gives no such way (every one but KakaoTalk, on an iPhone). */
export function wayToARealBrowser(url: string, inside: InApp = insideAnApp(), agent: string = navigator.userAgent): string | null {
  if (!inside) return null;
  if (/Android/i.test(agent)) {
    const at = new URL(url);
    /* no browser is named, so it is the one the person chose */
    return `intent://${at.host}${at.pathname}${at.search}#Intent;scheme=${at.protocol.slice(0, -1)};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
  }
  return inside === "kakao" ? `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}` : null;
}
