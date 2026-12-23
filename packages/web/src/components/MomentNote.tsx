/**
 * THE MOMENT'S NOTE, ON THE PHONE (goal `the-week-comes-home`, task E2).
 *
 * A running page for the talk on now. It is kept on the phone at every
 * keystroke and sent a beat after typing stops, so a cut network loses
 * nothing; the phone's copy wins on opening only while it has not been sent.
 * "Save this line" marks the line under the caret (or the selected lines):
 * those words, and only those, become a save, in the cohort under this talk
 * when the page's "In the cohort" is on, private otherwise. With nothing typed, the save
 * holds only the time. Marked lines are lit; the rest stay the student's
 * own. One press downloads the whole note as Markdown.
 */
import { useEffect, useRef, useState } from "react";

import { markNoteLines, noteExportPath, readMomentNote, writeMomentNote, type ApiMomentNote } from "../lib/api/notes";
import { t, type SupportedLocale } from "../lib/i18n";
import { isMarked, linesAt } from "../lib/note-lines";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";

export const NOTE_SEND_PAUSE_MS = 800;

interface Unsent { text: string; unsent: boolean }

export function MomentNote({ scope, momentId, locale, focus = false, inCohort = false }: { scope: ProfileStorageScope; momentId: string; locale: SupportedLocale; focus?: boolean; inCohort?: boolean }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const name = `weekNote:${momentId}`;
  const [text, setText] = useState("");
  const [note, setNote] = useState<ApiMomentNote | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [kept, setKept] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef("");

  const remember = (value: Unsent) => writeProfileText(scope, name, JSON.stringify(value));
  const send = async (value: string): Promise<ApiMomentNote | null> => {
    try {
      const sent = await writeMomentNote(momentId, value);
      if (latest.current === value) remember({ text: value, unsent: false });
      setNote(sent); setWaiting(false);
      return sent;
    } catch { setWaiting(true); return null; }
  };

  useEffect(() => {
    let alive = true;
    let local: Unsent | null = null;
    try { local = JSON.parse(readProfileText(scope, name) ?? "null") as Unsent | null; } catch { local = null; }
    void readMomentNote(momentId).then((server) => {
      if (!alive) return;
      const value = local?.unsent ? local.text : server?.text ?? local?.text ?? "";
      latest.current = value; setText(value); setNote(server);
      if (local?.unsent) void send(local.text);
      if (focus) field.current?.focus();
    }).catch(() => { if (alive && local) { latest.current = local.text; setText(local.text); setWaiting(local.unsent); } });
    return () => { alive = false; if (timer.current) window.clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one read per talk and profile
  }, [momentId, scope.profileId]);

  const change = (value: string) => {
    latest.current = value; setText(value); setKept(false);
    remember({ text: value, unsent: true });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void send(value), NOTE_SEND_PAUSE_MS);
  };

  const mark = async () => {
    const area = field.current;
    /* The field, not the last change event: a tap while Korean is still
       being composed must keep the syllable on screen (E5). */
    const words = area?.value ?? text;
    if (words !== text) change(words);
    const lines = linesAt(words, area?.selectionStart ?? 0, area?.selectionEnd ?? 0);
    if (timer.current) window.clearTimeout(timer.current);
    const current = note && note.text === words ? note : await send(words);
    if (!current) return;
    try {
      const saved = await markNoteLines(current.id, lines.lineStart, lines.lineEnd, inCohort);
      setNote({ ...current, marks: [...current.marks, { inspirationId: saved.inspirationId, ...lines, markedAt: new Date().toISOString() }] });
      setKept(true);
    } catch { setWaiting(true); }
  };

  const marks = note?.text === text ? note.marks : [];
  const litLines = text.split("\n").map((line, at) => ({ line, at })).filter(({ line, at }) => line.trim() && isMarked(marks, at));

  return (
    <section className="waka-moment-note" data-note>
      <textarea ref={field} className="field-input waka-moment-note-field" value={text} rows={8} lang={textLang(text)}
        aria-label={say("weekNoteLabel")} placeholder={say("weekNoteLabel")} onChange={(event) => change(event.target.value)} />
      <div className="waka-moment-note-row">
        <button type="button" className="waka-moment-note-act" data-act="mark" onMouseDown={(event) => event.preventDefault()} onClick={() => void mark()}>{say("weekMark")}</button>
        {note ? <a className="waka-moment-note-act" data-act="export" href={noteExportPath(note.id)} download>{say("weekExport")}</a> : null}
      </div>
      {kept ? <p className="waka-moment-note-quiet" role="status" data-kept>{say("weekMarked")}</p> : null}
      {waiting ? <p className="waka-moment-note-quiet" role="status" data-note-waiting>{say("weekWaiting")}</p> : null}
      {litLines.length ? (
        <ul className="waka-moment-note-lit" data-lit>
          {litLines.map(({ line, at }) => <li key={at} lang={textLang(line)}>{line}</li>)}
        </ul>
      ) : null}
    </section>
  );
}
