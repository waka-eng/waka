import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DialogSurface } from './DialogSurface';
import { SurfaceHeader } from './SurfaceHeader';
import { BreathWords } from './BreathWords';
import { textLang } from '../lib/text-lang';
import { GroundSaves, type GroundSaveCard } from './GroundSaves';
import { WholeLine } from './WholeLine';
import { t, type SupportedLocale } from '../lib/locales';
import { useLineOpen } from '../lib/use-line-open';

import type { ReadingDetailActions } from './ReadingDetails';
const ReadingDetails = lazy(() => import('./ReadingDetails'));

/**
 * ═══ THE READ, WHOLE, AND EVERYTHING IT DOES UNDER IT (2026-11-12) ════════
 *
 * The bubble holds the whole read (it is never cut off), so there is no
 * "read in full" to open: founder, of the page that did it, "sooo big and
 * ugly". Chosen from six ("bubble grows in place"): the read stays with the
 * creature that said it, and its acts are one row at its foot. Why? and
 * Chat about this in words, Share and Edit as icons after them.
 *
 * REPLACED, 2026-12-26 (founder: "this current top of mind feels so complex
 * and not wow"). The bubble no longer has to hold everything in words. The
 * lead is ONE short sentence, written from two or three of the person's own
 * saves (`grounds`).
 *
 * THE SENTENCE STANDS ALONE; A PRESS OPENS ITS SAVES (founder, 2026-12-27:
 * "showing these preview of the inspirations make it more confusing… now
 * two things to read", and of the tiles under the line: "didnt we decide
 * this is too noisy"). REPLACES 2026-12-26's "directly under it stand the
 * two or three of the person's OWN saves": at rest nothing is drawn under
 * the sentence but its one act. A press on the sentence opens the saves in
 * place, each whole, the words they share lit (`GroundSaves`, `whole`); a
 * press on it again, a press outside the bubble, or Escape puts them away
 * (`useLineOpen`). The saves are still the Why, so home passes no Why? act.
 * A reading written before 2026-12-26 with no saves is still long: it is
 * clamped with its foot faded, and a press shows the whole of it
 * (`WholeLine`), as since 2026-12-10.
 *
 * EDIT IS THE ONE PAGE. Rewriting needs a field and room to type, so Edit
 * opens the quiet page with the words already in the field; leaving it with
 * unsaved words asks first.
 */
