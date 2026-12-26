import { useEffect, useState } from 'react';
import { answerInWords, answerSaveReaction, fetchCloseSaves, fetchSaveReaction, fetchSaveThemes, type CloseSave, type SaveReactionAsk, type SaveTheme } from '../lib/api';
import { getWhoElse, type ApiWhoElsePerson } from '../lib/api/cohorts';
import { inACohort } from '../lib/cohort-membership';
import { reactionLooks } from '../lib/kept-bubble';
import { t, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';
import { dateWords } from '../lib/words';
import { SavedPhoto } from './SavedPhoto';
import { WhoElse } from './WhoElse';

type Became = { line: string | null; ask: SaveReactionAsk | null; close: CloseSave[]; themes: SaveTheme[] };

/** What the save is close to is known once its meaning is read, a few seconds
    after it lands: looked for this often again, then left. */
const CLOSE_LOOKS_MS = [3_000, 6_000];

/** What a save became, read from the server. `fresh`: just made, so its line
    and its nearest saves are looked for as they come. */
function useBecame(id: string, profileId: string | null, fresh: boolean): Became | null {
  const [became, setBecame] = useState<{ id: string; read: Became } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const scope = profileId ? { profile: profileId } : {};
    void (async () => {
      const pause = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));
      const look = () => fetchSaveReaction(id, scope, controller.signal).catch(() => null);
      const closeTo = () => fetchCloseSaves(id, scope, controller.signal).catch(() => [] as CloseSave[]);
      let reaction = await look();
      for (const wait of fresh ? reactionLooks(true) : []) {
        if (controller.signal.aborted || reaction?.phase === 'ready' || reaction?.phase === 'none') break;
        await pause(wait);
        if (!controller.signal.aborted) reaction = await look();
      }
      const ready = reaction?.phase === 'ready' ? reaction : null;
      if (controller.signal.aborted) return;
      const [first, themes] = await Promise.all([closeTo(), fresh ? [] : fetchSaveThemes(id, scope, controller.signal).catch(() => [] as SaveTheme[])]);
      let close = first;
      for (const wait of fresh && !ready ? CLOSE_LOOKS_MS : []) {
        if (controller.signal.aborted || close.length) break;
        await pause(wait);
        if (!controller.signal.aborted) close = await closeTo();
      }
      /* Said once, whole: nothing is added under what they are reading. */
      if (!controller.signal.aborted) setBecame({ id, read: { line: ready?.line ?? null, ask: ready?.ask ?? null, close, themes } });
    })();
    return () => controller.abort();
  }, [id, profileId, fresh]);
  return became?.id === id ? became.read : null;
}

/** The first line of an earlier save; a picture with nothing read off it yet is named as one. */
const lead = (row: CloseSave, locale: SupportedLocale) => row.words.split('\n')[0]!.trim() || t(locale, 'cohortPhoto');

/** An earlier save, opened where it stands; it says what it is, with no heading over it. */
function CloseHere({ row, locale }: { row: CloseSave; locale: SupportedLocale }) {
  const [open, setOpen] = useState(false);
  const day = dateWords(Date.parse(row.savedAt), Date.now(), locale);
  return (
    <button type="button" className="waka-became-save waka-became-save--here" data-close-save={row.id} aria-expanded={open} onClick={() => setOpen(was => !was)}>
      {row.photoId ? <SavedPhoto id={row.photoId} className="waka-became-photo" /> : null}
      <span className="waka-became-body">
        <span className="waka-became-words" lang={textLang(row.words)}>{open && row.words ? row.words : lead(row, locale)}</span>
        <span className="waka-became-when">{t(locale, 'worldNoteBecameClose')} · {day}</span>
      </span>
    </button>
  );
}

/**
 * THE MOMENT A SAVE IS MADE: TWO THINGS (founder, 2026-12-26, of a first
 * version with a line, a label, two saves, a question and its answers: "is
 * this clean and simple and abstracted design? really?"). WAKA's line, and ONE
 * thing under it to follow: the reading of them when there is one to be had,
 * else who else kept it, else the earlier save it is closest to. Which one is
 * settled as it appears and never swapped under a finger. Everything else
 * waits in Back to you.
 */
export function SavedMoment({ id, profileId, locale, people, onRead, onStands }: {
  id: string; profileId: string | null; locale: SupportedLocale; people: ApiWhoElsePerson[]; onRead?: () => void; onStands: () => void;
}) {
  const read = useBecame(id, profileId, true);
  const [under, setUnder] = useState<'reading' | 'who' | 'close' | null>(null);
  /* Names are said as soon as they are known: there is nothing in them to press. */
  const now = onRead ? (read ? 'reading' : null) : people.length ? 'who' : read?.close.length ? 'close' : null;
  useEffect(() => { if (now && !under) setUnder(now); }, [now, under]);
  const stands = Boolean(read?.line || under);
  useEffect(() => { if (stands) onStands(); }, [stands]); // eslint-disable-line react-hooks/exhaustive-deps -- said once, as it comes to stand
  if (!stands) return null;
  return (
    <div className="waka-saved-moment">
      {read?.line ? <p className="waka-back-reading-line" data-line lang={textLang(read.line)}>{read.line}</p> : null}
      {under === 'reading' && onRead ? <button type="button" className="waka-week-ask" data-act="read-now" onClick={onRead}>{t(locale, 'weekOfferReading')}</button>
        : under === 'who' ? <WhoElse people={people} locale={locale} />
          : under === 'close' && read?.close[0] ? <CloseHere row={read.close[0]} locale={locale} /> : null}
    </div>
  );
}

