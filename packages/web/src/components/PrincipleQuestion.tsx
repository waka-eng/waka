/**
 * "IS THIS YOU?" (founder, 2026-12-26). A sentence the system wrote about a
 * person arrives as a question, with three answers and nothing else:
 *
 *   Yes        it is theirs from now.
 *   Not quite  the sentence opens where it stands; saving their wording is
 *              the yes.
 *   No         it leaves, and is remembered so it is not asked again.
 *
 * ONE COMPONENT, TWO PLACES, ONE FORM (2026-12-27). The creature asks it in
 * its bubble on home, and the creature asks it in its bubble on the
 * Principles place: the same bubble, the same words, the same three answers
 * in the same order, so nothing about the question can drift apart. Yes is
 * the one obvious action; the other two are quiet (Law 11: under a statement
 * about the person, the controls answer it).
 *
 * REPLACED: the `card` form, in which the Principles place showed the
 * question as a dark card under a silent creature, and the first principle's
 * own screen of large type with its own answers ("That's me", two of them
 * when the sentence was already held). Founder, 2026-12-27, of that screen:
 * "이것도 진짜 못생김.." Three drawings of one question are one now.
 *
 * AFTER YES, ONE MORE PRESS IF THEY LIKE (goal `principles-find-people`,
 * phase 3; the founder asked to be judged by "I hadn't seen this" from
 * owners). The three answers give way to two quiet ones under the same
 * sentence: I knew this / I hadn't seen this. The yes is already saved, so
 * nothing waits on it: a press anywhere else ends it, and so does Escape, or the next opening of home. It is said once per sentence.
 * Saving their own words is a yes too, and is not asked: the words are
 * theirs, so they knew them.
 *
 * THAT ANSWER IS OURS TO COUNT, SO IT IS NEVER THE LAST THING (first-week
 * audit, 2026-12-28). Either one gives way to `onward`, in the same bubble:
 * a day of their own that went another way, in its own words, when one is
 * known (`strainingSave`); else their next question about it. One row, which
 * says what a press gives. With nothing to go on to, it is over as before.
 *
 * WHAT THEIR OWN WORDS WIN OVER (goal `principles-find-people`, phase 4).
 * Under the open sentence, one quiet line they may fill or leave: what this
 * is chosen over, in their words. WAKA never fills it, suggests nothing and
 * checks nothing; left empty, the save is the save it always was.
 *
 * WHAT IT STANDS ON IS A PAGE (`onFrom`; founder, 2026-12-28: "too much going
 * on"). The bubble has the sentence and its answers and nothing else, in both
 * places; the sentence opens where it came from (`LinePage`). REPLACED: the
 * save cards under the sentence on the Principles place.
 */
import { BubbleActs } from "./UnderWaka";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { usePressGoes } from "../lib/again-by-itself";
import { ApiError } from "../lib/api/http";
import { answerFeedbackNovelty, createFeedback, disputePrinciple, updatePrinciple, type ApiPrinciple } from "../lib/api";
import { useOptionalAuth } from "../lib/auth-context";
import { t, type SupportedLocale } from "../lib/locales";
import { PRINCIPLE_OVER_MAX, principleGoesOn, principleSaidYes, principleSecondAnswer, principleVisitDone, principleWentOn } from "../lib/principle-question";
import { textLang } from "../lib/text-lang";
import { wakaFeels } from "../lib/waka-feels";
import { helpIn, orHeard, type Help } from "../lib/help-heard";
import { keepTyped, readTyped } from "../lib/typed-answers";
import { HelpHere } from "./home-pieces";
import { AskWords, BubbleFoot, BubbleOf, fromRow, type BubbleRow } from "./ReadingBubbleText";

/** What a yes leads on to: one thing said, and the row that opens it. `of` names it in small text. */
export interface PrincipleOnward { of?: string; says: string; row: BubbleRow }

