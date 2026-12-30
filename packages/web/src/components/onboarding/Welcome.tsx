/**
 * ═══ ONBOARDING, BEFORE THERE IS AN ACCOUNT ══════════════════════════════
 *
 * What a signed-out visitor meets at `/onboarding` (and at `/`, which sends
 * them here). Founder, 2026-12-14, reversing 2026-11-30's "sign up as its
 * last beat": "we should make people create an account first because they
 * might not have something that's stuck with them like right now ... just
 * do the intro and then the first save ... after they create an account."
 *
 *   1  the hello: one page, with the language and the quiet sign-in line
 *   2  the ways to make an account. Not now returns to the first screen.
 *
 * Both wear the one skeleton (`Skeleton.tsx`, 2026-12-26).
 *
 * Once an account exists the signed-in onboarding takes over
 * (`pages/Onboarding.tsx`): the name, then the three questions (the first
 * saves, read by the model as every save is), then the first reading. The
 * intro passed here is not shown again (`markIntroSeenBeforeAccount`).
 *
 * Guests are not made here: deployed stages keep the first visit off.
 */
import { useLayoutEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { currentKeep, endKeep, useHeldAnswersVersion } from "../../lib/onboarding-answers";
import { useAuth } from "../../lib/auth-context";
import { letIn, useWayThrough } from "../../lib/front-door";
import { t } from "../../lib/locales";
import { markIntroSeenBeforeAccount } from "../../lib/onboarding-progress";
import { readStoredLocale, writeStoredLocale, type SupportedLocale } from "../../lib/locales";
import { CreatureStage } from "./CreatureStage";
import { RememberScreen } from "./EntryScreens";
import { Fine, QuietLine, Said } from "./Skeleton";
import { OnboardingIntro } from "./OnboardingIntro";

type Phase = { kind: "intro" } | { kind: "account" };

export function Welcome(): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const [locale, setLocale] = useState<SupportedLocale>(readStoredLocale);
  const [phase, setPhase] = useState<Phase>({ kind: "intro" });
  /* a fresh intro each time it is returned to (Not now), from its first beat */
  const [introKey, setIntroKey] = useState(0);

  const chooseLocale = (next: SupportedLocale) => { setLocale(next); writeStoredLocale(next); };
  const afterIntro = () => { markIntroSeenBeforeAccount(); setPhase({ kind: "account" }); };
  /* Begin was pressed on the hello that stood here first (`first-hello.tsx`):
     the page it opens is drawn, and takes that one's place in the same frame. */
  const through = useWayThrough();
  useLayoutEffect(() => { if (through === "account") { setLocale(readStoredLocale()); afterIntro(); } }, [through]);
  useLayoutEffect(() => { if (through === "account" && phase.kind === "account") letIn(); }, [through, phase]);
  /* the sign-in screen keeps any destination this visit was bounced with */
  const signIn = () => navigate({ pathname: "/login", search: location.search }, { state: location.state });

  /* AN ACCOUNT WAS MADE BUT THE SESSION HAS NOT ANSWERED YET (the app's
     Google sheet adopted one; asking for it kept failing): Try again asks
     again, and the other choice starts over. */
  useHeldAnswersVersion();
  const { refresh } = useAuth();
  const [asking, setAsking] = useState(false);
  const keep = currentKeep();

  return <CreatureStage>{keep?.state === "for" ? waiting() : render()}</CreatureStage>;

  function waiting(): JSX.Element {
    const say = (key: Parameters<typeof t>[1]) => t(locale, key);
    return (
      /* on the one skeleton, like every page before home (2026-12-26) */
      <main className="onb onb--lift onb-entry">
        <div className="onb-stage">
          <Said sayKey="keep-failed" line={say("onboardingKeepFailed")} lineRole="alert" />
          <div className="onb-ways">
            <button type="button" className="onb-peb onb-peb--lit" disabled={asking} onClick={() => {
              setAsking(true);
              void refresh().catch(() => null).finally(() => setAsking(false));
            }}>{say("worldRetry")}</button>
            <QuietLine>
              <button type="button" className="onb-quiet" disabled={asking} onClick={() => {
                endKeep(); setIntroKey((key) => key + 1); setPhase({ kind: "intro" });
              }}>{say("onboardingKeepWithout")}</button>
            </QuietLine>
            <Fine />
          </div>
        </div>
      </main>
    );
  }

  function render(): JSX.Element {
    if (phase.kind === "intro") {
      return <OnboardingIntro key={introKey} locale={locale} onDone={afterIntro}
        welcome={{ onLocale: chooseLocale, onSignIn: signIn }} />;
    }
    return <RememberScreen locale={locale}
      onBack={() => { setIntroKey((key) => key + 1); setPhase({ kind: "intro" }); }} />;
  }
}
