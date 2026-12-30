/**
 * ═══ WHAT WAKA SAYS ABOUT THE WEEK, ONE LINE AT A TIME (2026-12-28) ═══════
 *
 * The cohort's week had a place called "Back to you": the creature, then
 * tonight's line and the week's reading one under the other, each a large
 * sentence with its answers as loose grey words (audit COH-01: "two 30px
 * statements stacked ... three 15px grey answer words"). Founder, 2026-12-27,
 * of home: "now two things to read". A sentence at rest stands alone.
 *
 * So it is the form every question the creature asks already has: ONE bubble
 * over the creature, the sentence at the one reading size, and the answers in
 * the bubble's foot, the yes in full ink, the others quiet. When there are
 * two lines (this evening's, the week's) the dots under the creature step
 * between them, as home's do; one line draws none.
 *
 * THE BUBBLE IS ITS LABEL AND THE SENTENCE (founder, 2026-12-30: "the speech
 * bubble should just be the speech bubble"; "still label this as like what type
 * of thing it is"). The three answers stand under WAKA, one press away, because
 * January reads them; what it came from is at WAKA's left hand, as on home, and
 * opens the page home's line opens (`LinePage`). REPLACES the label only a
 * screen reader heard and the long quiet row under the answers (2026-12-28).
 *
 * WHAT THE LINES ARE (plans F1 and F2; nothing about them changed):
 *   · tonight's line: one line about the day, written in the evening;
 *   · the week's reading: one sentence about the student, written when they
 *     ask, from every save they made this week; a press asks for it, and
 *     asks again once they have saved more.
 * Yes, Partly or Not me first; after a Yes or a Partly, whether it was known
 * or new (ruling 5, D1), in the foot where the three stood. The answer they
 * gave stays in full ink; pressing another replaces it. One answer per line,
 * on the server.
 *
 * REPLACED: "the line is the largest thing here; the saves under it are
 * quiet" (2025-12-25) for the bubble's one reading size; and what the last
 * save became, which stood first in this stream: home answers every save in
 * the creature's bubble as it is made, and that is the one place for it.
 *
 * WAITING NEVER SPEAKS: while a reading is written the creature puts its
 * glasses on and the bubble holds the three lights; the words are for a
 * screen reader.
 */
import { BubbleActs, useUnderWaka } from "./UnderWaka";
import { useAgainByItself, usePressesGo } from "../lib/again-by-itself";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { answerTonightLine, answerWeekReading, askWeekReading, readTonightLine, readWeekOffer, readWeekReading, type ApiTonightLine, type ApiWeekReading, type ApiWeekVerdict } from "../lib/api/cohorts";
import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";
import { BreathWords } from "./BreathWords";
import { Companion } from "./Companion";
import { LinePage } from "./LinePage";
import { FromHand, wordsOpen } from "./ReadingBubbleText";
import { CREATURE_PRESENT } from "../character/sizes";

type Ask = "idle" | "reading" | "too_few" | "unavailable";
type Line = "tonight" | "week" | "ask";

const WEEK_READING_LOOK_MS = 3_000;
const WEEK_READING_LOOKS = 20;
/** The page waits this long to know what it has to say; a dead hall answers nothing. */
const FIRST_LINE_WAIT_MS = 2_000;

