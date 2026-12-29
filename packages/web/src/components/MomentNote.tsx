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
 *
 * A MARKED LINE LIGHTS WHERE IT STANDS (2026-12-25): the lines were repeated
 * in a list under the page (Law 4). A copy of the page lies behind the field,
 * letter for letter, and only its marked lines give light. The copy also
 * makes the field as tall as its words, so the page scrolls and the field
 * never does. While a line is being typed, the lit ones stay lit.
 *
 * Order is kept: every write of the note and every mark goes through one
 * chain, so an older write can never land after a newer one. A mark carries
 * the words the phone sees and its own id; it is queued on the phone first,
 * so a mark made in a dead hall is sent when the network returns, once. A
 * mark the server refuses (the note changed elsewhere, or longer than a
 * save) is said plainly and dropped.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ApiError } from "../lib/api/http";
import { HomeActionIcon } from "./HomeActionIcon";
import { markNoteLines, noteExportPath, readMomentNote, writeMomentNote, type ApiMomentNote } from "../lib/api/notes";
import { t, type SupportedLocale } from "../lib/i18n";
import { linesAt, litLines } from "../lib/note-lines";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { useNetworkGone } from "../lib/use-network-gone";

export const NOTE_SEND_PAUSE_MS = 800;
/** How often a note that could not be sent is tried again while it is on screen. */
export const NOTE_AGAIN_MS = 30_000;

interface Unsent { text: string; unsent: boolean }
interface QueuedMark { clientMarkId: string; text: string; lineStart: number; lineEnd: number; expected: string; inCohort: boolean; /** when it was pressed, not when the network let it go */ at?: string }

