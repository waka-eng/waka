/**
 * ═══ ASK A FRIEND (2026-12-28) ═══════════════════════════════════════════
 *
 * They have just found what joins two of their own (`PairToFind`). This is
 * the same question turned to someone else: a picture of the two, asking.
 * The answer is not on it, so the friend has something to say and the two of
 * them have something to talk about. "The fun is people and the creature."
 *
 * WHAT LEAVES IS THE PICTURE THEY ARE LOOKING AT, by their own press, to
 * whoever they choose. No link, no name, no date, and nothing is told to the
 * server: WAKA does not know that they asked, or whom.
 *
 * The same sheet every share is (`ShareSheet`), with nothing to set.
 */
import { useEffect, useRef, useState } from 'react';

import type { CloseSave } from '../lib/api';
import { cardPhoto } from '../lib/card-photo';
import { t, type SupportedLocale } from '../lib/locales';
import { renderPairCard, type PairCardSide } from '../lib/pair-card';
import { cardLocale } from '../lib/text-lang';
import { SHARE_NOTICE_KEY, useShareImage } from '../lib/use-share-image';
import { DialogSurface } from './DialogSurface';
import { SurfaceHeader } from './SurfaceHeader';

const NAMES = { download: 'waka-two-of-mine.png', share: 'waka-two-of-mine.png' };
/** As long as a card waits for a picture (`ShareSheet`). */
const PHOTO_WAIT_MS = 15_000;

/** What is theirs to show: a machine's description of a picture is never said
    as their words, on the card or to a screen reader. */
const theirs = (save: CloseSave) => save.wordsAre === 'scene' ? '' : save.words;

/** Its picture, as its card on home; else the person's own words. */
async function sideOf(save: CloseSave, signal: AbortSignal): Promise<PairCardSide> {
  const words = theirs(save);
  if (!save.photoId) return { words };
  try { return { words, photo: await cardPhoto(save.photoId, signal) }; }
  catch (error) { if (words) return { words }; throw error; }
}

export function PairShare({ saves, locale, onClose }: { saves: readonly [CloseSave, CloseSave]; locale: SupportedLocale; onClose: () => void }): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [card, setCard] = useState<{ url: string; blob: Blob } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /* The card asks in the language its words are in (`cardLocale`). */
  const asks = t(cardLocale(theirs(saves[0]) || theirs(saves[1]), locale), 'pairCardAsks');
  const held = useRef(saves); held.current = saves;

  useEffect(() => {
    let open = true, url = '';
    const stop = new AbortController(), wait = window.setTimeout(() => stop.abort(), PHOTO_WAIT_MS);
    setFailed(false);
    void (async () => {
      let sides: PairCardSide[] = [];
      try {
        sides = await Promise.all(held.current.map(save => sideOf(save, stop.signal)));
        const blob = await renderPairCard({ sides: [sides[0]!, sides[1]!], asks });
        if (open) { url = URL.createObjectURL(blob); setCard({ url, blob }); }
      } catch { if (open) setFailed(true); }
      finally { window.clearTimeout(wait); for (const side of sides) side.photo?.close?.(); }
    })();
    return () => { open = false; window.clearTimeout(wait); stop.abort(); if (url) URL.revokeObjectURL(url); };
  }, [asks, attempt]);

  const { busy, notice, canDownload, download, share } = useShareImage(card?.blob ?? null, NAMES, { fallback: 'copy' });
  const title = say('pairAskFriend');
  return <>
    <button className="jar-review-backdrop" type="button" tabIndex={-1} aria-hidden="true" onClick={onClose} />
    <DialogSurface className="jar-seek jar-thing-share" aria-label={title} onClose={onClose} data-jar-chrome="1">
      <SurfaceHeader locale={locale} back={{ kind: 'close', onBack: onClose }} title={title} />
      <div className="jar-share-body">
        <div className="jar-share-stage" aria-busy={!card && !failed}>
          {/* The card's place is there from the start, so nothing jumps when it lands. */}
          <div className={card ? 'jar-share-card' : 'jar-share-card jar-share-card--blank'}>
            {card ? <img src={card.url} alt={[...saves.map(save => theirs(save) || say('cohortPhoto')), asks].join('\n')} />
              : failed ? <p role="alert">{say('worldShareRenderFailed')}<button type="button" onClick={() => setAttempt(at => at + 1)}>{say('worldRetry')}</button></p>
                : <p role="status" className="jar-share-quiet">{say('worldShareRendering')}</p>}
          </div>
        </div>
      </div>
      <footer>
        <span className="jar-share-actions">
          <button type="button" className="jar-share-word" aria-label={say('worldShareSheet')} disabled={!card || busy} onClick={() => void share()}>{say('worldShare')}</button>
          {canDownload ? <button type="button" className="jar-share-word jar-share-word--quiet" disabled={!card || busy} onClick={download}>{say('worldShareDownload')}</button> : null}
        </span>
        {notice ? <p role="status" className="jar-share-quiet">{say(SHARE_NOTICE_KEY[notice])}</p> : null}
      </footer>
    </DialogSurface>
  </>;
}
