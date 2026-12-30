/**
 * WHAT GOES INTO THE PICTURE IS PRESSED BY THEM, NEVER PICKED BY WAKA (2026-12-29).
 *
 * WAKA smiles, whatever it holds. No list of words can tell every line that must
 * not be smiled over, so WAKA offers none: their newest lines stand in plain rows,
 * as in 내 영감, with no WAKA beside them and no light on any, and one press puts
 * that line in its hands. Their photos the same, small. A few at a time; scrolling
 * brings more.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { t, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';
import type { OwnPhoto, OwnPhrase, PhraseReader } from '../lib/phrase-reads';
import { photoSpoken } from './GroundSaves';
import { SavedPhoto } from './SavedPhoto';

const LINES = 6, PHOTOS = 9, NEAR = 240;

/** The first few, and more as they scroll to the end, or while they do not fill the page. */
function Few<Item>({ few, bring, ended, title, first, children }: {
  few: number; /** Null while there is nothing to read from. */ bring: ((count: number) => Promise<readonly Item[]>) | null; ended: () => boolean; title: string; first?: ReactNode; children: (items: readonly Item[]) => ReactNode;
}) {
  const node = useRef<HTMLDivElement>(null), reading = useRef(false), live = useRef(true), [{ items, all }, setGot] = useState<{ items: readonly Item[] | null; all: boolean }>({ items: null, all: false }), name = useId();
  const more = useCallback(async (count: number) => {
    if (reading.current || !bring) return;
    reading.current = true;
    const came = await bring(count).catch(() => [] as Item[]);
    reading.current = false;
    if (live.current) setGot({ items: came.slice(0, count), all: ended() && came.length <= count });
  }, [bring, ended]);
  const look = useCallback(() => {
    const at = node.current;
    if (at && items && !all && at.scrollTop + at.clientHeight > at.scrollHeight - NEAR) void more(items.length + few);
  }, [items, all, few, more]);
  useEffect(() => { live.current = true; void more(few); return () => { live.current = false; }; }, [few, more]);
  useEffect(() => { if (!node.current?.contains(document.activeElement)) node.current?.focus({ preventScroll: true }); }, []);
  useEffect(look, [look]);
  return <div className="waka-phrase-choose" ref={node} role="group" aria-labelledby={name} aria-busy={items === null} tabIndex={-1} onScroll={look}>
    <h2 id={name} className="waka-phrase-choose-title">{title}</h2>
    {first}
    {items ? children(items) : null}
    {all || !bring && ended() ? null : <span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span>}
  </div>;
}

export function ChooseLine({ reader, without, locale, onPress, pressed, title, first, bare = false, failed = false }: {
  /** Null until the list is here. */ reader: Pick<PhraseReader, 'ready' | 'ended' | 'photoOf'> | null; /** Those that stand somewhere else on this page already. */ without: readonly string[]; locale: SupportedLocale; onPress: (line: OwnPhrase) => void;
  /** Where more than one may be pressed: which are, and they light. */ pressed?: readonly string[];
  title?: string; first?: ReactNode; /** No photo beside a line. */ bare?: boolean; /** The list did not come. */ failed?: boolean;
}) {
  return <Few few={LINES} bring={reader?.ready ?? null} ended={reader?.ended ?? (failed ? YES : NO)} title={title ?? t(locale, 'pictureWordsWhich')} first={first}>{lines => <ul className="waka-phrase-lines">
    {lines.filter(({ id }) => !without.includes(id)).map(line => {
      const photo = bare ? null : reader?.photoOf(line.id);
      return <li key={line.id}><button type="button" className="waka-list-row waka-thread-row waka-phrase-line" aria-pressed={pressed?.includes(line.id)} onClick={() => onPress(line)}>
        {photo ? <SavedPhoto small id={photo.id} className="waka-phrase-line-photo" /> : null}
        <span className="waka-phrase-line-words" lang={textLang(line.text)}>{line.text}{line.source ? <span className="waka-list-meta">{line.source}</span> : null}</span>
      </button></li>;
    })}
  </ul>}</Few>;
}
const YES = () => true, NO = () => false;

export function ChoosePhoto({ reader, standing, locale, onPress }: { reader: PhraseReader; /** A photo stands now, so it can be taken away. */ standing: boolean; locale: SupportedLocale; onPress: (photo: OwnPhoto | null) => void }) {
  return <Few few={PHOTOS} bring={reader.photos} ended={reader.photosEnded} title={t(locale, 'pictureWordsWhichPhoto')}
    first={standing ? <button type="button" className="waka-phrase-none-ask" onClick={() => onPress(null)}>{t(locale, 'pictureWordsNoPhoto')}</button> : null}>{photos => <ul className="waka-phrase-photos">
      {photos.map(photo => <li key={photo.id}><button type="button" className="waka-phrase-photo" aria-label={photoSpoken(locale, photo.ms)} onClick={() => onPress(photo)}><SavedPhoto small id={photo.id} /></button></li>)}
    </ul>}</Few>;
}
