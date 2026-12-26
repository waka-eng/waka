/**
 * "IS THIS YOU?" (founder, 2026-12-26). A sentence the system wrote about a
 * person arrives as a question, with three answers and nothing else:
 *
 *   Yes        it is theirs from now.
 *   Not quite  the sentence opens where it stands; saving their wording is
 *              the yes.
 *   No         it leaves, and is remembered so it is not asked again.
 *
 * ONE COMPONENT, TWO PLACES. The creature asks it in its bubble on home
 * (`bubble`), and the Principles place shows the same question above what
 * the person holds (`card`). Both are this, so the words, the order of the
 * answers and what each one does cannot drift apart. Yes is the one obvious
 * action; the other two are quiet (Law 11: under a statement about the
 * person, the controls answer it).
 */
import { useState } from "react";

import { createFeedback, disputePrinciple, updatePrinciple, type ApiPrinciple } from "../lib/api";
import { t, type SupportedLocale } from "../lib/locales";
import { principleVisitDone } from "../lib/principle-question";

export function PrincipleQuestion({ row, locale, profileId, variant, onAnswered, startEditing = false }: {
  row: ApiPrinciple;
  locale: SupportedLocale;
  /** Whose question it is; absent for the session's own profile. */
  profileId?: string | null;
  variant: "bubble" | "card";
  /** The answer is saved: reload what is held. */
  onAnswered: () => void | Promise<void>;
  /** Arrived by "Not quite" from elsewhere: the sentence is already open. */
  startEditing?: boolean;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [draft, setDraft] = useState<string | null>(startEditing ? row.statement : null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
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
  const bubble = variant === "bubble";
  const act = bubble ? "jar-char-bubble-act" : "waka-ask-act";
  const quiet = `${act} ${act}--quiet`;
  return (
    <span className={bubble ? "waka-ask waka-ask--bubble" : "waka-ask waka-ask--card"} data-principle-question={row.id}>
      <span className={bubble ? "jar-char-bubble-of waka-ask-label" : "waka-ask-label"}>{say("worldPrincipleAsk")}</span>
      {draft === null ? <>
        <span className={bubble ? "jar-char-bubble-reading waka-ask-words" : "waka-ask-words"}>{row.statement}</span>
        {failed ? <span className="waka-ask-failed" role="alert">{say("worldDisputeNotRecorded")}</span> : null}
        <span className={bubble ? "jar-char-bubble-acts" : "waka-ask-acts"}>
          <button type="button" className={act} data-answer="yes" disabled={busy} onClick={yes}>{say("worldBubbleYes")}</button>
          <button type="button" className={quiet} data-answer="not-quite" disabled={busy} onClick={() => { setFailed(false); setDraft(row.statement); }}>{say("worldReadingNotQuite")}</button>
          <button type="button" className={quiet} data-answer="no" disabled={busy} onClick={no}>{say("worldPrincipleAskNo")}</button>
        </span>
      </> : <>
        <textarea className="waka-ask-edit" aria-label={say("worldPrincipleInYourWords")} value={draft} rows={2} autoFocus
          data-jar-interactive="1"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setDraft(null); } }} />
        {failed ? <span className="waka-ask-failed" role="alert">{say("worldNotSaved")}</span> : null}
        <span className={bubble ? "jar-char-bubble-acts" : "waka-ask-acts"}>
          <button type="button" className={act} data-answer="save" disabled={busy || !draft.trim()} onClick={save}>{say(busy ? "worldSaving" : "worldSave")}</button>
          <button type="button" className={quiet} disabled={busy} onClick={() => { setFailed(false); setDraft(null); }}>{say("worldLeaveIt")}</button>
        </span>
      </>}
    </span>
  );
}
