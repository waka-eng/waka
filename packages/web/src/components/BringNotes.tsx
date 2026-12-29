/**
 * ═══ WHAT WILL COME IN, BEFORE IT DOES (2026-12-29) ═══════════════════════
 *
 * One paste, or one file, that is plainly several notes (`lib/many-notes.ts`)
 * is shown as those notes, in their own words. A light beside one says it
 * comes in; pressed, its light goes out and it stays behind, and pressed again
 * it is back. Never how many. Nothing has left the device: Save is what sends.
 *
 * WHOSE THEY ARE IS ASKED FIRST WHERE THE FILE CANNOT SAY. A chat only one
 * person wrote in may be this person's own, or somebody they never answered,
 * and only they know. Until they say so there is no Save.
 *
 * Chosen from six drawings (docs/six-laws.md): a filled card is a save, and
 * these are not saves yet; one at a time was a press for every note; words
 * that only faded did not say they could be pressed.
 */
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { KEEP_WORDS_LIMIT } from '../lib/keep-ready';
import { t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';
import type { BroughtNote } from '../lib/many-notes';
import { BackChevron } from './BackChevron';
import { DialogSurface } from './DialogSurface';
import { useNativeBack } from './SurfaceHeader';

export interface NotesToBring {
  /** Oldest first in a chat; in a paste, as they stand in it. */
  notes: BroughtNote[];
  sure: boolean;
  notAll?: boolean;
  /** They came in a zip with other things in it, which stay out. */
  wordsOnly?: boolean;
  /** The text as it was, when it may also be saved as one. */
  whole?: string;
}

export function BringNotes({ found, locale, onSave, onBack }: {
  found: NotesToBring; locale: SupportedLocale;
  /** What comes in, oldest first; rejects when the device could not hold it. */
  onSave: (texts: string[]) => Promise<void>;
  onBack: () => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const [mine, setMine] = useState(found.sure);
  const [out, setOut] = useState(() => new Set(found.notes.flatMap((note, at) => note.aside ? [at] : [])));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const pressed = useRef(false);
  const back = () => { if (!pressed.current) onBack(); };
  useNativeBack(back, 'bring-notes');
  const chosen = found.notes.filter((_, at) => !out.has(at)).map(note => note.text);
  /* As it was; with some left out, what is left of it. */
  const one = found.whole === undefined ? null : out.size ? chosen.join('\n\n') : found.whole;
  const save = async (texts: string[]) => {
    if (pressed.current || !texts.length) return;
    pressed.current = true; setSaving(true); setFailed(false);
    try { await onSave(texts); } catch { setFailed(true); } finally { pressed.current = false; setSaving(false); }
  };
  /* A chat is read from its newest. What they pasted stays in the order they see it in. */
  const inOrder = found.notes.map((note, at) => [note, at] as const), shown = found.whole === undefined ? inOrder.reverse() : inOrder;
  const flip = (at: number) => setOut(was => { const now = new Set(was); if (!now.delete(at)) now.add(at); return now; });
  return createPortal(
    <DialogSurface className="waka-bring" aria-label={say(mine ? 'bringTitle' : 'bringMineAsk')} focusFirst={false} onClose={back}>
      <div className="waka-bring-list" tabIndex={-1}>
        <h2>{say(mine ? 'bringTitle' : 'bringMineAsk')}</h2>
        <p className="waka-bring-how">{mine ? `${say('bringHow')}${found.notAll ? ` ${say('bringNotAll')}` : ''}${found.wordsOnly ? ` ${say('bringWordsOnly')}` : ''}` : say('bringMineWhy')}</p>
        <ul>
          {shown.map(([note, at]) => <li key={at}>
            {mine ? <button type="button" className="waka-bring-note" aria-pressed={!out.has(at)} disabled={saving} lang={textLang(note.text)} onClick={() => flip(at)}><span>{note.text}</span></button>
              : <span className="waka-bring-note" lang={textLang(note.text)}><span>{note.text}</span></span>}
          </li>)}
        </ul>
      </div>
      {failed ? <p className="waka-bring-said" role="alert">{say('bringFailed')}</p> : null}
      <div className="chat-bar waka-bring-foot">
        <BackChevron locale={locale} className="chat-back-now" onBack={back} />
        <span>
          {mine && one && one.length <= KEEP_WORDS_LIMIT && chosen.length > 1 ? <button type="button" className="waka-line-aside" disabled={saving} onClick={() => void save([one])}>{say('bringOne')}</button> : null}
          {mine ? <button type="button" className="waka-line-ask" data-bring-save disabled={saving || !chosen.length} onClick={() => void save(chosen)}>{say('worldKeepSend')}</button>
            : <button type="button" className="waka-line-ask" data-bring-mine onClick={() => setMine(true)}>{say('bringMineYes')}</button>}
        </span>
      </div>
    </DialogSurface>, document.body);
}
