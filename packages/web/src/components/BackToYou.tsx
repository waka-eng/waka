/**
 * ═══ BACK TO YOU (goal `the-week-comes-home`, task E3) ════════════════════
 *
 * One stream under the save, each part answerable where it stands:
 *   · what the last save became: the creature's line and who else kept the
 *     same thing (`SaveBecame`, which also asks who else);
 *   · the reading: one sentence from "On your mind" with its two questions.
 *     Yes, Partly or Not me first; after a Yes or a Partly, whether it was
 *     known or new (ruling 5, D1). An answered reading gives way to the next.
 * Tonight's line (task F) and the week join this stream when they exist.
 * Nothing is drawn for a part with nothing to say.
 */
import { useEffect, useState } from "react";

import { answerNovelty, createFeedback, type ApiFeedbackValue } from "../lib/api/feedback";
import { fetchTopOfMind, type ApiTopOfMindEntry } from "../lib/api/top-of-mind";
import { t, type SupportedLocale } from "../lib/i18n";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { SaveBecame } from "./SaveBecame";

type Step = { kind: "ask" } | { kind: "novelty"; feedbackId: string } | { kind: "done" };

function answered(scope: ProfileStorageScope): string[] {
  try { const ids = JSON.parse(readProfileText(scope, "weekAnswered") ?? "[]") as unknown; return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []; }
  catch { return []; }
}

export function BackToYou({ scope, locale, lastSaveId }: { scope: ProfileStorageScope; locale: SupportedLocale; lastSaveId: string | null }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [reading, setReading] = useState<ApiTopOfMindEntry | null>(null);
  const [step, setStep] = useState<Step>({ kind: "ask" });
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const done = new Set(answered(scope));
    void fetchTopOfMind({}, controller.signal)
      .then((mind) => {
        if (controller.signal.aborted) return;
        setReading(mind?.entries.find((entry) => !entry.dismissed && entry.body.trim() && !done.has(entry.id)) ?? null);
        setStep({ kind: "ask" });
      })
      .catch(() => { if (!controller.signal.aborted) setReading(null); });
    return () => controller.abort();
  }, [scope, turn]);

  const settle = (id: string) => {
    writeProfileText(scope, "weekAnswered", JSON.stringify([...answered(scope), id].slice(-200)));
  };
  const verdict = async (value: ApiFeedbackValue) => {
    if (!reading) return;
    try {
      const feedback = await createFeedback({ targetType: "top_of_mind_entry", targetId: reading.id, value });
      settle(reading.id);
      setStep(value === "not_true" ? { kind: "done" } : { kind: "novelty", feedbackId: feedback.id });
    } catch { /* the reading stays; pressing again is the retry */ }
  };
  const novelty = async (answer: "knew" | "new") => {
    if (step.kind !== "novelty") return;
    try { await answerNovelty(step.feedbackId, answer); } catch { /* the verdict is kept; this answer is the optional half */ }
    setStep({ kind: "done" });
  };

  return (
    <div className="waka-back-to-you" data-back-to-you>
      {lastSaveId ? <SaveBecame id={lastSaveId} profileId={scope.profileId} locale={locale} /> : null}
      {reading ? (
        <section className="waka-back-reading" data-reading aria-label={say("backReadingLabel")}>
          <p className="waka-back-reading-line" lang={textLang(reading.body)}>{reading.body}</p>
          {step.kind === "ask" ? (
            <div className="waka-back-reading-row">
              <button type="button" className="waka-back-act" data-act="yes" onClick={() => void verdict("true")}>{say("worldClaimTrue")}</button>
              <button type="button" className="waka-back-act" data-act="partly" onClick={() => void verdict("partly")}>{say("backPartly")}</button>
              <button type="button" className="waka-back-act" data-act="not-me" onClick={() => void verdict("not_true")}>{say("backNotMe")}</button>
            </div>
          ) : step.kind === "novelty" ? (
            <div className="waka-back-reading-row">
              <button type="button" className="waka-back-act" data-act="knew" onClick={() => void novelty("knew")}>{say("backKnew")}</button>
              <button type="button" className="waka-back-act" data-act="new" onClick={() => void novelty("new")}>{say("backNew")}</button>
            </div>
          ) : (
            <button type="button" className="waka-back-act" data-act="next" onClick={() => setTurn((n) => n + 1)}>{say("backNext")}</button>
          )}
        </section>
      ) : null}
    </div>
  );
}