export function ReadingBubbleText({ text, locale, onShare, onChat, chatLabel, chatDisabled, details, why, whyLabel, onWhy, onNotQuite, grounds, onOpenGround }: {
  text: string; locale: SupportedLocale;
  onShare?: () => void; onChat?: () => void; chatDisabled?: boolean;
  /** THE ACT IS THE NEXT MOVE THE LINE OPENS (founder, 2026-12-28: "이걸로
      대화하기는 너무 내가 추구하는거랑 왜 다른지 너도 알지?"): the person's own
      next question, or going on with the chat that stands. Without words of
      its own there is no act. */
  chatLabel?: string; details?: ReadingDetailActions;
  /** The saves the read rests on, by their own words. */
  why?: ReadonlyArray<{ id: string; preview: string; photoId?: string | null; wordless?: boolean }>;
  /** Why?, answered in a chat: WAKA says the read and the saves it came
      from (founder, 2026-11-12: "when clicking on why, open chat and tell
      user how this was formed"). */
  onWhy?: () => void;
  /** What the Why? act says: "From your inspirations" on home (no count: states render, numerals never). */
  whyLabel?: string;
  /** "Not quite": the person says the read is off, and says what is closer. */
  onNotQuite?: () => void;
  /** The saves this line rests on: opened by a press on the sentence, never drawn at rest (2026-12-27). */
  grounds?: readonly GroundSaveCard[];
  /** Opens one of them, through home's own open-a-save path. */
  onOpenGround?: (id: string) => void;
}) {
  const [editing, setEditing] = useState<{ text: string; details: ReadingDetailActions } | null>(null);
  const [editState, setEditState] = useState({ dirty: false, busy: false });
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const close = () => { if (editState.busy) return; if (editState.dirty) setConfirmDiscard(true); else setEditing(null); };
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const chat = chatLabel ? onChat : undefined;
  const hasWhy = Boolean(why && why.length && onWhy);
  /* ═══ TWO ACTS ON THE BUBBLE; THE REST ON A LONG PRESS (audit, 2026-11-26:
     four acts ran past the bubble's edge, and the founder: "so many action
     buttons in a small space") ═══ Share and Edit wording open from a long
     press (or a right click) on the words, as an action sheet from the
     foot of the screen, the way iOS offers an item's other actions. */
  const [more, setMore] = useState(false);
  const held = useRef(0);
  /* The words, where focus goes back to once the sheet's choice is done. */
  const words = useRef<HTMLSpanElement>(null);
  const hold = () => { window.clearTimeout(held.current); held.current = window.setTimeout(() => setMore(true), 500); };
  const letGo = () => window.clearTimeout(held.current);
  /* MORE BELOW, SAID IN LIGHT (founder, 2026-12-10). A read taller than its
     slot scrolls; its foot fades while more of it is below, so the cut reads
     as "keeps going", not as a sentence chopped in half. Observed, never
     measured once: the slot changes with the window and the words. */
  const [moreBelow, setMoreBelow] = useState(false);
  useEffect(() => {
    const node = words.current;
    if (!node) return;
    const check = () => setMoreBelow(node.scrollHeight - node.scrollTop - node.clientHeight > 2);
    check();
    node.addEventListener('scroll', check, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    observer?.observe(node);
    if (node.firstElementChild) observer?.observe(node.firstElementChild);
    return () => { node.removeEventListener('scroll', check); observer?.disconnect(); };
  }, [text]);
  /* PRESSED (founder, 2026-12-27; 2026-12-26: "clicking on speech bubble
     should reveal whole thing"). With saves behind the line, a press opens
     them in place and a second press puts them away. With none, and only
     when the sentence runs on below its slot, a press shows it whole in the
     middle of the screen (`WholeLine`); a press anywhere puts it back. A
     scroll or a hold is not a press. */
  const [whole, setWhole] = useState(false);
  const hasSaves = Boolean(grounds?.length);
  const saves = useLineOpen(words, text);
  const hasMore = hasSaves || moreBelow;
  const from = useRef<{ x: number; y: number; at: number } | null>(null);
  const lift = (event: { clientX: number; clientY: number; timeStamp: number }) => {
    letGo();
    const start = from.current; from.current = null;
    pressed.current = Boolean(hasMore && start && event.timeStamp - start.at < 450 && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 10);
  };
  /* OPENED BY THE CLICK THAT FOLLOWS THE PRESS, NOT BY THE LIFT (measured
     2026-12-26 with a touch at 390x760): opened at the lift, the bubble was
     up before the browser sent the tap's click, the click landed on it, and
     "a press anywhere puts it back" put it back at once. On a phone the
     press showed nothing. */
  const pressed = useRef(false);
  const act = () => { if (hasSaves) saves.toggle(); else setWhole(true); };
  const open = () => { if (!pressed.current) return; pressed.current = false; act(); };
  const putBack = () => { setWhole(false); words.current?.focus({ preventScroll: true }); };
  const edit = details ? () => { setEditState({ dirty: false, busy: false }); setConfirmDiscard(false); setEditing({ text, details }); } : null;
  return <>
    <span className="waka-reading-preview">
      {/* A LONG READ SCROLLS INSIDE THE BUBBLE, so it takes focus: a keyboard
          reaches its end too (code review, 2026-11-13). */}
      <span ref={words} className="jar-char-bubble-reading" data-more={moreBelow ? "" : undefined} tabIndex={0}
        /* With saves behind it the sentence is the control that opens them, named by its own words. */
        {...(hasSaves ? { role: 'button', 'aria-expanded': saves.open, 'data-opens': 'saves' } : { role: 'region', 'aria-label': say('worldNowTitle') })}
        onContextMenu={onShare || edit || onNotQuite ? event => { event.preventDefault(); setMore(true); } : undefined}
        onKeyDown={event => { if ((event.key === 'Enter' || (event.key === ' ' && hasSaves)) && hasMore && event.target === event.currentTarget) { event.preventDefault(); act(); } }}
        onPointerDown={event => { from.current = { x: event.clientX, y: event.clientY, at: event.timeStamp }; if (onShare || edit || onNotQuite) hold(); }} onPointerUp={lift} onClick={open} onPointerLeave={letGo} onPointerCancel={letGo}><BreathWords text={text} /></span>
    </span>
    {hasSaves && saves.open ? <GroundSaves saves={grounds!} locale={locale} onOpen={onOpenGround} whole /> : null}
    {hasWhy || chat || onShare || edit || onNotQuite ? <span className="jar-char-bubble-acts">
      {hasWhy && onWhy ? <button type="button" className="jar-char-bubble-act" onClick={onWhy}>{whyLabel ?? say('worldReadingWhy')}</button> : null}
      {chat ? <button type="button" className="jar-char-bubble-act" disabled={chatDisabled} lang={textLang(chatLabel!)} data-invites="chat" onClick={chat}>
        {chatLabel}
      </button> : null}
    </span> : null}
    {whole ? <WholeLine text={text} label={say('worldNowTitle')} onClose={putBack}>
      {hasWhy || chat ? <span className="jar-char-bubble-acts">
        {hasWhy && onWhy ? <button type="button" className="jar-char-bubble-act" onClick={onWhy}>{whyLabel ?? say('worldReadingWhy')}</button> : null}
        {chat ? <button type="button" className="jar-char-bubble-act" disabled={chatDisabled} lang={textLang(chatLabel!)} data-invites="chat" onClick={chat}>{chatLabel}</button> : null}
      </span> : null}
    </WholeLine> : null}
    {more ? createPortal(<div className="waka-action-sheet" role="dialog" aria-modal="true" aria-label={say('worldNowTitle')}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setMore(false); } }}>
      <button type="button" className="waka-action-sheet-scrim" aria-label={say('worldCancel')} tabIndex={-1} onClick={() => setMore(false)} />
      <div className="waka-action-sheet-card">
        <div className="waka-action-sheet-group">
          {onNotQuite ? <button type="button" autoFocus onClick={() => { setMore(false); onNotQuite(); }}>{say('worldReadingNotQuite')}</button> : null}
          {edit ? <button type="button" autoFocus={!onNotQuite} onClick={() => { setMore(false); words.current?.focus(); edit(); }}>{say('worldEditWording')}</button> : null}
          {onShare ? <button type="button" autoFocus={!edit && !onNotQuite} onClick={() => { setMore(false); onShare(); }}>{say('worldShare')}</button> : null}
        </div>
        <button type="button" className="waka-action-sheet-cancel" onClick={() => setMore(false)}>{say('worldCancel')}</button>
      </div>
    </div>, document.body) : null}
    {editing ? createPortal(<div className="waka-reading-sheet">
      <DialogSurface className="waka-reading-full" aria-label={say('worldNowTitle')} onClose={close}>
        <SurfaceHeader locale={locale} back={{ kind: 'close', onBack: close, disabled: editState.busy }} title={say('worldNowTitle')} />
        <div className="waka-reading-full-body" tabIndex={0}>{confirmDiscard ? <div role="alert"><p>{say('worldReadingDiscardConfirm')}</p><button onClick={() => setConfirmDiscard(false)}>{say('worldReadingKeepEditing')}</button><button onClick={() => setEditing(null)}>{say('worldReadingDiscard')}</button></div> : null}<Suspense fallback={<p role="status">{say('worldSourceChecking')}</p>}><ReadingDetails text={editing.text} locale={locale} actions={editing.details} onEditState={setEditState} onClose={() => setEditing(null)} /></Suspense></div>
      </DialogSurface>
    </div>, document.body) : null}
  </>;
}
