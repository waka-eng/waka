/** The one line others see, written: their own words, or a thought of theirs picked. It goes nowhere from here; whoever draws this sends it. */
import { useEffect, useRef } from "react";

import type { SupportedLocale } from "../../lib/locales";
import { peopleSay } from "../../lib/people-words";
import { textLang } from "../../lib/text-lang";

/** The server's own limit (`PEOPLE_LINE_MAX`). */
export const LINE_MAX = 120;
export interface LineDraft { line: string; /** The thought it was begun from. */ from: string | null }

export function LineEdit({ locale, draft, thoughts, busy, onDraft, onDone, onCancel }: {
  locale: SupportedLocale; draft: LineDraft; thoughts: ReadonlyArray<{ id: string; line: string }>; busy: boolean;
  onDraft: (draft: LineDraft) => void; onDone: () => void;
  /** Absent where there is no line to go back to. */
  onCancel: (() => void) | null;
}): JSX.Element {
  const say = peopleSay(locale), field = useRef<HTMLTextAreaElement>(null), written = draft.line.trim();
  const focus = () => field.current?.focus({ preventScroll: true });
  useEffect(focus, []);
  const others = thoughts.filter((one) => one.line !== written && one.line.length <= LINE_MAX);
  return (
    <form className="waka-people-edit" onSubmit={(event) => { event.preventDefault(); if (written) onDone(); }}>
      <textarea ref={field} rows={2} maxLength={LINE_MAX} value={draft.line} aria-label={say("editField")} placeholder={say("editHint")} disabled={busy}
        onChange={(event) => onDraft({ line: event.target.value.replace(/\n/gu, " "), from: event.target.value.trim() ? draft.from : null })}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } else if (event.key === "Escape" && onCancel) { event.stopPropagation(); onCancel(); } }} />
      {others.length ? <div className="waka-people-others" role="group" aria-label={say("or")}>
        <p className="waka-people-fine">{say("or")}</p>
        {others.map((one) => <button key={one.id} type="button" lang={textLang(one.line)} disabled={busy} onClick={() => { onDraft({ line: one.line, from: one.id }); focus(); }}>{one.line}</button>)}
      </div> : null}
      <div className="waka-people-acts">
        {onCancel ? <button type="button" disabled={busy} onClick={onCancel}>{say("cancel")}</button> : null}
        <button type="submit" data-people-act="line" disabled={busy || !written}>{say("editDone")}</button>
      </div>
    </form>
  );
}
