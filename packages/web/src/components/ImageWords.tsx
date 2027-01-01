/**
 * ═══ THE WORDS HEARD IN A RECORDING ═══════════════════════════════════════
 *
 * Folded behind one row under the recording, with a way to correct them; open
 * when the recording is all there is (`HeardWords`). A recording cannot be read,
 * so its words are for the person.
 *
 * A PICTURE'S ARE NOT HERE (founder, 2026-12-30: "its for waka to read whats in
 * screenshot to capture inspiration"). WAKA goes on reading them, for its own
 * thoughts, for search and for the row in 내 영감; under the picture they were
 * the picture said twice.
 */
import { useEffect, useRef, useState } from 'react';

import { useNeedsAiYes } from '../lib/ai-yes';
import { helpIn, orHeard, type Help } from '../lib/help-heard';
import { t, type SupportedLocale } from '../lib/locales';
import type { ImageWordsStatus } from '../lib/api/attachments';
import type { FixOutcome } from '../lib/use-image-words';
import { HelpHere } from './HelpHere';

export interface ReadWords { status: ImageWordsStatus; text?: string }

export function ReadWordsQuote({ words, locale, onFix, left, onWords, disabled, startsOpen = false }: {
  startsOpen?: boolean;
  words: ReadWords; locale: SupportedLocale;
  /** Absent: Fix is not offered (another account's view, a read-only session). */
  onFix?: (text: string) => Promise<FixOutcome>;
  /** What they had typed over them and the server does not have, and each change of it. */
  left?: () => { text: string; unsent?: true } | null; onWords?: (text: string) => void;
  disabled: boolean;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const label = say('worldTranscript'), unread = useNeedsAiYes();
  const [fixing, setFixing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  /* Until it is pressed it stands as the page says: whether these are all there is may be learned after them. */
  const [asked, setOpen] = useState<boolean | null>(null), open = asked ?? startsOpen;
  /* Opened at the foot of a phone, the words were under the bar. */
  const shown = useRef<HTMLDivElement>(null), pressed = useRef(false);
  useEffect(() => { if (open && pressed.current) shown.current?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' }); }, [open]);
  /* Beside their words from the press on, whether they go or not. */
  const [help, setHelp] = useState<Help | null>(null), hear = (typed: string) => { const now = helpIn(typed); if (now) setHelp(was => orHeard(was, now)); };
  /* What did not go is in the field, where the bar led to it. */
  const waits = onFix && fixing === null ? left?.() : null, didNotGo = waits?.unsent ? waits.text : null;
  useEffect(() => { if (didNotGo === null) return; setOpen(true); setFixing(didNotGo); onWords?.(didNotGo); hear(didNotGo); }, [didNotGo]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Nothing heard: nothing drawn. The recording stands on its own. */
  if (words.status === 'reading' && unread) return null;
  if (words.status === 'unknown' || words.status === 'unreadable' || words.status === 'retrying' || words.status === 'failed') return null;
  const send = async () => {
    if (!onFix || fixing === null || !fixing.trim()) return;
    setBusy(true); setNote(''); hear(fixing);
    const outcome = await onFix(fixing.trim());
    setBusy(false);
    if (outcome === 'saved') setFixing(null);
    else setNote(say(outcome === 'changed' ? 'worldReadWordsChanged' : 'worldReadWordsFixFailed'));
  };
  const field = fixing !== null ? <textarea className="waka-note-read-fix" aria-label={label} value={fixing} autoFocus
    disabled={busy} onChange={event => { setFixing(event.target.value); onWords?.(event.target.value); }} /> : null;
  const act = onFix ? (fixing === null
    ? <button type="button" className="waka-note-read-act" disabled={disabled} onClick={() => { setNote(''); setFixing(left?.()?.text ?? words.text ?? ''); }}>{say('worldReadWordsFix')}</button>
    : <button type="button" className="waka-note-read-act" disabled={disabled || busy || !fixing.trim()} onClick={() => { void send(); }}>{say('worldReadWordsFixDone')}</button>) : null;
  if (words.status === 'reading') return <div className="waka-note-read"><p className="waka-note-read-quiet" role="status">{say('worldTranscriptTranscribing')}</p></div>;
  return <div ref={shown} className="waka-note-read">
    <button type="button" className="waka-note-read-label" aria-expanded={open} disabled={busy}
      onClick={() => { if (open) { setFixing(null); setNote(''); } pressed.current = true; setOpen(!open); }}>
      <span>{label}</span>
      <svg width="12" height="7" viewBox="0 0 12 7" fill="none" aria-hidden="true"><path d="M1 1l5 5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    {open ? <>
      {field ?? <p className="waka-note-read-text">{words.text}</p>}
      {note ? <p className="waka-note-read-quiet" role="alert">{note}</p> : null}
      {act}
    </> : null}
    {help ? <HelpHere help={help} locale={locale} /> : null}
  </div>;
}
