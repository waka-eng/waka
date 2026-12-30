/**
 * THE APP IS DRAWN ONCE IT CAN SPEAK (2026-12-30). Its language left with the
 * document (`i18n/words.ts`). When that file hangs or fails the app stands in the
 * other one, and what waits on the device starts to go. When neither came there is
 * one plain line in both and a press that opens WAKA again, never a blank page; if
 * a language lands after all, the app takes the line's place.
 */
import { createRoot } from "react-dom/client";

import { readStoredLocale, supportedLocaleValues, type SupportedLocale } from "./i18n";
import hello from "./i18n/messages/hello.json";
import { anyWords, bringTheRest, wordsForThisVisit } from "./i18n/words";

/** The hello's few sentences, which are part of the app and no file that can fail. */
const say = (locale: SupportedLocale, key: "notReached" | "worldRetry") => hello[locale][key];

function NoWords(): JSX.Element {
  const mine = readStoredLocale(), both = [mine, ...supportedLocaleValues.filter((one) => one !== mine)];
  return (
    <main className="login-shell">
      <section className="login-card" role="alert">
        {both.map((one) => <p key={one} className="login-subtitle" lang={one}>{say(one, "notReached")}</p>)}
        <p className="login-footer">
          <button className="login-link" type="button" onClick={() => window.location.reload()}>
            {both.map((one, at) => <span key={one} lang={one}>{at ? " · " : ""}{say(one, "worldRetry")}</span>)}
          </button>
        </p>
      </section>
    </main>
  );
}

export async function standUp(at: HTMLElement, app: () => JSX.Element): Promise<void> {
  const root = createRoot(at), draw = () => root.render(app());
  try { await wordsForThisVisit(); } catch {
    root.render(<NoWords />);
    /* One that hangs can still land. One that failed is asked for once more, then the press is the way. */
    try { await anyWords(); } catch { return; }
  }
  draw();
  bringTheRest(draw);
}
