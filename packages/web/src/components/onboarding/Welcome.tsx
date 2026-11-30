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
 *      EXISTS, so each answer is HELD ON THIS DEVICE (`lib/held-answers.ts`)
 *      and nothing is sent anywhere. No model reads them, so the creature
 *      says only its scripted lines.
 *   3  "Want me to remember this?": the ways to make an account. Not now
 *      returns to the first screen and keeps the answers here.
 *
 * Once an account exists the signed-in onboarding takes over
 * (`pages/Onboarding.tsx`): it uploads the held answers, asks the name, and
 * gives the first reading, exactly as it always has.
 *
 * Guests are not made here: deployed stages keep the first visit off.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { holdAnswer, readHeldAnswers, forgetHeldClaim } from "../../lib/held-answers";
import { ONBOARDING_QUESTIONS } from "../../lib/onboarding-progress";
import { readStoredLocale, writeStoredLocale, type SupportedLocale } from "../../lib/locales";
import { CreatureStage } from "./CreatureStage";
import { RememberScreen, useReturnedError } from "./EntryScreens";
import { OnboardingIntro } from "./OnboardingIntro";
import { OnboardingQuestion, type AnswerToHold } from "./OnboardingQuestion";

type Phase =
  | { kind: "loading" }
  | { kind: "intro" }
  | { kind: "question"; index: number }
  | { kind: "remember" };

export function Welcome(): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const returnedError = useReturnedError();
  const [locale, setLocale] = useState<SupportedLocale>(readStoredLocale);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [held, setHeld] = useState(0);
  const [calling, setCalling] = useState(true);
  /* a fresh intro each time it is returned to (Not now), from its first beat */
  const [introKey, setIntroKey] = useState(0);

  /* WHAT THIS DEVICE ALREADY HOLDS. A reload mid-questions resumes at the
     next question; three held answers wait behind Begin (or, coming back
     from Apple or Google with an error, on "remember" again). */
  useEffect(() => {
    let live = true;
    void readHeldAnswers().then((rows) => {
      if (!live) return;
      setHeld(rows.length);
      if (rows.length >= ONBOARDING_QUESTIONS) setPhase(returnedError ? { kind: "remember" } : { kind: "intro" });
      else if (rows.length > 0) setPhase({ kind: "question", index: rows.length });
      else setPhase({ kind: "intro" });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseLocale = (next: SupportedLocale) => { setLocale(next); writeStoredLocale(next); };
  const afterIntro = () => setPhase(held >= ONBOARDING_QUESTIONS ? { kind: "remember" } : { kind: "question", index: held });
  const hold = (index: number) => async (answer: AnswerToHold) => {
    await holdAnswer({ index, requestId: answer.requestId, text: answer.text, prompt: answer.prompt, media: answer.media, heldAt: Date.now() });
    setHeld((count) => Math.max(count, index + 1));
  };
  /* the sign-in screen keeps any destination this visit was bounced with */
  const signIn = () => navigate({ pathname: "/login", search: location.search }, { state: location.state });

  return <CreatureStage>{render()}</CreatureStage>;

  function render(): JSX.Element {
    if (phase.kind === "intro") {
      return <OnboardingIntro key={introKey} locale={locale} onDone={afterIntro}
        welcome={{ onLocale: chooseLocale, onSignIn: signIn, beginGoesOn: held > 0 }} />;
    }
    if (phase.kind === "question") {
      return <OnboardingQuestion locale={locale} index={phase.index} profileId={null} calling={calling}
        onTouched={() => setCalling(false)} hold={hold(phase.index)}
        onSaved={() => setPhase(phase.index + 1 >= ONBOARDING_QUESTIONS ? { kind: "remember" } : { kind: "question", index: phase.index + 1 })} />;
    }
    if (phase.kind === "remember") {
      return <RememberScreen locale={locale} returnedError={returnedError}
        onNotNow={() => { forgetHeldClaim(); setIntroKey((key) => key + 1); setPhase({ kind: "intro" }); }} />;
    }
    return <main className="onb onb--lift" aria-busy="true" />;
  }
}
