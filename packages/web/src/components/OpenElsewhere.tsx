/**
 * THE WAY OUT OF ANOTHER APP'S BROWSER (`lib/in-app-browser.ts`), and what it
 * is good for. It stands where Google's pebble would be a press that ends on
 * Google's own refusal: lit in KakaoTalk with email as the quiet words under
 * it, quiet above the email fields everywhere else.
 *
 * One act: it opens this same page in a real browser where the app lets
 * a page do that, and copies the address where it does not. No app answers
 * whether it opened, so the way by hand is said after the press.
 */
import { useState } from "react";
import { insideAnApp, wayToARealBrowser } from "../lib/in-app-browser";
import { t, type SupportedLocale } from "../lib/locales";

export function OpenElsewhere({ locale, path, hash = "", stay = false, main = false, said = false, alone = false }: {
  locale: SupportedLocale;
  /** The page to open there; this one when absent. */
  path?: string;
  /** What only the browser being opened is told, after the `#`; never part of an address that is copied. */
  hash?: string;
  /** It is the page's one lit act. */
  main?: boolean;
  /** WAKA's bubble has said why. */
  said?: boolean;
  /** No email to go on with here (`pages/HomeScreen`). */
  alone?: boolean;
  /** What was typed lives only in this page, so leaving is not offered. */
  stay?: boolean;
}): JSX.Element | null {
  const [pressed, setPressed] = useState<"opened" | "copied" | "by-hand" | null>(null);
  const inside = insideAnApp();
  if (!inside) return null;
  if (stay) return <p className="onb-ways-hint" data-in-app>{t(locale, "inAppStay")}</p>;
  const url = new URL(path ?? `${window.location.pathname}${window.location.search}`, window.location.origin).href;
  const out = wayToARealBrowser(url + hash, inside);
  /* called in the press itself: an iPhone lets nothing be copied later */
  const copy = () => { try { navigator.clipboard.writeText(url).then(() => setPressed("copied"), () => setPressed("by-hand")); } catch { setPressed("by-hand"); } };
  const act = main ? "onb-peb onb-peb--lit" : "onb-quiet";
  const after = pressed === "opened" ? t(locale, alone ? "inAppOpened" : "inAppOpenedOrEmail") : pressed === "copied" ? t(locale, "inAppCopied") : !out && !pressed ? t(locale, "inAppMenu") : null;
  /* Over a lit press, what comes after it takes the place of why: under it, it pushed
     the button up from under the finger (47px at 390x844). */
  const above = main && !said;
  return (
    <div className="onb-ways-hint" data-in-app>
      {said ? null : <p role={above ? "status" : undefined}>{above && after ? after : t(locale, "inAppWhy")}</p>}
      {out
        ? <a className={act} data-act="open-elsewhere" href={out} onClick={() => setPressed("opened")}>{t(locale, "inAppOpen")}</a>
        : <button type="button" className={act} data-act="copy-address" onClick={copy}>{t(locale, "inAppCopy")}</button>}
      {above ? null : <p role="status">{after}
        {pressed === "by-hand" ? <span className="onb-address">{url}</span> : null}</p>}
    </div>
  );
}
