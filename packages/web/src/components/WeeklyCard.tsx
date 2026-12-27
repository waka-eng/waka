/**
 * ═══ YOUR WEEK, IN ONE LINE (insight goal, phase 5) ═══
 *
 * ONE FRAME (founder, 2026-12-26, of this sheet among "all the things that
 * look 'off'"; "Every single text and design component must earn its place
 * so we strip out anything not absolutely necessary"): the sheet is the
 * frame. The picture stands on it with no outline, ground or shadow of its
 * own, where before a framed card stood inside a framed sheet. The file
 * that is shared still has its own night under it (`lib/week-artifact.ts`).
 *
 * ITS WORDS ARE IN THE LINE'S LANGUAGE (same day): the label and the dates
 * follow the language the week's line is written in, never the menus', so
 * an English line is never dressed in Korean labels or the other way round
 * (`weekCardLocale`).
 *
 * WHAT IT SAYS: a small muted "This week you came back to", the week's line
 * in large light type, the week's dates, a tiny WAKA, and the creature
 * under them. "From your inspirations" and "My week ·" went that day: the
 * label already says whose week it is and the line is nothing but theirs.
 * This replaces "the picture is the first principle's reveal, exactly"
 * (2026-11-26) as far as those two lines go.
 *
 * ONE ACT: Share, a word under the picture, which sends the same picture
 * drawn as a file, the line alone and never the saves' words. The grabber,
 * a tap on the dim and Escape put it down.
 *
 * NOT A `DialogSurface`: it holds no page and no header, only a picture and
 * one word, so it is a small dialog that takes focus on its grabber and
 * gives it back on the way out, the way the reading's action sheet does.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Companion } from './Companion';
import { t, type SupportedLocale } from '../lib/locales';
import { cardLocale } from '../lib/text-lang';
import { SHARE_NOTICE_KEY, useShareImage } from '../lib/use-share-image';
import { renderWeekCard, WEEK_PICTURE, weekLineSize } from '../lib/week-artifact';
import { weekWords } from '../lib/words';

/** "Nov 20 to 26" from the server's ISO bounds; `long` says "November". */
export function weekRange(fromIso: string, toIso: string, locale: SupportedLocale, month: 'short' | 'long' = 'short'): string {
  return weekWords(Date.parse(fromIso), Date.parse(toIso), locale, month);
}

/** The language the card speaks: its line's own (`cardLocale`). */
export function weekCardLocale(line: string, locale: SupportedLocale): SupportedLocale {
  return cardLocale(line, locale);
}

/** The picture's words, the same in the sheet and in the shared file. */
function weekPictureWords(locale: SupportedLocale, week: { line: string; from: string; to: string }) {
  const spoken = weekCardLocale(week.line, locale);
  return {
    lang: spoken === 'ko-KR' ? 'ko' : 'en',
    label: t(spoken, 'worldWeekLabel'),
    statement: week.line,
    foot: weekRange(week.from, week.to, spoken, 'long'),
  };
}

export function WeeklyCard({ locale, line, from, to, onClose }: {
  locale: SupportedLocale; line: string; from: string; to: string; saves?: number; onClose: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const words = weekPictureWords(locale, { line, from, to });
  const grab = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    grab.current?.focus();
    return () => { before?.focus?.(); };
  }, []);
  /* The picture is laid out at 390 wide and scaled to the frame it is in. */
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const node = frame.current; if (!node) return undefined;
    const fit = () => setScale((node.clientWidth || WEEK_PICTURE.width) / WEEK_PICTURE.width);
    fit();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    watch?.observe(node);
    return () => watch?.disconnect();
  }, []);
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => {
    let live = true;
    renderWeekCard(words).then(made => { if (live) setBlob(made); }, () => undefined);
    return () => { live = false; };
  }, [words.label, words.statement, words.foot]);
  const share = useShareImage(blob, { download: 'waka-my-week.png', share: 'waka-my-week.png' }, { fallback: 'copy' });

  return createPortal(<div className="waka-week" role="dialog" aria-modal="true" aria-label={say('worldWeekOffer')}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
    <button type="button" className="waka-week-scrim" tabIndex={-1} aria-hidden="true" onClick={onClose} />
    <div className="waka-week-sheet">
      <button ref={grab} type="button" className="waka-week-grab" aria-label={say('worldClose')} onClick={onClose} />
      <div ref={frame} className="waka-week-frame">
        <div className="waka-week-picture" style={{ width: WEEK_PICTURE.width, height: WEEK_PICTURE.height, transform: `scale(${scale})` }}>
          <span className="waka-week-being" aria-hidden="true"><Companion size={WEEK_PICTURE.being} pressable={false} /></span>
          <div className="waka-reveal-words" lang={words.lang}>
            <span className="waka-reveal-label">{words.label}</span>
            <span className="waka-reveal-statement" data-size={weekLineSize(words.statement).step}>{words.statement}</span>
            <span className="waka-week-foot">{words.foot}</span>
            <span className="waka-week-mark" aria-hidden="true">WAKA</span>
          </div>
        </div>
      </div>
      <button type="button" className="waka-week-share" disabled={!blob || share.busy} onClick={() => { void share.share(); }}>{say('worldShare')}</button>
      {share.notice ? <p className="waka-week-notice" role="status">{say(SHARE_NOTICE_KEY[share.notice])}</p> : null}
    </div>
  </div>, document.body);
}
