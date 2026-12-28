import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DialogSurface } from './DialogSurface';
import { SurfaceHeader } from './SurfaceHeader';
import { BreathWords } from './BreathWords';
import { textLang } from '../lib/text-lang';
import { GroundSaves, type GroundSaveCard } from './GroundSaves';
import { BubbleMore } from './BubbleMore';
import { t, type SupportedLocale } from '../lib/locales';
import { useLineOpen, type MakeRoom } from '../lib/use-line-open';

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
 * THE SENTENCE STANDS ALONE; A PRESS OPENS THE WHOLE OF IT (founder,
 * 2026-12-27: "now two things to read"; 2026-12-28: "speech bubble 누르면 이게
 * 보이고 길게 누르면 이게 보인다는건 전혀 유저가 모를 듯ㅋㅋ"). At rest: the
 * sentence, a small chevron that says there is more, and the act. Open, in
 * the same bubble: the sentence whole, however long; the saves it rests on,
 * which scroll if anything must; then "Not quite", Edit and Share as plain
 * words on one quiet row. REPLACES the long press and its sheet from the
 * foot of the screen (2026-11-26), and the page a long line opened on
 * (`WholeLine`, 2026-12-26).
 *
 * EDIT IS THE ONE PAGE. Rewriting needs a field and room to type, so Edit
 * opens the quiet page with the words already in the field; leaving it with
 * unsaved words asks first.
 */
export function ReadingBubbleText({ text, locale, onShare, onChat, chatLabel, chatDisabled, details, why, whyLabel, onWhy, onNotQuite, grounds, onOpenGround, makeRoom }: {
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
  /** The world's own answer to the bubble opening (`SimApi.makeRoom`). */
  makeRoom?: MakeRoom;
}) {
  const [editing, setEditing] = useState<{ text: string; details: ReadingDetailActions } | null>(null);
  const [editState, setEditState] = useState({ dirty: false, busy: false });
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const close = () => { if (editState.busy) return; if (editState.dirty) setConfirmDiscard(true); else setEditing(null); };
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const chat = chatLabel ? onChat : undefined;
  const hasWhy = Boolean(why && why.length && onWhy);
  /* The words, where focus goes back to once an edit is done. */
  const words = useRef<HTMLSpanElement>(null);
  /* MORE BELOW, SAID IN LIGHT (founder, 2026-12-10). A read taller than its
     slot is cut at rest; its foot fades while more of it is below, so the cut reads
     as "keeps going", not as a sentence chopped in half. Observed, never
     measured once: the slot changes with the window and the words. */
  const [moreBelow, setMoreBelow] = useState(false);
  const [openedLong, setOpenedLong] = useState<string | null>(null);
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
  const edit = details ? () => { setEditState({ dirty: false, busy: false }); setConfirmDiscard(false); setEditing({ text, details }); } : null;
  const hasSaves = Boolean(grounds?.length), hasActs = Boolean(onNotQuite || edit || onShare);
  const { open, toggle, close: shut } = useLineOpen(words, text, hasSaves || hasActs || moreBelow || openedLong === text, makeRoom);
  /* Opened, it must still know how to close. */
  if (moreBelow && openedLong !== text) setOpenedLong(text);
  const opens = hasSaves || hasActs || openedLong === text;
  return <>
    <span className="waka-reading-preview">
      <span ref={words} className="jar-char-bubble-reading" role="region" aria-label={say('worldNowTitle')} data-more={moreBelow ? "" : undefined}
        data-opens={opens ? '' : undefined} data-whole={open ? '' : undefined} tabIndex={-1}><BreathWords text={text} /></span>
    </span>
    {opens ? <BubbleMore open={open} onToggle={toggle} locale={locale} /> : null}
    {hasSaves && open ? <GroundSaves saves={grounds!} locale={locale} onOpen={onOpenGround} whole /> : null}
    {hasActs && open ? <span className="waka-line-acts">
      {onNotQuite ? <button type="button" onClick={() => { shut(); onNotQuite(); }}>{say('worldReadingNotQuite')}</button> : null}
      {edit ? <button type="button" onClick={() => { words.current?.focus({ preventScroll: true }); edit(); }}>{say('worldEditWording')}</button> : null}
      {onShare ? <button type="button" onClick={onShare}>{say('worldShare')}</button> : null}
    </span> : null}
    {hasWhy || chat ? <span className="jar-char-bubble-acts">
      {hasWhy && onWhy ? <button type="button" className="jar-char-bubble-act" onClick={onWhy}>{whyLabel ?? say('worldReadingWhy')}</button> : null}
      {chat ? <button type="button" className="jar-char-bubble-act" disabled={chatDisabled} lang={textLang(chatLabel!)} data-invites="chat" onClick={chat}>
        {chatLabel}
      </button> : null}
    </span> : null}
    {editing ? createPortal(<div className="waka-reading-sheet">
      <DialogSurface className="waka-reading-full" aria-label={say('worldNowTitle')} onClose={close}>
        <SurfaceHeader locale={locale} back={{ kind: 'close', onBack: close, disabled: editState.busy }} title={say('worldNowTitle')} />
        <div className="waka-reading-full-body" tabIndex={0}>{confirmDiscard ? <div role="alert"><p>{say('worldReadingDiscardConfirm')}</p><button onClick={() => setConfirmDiscard(false)}>{say('worldReadingKeepEditing')}</button><button onClick={() => setEditing(null)}>{say('worldReadingDiscard')}</button></div> : null}<Suspense fallback={<p role="status">{say('worldSourceChecking')}</p>}><ReadingDetails text={editing.text} locale={locale} actions={editing.details} onEditState={setEditState} onClose={() => setEditing(null)} /></Suspense></div>
      </DialogSurface>
    </div>, document.body) : null}
  </>;
}