/**
 * ═══ WHAT A SAVE BECAME (journeys audit, item 7, 2026-12-06) ═══
 *
 * An opened save showed its words and nothing the product made of them, so
 * the line the creature said, the earlier saves it noticed and the readings
 * it now feeds were gone the moment the bubble faded. Under the words, in
 * the note's own column: the line as it was said, the saves it is close to
 * (each opens that save), and the readings it is part of, an active one lit
 * and an emerging one dim — light, never a word for the state.
 *
 * In a cohort, the classmates who kept the same thing (`WhoElse`, task D3);
 * outside one nothing is asked.
 *
 * Nothing at all when there is nothing: no heading over an empty space, no
 * "not yet". Every read is best effort; a failed one leaves its part out.
 * `onOpen` is absent while the open note has unsaved words, so a press can
 * never leave them behind; the close saves then read as words, not links.
 *
 * With `follow` (Back to you) the closest save opens where it stands, whole, and
 * WAKA's question about the save can be answered in one press or in their own
 * words. An unanswered question costs nothing. What a save says the moment it
 * is made is `SavedMoment`, below.
 */
export function SaveBecame({ id, profileId, locale, onOpen, follow = false, asks = true }: { id: string; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void; follow?: boolean; /** False while something else on the page asks. */ asks?: boolean }) {
  const read = useBecame(id, profileId, false);
  /* Who else is read on its own, so the line and the readings never wait on it. */
  const [whoElse, setWhoElse] = useState<{ id: string; people: ApiWhoElsePerson[] } | null>(null);
  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    void inACohort(profileId)
      .then(member => (member ? getWhoElse(id, controller.signal) : []))
      .catch(() => [] as ApiWhoElsePerson[])
      .then(people => { if (!controller.signal.aborted) setWhoElse({ id, people }); });
    return () => controller.abort();
  }, [id, profileId]);
  const who = whoElse?.id === id ? whoElse.people : [];
  if (!read || (!read.line && !read.close.length && !read.themes.length && !who.length)) return null;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  return (
    <section className="waka-became" aria-label={say('worldNoteBecame')}>
      {read.line ? <p className={follow ? "waka-back-reading-line" : "waka-became-line"} lang={textLang(read.line)}>{read.line}</p> : null}
      {follow && read.close[0] ? <CloseHere row={read.close[0]} locale={locale} /> : read.close.length ? (
        <div className="waka-became-part">
          <span className="waka-became-what">{say('worldNoteBecameClose')}</span>
          <ul className="waka-became-list">
            {read.close.map(row => (
              <li key={row.id}>
                {onOpen
                  ? <button type="button" className="waka-became-save" lang={textLang(row.words)} onClick={() => onOpen(row.id)}>{lead(row, locale)}</button>
                  : <span className="waka-became-save" lang={textLang(row.words)}>{lead(row, locale)}</span>}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <WhoElse people={who} locale={locale} />
      {follow && asks && read.ask ? <Question key={id} id={id} profileId={profileId} locale={locale} ask={read.ask} /> : null}
      {read.themes.length && !follow ? (
        <div className="waka-became-part">
          <span className="waka-became-what">{say('worldNoteBecameFeeds')}</span>
          <ul className="waka-became-list">
            {read.themes.map(theme => (
              <li key={theme.id} className={`waka-became-theme waka-became-theme--${theme.state}`} lang={textLang(theme.statement)}>{theme.statement}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** WAKA's question about the save: one press, or their own words. */
function Question({ id, profileId, locale, ask }: { id: string; profileId: string | null; locale: SupportedLocale; ask: SaveReactionAsk }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [picked, setPicked] = useState<number | null>(null);
  const [writing, setWriting] = useState(false);
  const [words, setWords] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const scope = profileId ? { profile: profileId } : {};
  const pick = (at: number) => {
    setPicked(at);
    /* Not saved: the answers are offered again, nothing else is said. */
    void answerSaveReaction(id, at, scope).catch(() => setPicked(null));
  };
  const add = async () => {
    const answer = words.trim();
    if (!answer) return;
    setSaid(answer);
    try { await answerInWords(id, ask.question, answer, scope); setWriting(false); setWords(''); }
    catch { setSaid(null); /* the words are still in the field; pressing again is the retry */ }
  };
  if (said && !writing) return <p className="waka-became-said" data-said lang={textLang(said)}>{said}</p>;
  if (writing) return (
    <form className="waka-became-more" onSubmit={event => { event.preventDefault(); void add(); }}>
      <input className="field-input" autoFocus value={words} maxLength={2_000} lang={textLang(words)} data-more
        aria-label={say('backSayMore')} placeholder={say('backSayMore')} onChange={event => setWords(event.target.value)} />
      <button type="submit" className="waka-back-act" data-act="add-more" disabled={!words.trim() || said !== null}>{say('backSayMoreKeep')}</button>
    </form>
  );
  return (
    <div className="waka-became-part" data-ask>
      <span className="waka-became-question" lang={textLang(ask.question)}>{ask.question}</span>
      <div className="waka-back-reading-row">
        {ask.options.map((option, at) => (picked === null || picked === at ? (
          <button key={option} type="button" className="waka-back-act" data-answer={at} aria-pressed={picked === at} disabled={picked !== null}
            lang={textLang(option)} onClick={() => pick(at)}>{option}</button>
        ) : null))}
        {picked === null ? <button type="button" className="waka-back-act" data-act="say-more" onClick={() => setWriting(true)}>{say('worldAskSomethingElse')}</button> : null}
      </div>
    </div>
  );
}