export function WeekSaid({ cohortId, profileId, locale, first = null, from = false, onFrom, onBack, onOpenSave, onKnown }: { cohortId: string; profileId: string; locale: SupportedLocale;
  /** The line that stood when a save was opened from it: Back shows that one again. */
  first?: string | null;
  /** The page of what that line came from is open; opened by `onFrom`, left by `onBack`. */
  from?: boolean; onFrom?: (line: string) => void; onBack?: () => void;
  /** A press on a save a line rests on opens it, as that card does everywhere else. */
  onOpenSave?: (inspirationId: string, line: string) => void;
  /** It is known what there is to say, so what stands under it can be drawn. */
  onKnown?: () => void }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [reading, setReading] = useState<ApiWeekReading | null>(null);
  const [tonight, setTonight] = useState<ApiTonightLine | null>(null);
  const [ask, setAsk] = useState<Ask>("idle");
  /** The reading that landed while the student waited for it: it arrives; one already there just stands. */
  const [arrived, setArrived] = useState<{ id: string; nth: number } | null>(null);
  /** Which line stands, once they chose; until then the first there is. */
  const [chosen, setChosen] = useState<Line | null>(first as Line | null);
  /* NOTHING IS OFFERED THAT A PRESS WOULD REFUSE (rehearsal, 2026-12-28): this
     page is where a student lands the moment they join, and with nothing saved
     its first words were "read my week". Until it is known what there is to
     say, nothing is said, so the line is never swapped for another. */
  const [known, setKnown] = useState(false);
  /* What there is to say could not be read: it is read again by itself, and
     what stands in the bubble stays until it is (2026-12-29). */
  const [unread, setUnread] = useState(false), [attempt, setAttempt] = useState(0);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  useEffect(() => {
    const controller = new AbortController();
    const here = () => !controller.signal.aborted;
    setUnread(false);
    const waited = setTimeout(() => setKnown(true), FIRST_LINE_WAIT_MS);
    /* Asked with it and not after it: on a slow phone the second question was
       half a second more of a creature with nothing to say. An offer that does
       not answer leaves the press, which says the same when pressed. */
    const offer = readWeekOffer(cohortId, controller.signal).catch(() => true);
    const week = readWeekReading(cohortId, controller.signal)
      .then(async (found) => {
        const enough = found ? true : await offer;
        if (!here()) return;
        setReading(found); if (!enough) setAsk((now) => now === "idle" ? "too_few" : now);
      })
      .catch(() => { if (here()) setUnread(true); });
    const evening = readTonightLine(cohortId, controller.signal)
      .then((found) => { if (here()) setTonight(found); })
      .catch(() => { if (here()) setUnread(true); });
    void Promise.all([week, evening]).then(() => { if (here()) setKnown(true); });
    return () => { clearTimeout(waited); controller.abort(); };
  }, [cohortId, profileId, attempt]);
  useAgainByItself(unread && ask !== "reading", () => setAttempt((n) => n + 1));

  const tell = useRef(onKnown); tell.current = onKnown;
  useEffect(() => { if (known) tell.current?.(); }, [known]);

  const land = (found: ApiWeekReading) => { late.current = null; setReading(found); setArrived((was) => ({ id: found.id, nth: (was?.nth ?? 0) + 1 })); setAsk("idle"); setChosen("week"); };
  /* ONE THAT TOOK LONGER THAN THE MINUTE STILL COMES (2026-12-29): asked for
     and not back yet, it is looked for by itself; pressing is never needed. */
  const late = useRef<{ before: string | null } | null>(null);
  useAgainByItself(ask === "unavailable", async () => {
    const owed = late.current; if (!owed) return;
    const found = await readWeekReading(cohortId);
    if (live.current && late.current === owed && found && found.id !== owed.before) land(found);
  });

  const read = async () => {
    if (ask === "reading") return;
    late.current = null;
    setAsk("reading");
    try {
      const { outcome, reading: next } = await askWeekReading(cohortId);
      if (!live.current) return;
      if (next) setReading(next);
      if (outcome !== "asked") {
        setAsk(outcome === "too_few" || outcome === "unavailable" ? outcome : "idle");
        if (next) setChosen("week");
        return;
      }
      /* Written by the queue: look again until a new reading lands. None in
         a minute is "try again soon", never an error. */
      const before = next?.id ?? null;
      for (let tries = 0; tries < WEEK_READING_LOOKS; tries++) {
        await new Promise((done) => setTimeout(done, WEEK_READING_LOOK_MS));
        if (!live.current) return;
        const found = await readWeekReading(cohortId).catch(() => null);
        if (!live.current) return;
        if (found && found.id !== before) { land(found); return; }
      }
      late.current = { before };
      setAsk("unavailable");
    } catch { if (live.current) setAsk("unavailable"); /* it was pressed, so it answers (2026-12-28): with no network the press did nothing at all */ }
  };
  /* An answer that did not get through is said and goes by itself (2026-12-29). */
  const answered = usePressesGo();
  const answerWeek = (verdict: ApiWeekVerdict, novelty: "knew" | "new" | null) => reading
    ? answered.go("week", async () => { const next = await answerWeekReading(cohortId, reading.id, verdict, novelty, profileId); if (live.current) setReading(next); }) : undefined;
  const answerTonight = (verdict: ApiWeekVerdict, novelty: "knew" | "new" | null) => tonight
    ? answered.go("tonight", async () => { const next = await answerTonightLine(cohortId, tonight.id, verdict, novelty, profileId); if (live.current) setTonight(next); }) : undefined;

  /* What there is to say, in the order it is said: this evening's line, the
     week's reading, and the press that asks for a reading (none yet, or
     more has been saved since the one that stands). */
  const lines: Line[] = [...(tonight ? ["tonight" as const] : []), ...(reading ? ["week" as const] : []), ...(!reading || reading.newer ? ["ask" as const] : [])];
  const line: Line = chosen && lines.includes(chosen) ? chosen : lines[0]!;
  const waiting = ask === "reading";
  const act = "jar-char-bubble-act", [under, wrap] = useUnderWaka();
  /* The press that asks for a reading says nothing itself: no bubble stands empty over it. */
  const says = waiting || line !== "ask" || ask === "too_few" || ask === "unavailable";
  const opened = from && onBack ? line === "tonight" ? tonight : line === "week" ? reading : null : null;

  return wrap(
    <>
    <div className="waka-ground-hero waka-ground-hero--ready waka-week-hero" data-week-said={line} style={{ ["--charge" as string]: 1, ["--being" as string]: `${CREATURE_PRESENT + 2}px` }}>
      {known ? <div className="jar-char-bubble-body waka-ground-bubble waka-week-says" hidden={!says} aria-busy={waiting}>
        {waiting ? ( /* no sentence stands over the lights, so they are what is said, not a foot under a line (2026-12-30) */
          <span className="jar-char-bubble-reading jar-char-bubble-thinking" role="status" data-reading-now><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{say("backWeekReading")}</span></span>
        ) : line === "ask" ? (
          <span className="waka-ask waka-ask--bubble" data-reading>
            {ask === "too_few" || ask === "unavailable" ? <span className="jar-char-bubble-reading" role="status" data-reading-wait>{say(ask === "too_few" ? "backWeekTooFew" : "backWeekLater")}</span> : null}
            {ask === "too_few" ? null : (
              <BubbleActs>
                <button type="button" className={act} data-act={reading ? "read-again" : "read-week"} onClick={() => void read()}>{say(reading ? "backWeekAgain" : "backWeekAsk")}</button>
              </BubbleActs>
            )}
          </span>
        ) : line === "tonight" && tonight ? (
          <Said key={tonight.id} kind="tonight" said={tonight} locale={locale} trouble={answered.said("tonight")} onFrom={onFrom && (() => onFrom("tonight"))} onAnswer={(verdict, novelty) => void answerTonight(verdict, novelty)} />
        ) : reading ? (
          <Said key={reading.id} kind="week" said={reading} arriving={arrived?.id === reading.id} locale={locale} trouble={answered.said("week")} onFrom={onFrom && (() => onFrom("week"))} onAnswer={(verdict, novelty) => void answerWeek(verdict, novelty)} />
        ) : null}
      </div> : null}
      <span className="waka-ground-being"><Companion size={CREATURE_PRESENT} glasses={waiting} thinking={waiting} flareKey={arrived?.nth ?? 0} /></span>
      {known && lines.length > 1 && !waiting ? (
        <span className="waka-week-lines">
          {lines.map((kind, index) => (
            <button key={kind} type="button" className="jar-char-line-go" data-line={kind} aria-current={kind === line ? "true" : undefined}
              aria-label={formatMessage(locale, "worldCreatureLine", { n: index + 1, count: lines.length })} onClick={() => setChosen(kind)}>
              <span className={kind === line ? "jar-char-line jar-char-line--on" : "jar-char-line"} />
            </button>
          ))}
        </span>
      ) : null}
      {under}
    </div>
    {/* Null while the line is still being asked for; a page with nothing left to be of is gone. */}
    {from && onBack && (opened || !known) ? createPortal(<LinePage key={line} arrives content={opened && { id: opened.id, line: opened.body, saves: opened.saves.map((save) => ({ id: save.id, words: save.text })) }}
      locale={locale} onOpen={(id) => onOpenSave?.(id, line)} gesture={line} onBack={onBack} />, document.body) : null}
    </>
  );
}

