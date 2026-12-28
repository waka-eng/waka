/**
 * ═══ TWO SAVES MEET (founder meeting, 2026-12-28) ═══════════════════════════
 *
 * "저장하자마자 갑자기 막 애니메이션 나오면서 이거랑 이거랑 이런 연결점이 있어요":
 * the moment after a save showed the earlier save alone, so the connection
 * was a sentence about something no longer on the screen. Now both stand
 * under the sentence: what they just saved, and the one it meets.
 *
 * WHAT MOVES, AND WHY. The words the two share light in the new save; one
 * light leaves it and crosses to the earlier one; that one's words light
 * where it lands, and the light stays between them. It happens once, because
 * the person saved something, and it says which save found which. With reduced
 * motion the same picture stands, already lit.
 *
 * NOTHING IS CLAIMED THAT IS NOT THERE: the lit words are the server's
 * (`shared-words.ts`), lit only where they stand exactly. A pair that shares
 * none stands with the light between them and no word lit.
 *
 * NO NEW CARD: these are the cards every line's saves are (`LineSave`). While
 * WAKA is still looking, the new save already stands and the saves it goes
 * through pass beside it, dim, the nearest last.
 *
 * REPLACES 2026-12-14 (the new save's words are never shown back) for this
 * one place: alone they were an echo; beside the save they meet they are half
 * of what is being said.
 */
import { useId } from 'react';

import type { CloseSave } from '../lib/api';
import { formatMessage, type SupportedLocale } from '../lib/locales';
import { sameWords } from '../lib/same-words';
import { dateWords } from '../lib/words';
import { LineSave, LineSavesCaption, type GroundSaveCard } from './GroundSaves';

/** WAKA's line when an earlier day's words are these very words: a fact, and the day it was. */
export const wroteThen = (save: CloseSave, locale: SupportedLocale) => formatMessage(locale, 'worldBubbleWroteThen', { when: dateWords(Date.parse(save.savedAt), Date.now(), locale) });

export function SavesMeet({ own, link, looking, kept = false, dayTold = false, found, locale, onOpen, onOpenOwn }: {
  /** What was just saved; null when it has neither words nor a picture to show (a recording not yet heard). */
  own: GroundSaveCard | null; link: CloseSave | null; looking?: readonly CloseSave[] | null;
  /** The earlier save was told it would be kept close, and this is that promise kept. */
  kept?: boolean;
  /** The sentence over them already says the day. */
  dayTold?: boolean;
  /** The person found the pair themselves (`PairToFind`): `now`, the two have just come together, so the light waits until they stand; `before`, they stand as they were left. */
  found?: 'now' | 'before'; locale: SupportedLocale; onOpen: (id: string) => void; onOpenOwn: (id: string) => void;
}): JSX.Element {
  const caption = useId();
  const day = (save: CloseSave) => dateWords(Date.parse(save.savedAt), Date.now(), locale);
  /* The same words twice are one thing: the earlier one stands, with its day. */
  const beside = own && !(link && !own.photoId && !link.photoId && sameWords(own.words, link.words)) ? own : null;
  const passing = link ? [] : (looking ?? []).slice(0, 3);
  return <span className="waka-line-saves waka-saves-meet" role="group" aria-labelledby={caption} data-meets={link ? link.id : undefined} data-kept={kept ? '' : undefined} data-found={found}>
    <LineSavesCaption id={caption} locale={locale} />
    <span className="waka-line-saves-row">
      {beside ? <LineSave save={{ ...beside, lit: link?.ownLit }} locale={locale} onOpen={onOpenOwn} /> : null}
      {link ? <LineSave key={link.id} save={link} locale={locale} day={dayTold ? undefined : day(link)} onOpen={onOpen} className=" waka-line-save--earlier" />
        : <span className="waka-meet-passing" aria-hidden="true">
          {passing.map((save, at) => <span key={save.id} className="waka-meet-pass" style={{ animationDelay: `${(at ? passing.length - 1 - at : passing.length - 1) * 1.1}s` }}>
            <LineSave save={{ id: save.id, words: save.words, photoId: save.photoId }} locale={locale} day={day(save)} still /></span>)}
        </span>}
      {link && beside ? <i className="waka-meet-light" aria-hidden="true" /> : null}
    </span>
  </span>;
}
