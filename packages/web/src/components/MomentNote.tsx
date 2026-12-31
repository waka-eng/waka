/**
 * THE MOMENT'S NOTE, ON THE PHONE (goal `the-week-comes-home`, task E2).
 *
 * A running page for the talk on now. It is kept on the phone at every
 * keystroke and sent a beat after typing stops, so a cut network loses
 * nothing; the phone's copy wins on opening only while it has not been sent.
 * "Save this line" marks the line under the caret (or the selected lines):
 * those words, and only those, become a save, in the cohort under this talk
 * when the page's "In the cohort" is on, private otherwise. On an empty line it is
 * the last line they wrote (`linesToSave`); with nothing new written, the save
 * holds only the time. Marked lines are lit; the rest stay the student's
 * own. One press downloads the whole note as Markdown.
 *
 * A MARKED LINE LIGHTS WHERE IT STANDS (2026-12-25): the lines were repeated
 * in a list under the page (Law 4). A copy of the page lies behind the field,
 * letter for letter, and only its marked lines give light. The copy also
 * makes the field as tall as its words, so the page scrolls and the field
 * never does. While a line is being typed, the lit ones stay lit.
 *
 * WHAT IS TYPED IS NEVER WIPED (2026-12-29). The phone's copy stands at once,
 * and what is typed before the server has answered is put with what it
 * answers. Sending is `lib/talk-notes`: one text, one line after another, from
 * any page. This page draws it. A letter still being composed is never touched:
 * lines from another device wait for it to end. A line longer than a save is
 * said plainly and dropped; it is still in the note.
 *
 * HELP NEVER WAITS HERE EITHER (2026-12-31). Words saved here that say what home answers with the way to
 * somebody get that same way, under the note (`HelpHere`): a line as it is pressed, the note as it is put down after a
 * pause. They are read on the device, before anything is sent.
 * Opened again within the two days home minds such words, the note has it from the start: a reload had taken it away,
 * and home never hears a line that was not pressed. What stood there longer is not read.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { noteExportPath, type ApiMomentNote } from "../lib/api/notes";
import { helpIn, orHeard, type Help } from "../lib/help-heard";
import { t, type SupportedLocale } from "../lib/i18n";
import { linesAt, linesToSave, litLines } from "../lib/note-lines";
import { profileStorageKey, type ProfileStorageScope } from "../lib/profile-storage";
import { heardFromTab, keepTalkMark, keepTalkText, linesOf, NOTE_MAX_CHARS, openTalk, sendTalk, talkMarks, talkText, talkUnkept, watchTalkNotes } from "../lib/talk-notes";
import { textLang } from "../lib/text-lang";
import { HelpHere } from "./HelpHere";

export const NOTE_SEND_PAUSE_MS = 800;
/** As long as home minds them (`MINDED_HOURS` in the api's `save-material`). */
const NOTE_MINDED_MS = 48 * 3_600_000;
/** Two presses closer than this, with nothing typed between them, are one. */
const NOTE_ONE_PRESS_MS = 700;
/** How often a note that could not be sent is tried again while it is on screen. */
export const NOTE_AGAIN_MS = 30_000;

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`);

export function MomentNote({ scope, momentId, groupId, locale, focus = false, inCohort = false, beside, onlyWritten = false, onMarked, onLanded, onLit }: { /** A saved line reached the server: whether it was made public. */ onLanded?: (inCohort: boolean) => void; /** The saves whose lines are lit here now. */ onLit?: (ids: readonly string[]) => void; /** A line was saved: whatever was chosen for it was that line's. */ onMarked?: () => void; scope: ProfileStorageScope; momentId: string; /** whose talk it is */ groupId?: string; locale: SupportedLocale; focus?: boolean; inCohort?: boolean; /** stands at the end of the note's own row */ beside?: ReactNode;
  /** A talk that is over (2026-12-28): its note stands only if something was
      written in it. An empty field under every past talk is a control with
      nothing to do; the talk on now always has its note. */ onlyWritten?: boolean }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [text, setText] = useState("");
  const [read, setRead] = useState(false);
  const [note, setNote] = useState<ApiMomentNote | null>(null);
  const [waiting, setWaiting] = useState(false);
  /** A saved line says so by lighting; one with no words to light says it in words. */
  const [kept, setKept] = useState<false | "lit" | "said">(false);
  const [notKept, setNotKept] = useState(false);
  /* Counts nothing they see: what waits to be sent is read again. */
  const [, setOnItsWay] = useState(0);
  const pressed = useRef({ at: -Infinity, words: "" });
  const [touched, setTouched] = useState(focus);
  const field = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef("");
  /* Read when a mark lands, which can be long after the press. */
  const landed = useRef(onLanded); landed.current = onLanded;
  const [stuck, setStuck] = useState<"worldComposerTooLong" | "worldNotSaved" | null>(null);
  const composing = useRef(false), joined = useRef({ before: "", after: "" });
  /** Where the caret goes once words were put in around it. */
  const caret = useRef<[number, number] | null>(null);
  const [help, setHelp] = useState<Help | null>(null), [stood, setStood] = useState(false);
  const hear = (...words: string[]) => { const now = helpIn(...words); if (now) setHelp((was) => orHeard(was, now)); };
  /** Lines read already, and those that were not typed here on this visit. */
  const known = useRef(new Set<string>());
  /** Those typed here since: each by itself, and together, as one save of them would be read. */
  const hearNote = () => {
    const fresh = latest.current.split("\n").filter((line) => line.trim() && !known.current.has(line));
    if (!fresh.length) return;
    for (const line of fresh) known.current.add(line);
    hear(...fresh, fresh.join("\n"));
  };
  /** What they wrote here before, that same day or the next. */
  const hearAgain = (words: string) => { const now = helpIn(...words.split("\n"), words); if (now) setHelp((was) => { if (!was) setStood(true); return orHeard(was, now); }); };
  const show = (value: string, moved = 0) => {
    /* From another device or tab. */
    const typed = new Set(latest.current.split("\n"));
    for (const line of value.split("\n")) if (!typed.has(line)) known.current.add(line);
    const area = field.current;
    if (area && document.activeElement === area) caret.current = [area.selectionStart + moved, area.selectionEnd + moved];
    latest.current = value; setText(value);
  };
  /** The words the field itself holds. What came from elsewhere is drawn a
      moment after it is known, and a letter typed in that moment is typed on these. */
  const drawn = useRef("");
  useLayoutEffect(() => { drawn.current = text; }, [text]);
  useLayoutEffect(() => { if (caret.current) { field.current?.setSelectionRange(...caret.current); caret.current = null; } }, [text]);
  const send = () => { if (timer.current) window.clearTimeout(timer.current); timer.current = null; return sendTalk(scope, momentId).catch(() => undefined); };

  const sendSoon = () => { if (timer.current) window.clearTimeout(timer.current); timer.current = window.setTimeout(() => { hearNote(); void send(); }, NOTE_SEND_PAUSE_MS); };

  useEffect(() => {
    let alive = true;
    /* The phone's copy at once; the server's when it answers, unless something was typed. */
    composing.current = false; joined.current = { before: "", after: "" };
    const kept = talkText(scope, momentId)?.text ?? "";
    latest.current = kept; known.current = new Set(kept.split("\n")); setHelp(null); setStood(false); setText(kept); setNote(null); setRead(Boolean(kept)); setKept(false); setNotKept(false);
    const state = () => {
      const row = talkText(scope, momentId), waits = Boolean(row?.unsent) || talkMarks(scope, momentId).length > 0;
      setWaiting(waits && Boolean(row?.tried) && !row?.refused);
      setStuck(waits && row?.refused ? (row.text.length > NOTE_MAX_CHARS ? "worldComposerTooLong" : "worldNotSaved") : null);
    };
    state();
    if (talkText(scope, momentId)?.unsent) hearAgain(kept);
    const stop = watchTalkNotes((news) => {
      if (news.momentId !== momentId || news.scope.profileId !== scope.profileId || news.scope.accountId !== scope.accountId) return;
      if (news.kind === "note") setNote(news.note);
      if (news.kind === "joined") {
        if (composing.current) joined.current = { before: news.before + joined.current.before, after: joined.current.after + news.after };
        else show(news.before + latest.current + news.after, news.before.length);
      }
      if (news.kind === "line") {
        const { mark, saved } = news;
        if (saved) setNote((was) => (was ? { ...was, marks: [...was.marks.filter((m) => m.inspirationId !== saved.inspirationId), { ...saved, markedAt: new Date().toISOString() }] } : was));
        setKept(saved && mark.expected ? "lit" : "said");
        landed.current?.(mark.inCohort);
      }
      if (news.kind === "line-refused") setNotKept(true);
      if (news.kind === "rests") { state(); setOnItsWay((was) => was + 1); }
    });
    void openTalk(scope, momentId).then((found) => {
      if (!alive) return;
      const row = talkText(scope, momentId);
      if (found) setNote((was) => was ?? found);
      if (found && Date.now() - Date.parse(found.updatedAt) < NOTE_MINDED_MS) hearAgain(found.text);
      if (!composing.current && row && row.text !== latest.current) show(row.text);
      setRead(true);
      if (focus) field.current?.focus();
    }).catch(() => { if (alive) setRead(true); });
    let trying: Promise<unknown> | null = null;
    const again = () => {
      /* PUT AWAY IN THE MIDDLE OF A WORD: what is on the screen goes now. */
      const words = field.current?.value;
      if (document.visibilityState === "hidden" && words !== undefined && words !== latest.current) change(words);
      if (document.visibilityState === "hidden" && !timer.current) return;
      if (timer.current) hearNote();
      trying = send().finally(() => { trying = null; });
    };
    /* The same talk in another tab: one note, so what was typed there stands here. */
    const other = (event: StorageEvent) => {
      if (event.key !== profileStorageKey(scope, `weekNote:${momentId}`) || composing.current) return;
      const now = heardFromTab(scope, momentId, latest.current, event.newValue);
      if (now && now.text !== latest.current) show(now.text);
      if (now?.back) sendSoon();
    };
    /* When the network returns, when the page is shown again, and on a clock:
       a server in trouble never says it is better (2026-12-28). With nothing
       waiting each of these sends nothing. */
    window.addEventListener("online", again); document.addEventListener("visibilitychange", again); window.addEventListener("storage", other);
    const clock = window.setInterval(() => { if (!trying && document.visibilityState !== "hidden") again(); }, NOTE_AGAIN_MS);
    return () => {
      alive = false; stop(); window.clearInterval(clock); window.removeEventListener("online", again); document.removeEventListener("visibilitychange", again); window.removeEventListener("storage", other);
      /* Left before the pause was over: it goes from wherever they went. */
      if (timer.current) void send();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one read per talk and profile
  }, [momentId, scope.accountId, scope.profileId]);

  const change = (value: string) => {
    const put = joined.current, had = put.before + drawn.current + put.after;
    latest.current = value; drawn.current = value; setText(value); setKept(false); setNotKept(false);
    const more = keepTalkText(scope, momentId, put.before + value + put.after, had);
    if (more && composing.current) joined.current = { ...put, after: `${put.after}\n${more}` };
    else if (more) show(`${value}\n${more}`);
    sendSoon();
  };
  const composed = (value: string) => {
    composing.current = false;
    const { before, after } = joined.current;
    if (!before && !after) return;
    joined.current = { before: "", after: "" }; show(before + value + after, before.length);
  };

  /** Where the caret is: which line a save would take. */
  const [at, setAt] = useState({ lineStart: 0, lineEnd: 0 });
  const place = () => { const area = field.current; if (!area) return; const next = linesAt(area.value, area.selectionStart, area.selectionEnd);
    setAt((was) => (was.lineStart === next.lineStart && was.lineEnd === next.lineEnd ? was : next)); };
  useEffect(place, [text, read]);
  /* Moved with no key and no tap (the caret dragged, the space bar held): the field says so to the page alone. */
  useEffect(() => {
    const moved = () => { if (document.activeElement === field.current) place(); };
    document.addEventListener("selectionchange", moved);
    return () => document.removeEventListener("selectionchange", moved);
  }, []);

  /** Lines that are a save, or are on their way to be one. */
  const saved = (words: string) => {
    const lines = note ? litLines(note.text, note.marks, words) : new Set<number>();
    for (const one of talkMarks(scope, momentId)) {
      const found = one.expected ? linesOf(words, one) : null;
      for (let line = found?.lineStart ?? 0; found && line <= found.lineEnd; line += 1) lines.add(line);
    }
    return lines;
  };
  const mark = async () => {
    const area = field.current;
    /* The field, not the last change event: a tap while Korean is still
       being composed must keep the syllable on screen (E5). */
    const words = area?.value ?? text;
    if (words !== text) change(words);
    /* A thumb that lands twice saves once: the second would be a moment nobody meant. */
    if (performance.now() - pressed.current.at < NOTE_ONE_PRESS_MS && pressed.current.words === words) return;
    pressed.current = { at: performance.now(), words };
    const { words: written, ...lines } = linesToSave(words, linesAt(words, area?.selectionStart ?? 0, area?.selectionEnd ?? 0), saved(words));
    const expected = written ? words.split("\n").slice(lines.lineStart, lines.lineEnd + 1).join("\n").trim() : "";
    setKept(false); setNotKept(false);
    /* On the phone first: a mark made with no network is sent when it returns. */
    keepTalkMark(scope, momentId, { clientMarkId: newId(), ...lines, expected, inCohort: inCohort && Boolean(expected), at: new Date().toISOString(), ...(groupId ? { groupId } : {}) });
    hearNote(); hear(expected);
    onMarked?.(); setOnItsWay((was) => was + 1);
    await send();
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
     the last one they wrote, and the moment where that is saved already, as an empty
     note is. One still on its way is not said to be saved, and not saved twice. */
  const had = saved(text), takes = linesToSave(text, at, had);
  const here = takes.words ? lines.map((line, n) => ({ line, n })).filter(({ line, n }) => n >= takes.lineStart && n <= takes.lineEnd && line.trim()) : [];
  const done = here.length > 0 && here.every(({ n }) => had.has(n)), isSaved = done && here.every(({ n }) => lit.has(n));
  /* Not the line right above the caret: which one it is stands in a quieter light than a saved one. */
  const next = here.length > 0 && !done && !lines.slice(at.lineStart, at.lineEnd + 1).some((line) => line.trim()) && takes.lineStart !== at.lineStart - 1 ? takes.lineStart : -1;
  /* Hide "Save this moment" on an untouched empty field so the note doesn't
     offer to save something before the person has interacted with it. Space is
     reserved by `.waka-moment-note-row` min-height so nothing shifts. */
  const showMarkAction = touched || Boolean(text.trim()) || Boolean(note?.text);

  /* Said once: what is lit here is not repeated under the note. */
  const held = note ? note.text.split("\n") : [], litWords = new Set([...lit].map((at) => lines[at]));
  const litIds = note ? note.marks.filter((one) => litWords.has(held[one.lineStart])).map((one) => one.inspirationId).join(" ") : "";
  useEffect(() => { onLit?.(litIds ? litIds.split(" ") : []); }, [litIds]); // eslint-disable-line react-hooks/exhaustive-deps -- when the lit lines change

  /* Once there are words the field stays, even if they are all deleted again. */
  if (onlyWritten && (!read || !started.current)) return null;

  return (
    <section className="waka-moment-note" data-note>
      <div className="waka-moment-note-paper" onClick={(event) => { setTouched(true); if (event.target === event.currentTarget) field.current?.focus(); }}>
        <div className="waka-moment-note-sheet">
          <div className="waka-moment-note-behind" aria-hidden="true" lang={textLang(text)}>
            {lines.map((line, at) => <span key={at} className={lit.has(at) ? "waka-moment-note-lit" : at === next ? "waka-moment-note-next" : undefined}>{line}{"\n"}</span>)}
          </div>
          <textarea ref={field} className="waka-moment-note-field" value={text} rows={1} lang={textLang(text)}
            aria-label={say("weekNoteLabel")} placeholder={say("weekNoteLabel")} onChange={(event) => { setTouched(true); change(event.target.value); }} onSelect={place}
            onPointerDown={() => setTouched(true)}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={(event) => composed(event.currentTarget.value)}
            /* Pressed near the foot, what saves it comes up with it (2026-12-28). */
            onFocus={(event) => { setTouched(true); event.currentTarget.closest(".waka-moment-note-sheet")?.nextElementSibling?.scrollIntoView?.({ block: "nearest" }); }} />
        </div>
      <div className="waka-moment-note-row">
        {showMarkAction ? (
          <button type="button" className="waka-moment-note-act" data-act="mark" aria-disabled={done || undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!done) void mark(); }}>{say(isSaved ? "weekMarked" : here.length ? "weekMark" : "weekMarkMoment")}</button>
        ) : null}
        {/* the choice is about the line being saved: beside a saved one it would say what that one is, wrongly */}
        {here.length && !done ? beside : null}
        {note?.text ? <a className="waka-moment-note-act waka-moment-note-export" data-act="export" href={noteExportPath(note.id, scope.profileId)} download aria-label={say("weekExport")} title={say("weekExport")}>{say("weekExportWord")}</a> : null}
      </div>
      </div>
      {lit.size ? (
        <ul className="sr-only" data-lit>
          {lines.map((line, at) => (lit.has(at) ? <li key={at} lang={textLang(line)}>{line}</li> : null))}
        </ul>
      ) : null}
      {kept ? <p className={kept === "lit" ? "sr-only" : "waka-moment-note-quiet"} role="status" data-kept>{say("weekMarked")}</p> : null}
      {/* Before what comes and goes under it, so it keeps its place. */}
      {help ? <HelpHere help={help} stood={stood} locale={locale} /> : null}
      {notKept ? <p className="waka-moment-note-quiet" role="status" data-not-kept>{say("weekMarkNotKept")}</p> : null}
      {waiting ? <p className="waka-moment-note-quiet" role="status" data-note-waiting>{say(talkUnkept(scope, momentId) ? "worldSendsWhileOpen" : "worldSendsItself")}</p> : null}
      {stuck ? <p className="waka-moment-note-quiet" role="status" data-note-stuck>{say(stuck)}</p> : null}
    </section>
  );
}
