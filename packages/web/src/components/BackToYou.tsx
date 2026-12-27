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
 *   · tonight's line (plan F1): one line about the day, written in the
 *     evening from that day's saves, answered the same way. An evening with
 *     nothing to say leaves the line before it.
 * Nothing is drawn for a part with nothing to say.
 *
 * WAKA SAYS IT (2026-12-25): the creature stands over what comes back, puts
 * its glasses on while it reads the week, and lights when the reading lands,
 * which comes into focus a phrase at a time because the student asked for
 * it. The line is the largest thing here; the saves under it are quiet.
 */
import { useEffect, useRef, useState } from "react";

import { answerTonightLine, answerWeekReading, askWeekReading, readTonightLine, readWeekReading, type ApiTonightLine, type ApiWeekReading, type ApiWeekVerdict } from "../lib/api/cohorts";
import { t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { BreathWords } from "./BreathWords";
import { Companion } from "./Companion";
import { SaveBecame } from "./SaveBecame";
import { CREATURE_PRESENT } from "../character/sizes";

type Ask = "idle" | "reading" | "too_few" | "unavailable";

const WEEK_READING_LOOK_MS = 3_000;
const WEEK_READING_LOOKS = 20;

export function BackToYou({ scope, locale, lastSaveId, cohortId, readNow = false, onSeen }: { scope: ProfileStorageScope; locale: SupportedLocale; lastSaveId: string | null; cohortId: string | null;
  /** They asked for the reading where it was offered, after a save: it is asked for on arriving. */ readNow?: boolean;
  /** Tonight's line now stands in front of them. */ onSeen?: (lineId: string) => void }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [reading, setReading] = useState<ApiWeekReading | null>(null);
  const [tonight, setTonight] = useState<ApiTonightLine | null>(null);
  const [ask, setAsk] = useState<Ask>("idle");
  /** The reading that landed while the student waited for it: it arrives; one already there just stands. */
  const [arrived, setArrived] = useState<{ id: string; nth: number } | null>(null);

  useEffect(() => {
    if (!cohortId) return;
    const controller = new AbortController();
    void readWeekReading(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setReading(found); })
      .catch(() => { if (!controller.signal.aborted) setReading(null); });
    void readTonightLine(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) { setTonight(found); if (found) onSeen?.(found.id); } })
      .catch(() => { if (!controller.signal.aborted) setTonight(null); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `onSeen` is told once, by this read
  }, [cohortId, scope.profileId]);
  const askedNow = useRef(false);
  useEffect(() => {
    if (!readNow || askedNow.current) return;
    askedNow.current = true;
    void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one press, one ask
  }, [readNow]);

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
        if (found && found.id !== before) { setReading(found); setArrived((was) => ({ id: found.id, nth: (was?.nth ?? 0) + 1 })); setAsk("idle"); return; }
      }
      setAsk("unavailable");
    } catch { setAsk("idle"); /* pressing again is the retry */ }
  };
  const answer = async (verdict: ApiWeekVerdict, novelty: "knew" | "new" | null) => {
    if (!cohortId || !reading) return;
    try { setReading(await answerWeekReading(cohortId, reading.id, verdict, novelty)); }
    catch { /* the reading stays; pressing again is the retry */ }
  };
  const answerTonight = async (verdict: ApiWeekVerdict, novelty: "knew" | "new" | null) => {
    if (!cohortId || !tonight) return;
    try { setTonight(await answerTonightLine(cohortId, tonight.id, verdict, novelty)); }
    catch { /* the line stays; pressing again is the retry */ }
  };

  return (
    <div className="waka-back-to-you" data-back-to-you>
      <div className="waka-back-being"><Companion size={CREATURE_PRESENT} glasses={ask === "reading"} thinking={ask === "reading"} flareKey={arrived?.nth ?? 0} /></div>
      {lastSaveId ? <SaveBecame id={lastSaveId} profileId={scope.profileId} locale={locale} follow asks={!tonight || Boolean(tonight.verdict)} /> : null}
      {tonight ? (
        <section className="waka-back-reading" data-tonight aria-label={say("backTonightLabel")}>
          <span className="waka-became-what">{say("backTonightLabel")}</span>
          <Said said={tonight} locale={locale} onAnswer={(verdict, novelty) => void answerTonight(verdict, novelty)} />
        </section>
      ) : null}
      {cohortId ? (
        <section className="waka-back-reading" data-reading aria-label={say("backWeekLabel")} aria-busy={ask === "reading"}>
          {reading ? (
            <>
              <span className="waka-became-what">{say("backWeekLabel")}</span>
              <Said said={reading} arriving={arrived?.id === reading.id} locale={locale} onAnswer={(verdict, novelty) => void answer(verdict, novelty)} />
              {reading.newer && ask !== "reading" ? <button type="button" className="waka-back-act" data-act="read-again" onClick={() => void read()}>{say("backWeekAgain")}</button> : null}
            </>
          ) : ask === "reading" ? null : (
            <button type="button" className="waka-week-ask" data-act="read-week" onClick={() => void read()}>{say("backWeekAsk")}</button>
          )}
          {ask === "reading" ? <p className="waka-back-reading-wait" role="status" data-reading-now>{say("backWeekReading")}</p> : null}
          {ask === "too_few" ? <p className="waka-back-reading-wait" data-reading-wait>{say("backWeekTooFew")}</p> : null}
          {ask === "unavailable" ? <p className="waka-back-reading-wait" data-reading-wait>{say("backWeekLater")}</p> : null}
        </section>
      ) : null}
    </div>
  );
}

/** A line about the student, the saves it rests on, and their answer to it. */
function Said({ said, arriving = false, locale, onAnswer }: { arriving?: boolean; said: Pick<ApiWeekReading, "body" | "saves" | "verdict" | "novelty">; locale: SupportedLocale; onAnswer: (verdict: ApiWeekVerdict, novelty: "knew" | "new" | null) => void }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { verdict, novelty } = said;
  return (
    <>
      <p className={`waka-back-reading-line${arriving ? " waka-back-reading-line--arriving" : ""}`} lang={textLang(said.body)}><BreathWords text={said.body} /></p>
      {said.saves.length ? (
        <ul className="waka-back-reading-saves" aria-label={say("backWeekFrom")} data-reading-saves>
          {said.saves.map((save) => <li key={save.id}><span lang={textLang(save.text)}>{save.text}</span>{save.talk ? <span className="waka-back-reading-talk" lang={textLang(save.talk)}>{save.talk}</span> : null}</li>)}
        </ul>
      ) : null}
      <div className="waka-back-reading-row">
        <button type="button" className="waka-back-act" data-act="yes" aria-pressed={verdict === "true"} onClick={() => onAnswer("true", null)}>{say("worldClaimTrue")}</button>
        <button type="button" className="waka-back-act" data-act="partly" aria-pressed={verdict === "partly"} onClick={() => onAnswer("partly", null)}>{say("backPartly")}</button>
        <button type="button" className="waka-back-act" data-act="not-me" aria-pressed={verdict === "not_true"} onClick={() => onAnswer("not_true", null)}>{say("backNotMe")}</button>
      </div>
      {verdict === "true" || verdict === "partly" ? (
        <div className="waka-back-reading-row">
          <button type="button" className="waka-back-act" data-act="knew" aria-pressed={novelty === "knew"} onClick={() => onAnswer(verdict, "knew")}>{say("backKnew")}</button>
          <button type="button" className="waka-back-act" data-act="new" aria-pressed={novelty === "new"} onClick={() => onAnswer(verdict, "new")}>{say("backNew")}</button>
        </div>
      ) : null}
    </>
  );
}