/** One line about the student, the saves it rests on, and their answer to it, in the bubble's form. */
function Said({ kind, said, arriving = false, locale, trouble, onAnswer, onFrom }: { trouble: Parameters<typeof t>[1] | null; onFrom?: () => void; kind: "tonight" | "week"; arriving?: boolean; said: Pick<ApiWeekReading, "body" | "saves" | "verdict" | "novelty">; locale: SupportedLocale; onAnswer: (verdict: ApiWeekVerdict, novelty: "knew" | "new" | null) => void }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { verdict, novelty } = said;
  const act = "jar-char-bubble-act", quiet = `${act} ${act}--quiet`;
  /* Nothing answered: the yes leads. Answered: the one they gave is in ink. */
  const ink = (mine: ApiWeekVerdict) => (verdict ? verdict === mine : mine === "true") ? act : quiet;
  const second = (verdict === "true" || verdict === "partly") && !novelty;
  const answers = second ? (
    <BubbleActs>
      <button type="button" className={quiet} data-act="knew" aria-pressed={false} onClick={() => onAnswer(verdict!, "knew")}>{say("backKnew")}</button>
      <button type="button" className={quiet} data-act="new" aria-pressed={false} onClick={() => onAnswer(verdict!, "new")}>{say("backNew")}</button>
    </BubbleActs>
  ) : (
    <BubbleActs>
      <button type="button" className={ink("true")} data-act="yes" aria-pressed={verdict === "true"} onClick={() => onAnswer("true", null)}>{say("worldClaimTrue")}</button>
      <button type="button" className={ink("partly")} data-act="partly" aria-pressed={verdict === "partly"} onClick={() => onAnswer("partly", null)}>{say("backPartly")}</button>
      <button type="button" className={ink("not_true")} data-act="not-me" aria-pressed={verdict === "not_true"} onClick={() => onAnswer("not_true", null)}>{say("backNotMe")}</button>
    </BubbleActs>
  );
  return (
    <span className="waka-ask waka-ask--bubble" {...(kind === "tonight" ? { "data-tonight": "" } : { "data-reading": "" })}>
      <span className="jar-char-bubble-of">{say(kind === "tonight" ? "backTonightLabel" : "backWeekLabel")}</span>
      <span className={`jar-char-bubble-reading waka-ask-words${arriving ? " waka-week-arriving" : ""}`} data-said-line lang={textLang(said.body)} {...wordsOpen(said.saves.length ? onFrom : undefined)}><BreathWords text={said.body} /></span>
      {answers}
      {trouble ? <span className="jar-char-bubble-reading" role="status" data-answer-waits>{say(trouble)}</span> : null}
      {said.saves.length && onFrom ? <FromHand locale={locale} run={onFrom} /> : null}
    </span>
  );
}
