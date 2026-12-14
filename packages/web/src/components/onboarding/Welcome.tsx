/**
 * ═══ ONBOARDING, BEFORE THERE IS AN ACCOUNT ══════════════════════════════
 *
 * What a signed-out visitor meets at `/onboarding` (and at `/`, which sends
 * them here). Founder, 2026-11-30: onboarding first, sign up as its last
 * beat, and "sign in if you have an account" on the first screen.
 *
 *   1  the first intro beat, with the creature's hello, the language and
 *      the quiet sign-in line; Begin walks the other three beats (Skip works)
 *   2  the three questions, answered by writing, photo or voice. NO ACCOUNT
 *      EXISTS, so each answer is HELD IN THIS PAGE'S MEMORY
 *      (`lib/onboarding-answers.ts`) and nothing is stored or sent. No model reads them, so the creature
 *      says only its scripted lines.
 *   3  "Want me to remember this?": the ways to make an account. Not now
 *      lets the answers go and returns to the first screen.
 *
 * Once an account exists the signed-in onboarding takes over
 * (`pages/Onboarding.tsx`): it uploads the held answers, asks the name, and
 * gives the first reading, exactly as it always has.
 *
 * Guests are not made here: deployed stages keep the first visit off.
 */
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { answersLostOnReload, currentKeep, discardHeldAnswers, heldCount, holdAnswer, useHeldAnswersVersion } from "../../lib/onboarding-answers";
import { useAuth } from "../../lib/auth-context";
import { t } from "../../lib/locales";
import { CreatureSlot } from "./CreatureStage";
import { ONBOARDING_QUESTIONS } from "../../lib/onboarding-progress";
import { readStoredLocale, writeStoredLocale, type SupportedLocale } from "../../lib/locales";
import { CreatureStage } from "./CreatureStage";
import { RememberScreen } from "./EntryScreens";
import { OnboardingIntro } from "./OnboardingIntro";
import { OnboardingQuestion, type AnswerToHold } from "./OnboardingQuestion";

type Phase =
  | { kind: "intro" }
  | { kind: "question"; index: number }
  | { kind: "remember" };

export function Welcome(): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const [locale, setLocale] = useState<SupportedLocale>(readStoredLocale);
  /* WHAT THIS PAGE ALREADY HOLDS, in memory only (`onboarding-answers.ts`):
     coming back to this screen in the same page resumes; a new tab starts
     fresh, and a reload says plainly that the answers went with it. */
  const [held, setHeld] = useState(heldCount);
  const [phase, setPhase] = useState<Phase>(() => held >= ONBOARDING_QUESTIONS ? { kind: "remember" } : held > 0 ? { kind: "question", index: held } : { kind: "intro" });
  const [calling, setCalling] = useState(true);
  /* A reload took the answers this tab held: said once, never silent. */
  const [lost, setLost] = useState(() => held === 0 && answersLostOnReload());
  /* a fresh intro each time it is returned to (Not now), from its first beat */
  const [introKey, setIntroKey] = useState(0);

  const chooseLocale = (next: SupportedLocale) => { setLocale(next); writeStoredLocale(next); };
  const afterIntro = () => setPhase(held >= ONBOARDING_QUESTIONS ? { kind: "remember" } : { kind: "question", index: held });
  const hold = (index: number) => async (answer: AnswerToHold) => {
    holdAnswer({ index, requestId: answer.requestId, text: answer.text, prompt: answer.prompt, media: answer.media });
    setHeld((count) => Math.max(count, index + 1));
  };
  /* the sign-in screen keeps any destination this visit was bounced with */
  const signIn = () => navigate({ pathname: "/login", search: location.search }, { state: location.state });

  /* AN ACCOUNT WAS MADE BUT THE SESSION HAS NOT ANSWERED YET (the app's
     Google sheet adopted one; asking for it kept failing): the answers are
     bound to it, so the choices show here, and Try again asks again. */
  useHeldAnswersVersion();
  const { refresh } = useAuth();
  const [asking, setAsking] = useState(false);
  const keep = currentKeep();

  return <CreatureStage>{keep?.state === "for" ? waiting() : lost ? lostThem() : render()}</CreatureStage>;

  function lostThem(): JSX.Element {
    const say = (key: Parameters<typeof t>[1]) => t(locale, key);
    return (
      <main className="onb">
        <div className="onb-stage onb-wait">
          <CreatureSlot size="large" />
          <p className="onb-hint" role="alert">{say("onboardingAnswersLost")}</p>
          <button type="button" className="onb-go" onClick={() => { setLost(false); setIntroKey((key) => key + 1); setPhase({ kind: "intro" }); }}>
            {say("worldSaveStartAgain")}
          </button>
        </div>
      </main>
    );
  }

  function waiting(): JSX.Element {
    const say = (key: Parameters<typeof t>[1]) => t(locale, key);
    return (
      <main className="onb">
        <div className="onb-stage onb-wait">
          <CreatureSlot size="large" />
          <p className="onb-hint" role="alert">{say("onboardingKeepFailed")}</p>
          <button type="button" className="onb-go" disabled={asking} onClick={() => {
            setAsking(true);
            void refresh().catch(() => null).finally(() => setAsking(false));
          }}>{say("worldRetry")}</button>
          <button type="button" className="onb-go" disabled={asking} onClick={() => {
            discardHeldAnswers();
            setHeld(0); setIntroKey((key) => key + 1); setPhase({ kind: "intro" });
          }}>{say("onboardingKeepWithout")}</button>
        </div>
      </main>
    );
  }

  function render(): JSX.Element {
    if (phase.kind === "intro") {
      return <OnboardingIntro key={introKey} locale={locale} onDone={afterIntro}
        welcome={{ onLocale: chooseLocale, onSignIn: signIn }} />;
    }
    if (phase.kind === "question") {
      return <OnboardingQuestion locale={locale} index={phase.index} profileId={null} calling={calling}
        onTouched={() => setCalling(false)} hold={hold(phase.index)}
        onSaved={() => setPhase(phase.index + 1 >= ONBOARDING_QUESTIONS ? { kind: "remember" } : { kind: "question", index: phase.index + 1 })} />;
    }
    if (phase.kind === "remember") {
      return <RememberScreen locale={locale}
        onNotNow={() => {
          /* "I'll let these go for now": the answers are forgotten */
          discardHeldAnswers();
          setHeld(0); setIntroKey((key) => key + 1); setPhase({ kind: "intro" });
        }} />;
    }
    return <main className="onb onb--lift" aria-busy="true" />;
  }
}
