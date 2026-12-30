/**
 * ═══ THE SECRET, ON TWO REAL PHONES (`/secret/try`) ════════════════════════
 *
 * One address, opened on the phones of two friends who are standing together.
 * No sign-in, no server, nothing sent and nothing kept: the same bubble, the
 * same file and the same body as home's (`SecretAsk`, `Companion`), and after
 * it "again", which is another of the six.
 *
 * NOT IN PRODUCTION, AND NOT CLOSED THERE EITHER: ABSENT (`main.tsx`,
 * `secret-absent.test`), as the film's page is.
 */
import { useRef, useState } from "react";

import { Companion, type CompanionHandle } from "../components/Companion";
import { shapePage } from "../character/shapes";
import { CREATURE_PRESENT } from "../character/sizes";
import { SecretAsk } from "../components/SecretAsk";
import { BreathWords } from "../components/BreathWords";
import { BubbleActs, useUnderWaka } from "../components/UnderWaka";
import { readStoredLocale } from "../lib/locales";

const WORDS = {
  ko: { over: "여기까지예요.\n저장된 건 없어요.", again: "한 번 더" },
  en: { over: "That is all of it.\nNothing was saved.", again: "Again" },
};

export default function SecretTry(): JSX.Element {
  const [step, setStep] = useState<"ask" | "going" | "over">("ask");
  const [under, wrap] = useUnderWaka();
  const creature = useRef<CompanionHandle | null>(null);
  const locale = readStoredLocale(), say = WORDS[locale.startsWith("ko") ? "ko" : "en"];
  return wrap(
    <main className="waka-secret-try" lang={locale}>
      <div className="jar-char-bubble-body waka-ground-bubble">
        {step === "over" ? <>
          <span className="jar-char-bubble-reading"><BreathWords text={say.over} /></span>
          <BubbleActs><button type="button" className="jar-char-bubble-act" onClick={() => setStep("going")}>{say.again}</button></BubbleActs>
        </> : <SecretAsk locale={locale} going={step === "going"} alone shape={kind => creature.current?.body((...body) => shapePage(kind, ...body))}
          onSee={() => setStep("going")} onWrite={() => setStep("over")} onLater={() => setStep("over")} />}
      </div>
      <Companion size={CREATURE_PRESENT} handle={creature} fine={3} />
      {under}
    </main>
  );
}
