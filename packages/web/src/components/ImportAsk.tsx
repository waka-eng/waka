/**
 * ═══ THE CREATURE ASKS, ONCE (founder, 2026-11-27, "Day 1 import", flow A) ═══
 *
 * Inside the creature's own bubble, never a new corner or screen (one
 * navigation system): one line asking for what is already saved elsewhere, and
 * the bubble's usual foot row with three acts. Photos opens the bulk picker, many at once, not the ordinary
 * single-inspiration capture picker (on the iOS build the web view hands
 * the same input to the system's photo picker); Words opens the page where they
 * are pasted or a file of them is chosen (2026-12-29: it was Files, and the
 * chat with oneself most people keep is not a thing they call a file). Not now is remembered by the caller.
 *
 * THE PICKER OPENS INSIDE THE PRESS, as on the bar: a file input may only be
 * clicked from a person's own gesture.
 */
import { BubbleActs } from './UnderWaka';
import type { ChangeEvent, RefObject } from 'react';

import { FILE_ACCEPT } from '../lib/api/file-accept';
import { PHOTO_ACCEPT } from '../lib/inspiration-photo';
import type { ImportDoor } from '../lib/day-one-import-state';
import { t, type SupportedLocale } from '../lib/locales';
import { BreathWords } from './BreathWords';

export function ImportAsk(props: {
  locale: SupportedLocale;
  /** Clicks the photos input, inside this press. */
  onPhotos: () => void;
  /** Where words are pasted or a file of them is chosen: the page in Settings. */
  onWords: () => void;
  onNotNow: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  return (
    <>
      <span className="jar-char-bubble-of">{say('kindAsks')}</span>
      <span className="jar-char-bubble-reading"><BreathWords text={say('worldImportAsk')} /></span>
      <BubbleActs>
        <button type="button" className="jar-char-bubble-act" onClick={props.onPhotos}>{say('worldImportPhotos')}</button>
        <button type="button" className="jar-char-bubble-act" onClick={props.onWords}>{say('worldImportWords')}</button>
        <button type="button" className="jar-char-bubble-act" onClick={props.onNotNow}>{say('worldNotNow')}</button>
      </BubbleActs>
    </>
  );
}

/**
 * THE TWO INPUTS, APART FROM THE BUBBLE (code review, 2026-11-27). The bubble
 * can change while the system picker is open (a hunch lands), and an input
 * that unmounted with the ask would lose the pick, so `Home.tsx` keeps these
 * mounted with the page.
 */
export function ImportPickers(props: {
  photos: RefObject<HTMLInputElement>;
  files: RefObject<HTMLInputElement>;
  onPick: (files: File[], door: ImportDoor) => void;
}): JSX.Element {
  const picked = (door: ImportDoor) => (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...event.target.files ?? []]; event.target.value = '';
    if (chosen.length) props.onPick(chosen, door);
  };
  return (
    <>
      <input ref={props.photos} type="file" hidden multiple accept={PHOTO_ACCEPT} data-import-door="photos" onChange={picked('photos')} />
      <input ref={props.files} type="file" hidden multiple accept={`${FILE_ACCEPT},.zip,application/zip,application/x-zip-compressed`} data-import-door="files" onChange={picked('files')} />
    </>
  );
}