/** A refusal that sending again will not change. */
const refused = (error: unknown) => error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`);

export function MomentNote({ scope, momentId, locale, focus = false, inCohort = false, beside, onlyWritten = false, onMarked, onLanded, onLit }: { /** A saved line reached the server: whether it was made public. */ onLanded?: (inCohort: boolean) => void; /** The saves whose lines are lit here now. */ onLit?: (ids: readonly string[]) => void; /** A line was saved: whatever was chosen for it was that line's. */ onMarked?: () => void; scope: ProfileStorageScope; momentId: string; locale: SupportedLocale; focus?: boolean; inCohort?: boolean; /** stands at the end of the note's own row */ beside?: ReactNode;
  /** A talk that is over (2026-12-28): its note stands only if something was
      written in it. An empty field under every past talk is a control with
      nothing to do; the talk on now always has its note. */ onlyWritten?: boolean }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const networkGone = useNetworkGone();
  const name = `weekNote:${momentId}`;
  const [text, setText] = useState("");
  const [read, setRead] = useState(false);
  const [note, setNote] = useState<ApiMomentNote | null>(null);
  const [waiting, setWaiting] = useState(false);
  /** A saved line says so by lighting; one with no words to light says it in words. */
  const [kept, setKept] = useState<false | "lit" | "said">(false);
  const [notKept, setNotKept] = useState(false);
  const [touched, setTouched] = useState(focus);
  const field = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef("");
  /* Read when a mark lands, which can be long after the press. */
  const landed = useRef(onLanded); landed.current = onLanded;
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const marksName = `weekNoteMarks:${momentId}`;

  const remember = (value: Unsent) => writeProfileText(scope, name, JSON.stringify(value));
  const queued = (): QueuedMark[] => { try { return JSON.parse(readProfileText(scope, marksName) ?? "[]") as QueuedMark[]; } catch { return []; } };
  const setQueued = (list: QueuedMark[]) => writeProfileText(scope, marksName, JSON.stringify(list));
  /* One after another, in the order asked: the note's writes and its marks. */
  const inOrder = <T,>(work: () => Promise<T>): Promise<T> => {
    const next = chain.current.then(work, work);
    chain.current = next.catch(() => undefined);
    return next;
  };

  const sendNow = async (value: string): Promise<ApiMomentNote | null> => {
    try {
      const sent = await writeMomentNote(momentId, value);
      if (latest.current === value) remember({ text: value, unsent: false });
      setNote(sent); setWaiting(false);
      return sent;
    } catch { setWaiting(true); return null; }
  };
  const send = (value: string) => inOrder(() => sendNow(value));

  /* Send the marks waiting on the phone, oldest first, each after its own
     words are on the server. Stops at the first that cannot go yet. */
  const sendMarks = () => inOrder(async () => {
    for (const mark of queued()) {
      const current = await sendNow(mark.text);
      if (!current) return;
      try {
        const saved = await markNoteLines(current.id, { lineStart: mark.lineStart, lineEnd: mark.lineEnd, inCohort: mark.inCohort, expected: mark.expected, clientMarkId: mark.clientMarkId, ...(mark.at ? { markedAt: mark.at } : {}) });
        setNote((was) => (was ? { ...was, marks: [...was.marks.filter((m) => m.inspirationId !== saved.inspirationId), { inspirationId: saved.inspirationId, lineStart: mark.lineStart, lineEnd: mark.lineEnd, markedAt: new Date().toISOString() }] } : was));
        setKept(mark.expected ? "lit" : "said");
        landed.current?.(mark.inCohort);
      } catch (error) {
        if (!refused(error)) { setWaiting(true); return; }
        setNotKept(true);
      }
      setQueued(queued().filter((m) => m.clientMarkId !== mark.clientMarkId));
    }
    setWaiting(false);
  });

  useEffect(() => {
    let alive = true;
    let local: Unsent | null = null;
    try { local = JSON.parse(readProfileText(scope, name) ?? "null") as Unsent | null; } catch { local = null; }
    void readMomentNote(momentId).then((server) => {
      if (!alive) return;
      const value = local?.unsent ? local.text : server?.text ?? local?.text ?? "";
      latest.current = value; setText(value); setNote(server); setRead(true);
      if (local?.unsent) void send(local.text);
      if (queued().length) void sendMarks();
      if (focus) field.current?.focus();
    }).catch(() => { if (!alive) return; setRead(true); if (local) { latest.current = local.text; setText(local.text); setWaiting(local.unsent || queued().length > 0); } });
    let trying: Promise<unknown> | null = null;
    const again = () => {
      if (document.visibilityState === "hidden") return;
      let stored: Unsent | null = null;
      try { stored = JSON.parse(readProfileText(scope, name) ?? "null") as Unsent | null; } catch { stored = null; }
      trying = Promise.all([stored?.unsent ? send(stored.text) : null, queued().length ? sendMarks() : null]).finally(() => { trying = null; });
    };
    /* When the network returns, when the page is shown again, and on a clock:
       a server in trouble never says it is better (2026-12-28). With nothing
       waiting each of these sends nothing. */
    window.addEventListener("online", again); document.addEventListener("visibilitychange", again);
    const clock = window.setInterval(() => { if (!trying) again(); }, NOTE_AGAIN_MS);
    return () => { alive = false; window.clearInterval(clock); window.removeEventListener("online", again); document.removeEventListener("visibilitychange", again); if (timer.current) window.clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one read per talk and profile
  }, [momentId, scope.profileId]);

  const change = (value: string) => {
    latest.current = value; setText(value); setKept(false); setNotKept(false);
    remember({ text: value, unsent: true });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void send(value), NOTE_SEND_PAUSE_MS);
  };

  /** Where the caret is: which line a save would take. */
  const [at, setAt] = useState({ lineStart: 0, lineEnd: 0 });
  const place = () => { const area = field.current; if (!area) return; const next = linesAt(area.value, area.selectionStart, area.selectionEnd);
    setAt((was) => (was.lineStart === next.lineStart && was.lineEnd === next.lineEnd ? was : next)); };
  useEffect(place, [text, read]);

  const mark = async () => {
    const area = field.current;
    /* The field, not the last change event: a tap while Korean is still
       being composed must keep the syllable on screen (E5). */
    const words = area?.value ?? text;
    if (words !== text) change(words);
    const lines = linesAt(words, area?.selectionStart ?? 0, area?.selectionEnd ?? 0);
    if (timer.current) window.clearTimeout(timer.current);
    const expected = words.split("\n").slice(lines.lineStart, lines.lineEnd + 1).join("\n").trim();
    setKept(false); setNotKept(false);
    /* On the phone first: a mark made with no network is sent when it returns. */
    setQueued([...queued(), { clientMarkId: newId(), text: words, ...lines, expected, inCohort: inCohort && Boolean(expected), at: new Date().toISOString() }]);
    onMarked?.();
    await sendMarks();
  };

  useEffect(() => {
    if (focus) {
      setTouched(true);
      field.current?.focus();
    }
  }, [focus]);

  const started = useRef(false);
  if (text) started.current = true;
  const lines = text.split("\n");
  const lit = note ? litLines(note.text, note.marks, text) : new Set<number>();

  /* A SAVED LINE IS NOT OFFERED AGAIN (2026-12-29): with the caret on one, or on
     nothing but saved ones, the act says it is done. A line with nothing on it is
     the moment, as an empty note is. */
  const here = lines.map((line, n) => ({ line, n })).filter(({ line, n }) => n >= at.lineStart && n <= at.lineEnd && line.trim());
  const done = here.length > 0 && here.every(({ n }) => lit.has(n));
  /* Hide "Save this moment" on an untouched empty field so the note doesn't
     offer to save something before the person has interacted with it. Space is
     reserved by `.waka-moment-note-row` min-height so nothing shifts. */
  const showMarkAction = touched || Boolean(text.trim()) || Boolean(note?.text);

  /* Said once: what is lit here is not repeated under the note. */
  const litIds = note ? note.marks.filter((one) => lines.some((line, at) => lit.has(at) && line === note.text.split("\n")[one.lineStart])).map((one) => one.inspirationId).join(" ") : "";
  useEffect(() => { onLit?.(litIds ? litIds.split(" ") : []); }, [litIds]); // eslint-disable-line react-hooks/exhaustive-deps -- when the lit lines change

  /* Once there are words the field stays, even if they are all deleted again. */
  if (onlyWritten && (!read || !started.current)) return null;

  return (
    <section className="waka-moment-note" data-note>
      <div className="waka-moment-note-paper" onClick={(event) => { setTouched(true); if (event.target === event.currentTarget) field.current?.focus(); }}>
        <div className="waka-moment-note-sheet">
          <div className="waka-moment-note-behind" aria-hidden="true" lang={textLang(text)}>
            {lines.map((line, at) => <span key={at} className={lit.has(at) ? "waka-moment-note-lit" : undefined}>{line}{"\n"}</span>)}
          </div>
          <textarea ref={field} className="waka-moment-note-field" value={text} rows={1} lang={textLang(text)}
            aria-label={say("weekNoteLabel")} placeholder={say("weekNoteLabel")} onChange={(event) => { setTouched(true); change(event.target.value); }} onSelect={place}
            onPointerDown={() => setTouched(true)}
            /* Pressed near the foot, what saves it comes up with it (2026-12-28). */
            onFocus={(event) => { setTouched(true); event.currentTarget.closest(".waka-moment-note-sheet")?.nextElementSibling?.scrollIntoView?.({ block: "nearest" }); }} />
        </div>
      <div className="waka-moment-note-row">
        {showMarkAction ? (
          <button type="button" className="waka-moment-note-act" data-act="mark" aria-disabled={done || undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!done) void mark(); }}>{say(done ? "weekMarked" : here.length ? "weekMark" : "weekMarkMoment")}</button>
        ) : null}
        {/* the choice is about the line being saved: beside a saved one it would say what that one is, wrongly */}
        {here.length && !done ? beside : null}
        {note?.text ? <a className="waka-moment-note-act waka-moment-note-export" data-act="export" href={noteExportPath(note.id)} download aria-label={say("weekExport")} title={say("weekExport")}><HomeActionIcon kind="download" /></a> : null}
      </div>
      </div>
      {lit.size ? (
        <ul className="sr-only" data-lit>
          {lines.map((line, at) => (lit.has(at) ? <li key={at} lang={textLang(line)}>{line}</li> : null))}
        </ul>
      ) : null}
      {kept ? <p className={kept === "lit" ? "sr-only" : "waka-moment-note-quiet"} role="status" data-kept>{say("weekMarked")}</p> : null}
      {notKept ? <p className="waka-moment-note-quiet" role="status" data-not-kept>{say("weekMarkNotKept")}</p> : null}
      {waiting ? <p className="waka-moment-note-quiet" role="status" data-note-waiting>{say(networkGone ? "weekWaiting" : "worldSendsItself")}</p> : null}
    </section>
  );
}
