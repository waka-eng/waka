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
 * AND IT SHOWS INSTEAD OF TELLING (2026-12-28). A stranger pressed six times
 * and typed four things before WAKA said anything of its own, so what it does
 * is done here once, on two saves anybody could have made: the first, the
 * second, their shared word lights, and WAKA says what joins them. The line
 * over them says whose they are not: these are the kind of thing to save. It
 * plays once and holds; the button never waits for it. REPLACES the sentence
 * about what WAKA does.
 *
 * AND THE PROMISE IS THE PICTURE OF THE MOMENT (2026-12-29). Three people told
 * nothing could not say what WAKA is from here; one understood on the page where
 * two of their own stand with a light between them. The light stands here too, so
 * what is promised and what happens look alike.
 *
 * AND WHAT WAKA SAYS HERE IS SAID AS IT SAYS IT AT HOME (founder, 2026-12-30): as the
 * person's own thought, flat, with no "maybe". Held in `old-form.test.ts`.
 *
 * Signed out (`welcome`), the quiet line under the pebble carries the only
 * way to sign in and the other language (it relabels everything, so it is
 * offered first). Signed in (the intro was not seen before the account), the
 * line is empty and the pebble says Start.
 */
import { Fragment, useEffect, useState } from "react";

import { supportedLocales, t, type SupportedLocale } from "../../lib/i18n";
import type { MessageKey } from "../../lib/i18n";
import type { Way } from "../../lib/front-door";
import { SaveWords } from "../SaveWords";
import { useHeard } from "./CreatureStage";
import { Fine, QuietLine, Said } from "./Skeleton";

export interface IntroWelcome {
  onLocale: (locale: SupportedLocale) => void;
  onSignIn: () => void;
}

/** An example as the catalogue writes it, the words the two share in [ ]. */
function example(written: string) {
  const [before = "", text = "", after = ""] = written.split(/[[\]]/u);
  return { text: before + text + after, lit: [{ text, start: before.length, end: before.length + text.length }] };
}

/* Told once a visit: back from signing in, or in the other language, the
   whole of it is simply there. */
let told = false;

/** What was pressed, and the lights in its place while what it opens is coming. */
function Heard({ waits, children }: { waits: boolean; children: string }): JSX.Element {
  if (!waits) return <>{children}</>;
  return <span className="onb-heard"><span>{children}</span><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span></span>;
}

export function OnboardingIntro({ locale, onDone, welcome, waitsFor = null, trouble = false }: { locale: SupportedLocale; onDone: () => void; welcome?: IntroWelcome; /** Pressed, and what it opens is still coming (`first-hello.tsx`): WAKA hops at once, and then the lights stand where the press was. */ waitsFor?: Way | null; /** What was pressed could not be had: WAKA says so, and the act is to try again. */ trouble?: boolean }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const busy = waitsFor !== null;
  useHeard(busy);
  const [tells, setTells] = useState(() => !told);
  useEffect(() => { told = true; }, []);
  const shown = [example(say("onboardingShownFirst")), example(say("onboardingShownSecond"))];
  return (
    <main className="onb onb--lift onb-entry">
      <div className="onb-stage">
        <Said sayKey={`${trouble ? "missed" : "hello"}-${locale}`} line={say(trouble ? "notReached" : "onboardingHello")} lineRole={trouble ? "alert" : undefined} over={trouble ? null :
          <div className="onb-shown" data-tells={tells ? "" : undefined}>
            <p id="onb-shown-of">{say("onboardingShownOf")}</p>
            <ul aria-labelledby="onb-shown-of">
              {shown.map((one, at) => <Fragment key={at}>
                {at ? <li className="waka-line-light" aria-hidden="true" /> : null}
                <li><SaveWords {...one} /></li>
              </Fragment>)}
            </ul>
          </div>
        } />
        <div className="onb-ways">
          <button type="button" className="onb-peb onb-peb--lit" disabled={busy} aria-busy={waitsFor === "account" || undefined} onClick={onDone}>
            <Heard waits={waitsFor === "account"}>{say(trouble ? "worldRetry" : welcome ? "onboardingBegin" : "onboardingStart")}</Heard>
          </button>
          <QuietLine>
            {welcome ? <button type="button" className="onb-quiet" disabled={busy} aria-busy={waitsFor === "sign-in" || undefined} onClick={welcome.onSignIn}><Heard waits={waitsFor === "sign-in"}>{say("onboardingSignInLine")}</Heard></button> : null}
            {welcome ? supportedLocales.filter(option => option.code !== locale).map(option => (
              /* named in its own words: the language you would switch to */
              <button key={option.code} type="button" className="onb-quiet" lang={option.code} disabled={busy}
                aria-label={`${say("profileLanguageLabel")}: ${option.nativeLabel}`}
                onClick={() => { setTells(false); welcome.onLocale(option.code); }}>{option.nativeLabel}</button>
            )) : null}
          </QuietLine>
          <Fine />
        </div>
      </div>
    </main>
  );
}
