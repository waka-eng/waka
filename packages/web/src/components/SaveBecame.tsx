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
 * RIGHT AFTER A SAVE, IT IS THE THREAD TO PULL (founder, 2026-12-26: "not
 * providing immediate opportunities to follow up on that, find connections
 * with other things that they saved throughout the week or in the past").
 * With `follow`, on the week: a close save opens where it stands, whole, with
 * its picture and day; and there is ONE thing to press, never a menu: the
 * reading of them when there is one to be had (`onRead`), else WAKA's
 * question when it has one, else to say more in their own words, kept on the save.
 * `fresh` looks for the line as it is written. Nothing is owed: a save is
 * already saved, and an unanswered line costs nothing.
 */
export function SaveBecame({ id, profileId, locale, onOpen, follow = false, fresh = false, people, onRead, onStands }: {
  id: string; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void;
  follow?: boolean; fresh?: boolean; /** Who else, when the caller looks for them itself. */ people?: ApiWhoElsePerson[];
  onRead?: () => void; /** There is something here to follow. */ onStands?: () => void;
}) {
  const [became, setBecame] = useState<{ id: string; read: Became } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const scope = profileId ? { profile: profileId } : {};
    void (async () => {
      const pause = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));
      const look = () => fetchSaveReaction(id, scope, controller.signal).catch(() => null);
      const closeTo = () => fetchCloseSaves(id, scope, controller.signal).catch(() => [] as CloseSave[]);
      const lined = (async () => {
        let reaction = await look();
        for (const wait of fresh ? reactionLooks(true) : []) {
          if (controller.signal.aborted || reaction?.phase === 'ready' || reaction?.phase === 'none') break;
          await pause(wait);
          if (!controller.signal.aborted) reaction = await look();
        }
        return reaction?.phase === 'ready' ? reaction : null;
      })();
      const [ready, themes] = await Promise.all([lined, fetchSaveThemes(id, scope, controller.signal).catch(() => [] as SaveTheme[])]);
      let close = controller.signal.aborted ? [] : await closeTo();
      const show = () => { if (!controller.signal.aborted) setBecame({ id, read: { line: ready?.line ?? null, ask: ready?.ask ?? null, close, themes } }); };
      show();
      for (const wait of fresh && !close.length ? CLOSE_LOOKS_MS : []) {
        await pause(wait);
        if (controller.signal.aborted) return;
        close = await closeTo();
        if (close.length) { show(); break; }
      }
    })();
    return () => controller.abort();
  }, [id, profileId, fresh]);
  const [openClose, setOpenClose] = useState<string | null>(null);
  /* Who else is read on its own, so the line and the readings never wait on it. */
  const [whoElse, setWhoElse] = useState<{ id: string; people: ApiWhoElsePerson[] } | null>(null);
  const given = people !== undefined;
  useEffect(() => {
    if (!profileId || given) return;
    const controller = new AbortController();
    void inACohort(profileId)
      .then(member => (member ? getWhoElse(id, controller.signal) : []))
      .catch(() => [] as ApiWhoElsePerson[])
      .then(people => { if (!controller.signal.aborted) setWhoElse({ id, people }); });
    return () => controller.abort();
  }, [id, profileId, given]);
  const who = people ?? (whoElse?.id === id ? whoElse.people : []);
  const read = became?.id === id ? became.read : null;
  const stands = Boolean(follow && read && (read.line || read.close.length || onRead));
  useEffect(() => { if (stands) onStands?.(); }, [stands]); // eslint-disable-line react-hooks/exhaustive-deps -- said once, as it comes to stand
  /* The names a caller found are said as soon as they are known. */
  if (!read) return given && who.length ? <section className="waka-became" aria-label={t(locale, 'worldNoteBecame')}><WhoElse people={who} locale={locale} /></section> : null;
  if (!read.line && !read.close.length && !read.themes.length && !who.length && !stands) return null;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /** A picture with nothing read off it yet is named as one. */
  const lead = (row: CloseSave) => row.words.split('\n')[0]!.trim() || say('cohortPhoto');
  return (
    <section className="waka-became" aria-label={say('worldNoteBecame')}>
      {read.line ? <p className="waka-became-line" lang={textLang(read.line)}>{read.line}</p> : null}
      {read.close.length ? (
        <div className="waka-became-part">
          <span className="waka-became-what">{say('worldNoteBecameClose')}</span>
          <ul className="waka-became-list">
            {read.close.map(row => (
              <li key={row.id}>
                {onOpen
                  ? <button type="button" className="waka-became-save" lang={textLang(row.words)} onClick={() => onOpen(row.id)}>{lead(row)}</button>
                  : follow
                    ? <button type="button" className="waka-became-save waka-became-save--here" data-close-save={row.id} aria-expanded={openClose === row.id}
                        onClick={() => setOpenClose(was => (was === row.id ? null : row.id))}>
                        {row.photoId ? <SavedPhoto id={row.photoId} className="waka-became-photo" /> : null}
                        <span className="waka-became-words" lang={textLang(row.words)}>{openClose === row.id ? row.words : lead(row)}</span>
                        <span className="waka-became-when">{dateWords(Date.parse(row.savedAt), Date.now(), locale)}</span>
                      </button>
                    : <span className="waka-became-save" lang={textLang(row.words)}>{lead(row)}</span>}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <WhoElse people={who} locale={locale} />
      {follow ? <FollowUp key={id} id={id} profileId={profileId} locale={locale} line={read.line} ask={read.ask} onRead={onRead} /> : null}
      {read.themes.length ? (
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

/** The one thing to press after a save: the reading, else its question, else more in their own words. */
function FollowUp({ id, profileId, locale, line, ask, onRead }: { id: string; profileId: string | null; locale: SupportedLocale; line: string | null; ask: SaveReactionAsk | null; onRead?: () => void }) {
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
    try { await answerInWords(id, ask?.question ?? line ?? say('weekPlaceholder'), answer, scope); setWriting(false); setWords(''); }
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
  /* About once a day at most; WAKA's question waits in Back to you. */
  if (onRead) return <button type="button" className="waka-week-ask" data-act="read-now" onClick={onRead}>{say('weekOfferReading')}</button>;
  if (ask) return (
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
  return line ? <button type="button" className="waka-back-act waka-became-act" data-act="say-more" onClick={() => setWriting(true)}>{say('backSayMore')}</button> : null;
}
