/**
 * ═══ ME THEN, ME NOW (2026-12-31; behind "Share" on past thoughts, `PastThoughts`) ═══
 *
 * The one they stand on, and one from before it, as a picture of two of WAKA looking at each other
 * (`lib/then-now-card`). It starts with the first; "그 전" and "그다음" change it, and nothing here chooses for them.
 *
 * WHAT LEAVES IS THE PICTURE THEY ARE LOOKING AT, by their own press, to whoever they pick. These are WAKA's words
 * about them, so all of it is shown first, a press on either line changes it, and one press takes it out. The days,
 * and one of theirs, are there only where they put them. Nothing is written anywhere and no link is made: a line
 * changed here is changed on the picture.
 *
 * WHAT CAN BE PUT ON IT is what the page itself shows between two thoughts, which is only what was judged fit to be
 * brought up (`api/lib/past-thoughts`). A thought is offered only where that is so of everything under it (`mayShare`),
 * and while this is open it is heard again whether it still is (`Past.check`).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import type { ApiPastThought } from '../lib/api/top-of-mind';
import { cardPhoto } from '../lib/card-photo';
import type { Entry } from '../lib/data';
import { formatMessage, t, type SupportedLocale } from '../lib/locales';
import { prefersStillness } from '../lib/motion';
import { saidBefore, type Past } from '../lib/past-thoughts';
import { ArtifactLayoutError, type ArtifactFormat } from '../lib/principle-artifact';
import { eachOnce, sameWords } from '../lib/same-words';
import { cardLocale, textLang } from '../lib/text-lang';
import { blankFields, renderThenNow, type ThenNowContent, type ThenNowPicture } from '../lib/then-now-card';
import { SHARE_NOTICE_KEY, useShareImage } from '../lib/use-share-image';
import { dateWords } from '../lib/words';
import { CardWords } from './CardWords';
import { DialogSurface } from './DialogSurface';
import { photoSpoken, type GroundSaveCard } from './GroundSaves';
import { SavedPhoto } from './SavedPhoto';
import { SurfaceHeader } from './SurfaceHeader';

const NAMES = { download: 'waka-then-now.png', share: 'waka-then-now.png' };
/** As long as a card waits for a picture (`ShareSheet`). */
const PHOTO_WAIT_MS = 15_000;
/** Said no to, deleted or found painful on another device meanwhile: heard this often while they look, and as they come back. */
const CHECK_MS = 20_000;
type Which = 'then' | 'now';

