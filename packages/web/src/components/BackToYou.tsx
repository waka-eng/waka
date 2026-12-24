/**
 * ═══ BACK TO YOU (goal `the-week-comes-home`, task E3) ════════════════════
 *
 * One stream under the save, each part answerable where it stands:
 *   · what the last save became: the creature's line and who else kept the
 *     same thing (`SaveBecame`, which also asks who else);
 *   · the week's reading (plan F2; audit 2026-12-23 finding 4): one sentence
 *     about the student, written when they ask, from every save they kept
 *     this week, never from signals, and shown with the saves it rests on.
 *     Yes, Partly or Not me first; after a Yes or a Partly, whether it was
 *     known or new (ruling 5, D1). One answer per reading, on the server, so
 *     outcome 1 is countable per cohort; pressing again replaces it.
 * Tonight's line (task F) and the week join this stream when they exist.
 * Nothing is drawn for a part with nothing to say.
 */
import { useEffect, useState } from "react";

import { answerWeekReading, askWeekReading, readWeekReading, type ApiWeekReading, type ApiWeekVerdict } from "../lib/api/cohorts";
import { t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { SaveBecame } from "./SaveBecame";

type Ask = "idle" | "reading" | "too_few" | "unavailable";

const WEEK_READING_LOOK_MS = 3_000;
const WEEK_READING_LOOKS = 20;

export function BackToYou({ scope, locale, lastSaveId, cohortId }: { scope: ProfileStorageScope; locale: SupportedLocale; lastSaveId: string | null; cohortId: string | null }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [reading, setReading] = useState<ApiWeekReading | null>(null);
  const [ask, setAsk] = useState<Ask>("idle");

  useEffect(() => {
    if (!cohortId) return;
    const controller = new AbortController();
    void readWeekReading(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setReading(found); })
      .catch(() => { if (!controller.signal.aborted) setReading(null); });
    return () => controller.abort();
  }, [cohortId, scope.profileId]);

  const read = async () => {
    if (!cohortId || ask === "reading") return;
    setAsk("reading");
    try {
      const { outcome, reading: next } = await askWeekReading(cohortId);
      if (next) setReading(next);
      if (outcome !== "asked") { setAsk(outcome === "too_few" || outcome === "unavailable" ? outcome : "idle"); return; }
      /* Written by the queue: look again until a new reading lands. None in
         a minute is "try again soon", never an error. */
      const before = next?.id ?? null;
      for (let tries = 0; tries < WEEK_READING_LOOKS; tries++) {
        await new Promise((done) => setTimeout(done, WEEK_READING_LOOK_MS));
        const found = await readWeekReading(cohortId).catch(() => null);
        if (found && found.id !== before) { setReading(found); setAsk("idle"); return; }
      }
      setAsk("unavailable");
    } catch { setAsk("idle"); /* pressing again is the retry */ }
  };
  const answer = async (verdict: ApiWeekVerdict, novelty: "knew" | "new" | null = null) => {
    if (!cohortId || !reading) return;
    try { setReading(await answerWeekReading(cohortId, reading.id, verdict, novelty)); }
    catch { /* the reading stays; pressing again is the retry */ }
  };

  const verdict = reading?.verdict ?? null;
  return (
    <div className="waka-back-to-you" data-back-to-you>
      {lastSaveId ? <SaveBecame id={lastSaveId} profileId={scope.profileId} locale={locale} /> : null}
      {cohortId ? (
        <section className="waka-back-reading" data-reading aria-label={say("backWeekLabel")} aria-busy={ask === "reading"}>
          {reading ? (
            <>
              <p className="waka-back-reading-line" lang={textLang(reading.body)}>{reading.body}</p>
              {reading.saves.length ? (
                <ul className="waka-back-reading-saves" aria-label={say("backWeekFrom")} data-reading-saves>
                  {reading.saves.map((save) => <li key={save.id} lang={textLang(save.text)}>{save.text}</li>)}
                </ul>
              ) : null}
              <div className="waka-back-reading-row">
                <button type="button" className="waka-back-act" data-act="yes" aria-pressed={verdict === "true"} onClick={() => void answer("true")}>{say("worldClaimTrue")}</button>
                <button type="button" className="waka-back-act" data-act="partly" aria-pressed={verdict === "partly"} onClick={() => void answer("partly")}>{say("backPartly")}</button>
                <button type="button" className="waka-back-act" data-act="not-me" aria-pressed={verdict === "not_true"} onClick={() => void answer("not_true")}>{say("backNotMe")}</button>
              </div>
              {verdict === "true" || verdict === "partly" ? (
                <div className="waka-back-reading-row">
                  <button type="button" className="waka-back-act" data-act="knew" aria-pressed={reading.novelty === "knew"} onClick={() => void answer(verdict, "knew")}>{say("backKnew")}</button>
                  <button type="button" className="waka-back-act" data-act="new" aria-pressed={reading.novelty === "new"} onClick={() => void answer(verdict, "new")}>{say("backNew")}</button>
                </div>
              ) : null}
              {reading.newer ? <button type="button" className="waka-back-act" data-act="read-again" onClick={() => void read()}>{say("backWeekAgain")}</button> : null}
            </>
          ) : (
            <button type="button" className="waka-back-act" data-act="read-week" onClick={() => void read()}>{say("backWeekAsk")}</button>
          )}
          {ask === "too_few" ? <p className="waka-back-reading-wait" data-reading-wait>{say("backWeekTooFew")}</p> : null}
          {ask === "unavailable" ? <p className="waka-back-reading-wait" data-reading-wait>{say("backWeekLater")}</p> : null}
        </section>
      ) : null}
    </div>
  );
}
