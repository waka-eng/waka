/**
 * ═══ THE HELLO — ONE PAGE ════════════════════════════════════════════════
 *
 * This was four beats on a scaled plate: a pile of tilted cards, three
 * lights over three glyphs, an orbit, a second creature walking in, each
 * with a headline of its own beside the creature's bubble, four dots that
 * filled up, and Skip. Founder, 2026-12-26: "I took screenshots of all the
 * things that look 'off'"; "The experience just isnt too great imo"; and the
 * bar, "Every single text and design component must earn its place so we
 * strip out anything not absolutely necessary."
 *
 * None of the four beats told a person anything they needed before saving:
 * home teaches saving by saving. So the intro is one page in the shared
 * frame (`Skeleton.tsx`): the creature says who it is and, in one line under
 * that, what it does. One pebble moves on. This REPLACES three earlier
 * rulings, under the founder's standing permission of the same day
 * ("Simplicity wins"):
 *
 *   2026-11 "the transition should be smooth for the 4 onboarding pages":
 *     there are no longer four pages to move between.
 *   2026-11-26 Skip and the swipe between beats ("do all 6"): with one page
 *     there is nothing to skip and nothing to swipe to.
 *   2026-12-15 "Begin hugs its word": the pebble is one width on every page.
 *
 * AND ONE SENTENCE (2026-12-27). Founder: "onboarding도 더 공감되고 이쁘고
 * 좋게 만들 수 있으면 고쳐봐"; the same day, of two things under each other,
 * "now two things to read". The hello was "Hi. I'm WAKA." over "Save what
 * stays with you.": a name nobody asked for, and an instruction before a
 * reason. It is one sentence now, and it starts from a habit a first-year
 * already has (things screenshotted and forgotten) and says the one thing
 * WAKA does with them. REPLACES "one sentence and one line" (2026-12-26)
 * for the hello; the account page keeps its line.
 *
 * Signed out (`welcome`), the quiet line under the pebble carries the only
 * way to sign in and the other language (it relabels everything, so it is
 * offered first). Signed in (the intro was not seen before the account), the
 * line is empty and the pebble says Start.
 */
import { supportedLocales, t, type SupportedLocale } from "../../lib/locales";
import type { MessageKey } from "../../lib/i18n";
import { Fine, QuietLine, Said } from "./Skeleton";

export interface IntroWelcome {
  onLocale: (locale: SupportedLocale) => void;
  onSignIn: () => void;
}

export function OnboardingIntro({ locale, onDone, welcome }: { locale: SupportedLocale; onDone: () => void; welcome?: IntroWelcome }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  return (
    <main className="onb onb--lift onb-entry">
      <div className="onb-stage">
        <Said sayKey={`hello-${locale}`} line={say("onboardingHello")} />
        <div className="onb-ways">
          <button type="button" className="onb-peb onb-peb--lit" onClick={onDone}>
            {say(welcome ? "onboardingBegin" : "onboardingStart")}
          </button>
          <QuietLine>
            {welcome ? <button type="button" className="onb-quiet" onClick={welcome.onSignIn}>{say("onboardingSignInLine")}</button> : null}
            {welcome ? supportedLocales.filter(option => option.code !== locale).map(option => (
              /* named in its own words: the language you would switch to */
              <button key={option.code} type="button" className="onb-quiet" lang={option.code}
                aria-label={`${say("profileLanguageLabel")}: ${option.nativeLabel}`}
                onClick={() => welcome.onLocale(option.code)}>{option.nativeLabel}</button>
            )) : null}
          </QuietLine>
          <Fine />
        </div>
      </div>
    </main>
  );
}