export function ThenNowShare({ past, of, now: standing, cards, locale, onClose }: {
  past: Past;
  /** The one they stand on. */
  of: string;
  /** What home says now, in its words: only that one is "me now". */
  now: string | null;
  cards: (saves: Entry['groundSaves']) => GroundSaveCard[];
  locale: SupportedLocale; onClose: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { thoughts, more, state, older } = past;
  const now = thoughts.find(one => one.id === of && one.mayShare), onward = now ? saidBefore(thoughts, now) : [];
  const [picked, setPicked] = useState<string | null>(null), [stepped, setStepped] = useState(false), [out, setOut] = useState<Which | null>(null);
  const [words, setWords] = useState<Record<string, string>>({}), [dated, setDated] = useState(false), [format, setFormat] = useState<ArtifactFormat>('portrait');
  const [adding, setAdding] = useState(false), [added, setAdded] = useState<string | null>(null);

  /* "The first" is known once all of them are here. Where the rest does not come, it is the first there is.
     Read anew under this (`Past.again`), the two are looked for the same way. */
  const looks = more && state !== 'failed' && (picked === null || !now || !onward.some(one => one.id === picked));
  useEffect(() => { if (looks && state === 'read') older(); }, [looks, state, thoughts.length, older]);
  const hear = useRef(past.check); hear.current = past.check;
  useEffect(() => {
    const ask = () => { if (document.visibilityState !== 'hidden') hear.current(); }, timer = window.setInterval(ask, CHECK_MS);
    ask(); document.addEventListener('visibilitychange', ask);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', ask); };
  }, []);
  const gone = !now && !looks && (state === 'read' || state === 'failed'), close = useRef(onClose); close.current = onClose;
  useEffect(() => { if (gone) close.current(); }, [gone]);
  const first = Math.max(0, onward.findIndex(one => one.id === picked)), then = looks ? undefined : onward[first];

  /* What the page shows as having come before either of the two, as its cards are drawn there. */
  const came = (one: ApiPastThought | undefined) => one?.follows ? cards(one.movedBy) : [];
  const mine = eachOnce([...(out === 'now' ? [] : came(now)), ...(out === 'then' ? [] : came(then))]), one = mine.find(save => save.id === added) ?? null;
  /* Gone from what may be on it, it is not put on again by itself; taken out with its line, it comes back with that. */
  const lost = added !== null && !out && !one; useEffect(() => { if (lost) setAdded(null); }, [lost]);
  const [photo, setPhoto] = useState<{ id: string; image: ImageBitmap | null } | null>(null), photoId = one?.photoId ?? null;
  useEffect(() => {
    if (!photoId) return;
    const stop = new AbortController(), wait = window.setTimeout(() => stop.abort(), PHOTO_WAIT_MS);
    let here = true, image: ImageBitmap | null = null;
    void cardPhoto(photoId, stop.signal).then(got => { image = got; if (here) setPhoto({ id: photoId, image }); else image.close?.(); })
      .catch(() => { if (here) setPhoto({ id: photoId, image: null }); }).finally(() => window.clearTimeout(wait));
    return () => { here = false; window.clearTimeout(wait); stop.abort(); image?.close?.(); };
  }, [photoId]);
  const opened = photo?.id === photoId ? photo : null, photoFailed = photoId !== null && opened !== null && !opened.image;

  /* The picture speaks the language its words are in (`cardLocale`). */
  const speaks = cardLocale(now?.text ?? '', locale), textOf = (of: ApiPastThought) => words[of.id] ?? of.text;
  const line = (of: ApiPastThought | undefined, who: Which) => {
    if (!of || out === who) return null;
    const label = t(speaks, who === 'then' ? 'thenNowThen' : standing !== null && sameWords(of.text, standing) ? 'thenNowNow' : 'thenNowAfter');
    return { label: dated ? `${label} · ${dateWords(Date.parse(of.at), Date.now(), speaks)}` : label, text: textOf(of) };
  };
  const above = line(then, 'then'), below = line(now, 'now');
  const key = JSON.stringify([format, above, below, one ? photoId ?? one.words : null, Boolean(opened?.image)]);
  const content = useRef<ThenNowContent | null>(null);
  content.current = { format, then: above, now: below, save: !one || photoId && !opened?.image ? null : { words: one.words, photo: opened?.image ?? null } };
  const waits = !now || looks || photoId !== null && opened === null;
  const [made, setMade] = useState<(ThenNowPicture & { key: string; url: string; format: ArtifactFormat }) | null>(null), [failed, setFailed] = useState<'empty' | 'too_long' | 'unavailable' | null>(null), [attempt, setAttempt] = useState(0);
  const link = useRef<string | null>(null), drew = useRef(false);
  useEffect(() => {
    if (waits) return;
    let here = true;
    setFailed(null); setNotice(null);
    /* A beat after the last letter, as on the other cards; the first at once. */
    const timer = window.setTimeout(() => {
      drew.current = true;
      void renderThenNow(content.current!).then(picture => {
        if (!here) return;
        if (link.current) URL.revokeObjectURL(link.current);
        link.current = URL.createObjectURL(picture.blob);
        setMade({ ...picture, key, url: link.current, format });
      }).catch(error => { if (here) setFailed(error instanceof ArtifactLayoutError ? error.code : 'unavailable'); });
    }, drew.current ? 150 : 0);
    return () => { here = false; window.clearTimeout(timer); };
  }, [key, waits, attempt, format]);
  useEffect(() => () => { if (link.current) URL.revokeObjectURL(link.current); }, []);

  const ready = Boolean(made && made.key === key && !failed && !waits);
  const { busy, notice, setNotice, canDownload, download, share } = useShareImage(ready ? made!.blob : null, NAMES, { fallback: 'copy' });
  /* The last one stays up while the next is drawn. Of the other shape it would be stretched; of one line where
     there are two, its places are not these. */
  const seen = made && made.format === format && !failed ? made : null, stands = seen && Boolean(seen.fields.then) === Boolean(above) && Boolean(seen.fields.now) === Boolean(below) ? seen : null;
  const fields = stands?.fields ?? (failed ? blankFields(format, Boolean(above), Boolean(below)) : null);
  const both = Boolean(above && below);
  /* What could not be drawn is said on the picture, under the line it is about, so nothing under the picture moves. */
  const ofThen = above && (!below || (failed === 'empty' ? !above.text.trim() : failed === 'too_long' && above.text.length > below.text.length));
  const amiss = failed ? ofThen ? fields?.then : fields?.now : undefined;
  const spoken = useMemo(() => { const [, a, b] = JSON.parse(key) as [string, typeof above, typeof below]; return [a, b].flatMap(of => of ? [of.label, of.text] : []).join('\n'); }, [key]);

  const wrote = (of: ApiPastThought | undefined) => of !== undefined && words[of.id] !== undefined && words[of.id] !== of.text;

  const step = (by: 1 | -1) => { const to = onward[first + by]; if (to) { setPicked(to.id); setStepped(true); setNotice(null); } };
  /* What was pressed is gone with the line: on to what undoes it, and back. */
  const undoes = useRef<HTMLButtonElement>(null), shape = useRef<HTMLButtonElement>(null);
  const leave = (who: Which | null) => { setOut(who); setNotice(null); moved.current = true; };
  const moved = useRef(false);
  useEffect(() => { if (moved.current) { moved.current = false; (out ? undoes : shape).current?.focus({ preventScroll: true }); } }, [out]);
  const sheet = useRef<HTMLDivElement>(null), list = useRef<HTMLUListElement>(null);
  useEffect(() => { if (adding) list.current?.scrollIntoView?.({ block: 'end', behavior: prefersStillness() ? 'auto' : 'smooth' }); }, [adding]);
  const put = (id: string) => { setAdded(on => on === id ? null : id); setNotice(null); setAdding(false); sheet.current?.scrollTo?.({ top: 0, behavior: prefersStillness() ? 'auto' : 'smooth' }); };
  const look = (word: 'worldShareLookStory' | 'worldShareLookSquare', to: ArtifactFormat) => <button ref={to === 'portrait' ? shape : undefined} type="button" className="waka-pick-button" aria-pressed={format === to} disabled={busy} onClick={() => setFormat(to)}>{say(word)}</button>;
  const LINES = { x: 'm7.5 7.5 9 9m0-9-9 9', back: 'm14 6.5-5.5 5.5 5.5 5.5', on: 'm10 6.5 5.5 5.5-5.5 5.5' };
  /** Beside a line, over the picture and never in it. */
  const mark = (line: keyof typeof LINES, name: string, left: number, top: string, press: () => void, stopped = false) => <button key={line} type="button" className="waka-then-mark" data-mark={line} disabled={busy} aria-disabled={stopped || undefined} aria-label={name} style={{ left: `${left}%`, top }} onClick={press}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={LINES[line]} /></svg></button>;
  const marks = (who: Which) => {
    const place = fields?.[who], of = who === 'then' ? then : now;
    if (!place || !of || out === who) return null;
    const { x, y, w, h } = place.bubble, left = x / place.width * 100, right = (x + w) / place.width * 100, head = y / place.height * 100, foot = (y + h) / place.height * 100;
    /* Clear of its words: over its top edge, or under its foot, and at its two sides. */
    const off = who === 'then' ? `calc(${head}% - 12px)` : `calc(${foot}% + 12px)`, beside = `max(${(head + foot) / 2}%, ${head}% + 32px)`;
    return <span key={who} role="group" aria-label={label(who)}>
      {who === 'then' && onward.length > 1 ? <>{mark('back', say('thenNowEarlier'), left, beside, () => step(-1), first === 0)}{mark('on', say('thenNowLater'), right, beside, () => step(1), first + 1 >= onward.length)}</> : null}
      {wrote(of) ? <button type="button" className="waka-then-mark" data-mark="undo" disabled={busy} style={{ '--left': `${left}%`, top: off } as CSSProperties} onClick={() => { setWords(({ [of.id]: _, ...rest }) => rest); setNotice(null); }}><span>{say('thenNowOriginal')}</span></button> : null}
      {both ? mark('x', formatMessage(locale, 'thenNowLeaveOut', { words: textOf(of) }), right, off, () => leave(who)) : null}
    </span>;
  };
  const label = (who: Which) => t(speaks, who === 'then' ? 'thenNowThen' : 'thenNowNow');

  return <>
    <button className="jar-review-backdrop" type="button" tabIndex={-1} aria-hidden="true" onClick={onClose} />
    <DialogSurface className="jar-seek jar-thing-share waka-then-now" aria-label={say('thenNowTitle')} onClose={onClose} data-jar-chrome="1">
      <SurfaceHeader locale={locale} back={{ kind: 'close', onBack: onClose }} title={say('thenNowTitle')} />
      <div className="jar-share-body" ref={sheet}>
        <div className="jar-share-stage" aria-busy={!ready && !failed}>
          <div className="waka-then-frame" data-format={format}>
          <div className={seen ? 'jar-share-card' : 'jar-share-card jar-share-card--blank'} data-format={format}>
            {seen ? <img src={seen.url} alt={spoken} /> : !failed ? <p role="status" className="jar-share-quiet">{say('worldShareRendering')}</p> : null}
            {fields ? (['then', 'now'] as const).map(who => {
              const place = fields[who], of = who === 'then' ? then : now;
              return place && of && out !== who ? <CardWords key={who} layout={place} words={textOf(of)} label={label(who)} live={!stands} grows={!failed} busy={busy}
                onChange={text => setWords(held => ({ ...held, [of.id]: text }))} /> : null;
            }) : null}
          </div>
          {marks('then')}{marks('now')}
          {out ? <button ref={undoes} type="button" className="waka-pick-button waka-then-again" data-of={out} onClick={() => leave(null)}>{say('thenNowPutBack')}</button> : null}
          {failed ? <p role="alert" className="waka-then-wrong" style={{ top: `calc(${amiss ? (amiss.bubble.y + amiss.bubble.h) / amiss.height * 100 : 40}% + ${amiss === fields?.now ? 34 : 4}px)` }}>{say(failed === 'too_long' ? 'worldShareTooLongCard' : failed === 'empty' ? 'worldShareEmpty' : 'worldShareRenderFailed')}
            {failed === 'unavailable' ? <button type="button" className="jar-share-link" onClick={() => setAttempt(n => n + 1)}>{say('worldRetry')}</button> : null}</p>
            : photoFailed ? <p className="waka-then-wrong" data-low={out ?? ''} role="status">{say('worldSharePhotoLeftOut')}</p> : null}
          {stepped && then ? <p className="sr-only" role="status">{textOf(then)}</p> : null}
          </div>
        </div>
        <div className="waka-then-ways">
          <div className="waka-then-row">
            <span role="group" aria-label={say('worldShareLook')} className="waka-then-shapes">{look('worldShareLookStory', 'portrait')}{look('worldShareLookSquare', 'square')}</span>
            <button type="button" className="waka-pick-button" aria-pressed={dated} disabled={busy} onClick={() => setDated(on => !on)}>{say('thenNowDates')}</button>
            {mine.length ? <button type="button" className="waka-pick-button" aria-pressed={one !== null} aria-expanded={adding} disabled={busy} onClick={() => setAdding(on => !on)}>{say('thenNowAdd')}</button> : null}
          </div>
          {adding && mine.length ? <ul ref={list} className="waka-then-saves" aria-label={say('thenNowAdd')}>{mine.map(save => <li key={save.id}>
            <button type="button" aria-pressed={added === save.id} data-photo={save.photoId ? '' : undefined} disabled={busy} onClick={() => put(save.id)}>
              {save.photoId ? <><SavedPhoto small id={save.photoId} /><span className="sr-only">{photoSpoken(locale, save.savedAt)}</span></> : <span className="waka-then-said" lang={textLang(save.words)}>{save.words}</span>}</button></li>)}</ul> : null}
        </div>
      </div>
      <footer>
        <span className="jar-share-actions">
          <button type="button" className="jar-share-word" aria-label={say('worldShareSheet')} disabled={!ready || busy} onClick={() => void share()}>{say('worldShare')}</button>
          {canDownload ? <button type="button" className="jar-share-word jar-share-word--quiet" disabled={!ready || busy} onClick={download}>{say('worldShareDownload')}</button> : null}
        </span>
        {notice ? <p role="status" className="jar-share-quiet">{say(SHARE_NOTICE_KEY[notice])}</p> : null}
      </footer>
    </DialogSurface>
  </>;
}
