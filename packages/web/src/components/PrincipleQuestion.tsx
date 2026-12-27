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
 * WHAT IT STANDS ON (`saves`): on the Principles place the person's own
 * saves stand under the sentence as the shared save card, as they do under a
 * top of mind line. Home's bubble passes none.
 */
import { useLayoutEffect, useRef, useState } from "react";

import { createFeedback, disputePrinciple, updatePrinciple, type ApiPrinciple } from "../lib/api";
import { t, type SupportedLocale } from "../lib/locales";
import { principleVisitDone } from "../lib/principle-question";
import { GroundSaves, type GroundSaveCard } from "./GroundSaves";

export function PrincipleQuestion({ row, locale, profileId, onAnswered, saves, onOpenSave }: {
  row: ApiPrinciple;
  locale: SupportedLocale;
  /** Whose question it is; absent for the session's own profile. */
  profileId?: string | null;
  /** The one form. Kept so a caller says where it stands; there is no other. */
  variant?: "bubble";
  /** The answer is saved: reload what is held. */
  onAnswered: () => void | Promise<void>;
  /** The person's saves the sentence stands on, drawn under it. */
  saves?: readonly GroundSaveCard[];
  onOpenSave?: (inspirationId: string) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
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
  const answer = (act: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setFailed(false);
    void act()
      .then(async () => { principleVisitDone(profileId); await onAnswered(); })
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };
  const yes = () => answer(() => createFeedback({ targetType: "principle", targetId: row.id, value: "true",
    ...(row.statementRevision ? { targetRevision: row.statementRevision } : {}), ...(profile ? { profile } : {}) }));
  const no = () => answer(() => disputePrinciple(row.id, row.statementRevision, profile));
  const save = () => {
    const text = draft?.trim();
    if (!text) return;
    answer(() => updatePrinciple(row.id, text, profile ? { profile, expectedStatementRevision: row.statementRevision } : undefined));
  };
  const act = "jar-char-bubble-act";
  const quiet = `${act} ${act}--quiet`;
  return (
    <span className="waka-ask waka-ask--bubble" data-principle-question={row.id}>
      <span className="jar-char-bubble-of">{say("worldPrincipleAsk")}</span>
      {draft === null ? <>
        <span className="jar-char-bubble-reading waka-ask-words">{row.statement}</span>
        {saves?.length ? <GroundSaves saves={saves} locale={locale} onOpen={onOpenSave} /> : null}
        {failed ? <span className="waka-ask-failed" role="alert">{say("worldDisputeNotRecorded")}</span> : null}
        <span className="jar-char-bubble-acts">
          <button type="button" className={act} data-answer="yes" disabled={busy} onClick={yes}>{say("worldBubbleYes")}</button>
          <button type="button" className={quiet} data-answer="not-quite" disabled={busy} onClick={() => { setFailed(false); setDraft(row.statement); }}>{say("worldReadingNotQuite")}</button>
          <button type="button" className={quiet} data-answer="no" disabled={busy} onClick={no}>{say("worldPrincipleAskNo")}</button>
        </span>
      </> : <>
        <textarea ref={field} className="waka-ask-edit" aria-label={say("worldPrincipleInYourWords")} value={draft} rows={2} autoFocus
          data-jar-interactive="1"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setDraft(null); } }} />
        {failed ? <span className="waka-ask-failed" role="alert">{say("worldNotSaved")}</span> : null}
        <span className="jar-char-bubble-acts">
          <button type="button" className={act} data-answer="save" disabled={busy || !draft.trim()} onClick={save}>{say(busy ? "worldSaving" : "worldSave")}</button>
          <button type="button" className={quiet} disabled={busy} onClick={() => { setFailed(false); setDraft(null); }}>{say("worldLeaveIt")}</button>
        </span>
      </>}
    </span>
  );
}