export function PrincipleQuestion({ row, locale, profileId, onAnswered, onYes, onFrom, onward, onWords }: {
  row: ApiPrinciple;
  locale: SupportedLocale;
  /** Whose question it is; absent for the session's own profile. */
  profileId?: string | null;
  /** The one form. Kept so a caller says where it stands; there is no other. */
  variant?: "bubble";
  /** The answer is saved: reload what is held. */
  onAnswered: () => void | Promise<void>;
  /** Their yes is saved: it is among their principles now. */
  onYes?: () => void;
  /** Their own words, as they are pressed: this question may be gone before they are answered. */
  onWords?: (...words: string[]) => void;
  /** Opens the page of what the sentence came from; absent when nothing can be shown. */
  onFrom?: () => void;
  /** Where a yes to it leads; null when there is nothing to go on to. */
  onward?: PrincipleOnward | null;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* WHAT THEY WERE WRITING IS STILL THERE (2026-12-28), if the phone closed the app. */
  const auth = useOptionalAuth(), owner = profileId ?? auth?.profile?.id, accountId = auth?.account?.id;
  const scope = accountId && owner ? { accountId, profileId: owner } : null, about = `principle:${row.id}`;
  const [left] = useState(() => readTyped(scope, about));
  const [draft, setDraft] = useState<string | null>(left?.text ?? null);
  const [busy, setBusy] = useState(false);
  /* A press the network ate goes by itself; one refused because the sentence
     moved on another device reads it again and says so (2026-12-29). */
  const goes = usePressGoes();
  const [why, setWhy] = useState<"worldPrincipleChangedElsewhere" | "worldPrincipleTooLong" | null>(null);
  const clear = () => { goes.forget(); setWhy(null); };
  /* THE FIELD IS AS TALL AS ITS WORDS (2026-12-27). It was two rows whatever
     it held, so a sentence of three lines opened already cut, and a longer
     one was written through a slot. It grows with the words to a cap the
     stylesheet sets, and scrolls only past that. */
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${node.scrollHeight}px`;
  }, [draft]);
  const profile = profileId ?? undefined;
  /* The verdict the second answer belongs to, once they have said yes. Read
     from the visit too, so the other place that asks shows the same step. */
  const [said, setSaid] = useState<string | null>(() => principleSecondAnswer(profileId, row.id));
  const [went, setWent] = useState(() => principleWentOn(profileId, row.id));
  const whole = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!said) return;
    /* NEVER IN THE WAY: going on to anything else is the answer "not now". */
    const leave = (event: Event) => { const at = event.target as Element; if (!whole.current?.contains(at) && !at.closest?.(".waka-under, .waka-under-flow")) principleVisitDone(profileId); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") principleVisitDone(profileId); };
    document.addEventListener("pointerdown", leave, true);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", leave, true); document.removeEventListener("keydown", escape); };
  }, [said, profileId]);
  /** What is held, read again. The answer has landed whether or not this read does. */
  const readAgain = async () => { try { await onAnswered(); } catch { /* read again with the next visit */ } };
  const send = (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setWhy(null);
    void goes.go(async () => {
      try { await work(); }
      catch (reason) {
        if (reason instanceof ApiError && reason.status === 409) { await readAgain(); setWhy("worldPrincipleChangedElsewhere"); }
        else if (reason instanceof ApiError && reason.status === 400) setWhy("worldPrincipleTooLong");
        throw reason;
      }
    }).finally(() => setBusy(false));
  };
  const answer = (act: () => Promise<unknown>) => {
    send(async () => { await act(); principleVisitDone(profileId); await readAgain(); });
  };
  const yes = () => {
    wakaFeels("me");
    send(async () => {
      const verdict = await createFeedback({ targetType: "principle", targetId: row.id, value: "true",
      ...(row.statementRevision ? { targetRevision: row.statementRevision } : {}), ...(profile ? { profile } : {}) });
      onYes?.();
      /* Their own sentence, their own yes: the second answer is theirs to give. */
      if (verdict?.id) { principleSaidYes(profileId, row, verdict.id); setSaid(verdict.id); }
      else principleVisitDone(profileId);
      await readAgain();
    });
  };
  const second = (novelty: "knew" | "new") => {
    if (!said) return;
    send(async () => { await answerFeedbackNovelty(said, novelty); if (onward) { principleGoesOn(profileId); setWent(true); } else principleVisitDone(profileId); });
  };
  const no = () => { wakaFeels("no"); answer(() => disputePrinciple(row.id, row.statementRevision, profile)); };
  const [over, setOver] = useState(left?.over ?? "");
  const write = (text: string, beside: string) => { clear(); setDraft(text); setOver(beside); keepTyped(scope, about, text !== row.statement || beside.trim() ? { text, over: beside } : null); };
  const putAway = () => { clear(); setDraft(null); setOver(""); keepTyped(scope, about, null); };
  /* Beside their words from the press on, whether they go or not (`help-heard`). */
  const [help, setHelp] = useState<Help | null>(() => helpIn(left?.text ?? "", left?.over ?? "")), [stood] = useState(help !== null);
  const save = () => {
    const text = draft?.trim();
    if (!text) return;
    const theirs = over.trim(), heard = helpIn(text, theirs);
    if (heard) setHelp((was) => orHeard(was, heard));
    onWords?.(text, theirs);
    answer(async () => { await updatePrinciple(row.id, text, profile || theirs
      ? { ...(profile ? { profile, expectedStatementRevision: row.statementRevision } : {}), ...(theirs ? { chosenOver: theirs } : {}) } : undefined); keepTyped(scope, about, null); onYes?.(); });
  };
  const act = "jar-char-bubble-act";
  const quiet = `${act} ${act}--quiet`;
  if (said && went && onward) return (
    <span ref={whole} className="waka-ask waka-ask--bubble" data-principle-question={row.id} data-principle-onward="1">
      <span className="jar-char-bubble-of">{onward.of ?? say("kindPrinciple")}</span>
      <span className="jar-char-bubble-reading waka-ask-words" lang={textLang(onward.says)}>{onward.says}</span>
      <BubbleFoot row={{ ...onward.row, run: () => { principleVisitDone(profileId); onward.row.run(); } }} />
    </span>
  );
  if (said) return (
    <span ref={whole} className="waka-ask waka-ask--bubble" data-principle-question={row.id} data-principle-second="1">
      <span className="jar-char-bubble-of">{say("kindPrinciple")}</span>
      <span className="jar-char-bubble-reading waka-ask-words">{row.statement}</span>
      {goes.said ? <span className="waka-ask-failed" role="alert">{say(goes.said)}</span> : null}
      <BubbleActs>
        <button type="button" className={quiet} data-answer="knew" disabled={busy} onClick={() => second("knew")}>{say("backKnew")}</button>
        <button type="button" className={quiet} data-answer="new" disabled={busy} onClick={() => second("new")}>{say("backNew")}</button>
      </BubbleActs>
    </span>
  );
  return (
    <span className="waka-ask waka-ask--bubble" data-principle-question={row.id}>
      {draft === null ? <>
        {/* Gone while they write: their field asks, and a bubble asks one thing. */}
        <BubbleOf open={fromRow(locale, onFrom)}>{say("worldPrincipleAsk")}</BubbleOf>
        <AskWords text={row.statement} from={onFrom} />
        {goes.said ? <span className="waka-ask-failed" role="alert">{say(goes.said)}</span> : null}
        <BubbleActs>
          <button type="button" className={act} data-answer="yes" disabled={busy} onClick={yes}>{say("worldBubbleYes")}</button>
          <button type="button" className={quiet} data-answer="not-quite" disabled={busy} onClick={() => { clear(); setDraft(row.statement); }}>{say("worldReadingNotQuite")}</button>
          <button type="button" className={quiet} data-answer="no" disabled={busy} onClick={no}>{say("worldPrincipleAskNo")}</button>
        </BubbleActs>
      </> : <>
        <textarea ref={field} className="waka-ask-edit" aria-label={say("worldPrincipleInYourWords")} value={draft} rows={1} autoFocus={!left} readOnly={busy} dir="auto"
          data-jar-interactive="1"
          onChange={(event) => write(event.target.value, over)}
          onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); putAway(); } }} />
        <input type="text" className="waka-ask-edit waka-ask-over" data-principle-over="1" data-jar-interactive="1" maxLength={PRINCIPLE_OVER_MAX}
          aria-label={say("principleOverAsk")} placeholder={say("principleOverAsk")} value={over} autoComplete="off" readOnly={busy}
          onChange={(event) => write(draft, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); putAway(); }
            else if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); save(); }
          }} />
        {goes.said ? <span className="waka-ask-failed" role="alert">{say(why ?? goes.said)}</span> : null}
        {help ? <HelpHere help={help} stood={stood} locale={locale} /> : null}
        <BubbleActs>
          <button type="button" className={act} data-answer="save" disabled={busy || !draft.trim()} onClick={save}>{say(busy ? "worldSaving" : "worldSave")}</button>
          <button type="button" className={quiet} disabled={busy} onClick={putAway}>{say("worldLeaveIt")}</button>
        </BubbleActs>
      </>}
    </span>
  );
}
